import { db } from '../db.ts';
import { roundFinancial, writeAuditLog } from '../engines.ts';
import { assertSafeConnectorUrl } from '../middleware/security.ts';
import { evaluateEconomicSeriesQuality } from './dataQualityEngine.ts';

interface ConnectorSyncResult {
  connectorId: string;
  jobId: string;
  status: 'COMPLETED' | 'FAILED';
  recordsFetched: number;
  recordsInserted: number;
  recordsUpdated: number;
  message: string;
}

const WB_INDICATOR_MAP: Record<string, { code: string; unit: string; currency: string }> = {
  'NY.GDP.MKTP.KD.ZG': { code: 'GDP_GROWTH_YOY', unit: '%', currency: 'NONE' },
  'NY.GDP.MKTP.CD': { code: 'GDP_NOMINAL_USD', unit: 'USD', currency: 'USD' },
  'FP.CPI.TOTL.ZG': { code: 'CPI_INFLATION_YOY', unit: '%', currency: 'NONE' },
  'SL.UEM.TOTL.ZS': { code: 'UNEMPLOYMENT_RATE', unit: '%', currency: 'NONE' },
  'NE.TRD.GNFS.ZS': { code: 'TRADE_PCT_GDP', unit: '% GDP', currency: 'NONE' },
  'FI.RES.TOTL.CD': { code: 'FX_RESERVES_USD', unit: 'USD', currency: 'USD' },
  'FR.INR.RINR': { code: 'REAL_INTEREST_RATE', unit: '%', currency: 'NONE' },
};

async function fetchJsonWithRetry(url: string, timeoutMs = 10000, retries = 1): Promise<any> {
  const safeUrl = assertSafeConnectorUrl(url);
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(safeUrl.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'EconomicIntelligenceOS/2.0',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export function upsertEconomicObservation(input: {
  indicatorCode: string;
  countryIso3: string;
  regionCode: string;
  periodCode: string;
  periodDate: string;
  value: number;
  unit: string;
  dataClassification: 'ACTUAL' | 'ESTIMATED' | 'FORECAST' | 'SYNTHETIC' | 'USER_INPUT';
  sourceName: string;
  sourceUrl?: string | null;
  notes?: string | null;
  actorRole?: string;
  reason?: string;
}): { action: 'INSERTED' | 'UPDATED' | 'UNCHANGED'; id: string } {
  const existing = db.prepare(`
    SELECT id, value, revision_no
    FROM economic_observations
    WHERE indicator_code = ? AND country_iso3 = ? AND region_code = ? AND period_code = ? AND data_classification = ?
  `).get(input.indicatorCode, input.countryIso3, input.regionCode, input.periodCode, input.dataClassification) as
    | { id: string; value: number; revision_no: number }
    | undefined;

  const now = new Date().toISOString();
  const actor = input.actorRole || 'SYSTEM_CONNECTOR';

  if (existing) {
    if (Math.abs(existing.value - input.value) < 1e-9) {
      return { action: 'UNCHANGED', id: existing.id };
    }
    const nextRev = existing.revision_no + 1;
    db.prepare(`
      UPDATE economic_observations
      SET previous_value = ?, value = ?, source_name = ?, source_url = ?, notes = ?, revision_no = ?, updated_at = ?
      WHERE id = ?
    `).run(existing.value, input.value, input.sourceName, input.sourceUrl || null, input.notes || null, nextRev, now, existing.id);

    db.prepare(`
      INSERT INTO economic_data_revisions (id, observation_id, indicator_code, period_code, old_value, new_value, reason, revised_by, revised_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `REV-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      existing.id,
      input.indicatorCode,
      input.periodCode,
      existing.value,
      input.value,
      input.reason || 'Pembaruan observasi dari sumber terverifikasi',
      actor,
      now
    );
    return { action: 'UPDATED', id: existing.id };
  }

  const id = `OBS-${input.indicatorCode}-${input.countryIso3}-${input.regionCode}-${input.periodCode}-${Date.now().toString(36).slice(-4)}`;
  db.prepare(`
    INSERT INTO economic_observations (
      id, indicator_code, country_iso3, region_code, period_code, period_date,
      value, previous_value, unit, data_classification, source_name, source_url,
      revision_no, quality_score, is_verified, notes, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 1, 100, 1, ?, ?, ?, ?)
  `).run(
    id,
    input.indicatorCode,
    input.countryIso3,
    input.regionCode,
    input.periodCode,
    input.periodDate,
    input.value,
    input.unit,
    input.dataClassification,
    input.sourceName,
    input.sourceUrl || null,
    input.notes || null,
    actor,
    now,
    now
  );

  return { action: 'INSERTED', id };
}

export async function syncWorldBankConnector(actorRole = 'CHIEF_ECONOMIST'): Promise<ConnectorSyncResult> {
  const connectorId = 'CONN-WB-MACRO';
  const jobId = `JOB-WB-${Date.now()}`;
  const startedAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO economic_ingestion_jobs (id, connector_id, status, started_at)
    VALUES (?, ?, 'RUNNING', ?)
  `).run(jobId, connectorId, startedAt);

  const countries = ['IDN', 'USA', 'CHN', 'SGP', 'JPN', 'DEU'];
  const wbIndicators = Object.keys(WB_INDICATOR_MAP);

  let fetched = 0;
  let inserted = 0;
  let updated = 0;
  let rejected = 0;
  const touchedSeries = new Set<string>();

  try {
    const tasks = wbIndicators.map(async (wbCode) => {
      const url = `https://api.worldbank.org/v2/country/${countries.join(';')}/indicator/${wbCode}?format=json&per_page=120&mrv=12`;
      const payload = await fetchJsonWithRetry(url, 12000, 1);
      const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
      return { wbCode, url, rows };
    });

    const settled = await Promise.allSettled(tasks);
    db.exec('BEGIN');
    try {
      for (const item of settled) {
        if (item.status !== 'fulfilled') {
          rejected++;
          continue;
        }
        const { wbCode, url, rows } = item.value;
        const mapping = WB_INDICATOR_MAP[wbCode];
        for (const row of rows) {
          fetched++;
          const iso3 = String(row?.countryiso3code || '').trim();
          const year = String(row?.date || '').trim();
          const rawVal = row?.value;
          if (!iso3 || !/^\d{4}$/.test(year) || rawVal === null || rawVal === undefined || !Number.isFinite(Number(rawVal))) {
            continue;
          }
          const regionCode = iso3 === 'IDN' ? 'IDN-NAT' : 'GLOBAL';
          const val = mapping.unit === '%' || mapping.unit === '% GDP'
            ? roundFinancial(Number(rawVal), 3)
            : Math.round(Number(rawVal));

          const outcome = upsertEconomicObservation({
            indicatorCode: mapping.code,
            countryIso3: iso3,
            regionCode,
            periodCode: year,
            periodDate: `${year}-12-31`,
            value: val,
            unit: mapping.unit,
            dataClassification: 'ACTUAL',
            sourceName: `World Bank Open Data (${wbCode})`,
            sourceUrl: url,
            notes: `Official World Bank API v2 (${row?.country?.value || iso3})`,
            actorRole,
          });
          if (outcome.action === 'INSERTED') inserted++;
          if (outcome.action === 'UPDATED') updated++;
          touchedSeries.add(`${mapping.code}|${iso3}|${regionCode}`);
        }
      }
      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }

    for (const key of touchedSeries) {
      const [ind, iso3, reg] = key.split('|');
      evaluateEconomicSeriesQuality(ind, iso3, reg);
    }

    const completedAt = new Date().toISOString();
    db.prepare(`
      UPDATE economic_ingestion_jobs
      SET status = 'COMPLETED', completed_at = ?, records_fetched = ?, records_inserted = ?, records_updated = ?, records_rejected = ?
      WHERE id = ?
    `).run(completedAt, fetched, inserted, updated, rejected, jobId);

    db.prepare(`
      UPDATE economic_data_connectors
      SET last_sync_at = ?, last_status = 'SYNCED', last_error = NULL, records_synced = records_synced + ?
      WHERE id = ?
    `).run(completedAt, inserted + updated, connectorId);

    writeAuditLog({
      actorRole,
      action: 'SYNC_ECONOMIC_CONNECTOR',
      objectType: 'EconomicConnector',
      objectId: connectorId,
      newValue: { fetched, inserted, updated },
      reason: 'Sinkronisasi data makroekonomi publik resmi World Bank Open Data API v2',
    });

    return {
      connectorId,
      jobId,
      status: 'COMPLETED',
      recordsFetched: fetched,
      recordsInserted: inserted,
      recordsUpdated: updated,
      message: `Sinkronisasi World Bank selesai: ${fetched} titik diperiksa, ${inserted} baru, ${updated} diperbarui.`,
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Gagal menghubungi api.worldbank.org';
    const completedAt = new Date().toISOString();
    db.prepare(`
      UPDATE economic_ingestion_jobs
      SET status = 'FAILED', completed_at = ?, records_fetched = ?, error_detail = ?
      WHERE id = ?
    `).run(completedAt, fetched, errMsg, jobId);
    db.prepare(`
      UPDATE economic_data_connectors
      SET last_sync_at = ?, last_status = 'FAILED', last_error = ?
      WHERE id = ?
    `).run(completedAt, errMsg, connectorId);

    return {
      connectorId,
      jobId,
      status: 'FAILED',
      recordsFetched: fetched,
      recordsInserted: inserted,
      recordsUpdated: updated,
      message: `Konektor World Bank gagal: ${errMsg}`,
    };
  }
}

export async function syncFrankfurterFxConnector(actorRole = 'TREASURY_MANAGER'): Promise<ConnectorSyncResult> {
  const connectorId = 'CONN-FX-ECB';
  const jobId = `JOB-FX-${Date.now()}`;
  const startedAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO economic_ingestion_jobs (id, connector_id, status, started_at)
    VALUES (?, ?, 'RUNNING', ?)
  `).run(jobId, connectorId, startedAt);

  let fetched = 0;
  let inserted = 0;
  let updated = 0;

  try {
    // Pull last ~180 days of daily reference rates from ECB via Frankfurter API
    const end = new Date();
    const start = new Date(end.getTime() - 180 * 24 * 60 * 60 * 1000);
    const startStr = start.toISOString().slice(0, 10);
    const endStr = end.toISOString().slice(0, 10);
    const url = `https://api.frankfurter.app/${startStr}..${endStr}?from=USD&to=IDR,EUR,SGD,JPY,CNY`;

    const data = await fetchJsonWithRetry(url, 10000, 1);
    const ratesByDate = (data?.rates || {}) as Record<string, Record<string, number>>;
    const dates = Object.keys(ratesByDate).sort();

    // Sample weekly checkpoints + latest 14 daily dates so DB stays compact and fast while retaining true volatility
    const selectedDates = dates.filter((d, idx) => idx >= dates.length - 14 || idx % 5 === 0);

    let latestUsdIdr: number | null = null;
    let latestEurIdr: number | null = null;
    let latestSgdIdr: number | null = null;

    db.exec('BEGIN');
    try {
      for (const dateStr of selectedDates) {
        const r = ratesByDate[dateStr];
        if (!r || !r.IDR) continue;
        fetched++;
        const usdIdr = roundFinancial(r.IDR, 2);
        latestUsdIdr = usdIdr;

        const pairs: Array<{ code: string; val: number; unit: string }> = [
          { code: 'FX_USD_IDR', val: usdIdr, unit: 'IDR per USD' },
        ];
        if (r.EUR && r.EUR > 0) {
          const eurIdr = roundFinancial(usdIdr / r.EUR, 2);
          latestEurIdr = eurIdr;
          pairs.push({ code: 'FX_EUR_IDR', val: eurIdr, unit: 'IDR per EUR' });
        }
        if (r.SGD && r.SGD > 0) {
          const sgdIdr = roundFinancial(usdIdr / r.SGD, 2);
          latestSgdIdr = sgdIdr;
          pairs.push({ code: 'FX_SGD_IDR', val: sgdIdr, unit: 'IDR per SGD' });
        }
        if (r.JPY && r.JPY > 0) {
          pairs.push({ code: 'FX_JPY_IDR', val: roundFinancial(usdIdr / r.JPY, 2), unit: 'IDR per JPY' });
        }
        if (r.CNY && r.CNY > 0) {
          pairs.push({ code: 'FX_CNY_IDR', val: roundFinancial(usdIdr / r.CNY, 2), unit: 'IDR per CNY' });
        }

        for (const p of pairs) {
          const out = upsertEconomicObservation({
            indicatorCode: p.code,
            countryIso3: 'IDN',
            regionCode: 'IDN-NAT',
            periodCode: dateStr,
            periodDate: dateStr,
            value: p.val,
            unit: p.unit,
            dataClassification: 'ACTUAL',
            sourceName: 'ECB / Frankfurter Reference Rates',
            sourceUrl: url,
            notes: `Spot referensi resmi ECB tanggal ${dateStr}`,
            actorRole,
          });
          if (out.action === 'INSERTED') inserted++;
          if (out.action === 'UPDATED') updated++;
        }
      }

      // Sync latest reference rates into enterprise exchange_rates table if present
      if (latestUsdIdr) {
        const today = endStr;
        db.prepare(`UPDATE exchange_rates SET rate = ?, effective_date = ? WHERE from_currency = 'USD' AND to_currency = 'IDR'`).run(latestUsdIdr, today);
        if (latestEurIdr) {
          db.prepare(`UPDATE exchange_rates SET rate = ?, effective_date = ? WHERE from_currency = 'EUR' AND to_currency = 'IDR'`).run(latestEurIdr, today);
        }
        if (latestSgdIdr) {
          db.prepare(`UPDATE exchange_rates SET rate = ?, effective_date = ? WHERE from_currency = 'SGD' AND to_currency = 'IDR'`).run(latestSgdIdr, today);
        }
      }
      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }

    evaluateEconomicSeriesQuality('FX_USD_IDR', 'IDN', 'IDN-NAT');

    const completedAt = new Date().toISOString();
    db.prepare(`
      UPDATE economic_ingestion_jobs
      SET status = 'COMPLETED', completed_at = ?, records_fetched = ?, records_inserted = ?, records_updated = ?
      WHERE id = ?
    `).run(completedAt, fetched, inserted, updated, jobId);

    db.prepare(`
      UPDATE economic_data_connectors
      SET last_sync_at = ?, last_status = 'SYNCED', last_error = NULL, records_synced = records_synced + ?
      WHERE id = ?
    `).run(completedAt, inserted + updated, connectorId);

    writeAuditLog({
      actorRole,
      action: 'SYNC_FX_CONNECTOR',
      objectType: 'EconomicConnector',
      objectId: connectorId,
      newValue: { fetched, inserted, updated, latestUsdIdr },
      reason: 'Sinkronisasi kurs spot resmi ECB/Frankfurter dan pembaruan referensi valas',
    });

    return {
      connectorId,
      jobId,
      status: 'COMPLETED',
      recordsFetched: fetched,
      recordsInserted: inserted,
      recordsUpdated: updated,
      message: `Sinkronisasi kurs ECB selesai: ${selectedDates.length} tanggal (${inserted} observasi baru, USD/IDR terbaru Rp ${latestUsdIdr?.toLocaleString('id-ID') || '-'}).`,
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Gagal menghubungi api.frankfurter.app';
    const completedAt = new Date().toISOString();
    db.prepare(`
      UPDATE economic_ingestion_jobs
      SET status = 'FAILED', completed_at = ?, records_fetched = ?, error_detail = ?
      WHERE id = ?
    `).run(completedAt, fetched, errMsg, jobId);
    db.prepare(`
      UPDATE economic_data_connectors
      SET last_sync_at = ?, last_status = 'FAILED', last_error = ?
      WHERE id = ?
    `).run(completedAt, errMsg, connectorId);

    return {
      connectorId,
      jobId,
      status: 'FAILED',
      recordsFetched: fetched,
      recordsInserted: inserted,
      recordsUpdated: updated,
      message: `Konektor FX ECB gagal: ${errMsg}`,
    };
  }
}

export async function testEconomicConnector(connectorId: string): Promise<{
  connectorId: string;
  reachable: boolean;
  latencyMs: number;
  authConfigured: boolean;
  message: string;
}> {
  const start = performance.now();
  if (connectorId === 'CONN-WB-MACRO') {
    try {
      await fetchJsonWithRetry('https://api.worldbank.org/v2/country/IDN/indicator/NY.GDP.MKTP.KD.ZG?format=json&per_page=1', 6000, 0);
      return {
        connectorId,
        reachable: true,
        latencyMs: Math.round(performance.now() - start),
        authConfigured: true,
        message: 'World Bank Open Data API v2 merespons normal (HTTP 200).',
      };
    } catch (err: any) {
      return {
        connectorId,
        reachable: false,
        latencyMs: Math.round(performance.now() - start),
        authConfigured: true,
        message: `Gagal menjangkau World Bank API: ${err?.message || 'Timeout'}`,
      };
    }
  }

  if (connectorId === 'CONN-FX-ECB') {
    try {
      await fetchJsonWithRetry('https://api.frankfurter.app/latest?from=USD&to=IDR', 6000, 0);
      return {
        connectorId,
        reachable: true,
        latencyMs: Math.round(performance.now() - start),
        authConfigured: true,
        message: 'Frankfurter / ECB FX API merespons normal (HTTP 200).',
      };
    } catch (err: any) {
      return {
        connectorId,
        reachable: false,
        latencyMs: Math.round(performance.now() - start),
        authConfigured: true,
        message: `Gagal menjangkau Frankfurter FX API: ${err?.message || 'Timeout'}`,
      };
    }
  }

  if (connectorId === 'CONN-BPS-REG') {
    const hasKey = Boolean(process.env.BPS_WEBAPI_KEY && process.env.BPS_WEBAPI_KEY.trim().length > 5);
    return {
      connectorId,
      reachable: hasKey,
      latencyMs: Math.round(performance.now() - start),
      authConfigured: hasKey,
      message: hasKey
        ? 'BPS_WEBAPI_KEY terkonfigurasi di environment server.'
        : 'BPS_WEBAPI_KEY belum disetel; gunakan Input Terverifikasi atau Batch Import untuk data BPS Nasional/Kalsel/Banjarbaru.',
    };
  }

  if (connectorId === 'CONN-COMM-TRADE') {
    const hasKey = Boolean(process.env.EIA_API_KEY && process.env.EIA_API_KEY.trim().length > 5);
    return {
      connectorId,
      reachable: hasKey,
      latencyMs: Math.round(performance.now() - start),
      authConfigured: hasKey,
      message: hasKey
        ? 'EIA_API_KEY terkonfigurasi di environment server.'
        : 'EIA_API_KEY belum disetel; gunakan Batch Import Terverifikasi untuk benchmark komoditas (Coal/CPO/Oil/Nickel).',
    };
  }

  return {
    connectorId,
    reachable: false,
    latencyMs: Math.round(performance.now() - start),
    authConfigured: false,
    message: 'Konektor bertipe MANUAL_IMPORT (publikasi resmi Bank Indonesia / Kemenkeu diinput melalui form atau batch terverifikasi).',
  };
}

export function importEconomicObservationsBatch(
  rows: Array<{
    indicatorCode: string;
    countryIso3?: string;
    regionCode?: string;
    periodCode: string;
    periodDate: string;
    value: number;
    dataClassification?: 'ACTUAL' | 'ESTIMATED' | 'FORECAST' | 'SYNTHETIC' | 'USER_INPUT';
    sourceName: string;
    sourceUrl?: string;
    notes?: string;
  }>,
  actorRole: string
): { inserted: number; updated: number; rejected: number; errors: string[] } {
  let inserted = 0;
  let updated = 0;
  let rejected = 0;
  const errors: string[] = [];
  const touched = new Set<string>();

  db.exec('BEGIN');
  try {
    rows.slice(0, 500).forEach((r, idx) => {
      const indCode = String(r.indicatorCode || '').trim();
      const iso3 = String(r.countryIso3 || 'IDN').trim().toUpperCase();
      const regCode = String(r.regionCode || (iso3 === 'IDN' ? 'IDN-NAT' : 'GLOBAL')).trim().toUpperCase();
      const periodCode = String(r.periodCode || '').trim();
      const periodDate = String(r.periodDate || '').trim();
      const val = Number(r.value);
      const srcName = String(r.sourceName || '').trim();
      const cls = ['ACTUAL', 'ESTIMATED', 'FORECAST', 'SYNTHETIC', 'USER_INPUT'].includes(String(r.dataClassification))
        ? (r.dataClassification as any)
        : 'USER_INPUT';

      const ind = db.prepare(`SELECT code, unit FROM economic_indicators WHERE code = ?`).get(indCode) as { code: string; unit: string } | undefined;
      const reg = db.prepare(`SELECT code FROM economic_regions WHERE code = ?`).get(regCode);

      if (!ind || !reg || !periodCode || !/^\d{4}-\d{2}-\d{2}$/.test(periodDate) || !Number.isFinite(val) || !srcName) {
        rejected++;
        errors.push(`Baris ${idx + 1}: validasi gagal (${indCode || 'indikator kosong'} / ${periodDate} / sumber wajib).`);
        return;
      }

      const out = upsertEconomicObservation({
        indicatorCode: indCode,
        countryIso3: iso3,
        regionCode: regCode,
        periodCode,
        periodDate,
        value: val,
        unit: ind.unit,
        dataClassification: cls,
        sourceName: srcName,
        sourceUrl: r.sourceUrl || null,
        notes: r.notes || null,
        actorRole,
        reason: 'Batch Import Observasi Ekonomi Terverifikasi',
      });
      if (out.action === 'INSERTED') inserted++;
      if (out.action === 'UPDATED') updated++;
      touched.add(`${indCode}|${iso3}|${regCode}`);
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  for (const key of touched) {
    const [ind, iso, reg] = key.split('|');
    evaluateEconomicSeriesQuality(ind, iso, reg);
  }

  writeAuditLog({
    actorRole,
    action: 'BATCH_IMPORT_ECONOMIC_OBSERVATIONS',
    objectType: 'EconomicObservation',
    objectId: `BATCH-${Date.now()}`,
    newValue: { inserted, updated, rejected },
    reason: `Impor batch observasi ekonomi (${inserted} baru, ${updated} revisi, ${rejected} ditolak)`,
  });

  return { inserted, updated, rejected, errors: errors.slice(0, 15) };
}

