import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Globe2, TrendingUp, Banknote, PackageSearch, ArrowRight } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { CenterId, formatIdr } from '../../../types/eios';
import {
  ActionMessage,
  DataTable,
  EmptyState,
  KpiCard,
  LoadingBlock,
  PageHeader,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';
import { EnterpriseBarChart, TrendLineChart, ENTERPRISE_PALETTE } from '../../charts';

export interface EconomicOverviewPayload {
  focus: { countryIso3: string; regionCode: string; entityId: string };
  countries: Array<{ iso3: string; iso2: string; name: string; region_group: string; currency_code: string; central_bank: string }>;
  regions: Array<{ code: string; country_iso3: string; level: string; name: string; bps_area_code: string }>;
  indicators: Array<{ code: string; name: string; domain: string; subdomain: string; unit: string; frequency: string; source_code: string; description: string }>;
  connectors: Array<{ id: string; code: string; name: string; source_name: string; api_status: string; last_sync_at: string | null; last_status: string; records_synced: number }>;
  latestByIndicator: Array<{
    id: string;
    indicator_code: string;
    indicator_name: string;
    domain: string;
    country_iso3: string;
    region_code: string;
    period_code: string;
    period_date: string;
    value: number;
    unit: string;
    data_classification: string;
    source_name: string;
  }>;
  focusObservations: Array<{
    id: string;
    indicator_code: string;
    indicator_name: string;
    country_iso3: string;
    region_code: string;
    period_code: string;
    period_date: string;
    value: number;
    unit: string;
    data_classification: string;
    source_name: string;
  }>;
  fxSeries: Array<{ period_date: string; period_code: string; value: number; source_name: string; data_classification: string }>;
  fxStats: { periodReturnPct: number; annualizedVolPct: number; minRate: number; maxRate: number } | null;
  alerts: Array<{ id: string; indicator_code: string; country_iso3: string; severity: string; title: string; message: string; status: string; triggered_at: string }>;
  watchlists?: Array<{ id: string; name: string; indicator_code: string; indicator_name: string; unit: string; country_iso3: string; region_code: string; threshold_high: number | null; threshold_low: number | null; created_at: string }>;
  modelVersions?: Array<{ id: string; target_indicator: string; category: string; version_tag: string; r_squared: number | null; rmse: number; mape: number; trained_at: string }>;
  capitalCostContext?: { debtFacilityCount: number; totalDebtPrincipalIdr: number; avgDebtRatePct: number; leaseContractCount: number; avgLeaseIbrPct: number };
  totalObservations: number;
  formulaVerification: { allPassed: boolean; passedCount: number; totalTests: number };
}

export function useEconomicOverview(entityId: string, role: string, initialCountry = 'IDN') {
  const [country, setCountry] = useState(initialCountry);
  const [data, setData] = useState<EconomicOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<EconomicOverviewPayload>(
        `/economic/overview?country=${encodeURIComponent(country)}&entityId=${encodeURIComponent(entityId)}`,
        { role }
      );
      setData(res);
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [country, entityId, role]);

  useEffect(() => {
    load();
  }, [load]);

  async function syncPublicApis() {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await apiRequest<any>('/economic/connectors/sync-public-all', {
        method: 'POST',
        role,
      });
      const wbMsg = res.worldBank?.message || '';
      const fxMsg = res.frankfurterFx?.message || '';
      setNotice({ tone: 'success', message: `${wbMsg} | ${fxMsg}` });
      await load();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setSyncing(false);
    }
  }

  return { country, setCountry, data, loading, syncing, notice, setNotice, load, syncPublicApis };
}

export function SyncRequiredCallout({
  syncing,
  onSync,
  onNavigate,
}: {
  syncing: boolean;
  onSync: () => void;
  onNavigate?: (c: CenterId) => void;
}) {
  return (
    <div className="rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div className="space-y-1">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Observasi Ekonomi Aktual Belum Tersedia di Basis Data Lokal
        </div>
        <p className="text-[11px] text-slate-600 dark:text-slate-300 max-w-2xl">
          Sesuai aturan non-fabrikasi EIOS, angka makro & regional tidak dikarang. Tarik observasi resmi langsung dari World Bank Open Data API & ECB Frankfurter FX API, atau input data terverifikasi BPS/BI secara manual.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          onClick={onSync}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Menyinkronkan API Publik...' : 'Sinkronkan API Publik Resmi'}
        </button>
        {onNavigate && (
          <button
            onClick={() => onNavigate('econ-connectors')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Input Terverifikasi <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 1. ECONOMIC OVERVIEW & MACRO INTELLIGENCE
// ============================================================================
export function EconomicOverviewCenter({
  entityId,
  role,
  onNavigate,
}: {
  entityId: string;
  role: string;
  onNavigate: (c: CenterId) => void;
}) {
  const { country, setCountry, data, loading, syncing, notice, setNotice, load, syncPublicApis } = useEconomicOverview(entityId, role, 'IDN');
  const [wlForm, setWlForm] = useState({ name: '', indicatorCode: 'CPI_INFLATION_YOY', regionCode: 'IDN-NAT', thresholdHigh: '4.5', thresholdLow: '' });
  const [wlBusy, setWlBusy] = useState(false);

  async function handleAlertAction(alertId: string, status: 'ACKNOWLEDGED' | 'RESOLVED') {
    setNotice(null);
    try {
      await apiRequest(`/economic/alerts/${alertId}/acknowledge`, { method: 'POST', role, body: { status } });
      setNotice({ tone: 'success', message: `Peringatan ekonomi ditandai ${status}.` });
      await load();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    }
  }

  async function handleAddWatchlist(e: React.FormEvent) {
    e.preventDefault();
    if (!wlForm.name.trim()) return;
    setWlBusy(true);
    setNotice(null);
    try {
      await apiRequest('/economic/watchlists', {
        method: 'POST',
        role,
        body: {
          name: wlForm.name.trim(),
          indicatorCode: wlForm.indicatorCode,
          countryIso3: country,
          regionCode: wlForm.regionCode,
          thresholdHigh: wlForm.thresholdHigh !== '' ? Number(wlForm.thresholdHigh) : null,
          thresholdLow: wlForm.thresholdLow !== '' ? Number(wlForm.thresholdLow) : null,
        },
      });
      setWlForm((p) => ({ ...p, name: '' }));
      setNotice({ tone: 'success', message: 'Indikator berhasil ditambahkan ke Watchlist pemantauan.' });
      await load();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setWlBusy(false);
    }
  }

  async function handleDeleteWatchlist(id: string) {
    setNotice(null);
    try {
      await apiRequest(`/economic/watchlists/${id}`, { method: 'DELETE', role });
      await load();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    }
  }

  const macroTrendData = useMemo(() => {
    if (!data) return [];
    const byYear = new Map<string, { label: string; gdpGrowth?: number; cpi?: number; unemployment?: number }>();
    for (const o of data.focusObservations) {
      if (o.country_iso3 !== country) continue;
      if (!['GDP_GROWTH_YOY', 'CPI_INFLATION_YOY', 'UNEMPLOYMENT_RATE'].includes(o.indicator_code)) continue;
      const cur = byYear.get(o.period_code) || { label: o.period_code };
      if (o.indicator_code === 'GDP_GROWTH_YOY') cur.gdpGrowth = o.value;
      if (o.indicator_code === 'CPI_INFLATION_YOY') cur.cpi = o.value;
      if (o.indicator_code === 'UNEMPLOYMENT_RATE') cur.unemployment = o.value;
      byYear.set(o.period_code, cur);
    }
    return Array.from(byYear.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [data, country]);

  const crossCountryGdp = useMemo(() => {
    if (!data) return [];
    const countries = ['IDN', 'USA', 'CHN', 'SGP', 'JPN', 'DEU'];
    return countries
      .map((iso) => {
        const gdpRow = data.latestByIndicator.find((r) => r.country_iso3 === iso && r.indicator_code === 'GDP_GROWTH_YOY');
        const cpiRow = data.latestByIndicator.find((r) => r.country_iso3 === iso && r.indicator_code === 'CPI_INFLATION_YOY');
        return {
          label: iso,
          gdpGrowth: gdpRow?.value ?? 0,
          cpi: cpiRow?.value ?? 0,
          period: gdpRow?.period_code || '-',
          hasData: Boolean(gdpRow || cpiRow),
        };
      })
      .filter((r) => r.hasData);
  }, [data]);

  const latestVal = (code: string, iso = country) =>
    data?.latestByIndicator.find((r) => r.indicator_code === code && r.country_iso3 === iso);

  const gdpLatest = latestVal('GDP_GROWTH_YOY');
  const cpiLatest = latestVal('CPI_INFLATION_YOY');
  const unempLatest = latestVal('UNEMPLOYMENT_RATE');
  const tradeLatest = latestVal('TRADE_PCT_GDP');
  const usdIdrLatest = latestVal('FX_USD_IDR', 'IDN');

  const cyclePhase = useMemo(() => {
    if (!gdpLatest || !cpiLatest) {
      return { phase: 'MENUNGGU_OBSERVASI', tone: 'neutral' as const, summary: 'Sinkronkan PDB & Inflasi untuk menilai fase siklus bisnis.' };
    }
    if (gdpLatest.value >= 4.5 && cpiLatest.value <= 4.0) {
      return { phase: 'EKSPANSI_STABIL', tone: 'positive' as const, summary: 'Pertumbuhan PDB solid di atas 4.5% dengan inflasi terkendali ≤ 4.0%.' };
    }
    if (gdpLatest.value >= 3.0 && cpiLatest.value > 4.5) {
      return { phase: 'OVERHEATING_INFLASI', tone: 'warning' as const, summary: 'Pertumbuhan positif namun tekanan harga tinggi; risiko pengetatan moneter.' };
    }
    if (gdpLatest.value < 2.5 && cpiLatest.value > 4.5) {
      return { phase: 'TEKANAN_STAGFLASI', tone: 'danger' as const, summary: 'Pertumbuhan melambat sementara inflasi tinggi; prioritas lindung nilai biaya & kas.' };
    }
    return { phase: 'MODERASI_KONSOLIDASI', tone: 'neutral' as const, summary: 'Aktivitas ekonomi moderat dengan dinamika harga stabil.' };
  }, [gdpLatest, cpiLatest]);

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic Intelligence · Macro & Cycle Monitor"
        title="Macroeconomic Overview & Global Comparison"
        subtitle="Pemantauan PDB riil, inflasi, pasar tenaga kerja, keterbukaan perdagangan, dan siklus makro lintas negara berbasis observasi terklasifikasi."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
            >
              {(data?.countries || [{ iso3: 'IDN', name: 'Indonesia' }]).map((c) => (
                <option key={c.iso3} value={c.iso3}>
                  {c.iso3} — {c.name}
                </option>
              ))}
            </select>
            <button
              onClick={syncPublicApis}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Sinkron...' : 'Sync World Bank & FX'}
            </button>
          </div>
        }
      />

      {notice && <ActionMessage tone={notice.tone} message={notice.message} />}
      {loading && !data ? (
        <LoadingBlock label="Memuat intelijen makroekonomi..." />
      ) : (
        <>
          {data && data.totalObservations === 0 && (
            <SyncRequiredCallout syncing={syncing} onSync={syncPublicApis} onNavigate={onNavigate} />
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <KpiCard
              label={`Pertumbuhan PDB (${country})`}
              value={gdpLatest ? `${gdpLatest.value.toFixed(2)}%` : 'Belum Tersedia'}
              meta={gdpLatest ? `${gdpLatest.period_code} · ${gdpLatest.data_classification}` : 'Perlu sinkronisasi'}
              tone={gdpLatest && gdpLatest.value >= 4 ? 'positive' : 'neutral'}
            />
            <KpiCard
              label={`Inflasi CPI YoY (${country})`}
              value={cpiLatest ? `${cpiLatest.value.toFixed(2)}%` : 'Belum Tersedia'}
              meta={cpiLatest ? `${cpiLatest.period_code} · ${cpiLatest.source_name}` : 'Perlu sinkronisasi'}
              tone={cpiLatest && cpiLatest.value > 4.5 ? 'warning' : 'neutral'}
            />
            <KpiCard
              label={`Pengangguran (${country})`}
              value={unempLatest ? `${unempLatest.value.toFixed(2)}%` : 'Belum Tersedia'}
              meta={unempLatest ? `${unempLatest.period_code} · ${unempLatest.data_classification}` : 'Perlu sinkronisasi'}
            />
            <KpiCard
              label="Trade Openness (% PDB)"
              value={tradeLatest ? `${tradeLatest.value.toFixed(1)}%` : 'Belum Tersedia'}
              meta={tradeLatest ? `${tradeLatest.period_code} · Ekspor+Impor/PDB` : 'Perlu sinkronisasi'}
            />
            <KpiCard
              label="Kurs Referensi USD/IDR"
              value={usdIdrLatest ? `Rp ${usdIdrLatest.value.toLocaleString('id-ID')}` : 'Belum Tersedia'}
              meta={usdIdrLatest ? `${usdIdrLatest.period_code} · ECB/Frankfurter` : 'Klik Sync di atas'}
              onClick={() => onNavigate('econ-monetary-fx')}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Panel
              title={`Lintasan Historis PDB, Inflasi & Pengangguran (${country})`}
              subtitle="Sumber: World Bank Open Data API v2 / Input Terverifikasi · Klasifikasi: ACTUAL"
            >
              {macroTrendData.length > 0 ? (
                <TrendLineChart
                  data={macroTrendData}
                  series={[
                    { key: 'gdpGrowth', label: 'Pertumbuhan PDB (%)', color: ENTERPRISE_PALETTE.primary },
                    { key: 'cpi', label: 'Inflasi CPI (%)', color: ENTERPRISE_PALETTE.warning },
                    { key: 'unemployment', label: 'Pengangguran (%)', color: ENTERPRISE_PALETTE.negative, dashed: true },
                  ]}
                  height={250}
                  valueFormatter={(v) => `${v.toFixed(2)}%`}
                />
              ) : (
                <EmptyState title="Seri Makro Belum Disinkronkan" message="Tekan tombol 'Sync World Bank & FX' untuk menarik histori makro resmi 12 tahun terakhir." />
              )}
            </Panel>

            <Panel
              title="Perbandingan Makro Lintas Negara (Latest ACTUAL)"
              subtitle="Pertumbuhan PDB YoY vs Inflasi CPI (IDN, USA, CHN, SGP, JPN, DEU)"
            >
              {crossCountryGdp.length > 0 ? (
                <EnterpriseBarChart
                  data={crossCountryGdp}
                  series={[
                    { key: 'gdpGrowth', label: 'PDB YoY (%)', color: ENTERPRISE_PALETTE.primary },
                    { key: 'cpi', label: 'Inflasi CPI (%)', color: ENTERPRISE_PALETTE.secondary },
                  ]}
                  height={250}
                  valueFormatter={(v) => `${v.toFixed(2)}%`}
                />
              ) : (
                <EmptyState title="Perbandingan Negara Kosong" message="Belum ada observasi negara untuk dibandingkan." />
              )}
            </Panel>
          </div>

          {/* Business Cycle Indicator Taxonomy & Early-Warning Alerts + Watchlists */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Panel
              title={`Asesmen Siklus Bisnis (${country})`}
              subtitle="Klasifikasi indikator Leading, Coincident & Lagging berbasis observasi aktual"
            >
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span className="text-slate-500">Fase Siklus Teridentifikasi:</span>
                  <StatusLabel status={cyclePhase.phase} tone={cyclePhase.tone === 'danger' ? 'danger' : cyclePhase.tone === 'warning' ? 'warning' : cyclePhase.tone === 'positive' ? 'success' : 'info'} />
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{cyclePhase.summary}</p>
                <div className="space-y-1.5 pt-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Leading · Trade Openness / FX Vol:</span>
                    <span className="font-mono tabular-nums font-medium">
                      {tradeLatest ? `${tradeLatest.value.toFixed(1)}% PDB` : '-'} · {data?.fxStats ? `Vol ${data.fxStats.annualizedVolPct.toFixed(1)}%` : '-'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Coincident · PDB Riil YoY:</span>
                    <span className="font-mono tabular-nums font-medium">{gdpLatest ? `${gdpLatest.value.toFixed(2)}%` : '-'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Lagging · Inflasi & Pengangguran:</span>
                    <span className="font-mono tabular-nums font-medium">
                      {cpiLatest ? `${cpiLatest.value.toFixed(2)}%` : '-'} / {unempLatest ? `${unempLatest.value.toFixed(2)}%` : '-'}
                    </span>
                  </div>
                </div>
              </div>
            </Panel>

            <Panel
              title="Peringatan Dini Makroekonomi (Alerts)"
              subtitle="Deteksi otomatis deviasi inflasi & volatilitas kurs"
            >
              {(data?.alerts || []).length > 0 ? (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
                  {(data?.alerts || []).slice(0, 6).map((al) => (
                    <div key={al.id} className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{al.title}</span>
                        <StatusLabel status={al.status} />
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{al.message}</p>
                      {al.status === 'OPEN' && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            onClick={() => handleAlertAction(al.id, 'ACKNOWLEDGED')}
                            className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] cursor-pointer"
                          >
                            Acknowledge
                          </button>
                          <button
                            onClick={() => handleAlertAction(al.id, 'RESOLVED')}
                            className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Tidak Ada Alert Aktif" message="Seluruh seri yang dievaluasi berada dalam ambang normal." />
              )}
            </Panel>

            <Panel
              title="Economic Watchlists & Ambang Batas"
              subtitle="Pantau indikator prioritas lintas negara & daerah"
            >
              <form onSubmit={handleAddWatchlist} className="grid grid-cols-2 gap-1.5 text-xs mb-2.5">
                <input
                  type="text"
                  placeholder="Nama pantauan (mis. Inflasi IDN)"
                  value={wlForm.name}
                  onChange={(e) => setWlForm((p) => ({ ...p, name: e.target.value }))}
                  required
                  className="col-span-2 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <select
                  value={wlForm.indicatorCode}
                  onChange={(e) => setWlForm((p) => ({ ...p, indicatorCode: e.target.value }))}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {(data?.indicators || []).map((ind) => (
                    <option key={ind.code} value={ind.code}>{ind.code}</option>
                  ))}
                </select>
                <div className="flex gap-1">
                  <input
                    type="number"
                    step="any"
                    placeholder="Batas Atas"
                    value={wlForm.thresholdHigh}
                    onChange={(e) => setWlForm((p) => ({ ...p, thresholdHigh: e.target.value }))}
                    className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <button
                    type="submit"
                    disabled={wlBusy}
                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium cursor-pointer shrink-0"
                  >
                    +
                  </button>
                </div>
              </form>
              <div className="space-y-1.5 max-h-36 overflow-y-auto text-xs">
                {(data?.watchlists || []).length === 0 ? (
                  <p className="text-[11px] text-slate-500">Belum ada watchlist tersimpan.</p>
                ) : (
                  (data?.watchlists || []).map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-2 border border-slate-200 dark:border-slate-800 rounded px-2.5 py-1.5">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{w.name}</div>
                        <div className="text-[10px] text-slate-500 font-mono">{w.indicator_code} · {w.country_iso3} · Max {w.threshold_high ?? '-'}</div>
                      </div>
                      <button
                        onClick={() => handleDeleteWatchlist(w.id)}
                        className="text-[11px] text-rose-600 hover:underline shrink-0 cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  ))
                )}
              </div>
            </Panel>
          </div>

          <Panel
            title="Katalog Observasi Ekonomi Terbaru & Provenance Audit"
            subtitle={`Total observasi tersimpan: ${data?.totalObservations || 0} titik · Unit test formula ekonomi: ${data?.formulaVerification.passedCount}/${data?.formulaVerification.totalTests} PASS`}
          >
            {data && data.latestByIndicator.length > 0 ? (
              <DataTable
                columns={[
                  { key: 'country_iso3', label: 'Negara' },
                  { key: 'region_code', label: 'Wilayah' },
                  { key: 'indicator_name', label: 'Indikator' },
                  { key: 'period_code', label: 'Periode' },
                  {
                    key: 'value',
                    label: 'Nilai',
                    align: 'right',
                    render: (r) => <span className="font-mono font-semibold">{Number(r.value).toLocaleString('id-ID', { maximumFractionDigits: 2 })} {r.unit}</span>,
                  },
                  {
                    key: 'data_classification',
                    label: 'Klasifikasi',
                    render: (r) => <StatusLabel status={r.data_classification} />,
                  },
                  { key: 'source_name', label: 'Sumber Resmi' },
                ]}
                rows={data.latestByIndicator.slice(0, 20)}
              />
            ) : (
              <EmptyState title="Belum Ada Observasi" message="Gunakan tombol Sync atau buka Economic Data & Connectors untuk memasukkan observasi terverifikasi." />
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

// ============================================================================
// 2. MONETARY, INFLATION & FX INTELLIGENCE
// ============================================================================
export function MonetaryInflationFxCenter({
  entityId,
  role,
  onNavigate,
}: {
  entityId: string;
  role: string;
  onNavigate: (c: CenterId) => void;
}) {
  const { data, loading, syncing, notice, syncPublicApis } = useEconomicOverview(entityId, role, 'IDN');
  const [nomRate, setNomRate] = useState(6.0);
  const [cpiRate, setCpiRate] = useState(2.8);
  const [cashNominal, setCashNominal] = useState(1_000_000_000);

  const fisherExact = (((1 + nomRate / 100) / (1 + cpiRate / 100)) - 1) * 100;
  const realPurchasingPower = Math.round(cashNominal / (1 + cpiRate / 100));
  const erosionIdr = realPurchasingPower - cashNominal;

  const fxChartData = useMemo(() => {
    if (!data) return [];
    return data.fxSeries.map((r) => ({
      label: r.period_date.slice(5),
      usdIdr: r.value,
    }));
  }, [data]);

  const fxPairsLatest = useMemo(() => {
    if (!data) return [];
    const codes = ['FX_USD_IDR', 'FX_EUR_IDR', 'FX_SGD_IDR', 'FX_JPY_IDR', 'FX_CNY_IDR'];
    return codes
      .map((code) => data.latestByIndicator.find((o) => o.indicator_code === code && o.country_iso3 === 'IDN'))
      .filter(Boolean) as EconomicOverviewPayload['latestByIndicator'];
  }, [data]);

  const reservesRow = data?.latestByIndicator.find((o) => o.indicator_code === 'FX_RESERVES_USD' && o.country_iso3 === 'IDN');
  const realIntRow = data?.latestByIndicator.find((o) => o.indicator_code === 'REAL_INTEREST_RATE' && o.country_iso3 === 'IDN');

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic Intelligence · Monetary, Prices & Currency"
        title="Monetary Policy, Inflation & FX Intelligence"
        subtitle="Analisis suku bunga riil (Persamaan Fisher), erosi daya beli inflasi, pergerakan kurs valas spot ECB, dan volatilitas nilai tukar tahunan."
        actions={
          <button
            onClick={syncPublicApis}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sinkron...' : 'Refresh Kurs ECB & Makro'}
          </button>
        }
      />

      {notice && <ActionMessage tone={notice.tone} message={notice.message} />}
      {loading && !data ? (
        <LoadingBlock label="Memuat intelijen moneter & valas..." />
      ) : (
        <>
          {data && data.fxSeries.length === 0 && (
            <SyncRequiredCallout syncing={syncing} onSync={syncPublicApis} onNavigate={onNavigate} />
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard
              label="Spot USD/IDR (Terbaru)"
              value={fxPairsLatest[0] ? `Rp ${fxPairsLatest[0].value.toLocaleString('id-ID')}` : 'Belum Tersedia'}
              meta={fxPairsLatest[0] ? `${fxPairsLatest[0].period_code} · ${fxPairsLatest[0].source_name}` : 'Klik Refresh Kurs'}
            />
            <KpiCard
              label="Volatilitas Tahunan USD/IDR"
              value={data?.fxStats ? `${data.fxStats.annualizedVolPct.toFixed(2)}%` : '-'}
              meta={data?.fxStats ? `Return periode ${data.fxStats.periodReturnPct >= 0 ? '+' : ''}${data.fxStats.periodReturnPct}%` : 'Butuh >=2 observasi'}
              tone={data?.fxStats && data.fxStats.annualizedVolPct > 8 ? 'warning' : 'neutral'}
            />
            <KpiCard
              label="Cadangan Devisa Indonesia"
              value={reservesRow ? `$${(reservesRow.value / 1e9).toFixed(1)} Miliar` : 'Belum Tersedia'}
              meta={reservesRow ? `${reservesRow.period_code} · World Bank` : 'Perlu Sync World Bank'}
            />
            <KpiCard
              label="Suku Bunga Riil Historis (IDN)"
              value={realIntRow ? `${realIntRow.value.toFixed(2)}%` : 'Belum Tersedia'}
              meta={realIntRow ? `${realIntRow.period_code} · Fisher Adjusted` : 'Atau hitung di panel kanan'}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Panel
              className="xl:col-span-2"
              title="Pergerakan Nilai Tukar Spot USD/IDR (180 Hari Terakhir)"
              subtitle="Sumber: European Central Bank / Frankfurter API · Klasifikasi: ACTUAL"
            >
              {fxChartData.length > 0 ? (
                <TrendLineChart
                  data={fxChartData}
                  series={[{ key: 'usdIdr', label: 'USD / IDR', color: ENTERPRISE_PALETTE.primary }]}
                  height={250}
                  valueFormatter={(v) => `Rp ${Math.round(v).toLocaleString('id-ID')}`}
                />
              ) : (
                <EmptyState title="Histori Kurs Kosong" message="Klik 'Refresh Kurs ECB & Makro' untuk mengambil seri historis USD/IDR resmi." />
              )}
            </Panel>

            <Panel
              title="Kalkulator Suku Bunga Riil & Erosi Daya Beli"
              subtitle="Persamaan Fisher Eksak: ((1+i)/(1+π)) - 1"
            >
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Suku Bunga Nominal / BI Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    value={nomRate}
                    onChange={(e) => setNomRate(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Inflasi IHK Tahunan (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={cpiRate}
                    onChange={(e) => setCpiRate(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Saldo Kas Nominal (IDR)
                  </label>
                  <input
                    type="number"
                    step="50000000"
                    value={cashNominal}
                    onChange={(e) => setCashNominal(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
                <div className="rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Suku Bunga Riil Eksak:</span>
                    <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">{fisherExact.toFixed(3)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Daya Beli Riil Kas (1 Thn):</span>
                    <span className="font-mono font-semibold">{formatIdr(realPurchasingPower, true)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Erosi Inflasi:</span>
                    <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">{formatIdr(erosionIdr, true)}</span>
                  </div>
                </div>
              </div>
            </Panel>
          </div>

          <Panel title="Referensi Kurs Silang Utama vs IDR" subtitle="Diperbarui otomatis ke tabel exchange_rates sistem untuk modul Treasury & Financial">
            {fxPairsLatest.length > 0 ? (
              <DataTable
                columns={[
                  { key: 'indicator_name', label: 'Pasangan Valas' },
                  { key: 'period_code', label: 'Tanggal Referensi' },
                  {
                    key: 'value',
                    label: 'Kurs Spot',
                    align: 'right',
                    render: (r) => <span className="font-mono font-semibold">Rp {r.value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>,
                  },
                  { key: 'data_classification', label: 'Klasifikasi', render: (r) => <StatusLabel status={r.data_classification} /> },
                  { key: 'source_name', label: 'Sumber' },
                ]}
                rows={fxPairsLatest}
              />
            ) : (
              <EmptyState title="Belum Ada Kurs Silang" message="Klik 'Refresh Kurs ECB & Makro' untuk menyinkronkan USD, EUR, SGD, JPY, dan CNY." />
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

// ============================================================================
// 3. COMMODITY, GLOBAL TRADE & LABOR INTELLIGENCE
// ============================================================================
export function CommodityTradeLaborCenter({
  entityId,
  role,
  onNavigate,
}: {
  entityId: string;
  role: string;
  onNavigate: (c: CenterId) => void;
}) {
  const { data, loading, syncing, syncPublicApis } = useEconomicOverview(entityId, role, 'IDN');
  const [selectedCommodity, setSelectedCommodity] = useState('COMM_COAL');
  const [realOutputIdr, setRealOutputIdr] = useState(50_000_000_000);
  const [employees, setEmployees] = useState(240);
  const [payrollIdr, setPayrollIdr] = useState(18_000_000_000);

  const commodityCards = [
    { code: 'COMM_BRENT_OIL', name: 'Minyak Mentah Brent', group: 'Energy', impact: 'Menentukan biaya solar, logistik maritim, & bahan kimia' },
    { code: 'COMM_COAL', name: 'Batu Bara Thermal', group: 'Energy (Kalsel Key)', impact: 'Penggerak ekspor & royalti Kalimantan Selatan serta tarif listrik' },
    { code: 'COMM_CPO', name: 'Kelapa Sawit (CPO)', group: 'Agribusiness', impact: 'Ekspor perkebunan Kalimantan, bahan baku FMCG & biodiesel B35' },
    { code: 'COMM_NICKEL', name: 'Nikel LME', group: 'Industrial Metals', impact: 'Rantai nilai smelter, baja tahan karat & ekosistem baterai EV' },
    { code: 'COMM_GOLD', name: 'Emas Dunia', group: 'Precious Metals', impact: 'Indikator lindung nilai inflasi & sentimen risiko geopolitik' },
    { code: 'COMM_RICE', name: 'Beras Referensi', group: 'Food Security', impact: 'Penggerak inflasi pangan bergejolak & daya beli pekerja' },
  ];

  const prodPerWorker = Math.round(realOutputIdr / Math.max(1, employees));
  const ulcRatio = payrollIdr / Math.max(1, realOutputIdr);

  const tradeComparison = useMemo(() => {
    if (!data) return [];
    return ['IDN', 'SGP', 'CHN', 'USA', 'JPN', 'DEU']
      .map((iso) => {
        const trd = data.latestByIndicator.find((r) => r.country_iso3 === iso && r.indicator_code === 'TRADE_PCT_GDP');
        const unemp = data.latestByIndicator.find((r) => r.country_iso3 === iso && r.indicator_code === 'UNEMPLOYMENT_RATE');
        return {
          label: iso,
          tradePctGdp: trd?.value ?? 0,
          unemploymentPct: unemp?.value ?? 0,
          hasData: Boolean(trd || unemp),
        };
      })
      .filter((r) => r.hasData);
  }, [data]);

  const commodityMeta: Record<string, { benchmark: string; drivers: string[]; sectors: string; transmission: string }> = {
    COMM_BRENT_OIL: {
      benchmark: 'USD / Barel (ICE Brent Futures)',
      drivers: ['Keputusan kuota OPEC+', 'Permintaan kilang Asia & musim berkendara', 'Risiko jalur logistik Timur Tengah & biaya tanker'],
      sectors: 'Logistik, Energi, Petrokimia, Manufaktur & Transportasi Tambang',
      transmission: 'Setiap +10% harga minyak mendorong biaya solar/logistik dan menekan margin distribusi (+0.18x elastisitas COGS energi).',
    },
    COMM_COAL: {
      benchmark: 'USD / Ton (HBA ESDM / Newcastle GAR 6000)',
      drivers: ['Permintaan pembangkit listrik Tiongkok & India', 'Curah hujan wilayah tambang Kalimantan', 'Kewajiban DMO & tarif royalti ESDM'],
      sectors: 'Pertambangan Batu Bara (Kalsel Key), Pelabuhan Tongkang, Alat Berat',
      transmission: 'Menjadi motor utama PDRB & royalti Kalimantan Selatan serta memengaruhi pendapatan kontraktor pertambangan.',
    },
    COMM_CPO: {
      benchmark: 'USD / Ton atau IDR / Kg (KPBN / Bursa CPO)',
      drivers: ['Mandatori campuran biodiesel B35/B40', 'El Niño / curah hujan perkebunan Kalimantan & Sumatra', 'Kebijakan pungutan ekspor & bea keluar'],
      sectors: 'Agribisnis Perkebunan, Minyak Goreng, Oleokimia & FMCG',
      transmission: 'Kenaikan harga CPO meningkatkan pendapatan eksportir agribisnis tetapi menaikkan biaya bahan baku sektor pangan hilir.',
    },
    COMM_NICKEL: {
      benchmark: 'USD / Ton (LME Refined / NPI Benchmark)',
      drivers: ['Kapasitas smelter hilirisasi RKEF/HPAL Indonesia', 'Pertumbuhan adopsi kendaraan listrik global (NMC vs LFP)', 'Persetujuan RKAB penambangan nikel'],
      sectors: 'Smelter Logam, Konstruksi Kawasan Industri, Infrastruktur Baterai',
      transmission: 'Mendorong ekspor logam olahan nasional serta permintaan jasa teknik & logistik pelabuhan industri.',
    },
    COMM_GOLD: {
      benchmark: 'USD / Troy Oz (LBMA Spot)',
      drivers: ['Suku bunga riil US Treasury & Dolar AS (DXY)', 'Akumulasi cadangan devisa bank sentral global', 'Sentimen risiko geopolitik (Safe-Haven Flow)'],
      sectors: 'Perbankan Syariah, Perhiasan, Treasury Hedging & Pertambangan Mineral',
      transmission: 'Berperan sebagai barometer kecemasan inflasi dan lindung nilai terhadap depresiasi mata uang.',
    },
    COMM_RICE: {
      benchmark: 'IDR / Kg (Panel Harga Bapanas / BPS)',
      drivers: ['Luas panen padi & anomali iklim El Niño / La Niña', 'Realisasi impor cadangan beras pemerintah (CBP)', 'Biaya distribusi antar-pulau & pupuk'],
      sectors: 'Ketahanan Pangan Daerah, Ritel Bahan Pokok, Inflasi IHK Pangan Bergejolak',
      transmission: 'Kenaikan harga beras memicu inflasi IHK daerah dan menekan permintaan penyesuaian UMP/UMK tenaga kerja.',
    },
  };

  const activeComm = commodityCards.find((c) => c.code === selectedCommodity) || commodityCards[0];
  const activeCommLatest = data?.latestByIndicator.find((o) => o.indicator_code === selectedCommodity);
  const activeCommDetail = commodityMeta[selectedCommodity];
  const activeCommSeries = useMemo(() => {
    if (!data) return [];
    return data.focusObservations
      .filter((o) => o.indicator_code === selectedCommodity)
      .sort((a, b) => a.period_date.localeCompare(b.period_date))
      .map((o) => ({ label: o.period_code, value: o.value }));
  }, [data, selectedCommodity]);

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic Intelligence · Real Sector, Trade & Workforce"
        title="Commodity, Global Trade & Labor Intelligence"
        subtitle="Pemantauan komoditas energi/logam/pangan, keterbukaan perdagangan internasional, tingkat pengangguran, serta kalkulator produktivitas & Unit Labor Cost."
        actions={
          <button
            onClick={() => onNavigate('econ-connectors')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium cursor-pointer"
          >
            <PackageSearch className="w-3.5 h-3.5" />
            Input Harga Komoditas / UMP Terverifikasi
          </button>
        }
      />

      {loading && !data ? (
        <LoadingBlock label="Memuat intelijen komoditas, perdagangan & tenaga kerja..." />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {commodityCards.map((c) => {
              const obs = data?.latestByIndicator.find((o) => o.indicator_code === c.code);
              const isSelected = selectedCommodity === c.code;
              return (
                <button
                  key={c.code}
                  onClick={() => setSelectedCommodity(c.code)}
                  className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{c.name}</span>
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{c.group}</span>
                  </div>
                  <div className="mt-1.5 text-base font-mono font-semibold text-slate-900 dark:text-slate-50">
                    {obs ? `${obs.value.toLocaleString('id-ID')} ${obs.unit}` : 'Belum Diinput'}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                    {obs ? `${obs.period_code} · ${obs.source_name}` : c.impact}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Dedicated Commodity Detail Panel */}
          <Panel
            title={`Detail Komoditas: ${activeComm.name} (${activeComm.code})`}
            subtitle={`Benchmark: ${activeCommDetail.benchmark} · ${activeCommLatest ? `Terbaru ${activeCommLatest.period_code} (${activeCommLatest.data_classification})` : 'Menunggu input harga benchmark resmi'}`}
            rightSlot={
              <button
                onClick={() => onNavigate('econ-connectors')}
                className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium cursor-pointer"
              >
                Input / Update Harga
              </button>
            }
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-6">
                {activeCommSeries.length > 0 ? (
                  <TrendLineChart
                    data={activeCommSeries}
                    series={[{ key: 'value', label: activeComm.name, color: ENTERPRISE_PALETTE.warning }]}
                    height={200}
                  />
                ) : (
                  <div className="h-[200px] flex flex-col items-center justify-center rounded-md border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs space-y-2">
                    <div className="font-medium text-slate-700 dark:text-slate-200">Seri Harga Historis Belum Diinput</div>
                    <p className="text-[11px] text-slate-500 max-w-sm">
                      Harga acuan berlisensi tidak difabrikasi. Gunakan modul Data Connectors untuk memasukkan atau mengimpor batch harga resmi ({activeCommDetail.benchmark}).
                    </p>
                  </div>
                )}
              </div>
              <div className="lg:col-span-6 space-y-2.5 text-xs">
                <div>
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">Faktor Penawaran & Permintaan Utama</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {activeCommDetail.drivers.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </div>
                <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Industri Terdampak</div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">{activeCommDetail.sectors}</p>
                </div>
                <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Mekanisme Transmisi ke Enterprise EIOS</div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">{activeCommDetail.transmission}</p>
                </div>
              </div>
            </div>
          </Panel>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Panel
              className="xl:col-span-2"
              title="Keterbukaan Perdagangan (% PDB) & Tingkat Pengangguran Lintas Negara"
              subtitle="Sumber: World Bank Open Data API v2 · Klasifikasi: ACTUAL"
            >
              {tradeComparison.length > 0 ? (
                <EnterpriseBarChart
                  data={tradeComparison}
                  series={[
                    { key: 'tradePctGdp', label: 'Trade Openness (% PDB)', color: ENTERPRISE_PALETTE.primary },
                    { key: 'unemploymentPct', label: 'Pengangguran (%)', color: ENTERPRISE_PALETTE.negative },
                  ]}
                  height={250}
                  valueFormatter={(v) => `${v.toFixed(1)}%`}
                />
              ) : (
                <EmptyState
                  title="Data Perdagangan & Tenaga Kerja Belum Tersedia"
                  message="Sinkronkan konektor World Bank untuk melihat rasio ekspor+impor dan pengangguran global."
                  action={
                    <button onClick={syncPublicApis} className="px-3 py-1.5 rounded-md bg-sky-600 text-white text-xs font-medium cursor-pointer">
                      Sinkronkan World Bank
                    </button>
                  }
                />
              )}
            </Panel>

            <Panel
              title="Kalkulator Produktivitas & Unit Labor Cost (ULC)"
              subtitle="Evaluasi tekanan biaya tenaga kerja terhadap output riil"
            >
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Output / Pendapatan Riil Tahunan (IDR)</label>
                  <input
                    type="number"
                    step="1000000000"
                    value={realOutputIdr}
                    onChange={(e) => setRealOutputIdr(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Jumlah Tenaga Kerja Aktif (Orang)</label>
                  <input
                    type="number"
                    min="1"
                    value={employees}
                    onChange={(e) => setEmployees(Math.max(1, Number(e.target.value)))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Total Beban Gaji & Tunjangan Tahunan (IDR)</label>
                  <input
                    type="number"
                    step="500000000"
                    value={payrollIdr}
                    onChange={(e) => setPayrollIdr(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
                <div className="rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Produktivitas / Pekerja:</span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{formatIdr(prodPerWorker, true)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Unit Labor Cost (ULC Ratio):</span>
                    <span className="font-mono font-semibold">{(ulcRatio * 100).toFixed(2)}% dari Output</span>
                  </div>
                </div>
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
