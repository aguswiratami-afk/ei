import { db } from '../db.ts';
import { roundFinancial } from '../engines.ts';

export interface EconomicQualityReport {
  indicatorCode: string;
  countryIso3: string;
  regionCode: string;
  totalPoints: number;
  missingCount: number;
  outlierCount: number;
  duplicateCount: number;
  frequencyGaps: number;
  completenessPct: number;
  qualityScore: number;
  issues: string[];
}

export function evaluateEconomicSeriesQuality(
  indicatorCode: string,
  countryIso3: string,
  regionCode: string
): EconomicQualityReport {
  const rows = db.prepare(`
    SELECT id, period_code, period_date, value, data_classification
    FROM economic_observations
    WHERE indicator_code = ? AND country_iso3 = ? AND region_code = ?
    ORDER BY period_date ASC
  `).all(indicatorCode, countryIso3, regionCode) as Array<{
    id: string;
    period_code: string;
    period_date: string;
    value: number;
    data_classification: string;
  }>;

  const totalPoints = rows.length;
  const issues: string[] = [];
  if (totalPoints === 0) {
    return {
      indicatorCode,
      countryIso3,
      regionCode,
      totalPoints: 0,
      missingCount: 0,
      outlierCount: 0,
      duplicateCount: 0,
      frequencyGaps: 0,
      completenessPct: 0,
      qualityScore: 0,
      issues: ['Belum ada observasi yang disinkronkan atau diinput untuk seri indikator ini.'],
    };
  }

  let missingCount = 0;
  const seenPeriods = new Set<string>();
  let duplicateCount = 0;
  const numericVals: number[] = [];

  for (const r of rows) {
    if (!Number.isFinite(r.value)) missingCount++;
    else numericVals.push(r.value);
    const pk = `${r.period_code}:${r.data_classification}`;
    if (seenPeriods.has(pk)) duplicateCount++;
    seenPeriods.add(pk);
  }

  // Outlier detection via modified Z-score / standard deviation > 3.2
  let outlierCount = 0;
  if (numericVals.length >= 5) {
    const mean = numericVals.reduce((s, v) => s + v, 0) / numericVals.length;
    const variance = numericVals.reduce((s, v) => s + (v - mean) ** 2, 0) / (numericVals.length - 1);
    const std = Math.sqrt(Math.max(0, variance));
    if (std > 1e-9) {
      for (const r of rows) {
        if (Math.abs((r.value - mean) / std) > 3.2) {
          outlierCount++;
          issues.push(`Outlier statistik terdeteksi pada ${r.period_code} (nilai=${r.value}).`);
        }
      }
    }
  }

  // Frequency continuity check for yearly or monthly series
  let frequencyGaps = 0;
  for (let i = 1; i < rows.length; i++) {
    const prevYear = Number(rows[i - 1].period_date.slice(0, 4));
    const currYear = Number(rows[i].period_date.slice(0, 4));
    if (Number.isFinite(prevYear) && Number.isFinite(currYear) && currYear - prevYear > 1) {
      frequencyGaps += currYear - prevYear - 1;
      issues.push(`Celah tahun observasi antara ${prevYear} dan ${currYear}.`);
    }
  }

  const completenessPct = roundFinancial(((totalPoints - missingCount) / Math.max(1, totalPoints + frequencyGaps)) * 100, 1);
  const penalty = missingCount * 10 + duplicateCount * 15 + outlierCount * 4 + frequencyGaps * 5;
  const qualityScore = roundFinancial(Math.max(10, Math.min(100, completenessPct - penalty * 0.5)), 1);

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO economic_data_quality (id, indicator_code, country_iso3, region_code, checked_at, total_points, missing_count, outlier_count, duplicate_count, frequency_gaps, completeness_pct, quality_score, issues_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `EDQ-${indicatorCode}-${countryIso3}-${Date.now()}`,
    indicatorCode,
    countryIso3,
    regionCode,
    now,
    totalPoints,
    missingCount,
    outlierCount,
    duplicateCount,
    frequencyGaps,
    completenessPct,
    qualityScore,
    JSON.stringify(issues.slice(0, 10))
  );

  // Alert check on extreme CPI or FX changes
  if (rows.length >= 2) {
    const latest = rows[rows.length - 1];
    const prev = rows[rows.length - 2];
    if (indicatorCode === 'CPI_INFLATION_YOY' && latest.value > 5.0) {
      db.prepare(`
        INSERT OR IGNORE INTO economic_alerts (id, indicator_code, country_iso3, region_code, severity, alert_type, title, metric_value, threshold_value, message, status, triggered_at)
        VALUES (?, ?, ?, ?, 'HIGH', 'INFLATION_THRESHOLD', ?, ?, 5.0, ?, 'OPEN', ?)
      `).run(
        `EAL-${indicatorCode}-${countryIso3}-${latest.period_code}`,
        indicatorCode,
        countryIso3,
        regionCode,
        `Inflasi ${countryIso3} (${latest.period_code}) melebihi 5.0%`,
        latest.value,
        `Inflasi tercatat ${latest.value}% vs batas atas sasaran 5.0%, berpotensi menekan biaya input & suku bunga.`,
        now
      );
    } else if (indicatorCode === 'FX_USD_IDR' && prev.value > 0 && ((latest.value - prev.value) / prev.value) * 100 > 3.0) {
      const pctJump = roundFinancial(((latest.value - prev.value) / prev.value) * 100, 2);
      db.prepare(`
        INSERT OR IGNORE INTO economic_alerts (id, indicator_code, country_iso3, region_code, severity, alert_type, title, metric_value, threshold_value, message, status, triggered_at)
        VALUES (?, ?, ?, ?, 'HIGH', 'FX_DEPRECIATION_SPIKE', ?, ?, 3.0, ?, 'OPEN', ?)
      `).run(
        `EAL-${indicatorCode}-${countryIso3}-${latest.period_code}`,
        indicatorCode,
        countryIso3,
        regionCode,
        `Lonjakan Kurs USD/IDR +${pctJump}% pada ${latest.period_code}`,
        pctJump,
        `Kurs bergerak dari Rp ${prev.value.toLocaleString('id-ID')} menjadi Rp ${latest.value.toLocaleString('id-ID')}.`,
        now
      );
    }
  }

  return {
    indicatorCode,
    countryIso3,
    regionCode,
    totalPoints,
    missingCount,
    outlierCount,
    duplicateCount,
    frequencyGaps,
    completenessPct,
    qualityScore,
    issues,
  };
}
