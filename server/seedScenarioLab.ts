import { db } from './db.ts';

export interface ScenarioVariableSpec {
  code: string;
  name: string;
  category: 'Macro' | 'Monetary & Credit' | 'External & Commodity' | 'Enterprise Financials';
  unit: string;
  frequency: 'DAILY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  defaultBaseline: number;
  stdDev: number;
  indicatorCode?: string;
}

/** All 17 Scenario Variables required in Section F */
export const SCENARIO_VARIABLE_CATALOG: ScenarioVariableSpec[] = [
  { code: 'GDP_GROWTH', name: 'GDP Growth', category: 'Macro', unit: '%', frequency: 'QUARTERLY', defaultBaseline: 5.1, stdDev: 0.9, indicatorCode: 'GDP_GROWTH_YOY' },
  { code: 'INFLATION', name: 'Inflation (CPI)', category: 'Macro', unit: '%', frequency: 'MONTHLY', defaultBaseline: 2.8, stdDev: 1.1, indicatorCode: 'CPI_INFLATION_YOY' },
  { code: 'INTEREST_RATE', name: 'Interest Rate (BI Rate)', category: 'Monetary & Credit', unit: '%', frequency: 'MONTHLY', defaultBaseline: 6.0, stdDev: 0.75, indicatorCode: 'POLICY_RATE' },
  { code: 'EXCHANGE_RATE', name: 'Exchange Rate (USD/IDR)', category: 'External & Commodity', unit: 'IDR/USD', frequency: 'DAILY', defaultBaseline: 15850, stdDev: 680, indicatorCode: 'FX_USD_IDR' },
  { code: 'COMMODITY_PRICES', name: 'Commodity Prices (Composite Index)', category: 'External & Commodity', unit: 'Index (100=Base)', frequency: 'MONTHLY', defaultBaseline: 100, stdDev: 14.0, indicatorCode: 'COMM_BRENT_OIL' },
  { code: 'WAGE_GROWTH', name: 'Wage Growth (UMP/UMP Adj)', category: 'Macro', unit: '%', frequency: 'YEARLY', defaultBaseline: 5.2, stdDev: 1.4, indicatorCode: 'WAGE_GROWTH_YOY' },
  { code: 'UNEMPLOYMENT', name: 'Unemployment Rate', category: 'Macro', unit: '%', frequency: 'YEARLY', defaultBaseline: 4.82, stdDev: 0.65, indicatorCode: 'UNEMPLOYMENT_RATE' },
  { code: 'CONSUMER_DEMAND', name: 'Consumer Demand Index (IKK)', category: 'Macro', unit: 'Index', frequency: 'MONTHLY', defaultBaseline: 120.0, stdDev: 7.5, indicatorCode: 'PURCHASING_POWER_INDEX' },
  { code: 'IMPORT_COST', name: 'Import Cost Index', category: 'External & Commodity', unit: 'Index (100=Base)', frequency: 'MONTHLY', defaultBaseline: 100, stdDev: 6.5, indicatorCode: 'IMPORT_GROWTH_YOY' },
  { code: 'EXPORT_DEMAND', name: 'Export Demand Growth', category: 'External & Commodity', unit: '%', frequency: 'MONTHLY', defaultBaseline: 7.5, stdDev: 4.2, indicatorCode: 'EXPORT_GROWTH_YOY' },
  { code: 'FREIGHT_RATES', name: 'Freight Rates (Container/Sea)', category: 'External & Commodity', unit: 'Index', frequency: 'MONTHLY', defaultBaseline: 2480, stdDev: 420, indicatorCode: 'FREIGHT_RATE_INDEX' },
  { code: 'CREDIT_GROWTH', name: 'Credit Growth (Banking YoY)', category: 'Monetary & Credit', unit: '%', frequency: 'MONTHLY', defaultBaseline: 10.5, stdDev: 2.6, indicatorCode: 'CREDIT_GROWTH_YOY' },
  { code: 'REVENUE_GROWTH', name: 'Enterprise Revenue Growth', category: 'Enterprise Financials', unit: '%', frequency: 'QUARTERLY', defaultBaseline: 8.5, stdDev: 4.5 },
  { code: 'COGS_GROWTH', name: 'Enterprise COGS Growth', category: 'Enterprise Financials', unit: '%', frequency: 'QUARTERLY', defaultBaseline: 6.8, stdDev: 4.8 },
  { code: 'OPEX_GROWTH', name: 'Enterprise OPEX Growth', category: 'Enterprise Financials', unit: '%', frequency: 'QUARTERLY', defaultBaseline: 5.0, stdDev: 2.8 },
  { code: 'WORKING_CAPITAL', name: 'Working Capital Ratio (% Rev)', category: 'Enterprise Financials', unit: '%', frequency: 'QUARTERLY', defaultBaseline: 15.5, stdDev: 2.5 },
  { code: 'DEBT_COST', name: 'Effective Debt Cost', category: 'Monetary & Credit', unit: '%', frequency: 'MONTHLY', defaultBaseline: 8.75, stdDev: 0.9 },
];

export function seedScenarioLabMetadata() {
  const now = new Date().toISOString();

  // Pull live values from shared economic_observations where available (read-only lookup, never modifies actuals)
  const liveObs = new Map<string, number>();
  try {
    const rows = db.prepare(`
      SELECT o.indicator_code, o.value
      FROM economic_observations o
      INNER JOIN (
        SELECT indicator_code, MAX(period_date) as mx
        FROM economic_observations
        WHERE data_classification IN ('ACTUAL','USER_INPUT') AND country_iso3 = 'IDN'
        GROUP BY indicator_code
      ) m ON m.indicator_code = o.indicator_code AND m.mx = o.period_date
    `).all() as Array<{ indicator_code: string; value: number }>;
    rows.forEach((r) => liveObs.set(r.indicator_code, r.value));
  } catch {
    // Fallback to catalog baseline defaults
  }

  const getBase = (spec: ScenarioVariableSpec) => {
    if (spec.indicatorCode && liveObs.has(spec.indicatorCode)) {
      return Number(liveObs.get(spec.indicatorCode));
    }
    return spec.defaultBaseline;
  };

  // 1. Seed 8 Scenario Templates
  const insTpl = db.prepare(`
    INSERT OR IGNORE INTO scenario_templates
    (id, code, name, scenario_category, modeling_mode, description, default_horizon_months, default_probability_pct, recovery_profile, default_variables_json, default_assumptions_json, default_shocks_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const templates: Array<{
    id: string; code: string; name: string; cat: string; mode: string; desc: string;
    horizon: number; prob: number; rec: string;
    deltas: Record<string, number>;
    assumptions: Array<{ key: string; label: string; valueText: string; numericValue?: number; unit?: string; rationale: string }>;
  }> = [
    {
      id: 'TPL-BASE', code: 'BASE_CASE', name: 'Base Case Consensus', cat: 'BASE_CASE', mode: 'DYNAMIC',
      desc: 'Skenario dasar mengikuti tren baseline makro ekonomi aktual, inflasi terkendali dalam target BI, dan kurs stabil.',
      horizon: 12, prob: 35, rec: 'GRADUAL_LINEAR',
      deltas: { GDP_GROWTH: 0, INFLATION: 0, INTEREST_RATE: 0, EXCHANGE_RATE: 0, COMMODITY_PRICES: 0, WAGE_GROWTH: 0, UNEMPLOYMENT: 0, CONSUMER_DEMAND: 0, IMPORT_COST: 0, EXPORT_DEMAND: 0, FREIGHT_RATES: 0, CREDIT_GROWTH: 0, REVENUE_GROWTH: 0, COGS_GROWTH: 0, OPEX_GROWTH: 0, WORKING_CAPITAL: 0, DEBT_COST: 0 },
      assumptions: [{ key: 'POLICY_STANCE', label: 'Arah Kebijakan BI Rate', valueText: 'Netral stabil', numericValue: 6.0, unit: '%', rationale: 'Inflasi berada dalam koridor 2.5% +/- 1%.' }],
    },
    {
      id: 'TPL-OPT', code: 'OPTIMISTIC', name: 'Optimistic Expansion', cat: 'OPTIMISTIC', mode: 'MULTI_VARIABLE',
      desc: 'Pertumbuhan PDB meningkat, inflasi menurun, kurs Rupiah menguat, suku bunga dilonggarkan, dan permintaan domestik naik.',
      horizon: 12, prob: 20, rec: 'V_SHAPED',
      deltas: { GDP_GROWTH: 1.1, INFLATION: -0.6, INTEREST_RATE: -0.75, EXCHANGE_RATE: -450, COMMODITY_PRICES: -4, WAGE_GROWTH: 0.4, UNEMPLOYMENT: -0.5, CONSUMER_DEMAND: 8.5, IMPORT_COST: -3.5, EXPORT_DEMAND: 4.5, FREIGHT_RATES: -250, CREDIT_GROWTH: 2.5, REVENUE_GROWTH: 5.5, COGS_GROWTH: -2.0, OPEX_GROWTH: 0.5, WORKING_CAPITAL: -1.2, DEBT_COST: -0.65 },
      assumptions: [{ key: 'DEMAND_ELASTICITY', label: 'Ekspansi Permintaan Konsumen', valueText: '+8.5 index pts', numericValue: 8.5, unit: 'pts', rationale: 'Pelonggaran moneter mendorong konsumsi & kredit investasi.' }],
    },
    {
      id: 'TPL-PESS', code: 'PESSIMISTIC', name: 'Pessimistic Tightening', cat: 'PESSIMISTIC', mode: 'MULTI_VARIABLE',
      desc: 'Inflasi naik, Rupiah tertekan, suku bunga acuan naik, biaya material impor meningkat, dan pertumbuhan permintaan melambat.',
      horizon: 12, prob: 18, rec: 'U_SHAPED',
      deltas: { GDP_GROWTH: -1.0, INFLATION: 1.8, INTEREST_RATE: 1.0, EXCHANGE_RATE: 950, COMMODITY_PRICES: 12, WAGE_GROWTH: 1.5, UNEMPLOYMENT: 0.6, CONSUMER_DEMAND: -6.0, IMPORT_COST: 8.5, EXPORT_DEMAND: -2.5, FREIGHT_RATES: 380, CREDIT_GROWTH: -2.2, REVENUE_GROWTH: -3.2, COGS_GROWTH: 5.4, OPEX_GROWTH: 2.8, WORKING_CAPITAL: 1.8, DEBT_COST: 0.9 },
      assumptions: [{ key: 'COST_PASS_THROUGH', label: 'Rasio Pass-Through Biaya ke Pelanggan', valueText: '45% (terbatas daya beli)', numericValue: 0.45, unit: 'ratio', rationale: 'Kompresi margin terjadi ketika daya beli melemah.' }],
    },
    {
      id: 'TPL-REC', code: 'RECESSION', name: 'Global & Domestic Recession', cat: 'RECESSION', mode: 'DYNAMIC',
      desc: 'Kontraksi PDB, pengangguran naik, pengetatan kredit drastis, penurunan pendapatan, dan tekanan likuiditas modal kerja.',
      horizon: 24, prob: 10, rec: 'L_SHAPED',
      deltas: { GDP_GROWTH: -3.2, INFLATION: -0.8, INTEREST_RATE: 0.5, EXCHANGE_RATE: 1450, COMMODITY_PRICES: -18, WAGE_GROWTH: -2.0, UNEMPLOYMENT: 2.1, CONSUMER_DEMAND: -15.0, IMPORT_COST: 4.5, EXPORT_DEMAND: -9.5, FREIGHT_RATES: -420, CREDIT_GROWTH: -6.5, REVENUE_GROWTH: -11.5, COGS_GROWTH: -2.5, OPEX_GROWTH: 1.2, WORKING_CAPITAL: 3.4, DEBT_COST: 1.25 },
      assumptions: [{ key: 'CREDIT_CRUNCH', label: 'Pengetatan Plafon Kredit Modal Kerja', valueText: '-6.5% YoY', numericValue: -6.5, unit: '%', rationale: 'Perbankan menaikkan standar underwriting saat NPL meningkat.' }],
    },
    {
      id: 'TPL-STAG', code: 'STAGFLATION', name: 'Stagflation & Supply Pressure', cat: 'STAGFLATION', mode: 'CONDITIONAL',
      desc: 'Pertumbuhan stagnan bersamaan dengan inflasi tinggi, erosi daya beli, eskalasi upah/energi, dan kompresi margin tajam.',
      horizon: 18, prob: 8, rec: 'U_SHAPED',
      deltas: { GDP_GROWTH: -1.8, INFLATION: 3.4, INTEREST_RATE: 1.75, EXCHANGE_RATE: 1300, COMMODITY_PRICES: 26, WAGE_GROWTH: 3.2, UNEMPLOYMENT: 1.3, CONSUMER_DEMAND: -10.5, IMPORT_COST: 14.0, EXPORT_DEMAND: -4.0, FREIGHT_RATES: 650, CREDIT_GROWTH: -4.0, REVENUE_GROWTH: -4.5, COGS_GROWTH: 9.2, OPEX_GROWTH: 5.6, WORKING_CAPITAL: 2.9, DEBT_COST: 1.65 },
      assumptions: [{ key: 'TRIGGER_RULE', label: 'Kondisi Pemicu Stagflasi', valueText: 'Jika Inflasi > 5.0% aktifkan eskalasi biaya 1.25x', numericValue: 5.0, unit: '%', rationale: 'Guncangan pasokan memicu spiral biaya input dan upah.' }],
    },
    {
      id: 'TPL-FX', code: 'CURRENCY_CRISIS', name: 'Currency Depreciation & FX Liquidity Shock', cat: 'CURRENCY_CRISIS', mode: 'PATH_BASED',
      desc: 'Depresiasi tajam Rupiah, lonjakan volatilitas valas, syok biaya impor, dan revaluasi utang luar negeri.',
      horizon: 12, prob: 4, rec: 'V_SHAPED',
      deltas: { GDP_GROWTH: -1.2, INFLATION: 2.1, INTEREST_RATE: 2.0, EXCHANGE_RATE: 2400, COMMODITY_PRICES: 8, WAGE_GROWTH: 1.0, UNEMPLOYMENT: 0.7, CONSUMER_DEMAND: -5.5, IMPORT_COST: 18.5, EXPORT_DEMAND: 3.0, FREIGHT_RATES: 310, CREDIT_GROWTH: -3.5, REVENUE_GROWTH: -1.8, COGS_GROWTH: 11.4, OPEX_GROWTH: 3.2, WORKING_CAPITAL: 2.4, DEBT_COST: 1.85 },
      assumptions: [{ key: 'FX_HEDGE_CAP', label: 'Batas Proteksi Lindung Nilai Valas', valueText: '25% eksposur impor ter-hedging', numericValue: 25, unit: '%', rationale: 'Sisa 75% kewajiban impor menanggung penuh kurs spot.' }],
    },
    {
      id: 'TPL-COMM', code: 'COMMODITY_SHOCK', name: 'Global Commodity & Energy Shock', cat: 'COMMODITY_SHOCK', mode: 'MULTI_VARIABLE',
      desc: 'Lonjakan harga minyak mentah, batu bara, CPO, nikel, dan komoditas pangan yang menggeser struktur biaya vs pendapatan produsen.',
      horizon: 12, prob: 3, rec: 'U_SHAPED',
      deltas: { GDP_GROWTH: 0.2, INFLATION: 2.3, INTEREST_RATE: 0.75, EXCHANGE_RATE: -250, COMMODITY_PRICES: 34, WAGE_GROWTH: 1.2, UNEMPLOYMENT: -0.1, CONSUMER_DEMAND: -3.0, IMPORT_COST: 9.0, EXPORT_DEMAND: 6.5, FREIGHT_RATES: 520, CREDIT_GROWTH: -0.5, REVENUE_GROWTH: 4.8, COGS_GROWTH: 8.5, OPEX_GROWTH: 2.4, WORKING_CAPITAL: 1.5, DEBT_COST: 0.65 },
      assumptions: [{ key: 'COMMODITY_BETA', label: 'Sensitivitas Harga Komoditas', valueText: '+34% harga energi & logam', numericValue: 34, unit: '%', rationale: 'Menguntungkan produsen tambang/sawit namun menekan logistik & manufaktur.' }],
    },
    {
      id: 'TPL-CUST', code: 'CUSTOM', name: 'Custom Multi-Shock Sandbox', cat: 'CUSTOM', mode: 'PROBABILISTIC',
      desc: 'Template bebas bagi analis untuk mengonfigurasi kombinasi variabel, arah shock, probabilitas, dan pola pemulihan sendiri.',
      horizon: 12, prob: 2, rec: 'GRADUAL_LINEAR',
      deltas: { GDP_GROWTH: -0.5, INFLATION: 1.0, INTEREST_RATE: 0.5, EXCHANGE_RATE: 500, COMMODITY_PRICES: 6, WAGE_GROWTH: 0.8, UNEMPLOYMENT: 0.2, CONSUMER_DEMAND: -2.0, IMPORT_COST: 3.5, EXPORT_DEMAND: 0.5, FREIGHT_RATES: 120, CREDIT_GROWTH: -1.0, REVENUE_GROWTH: 0, COGS_GROWTH: 2.5, OPEX_GROWTH: 1.2, WORKING_CAPITAL: 0.8, DEBT_COST: 0.45 },
      assumptions: [{ key: 'CUSTOM_SANDBOX', label: 'Konfigurasi Bebas Analis', valueText: 'Dapat diubah per variabel & periode', numericValue: 1, unit: 'flag', rationale: 'Sandbox eksplorasi asumsi sensitivitas.' }],
    },
  ];

  for (const t of templates) {
    const varsArr = SCENARIO_VARIABLE_CATALOG.map((spec) => {
      const base = getBase(spec);
      const delta = t.deltas[spec.code] ?? 0;
      const scenVal = Number((base + delta).toFixed(2));
      const pct = base !== 0 ? Number(((delta / Math.abs(base)) * 100).toFixed(2)) : 0;
      return {
        variableCode: spec.code,
        variableName: spec.name,
        category: spec.category,
        baselineValue: base,
        scenarioValue: scenVal,
        absoluteChange: delta,
        percentageChange: pct,
        unit: spec.unit,
        frequency: spec.frequency,
        effectivePeriod: 'T+1M',
        recoveryProfile: t.rec,
        stdDev: spec.stdDev,
      };
    });

    const shocksArr = varsArr
      .filter((v) => Math.abs(v.absoluteChange) > 0)
      .slice(0, 8)
      .map((v) => ({
        variableCode: v.variableCode,
        shockMagnitude: v.absoluteChange,
        shockDirection: v.absoluteChange > 0 ? 'UP' : 'DOWN',
        startingPeriod: 'T+1M',
        durationMonths: Math.min(t.horizon, 6),
        recoveryPattern: t.rec,
      }));

    insTpl.run(
      t.id,
      t.code,
      t.name,
      t.cat,
      t.mode,
      t.desc,
      t.horizon,
      t.prob,
      t.rec,
      JSON.stringify(varsArr),
      JSON.stringify(t.assumptions),
      JSON.stringify(shocksArr),
      now
    );
  }

  // 2. Seed Initial Scenarios from Templates if scenarios table is empty
  const existingScenCount = (db.prepare(`SELECT COUNT(*) as cnt FROM scenarios`).get() as { cnt: number }).cnt;
  if (existingScenCount === 0) {
    const insScen = db.prepare(`
      INSERT INTO scenarios
      (id, scenario_code, name, description, scenario_category, modeling_mode, parent_scenario_id, country_iso3, industry_code, entity_id, baseline_period, forecast_horizon_months, start_date, end_date, probability_assumption_pct, recovery_profile, conditional_rule_json, model_version, current_version_no, status, is_template_derived, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, 'IDN', 'MANUFACTURING', 'ALL', '2026-Q4', ?, '2026-12-01', '2027-12-01', ?, ?, ?, 'SLAB-V1.0', 1, ?, 1, 'SYSTEM', ?, ?)
    `);
    const insVar = db.prepare(`
      INSERT INTO scenario_variables
      (id, scenario_id, variable_code, variable_name, category, baseline_value, scenario_value, absolute_change, percentage_change, unit, frequency, effective_period, recovery_profile, distribution_type, std_dev, min_val, max_val)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NORMAL', ?, ?, ?)
    `);
    const insAssump = db.prepare(`
      INSERT INTO scenario_assumptions (id, scenario_id, assumption_key, assumption_label, value_text, numeric_value, unit, rationale)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insShock = db.prepare(`
      INSERT INTO scenario_shocks (id, scenario_id, variable_code, shock_magnitude, shock_direction, starting_period, duration_months, recovery_pattern, correlation_group)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MACRO_CORE')
    `);
    const insVer = db.prepare(`
      INSERT INTO scenario_versions (id, scenario_id, version_no, version_tag, change_note, snapshot_json, created_by, created_at)
      VALUES (?, ?, 1, 'v1.0', 'Inisialisasi skenario baseline dari template resmi', ?, 'SYSTEM', ?)
    `);
    const insProb = db.prepare(`
      INSERT INTO scenario_probabilities (id, scenario_id, probability_pct, confidence_level, rationale, updated_by, updated_at)
      VALUES (?, ?, ?, 'HIGH', 'Bobot probabilitas konsensus komite risiko makro EIOS', 'SYSTEM', ?)
    `);
    const insApp = db.prepare(`
      INSERT INTO scenario_approvals (id, scenario_id, version_no, requested_by, approver_role, decision, comments, decided_at)
      VALUES (?, ?, 1, 'CHIEF_ECONOMIST', 'CFO', ?, ?, ?)
    `);

    for (const t of templates.slice(0, 7)) {
      const scenId = `SCN-LAB-${t.code.slice(0, 6)}`;
      const scenCode = `SLAB-2026-${t.code.slice(0, 4)}`;
      const status = t.code === 'BASE_CASE' ? 'APPROVED' : t.code === 'STAGFLATION' ? 'IN_REVIEW' : 'DRAFT';
      const condRule = t.code === 'STAGFLATION'
        ? JSON.stringify({ enabled: true, variableCode: 'INFLATION', operator: '>', threshold: 5.0, actionLabel: 'Aktifkan Pengali Tekanan Biaya 1.25x' })
        : JSON.stringify({ enabled: false });

      insScen.run(scenId, scenCode, t.name, t.desc, t.cat, t.mode, t.horizon, t.prob, t.rec, condRule, status, now, now);

      const tplRow = db.prepare(`SELECT * FROM scenario_templates WHERE id = ?`).get(t.id) as any;
      const varsArr = JSON.parse(tplRow.default_variables_json);
      const assumpArr = JSON.parse(tplRow.default_assumptions_json);
      const shocksArr = JSON.parse(tplRow.default_shocks_json);

      varsArr.forEach((v: any, idx: number) => {
        insVar.run(
          `SVAR-${scenId}-${idx}`,
          scenId,
          v.variableCode,
          v.variableName,
          v.category,
          v.baselineValue,
          v.scenarioValue,
          v.absoluteChange,
          v.percentageChange,
          v.unit,
          v.frequency,
          v.effectivePeriod,
          v.recoveryProfile,
          v.stdDev,
          Number((v.scenarioValue - v.stdDev * 1.5).toFixed(2)),
          Number((v.scenarioValue + v.stdDev * 1.5).toFixed(2))
        );
      });

      assumpArr.forEach((a: any, idx: number) => {
        insAssump.run(`SASS-${scenId}-${idx}`, scenId, a.key, a.label, a.valueText, a.numericValue ?? null, a.unit || '', a.rationale || '');
      });

      shocksArr.forEach((s: any, idx: number) => {
        insShock.run(`SSHK-${scenId}-${idx}`, scenId, s.variableCode, s.shockMagnitude, s.shockDirection, s.startingPeriod, s.durationMonths, s.recoveryPattern);
      });

      insVer.run(`SVER-${scenId}-V1`, scenId, JSON.stringify({ name: t.name, horizon: t.horizon, variables: varsArr }), now);
      insProb.run(`SPRB-${scenId}`, scenId, t.prob, now);
      if (status === 'APPROVED') {
        insApp.run(`SAPP-${scenId}`, scenId, 'APPROVED', 'Disetujui sebagai skenario acuan resmi perusahaan 2026-Q4.', now);
      }
    }
  }
}
