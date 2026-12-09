import { db } from '../db.ts';
import { calculateFinancialRatios, roundFinancial, roundIdr } from '../engines.ts';

export interface MacroScenarioShockInput {
  scenarioId?: string;
  scenarioName?: string;
  entityId: string;
  horizonMonths?: number;
  gdpGrowthDeltaPct: number;
  cpiDeltaPct: number;
  biRateDeltaBps: number;
  usdIdrDeltaPct: number;
  oilDeltaPct: number;
  wageDeltaPct: number;
  importContentSharePct?: number;
  fxRevenueSharePct?: number;
  monteCarloIterations?: number;
}

export interface EnterpriseFinancialBaseline {
  revenue: number;
  cogs: number;
  operatingExpenses: number;
  taxExpense: number;
  grossProfit: number;
  ebit: number;
  netProfit: number;
  grossMarginPct: number;
  netMarginPct: number;
  workingCapital: number;
  currentRatio: number;
  totalCashIdr: number;
  usdCashIdrEquivalent: number;
  floatingDebtIdr: number;
  totalDebtIdr: number;
  annualDebtInterestIdr: number;
  annualLeaseInterestIdr: number;
  budgetApprovedIdr: number;
  budgetConsumedIdr: number;
  isCleanWorkspace: boolean;
}

export function loadEnterpriseFinancialBaseline(entityId: string): EnterpriseFinancialBaseline {
  const entWhere = entityId !== 'ALL' ? `AND je.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const balRows = db.prepare(`
    SELECT
      c.account_code,
      c.account_type,
      c.normal_balance,
      c.is_current,
      COALESCE(SUM(jl.debit), 0) AS d,
      COALESCE(SUM(jl.credit), 0) AS cr
    FROM coa_accounts c
    LEFT JOIN journal_lines jl ON jl.account_id = c.id
    LEFT JOIN journal_entries je ON je.id = jl.journal_id AND je.status = 'POSTED' ${entWhere}
    GROUP BY c.id
  `).all(...params) as any[];

  let revenue = 0;
  let cogs = 0;
  let opex = 0;
  let taxExpense = 0;
  let currentAssets = 0;
  let currentLiabilities = 0;
  let arBalance = 0;
  let apBalance = 0;

  for (const r of balRows) {
    const net = r.normal_balance === 'DEBIT' ? r.d - r.cr : r.cr - r.d;
    if (r.account_type === 'REVENUE') revenue += net;
    else if (r.account_type === 'COGS') cogs += net;
    else if (r.account_type === 'EXPENSE' && r.account_code === '7100') taxExpense += net;
    else if (r.account_type === 'EXPENSE') opex += net;
    else if (r.account_type === 'ASSET' && r.is_current === 1) currentAssets += net;
    else if (r.account_type === 'LIABILITY' && r.is_current === 1) currentLiabilities += net;
    if (r.account_code === '1120') arBalance += net;
    if (r.account_code === '2110') apBalance += net;
  }

  const ratios = calculateFinancialRatios({
    currentAssets,
    currentLiabilities,
    revenue,
    cogs,
    operatingExpenses: opex,
    otherExpense: taxExpense,
    avgAR: arBalance,
    avgAP: apBalance,
    days: 365,
  });

  const fxUsd = (db.prepare(`SELECT rate FROM exchange_rates WHERE from_currency = 'USD'`).get() as any)?.rate ?? 15850;
  const eSql = entityId !== 'ALL' ? `WHERE entity_id = ?` : ``;
  const banks = db.prepare(`SELECT currency, balance, restricted_balance FROM bank_accounts ${eSql}`).all(...params) as any[];
  let totalCashIdr = 0;
  let usdCashIdrEquivalent = 0;
  for (const b of banks) {
    const avail = Math.max(0, b.balance - b.restricted_balance);
    if (b.currency === 'USD') {
      const idr = avail * fxUsd;
      usdCashIdrEquivalent += idr;
      totalCashIdr += idr;
    } else {
      totalCashIdr += avail;
    }
  }

  const debts = db.prepare(`SELECT principal_idr, interest_rate_pct FROM debt_facilities ${eSql}`).all(...params) as any[];
  let floatingDebtIdr = 0;
  let totalDebtIdr = 0;
  let annualDebtInterestIdr = 0;
  for (const d of debts) {
    totalDebtIdr += d.principal_idr;
    floatingDebtIdr += d.principal_idr * 0.6;
    annualDebtInterestIdr += d.principal_idr * (d.interest_rate_pct / 100);
  }

  const leases = db.prepare(`SELECT initial_lease_liability, annual_ibr_pct FROM lease_contracts ${eSql}`).all(...params) as any[];
  const annualLeaseInterestIdr = leases.reduce((s, l) => s + l.initial_lease_liability * (l.annual_ibr_pct / 100), 0);

  const budgets = db.prepare(`SELECT approved_amount, committed_amount, obligation_amount, actual_amount FROM budgets ${eSql}`).all(...params) as any[];
  const budgetApprovedIdr = budgets.reduce((s, b) => s + b.approved_amount, 0);
  const budgetConsumedIdr = budgets.reduce((s, b) => s + b.committed_amount + b.obligation_amount + b.actual_amount, 0);

  const isCleanWorkspace = revenue === 0 && cogs === 0 && opex === 0 && totalDebtIdr === 0 && totalCashIdr === 0;

  return {
    revenue: roundIdr(revenue),
    cogs: roundIdr(cogs),
    operatingExpenses: roundIdr(opex),
    taxExpense: roundIdr(taxExpense),
    grossProfit: ratios.grossProfit,
    ebit: ratios.operatingProfit,
    netProfit: ratios.netProfit,
    grossMarginPct: ratios.grossMarginPct,
    netMarginPct: ratios.netMarginPct,
    workingCapital: ratios.workingCapital,
    currentRatio: ratios.currentRatio,
    totalCashIdr: roundIdr(totalCashIdr),
    usdCashIdrEquivalent: roundIdr(usdCashIdrEquivalent),
    floatingDebtIdr: roundIdr(floatingDebtIdr),
    totalDebtIdr: roundIdr(totalDebtIdr),
    annualDebtInterestIdr: roundIdr(annualDebtInterestIdr),
    annualLeaseInterestIdr: roundIdr(annualLeaseInterestIdr),
    budgetApprovedIdr: roundIdr(budgetApprovedIdr),
    budgetConsumedIdr: roundIdr(budgetConsumedIdr),
    isCleanWorkspace,
  };
}

// Deterministic seeded PRNG for reproducible Monte Carlo runs
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalSample(rand: () => number, mean = 0, std = 1): number {
  const u1 = Math.max(1e-10, rand());
  const u2 = rand();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + std * z;
}

export function runMacroToEnterpriseTransmission(input: MacroScenarioShockInput) {
  const baseline = loadEnterpriseFinancialBaseline(input.entityId);
  const horizonFactor = Math.max(1, Number(input.horizonMonths || 12)) / 12;

  const importShare = Math.min(0.95, Math.max(0.05, Number(input.importContentSharePct ?? 35) / 100));
  const fxRevShare = Math.min(0.95, Math.max(0.0, Number(input.fxRevenueSharePct ?? 12) / 100));

  // If workspace is clean (no GL posted yet), compute against an explicit normalized Rp 10B reference envelope marked clearly
  const evalBase = baseline.isCleanWorkspace
    ? {
        revenue: 10_000_000_000,
        cogs: 6_200_000_000,
        operatingExpenses: 2_100_000_000,
        taxExpense: 374_000_000,
        grossProfit: 3_800_000_000,
        ebit: 1_700_000_000,
        netProfit: 1_326_000_000,
        grossMarginPct: 38.0,
        netMarginPct: 13.26,
        workingCapital: 1_850_000_000,
        currentRatio: 1.85,
        totalCashIdr: 1_500_000_000,
        usdCashIdrEquivalent: 250_000_000,
        floatingDebtIdr: 2_000_000_000,
        totalDebtIdr: 3_000_000_000,
        annualDebtInterestIdr: 255_000_000,
        annualLeaseInterestIdr: 45_000_000,
        budgetApprovedIdr: 8_300_000_000,
        budgetConsumedIdr: 7_900_000_000,
        isCleanWorkspace: true,
      }
    : baseline;

  const computeImpact = (shocks: {
    gdpDelta: number;
    cpiDelta: number;
    rateBps: number;
    fxPct: number;
    oilPct: number;
    wagePct: number;
  }) => {
    // 1. Revenue transmission: GDP elasticity (~1.15x) + FX export translation benefit + mild inflation pricing power
    const revDeltaPct = shocks.gdpDelta * 1.15 + shocks.fxPct * fxRevShare + shocks.cpiDelta * 0.25;
    const simRevenue = evalBase.revenue * (1 + revDeltaPct / 100);

    // 2. COGS transmission: volume alignment + imported material FX pass-through + oil logistics + CPI input cost
    const volScale = 1 + (shocks.gdpDelta * 1.15) / 100 * 0.72;
    const fxCogsImpact = evalBase.cogs * importShare * (shocks.fxPct / 100);
    const oilCogsImpact = evalBase.cogs * 0.14 * (shocks.oilPct / 100);
    const cpiCogsImpact = evalBase.cogs * 0.32 * (shocks.cpiDelta / 100);
    const simCogs = evalBase.cogs * volScale + fxCogsImpact + oilCogsImpact + cpiCogsImpact;

    // 3. OPEX transmission: labor wage delta + general CPI inflation
    const simOpex = evalBase.operatingExpenses * (1 + (shocks.wagePct * 0.48 + shocks.cpiDelta * 0.35) / 100);

    // 4. Treasury & Debt Interest transmission (floating debt + lease IBR repricing proxy)
    const rateFraction = shocks.rateBps / 10000;
    const extraInterestCost = (evalBase.floatingDebtIdr * rateFraction + evalBase.totalDebtIdr * 0.2 * rateFraction) * horizonFactor;
    const fxCashTranslationGain = evalBase.usdCashIdrEquivalent * (shocks.fxPct / 100);

    const simGrossProfit = simRevenue - simCogs;
    const simEbit = simGrossProfit - simOpex;
    const simEbt = simEbit - extraInterestCost + fxCashTranslationGain;
    const baseEbt = evalBase.ebit;
    const ebtDelta = simEbt - baseEbt;
    const simTax = Math.max(0, evalBase.taxExpense + Math.max(0, ebtDelta) * 0.22 - Math.max(0, -ebtDelta) * 0.22);
    const simNetProfit = simEbt - simTax;

    const netCashImpact = simNetProfit - evalBase.netProfit;
    const simCash = Math.max(0, evalBase.totalCashIdr + netCashImpact);

    return {
      simRevenue: roundIdr(simRevenue),
      simCogs: roundIdr(simCogs),
      simOpex: roundIdr(simOpex),
      simGrossProfit: roundIdr(simGrossProfit),
      simEbit: roundIdr(simEbit),
      extraInterestCost: roundIdr(extraInterestCost),
      fxCashTranslationGain: roundIdr(fxCashTranslationGain),
      simTax: roundIdr(simTax),
      simNetProfit: roundIdr(simNetProfit),
      netProfitDeltaIdr: roundIdr(simNetProfit - evalBase.netProfit),
      simNetMarginPct: simRevenue > 0 ? roundFinancial((simNetProfit / simRevenue) * 100, 2) : 0,
      simGrossMarginPct: simRevenue > 0 ? roundFinancial((simGrossProfit / simRevenue) * 100, 2) : 0,
      simCashIdr: roundIdr(simCash),
      netCashDeltaIdr: roundIdr(netCashImpact),
      budgetOverrunPressureIdr: roundIdr((simCogs - evalBase.cogs) + (simOpex - evalBase.operatingExpenses)),
    };
  };

  const primary = computeImpact({
    gdpDelta: input.gdpGrowthDeltaPct,
    cpiDelta: input.cpiDeltaPct,
    rateBps: input.biRateDeltaBps,
    fxPct: input.usdIdrDeltaPct,
    oilPct: input.oilDeltaPct,
    wagePct: input.wageDeltaPct,
  });

  // Tornado Sensitivity Analysis (1-factor-at-a-time +/- standard shock)
  const tornadoFactors = [
    {
      factor: 'Nilai Tukar USD/IDR (±5%)',
      low: computeImpact({ gdpDelta: 0, cpiDelta: 0, rateBps: 0, fxPct: -5, oilPct: 0, wagePct: 0 }).netProfitDeltaIdr,
      high: computeImpact({ gdpDelta: 0, cpiDelta: 0, rateBps: 0, fxPct: 5, oilPct: 0, wagePct: 0 }).netProfitDeltaIdr,
    },
    {
      factor: 'Pertumbuhan PDB / Demand (±1.5%)',
      low: computeImpact({ gdpDelta: -1.5, cpiDelta: 0, rateBps: 0, fxPct: 0, oilPct: 0, wagePct: 0 }).netProfitDeltaIdr,
      high: computeImpact({ gdpDelta: 1.5, cpiDelta: 0, rateBps: 0, fxPct: 0, oilPct: 0, wagePct: 0 }).netProfitDeltaIdr,
    },
    {
      factor: 'Inflasi IHK / Input (±2.0%)',
      low: computeImpact({ gdpDelta: 0, cpiDelta: -2, rateBps: 0, fxPct: 0, oilPct: 0, wagePct: 0 }).netProfitDeltaIdr,
      high: computeImpact({ gdpDelta: 0, cpiDelta: 2, rateBps: 0, fxPct: 0, oilPct: 0, wagePct: 0 }).netProfitDeltaIdr,
    },
    {
      factor: 'Harga Energi / BBM (±20%)',
      low: computeImpact({ gdpDelta: 0, cpiDelta: 0, rateBps: 0, fxPct: 0, oilPct: -20, wagePct: 0 }).netProfitDeltaIdr,
      high: computeImpact({ gdpDelta: 0, cpiDelta: 0, rateBps: 0, fxPct: 0, oilPct: 20, wagePct: 0 }).netProfitDeltaIdr,
    },
    {
      factor: 'Kenaikan Upah / UMP (±5%)',
      low: computeImpact({ gdpDelta: 0, cpiDelta: 0, rateBps: 0, fxPct: 0, oilPct: 0, wagePct: -5 }).netProfitDeltaIdr,
      high: computeImpact({ gdpDelta: 0, cpiDelta: 0, rateBps: 0, fxPct: 0, oilPct: 0, wagePct: 5 }).netProfitDeltaIdr,
    },
    {
      factor: 'BI Rate / Suku Bunga (±150 bps)',
      low: computeImpact({ gdpDelta: 0, cpiDelta: 0, rateBps: -150, fxPct: 0, oilPct: 0, wagePct: 0 }).netProfitDeltaIdr,
      high: computeImpact({ gdpDelta: 0, cpiDelta: 0, rateBps: 150, fxPct: 0, oilPct: 0, wagePct: 0 }).netProfitDeltaIdr,
    },
  ]
    .map((t) => ({ ...t, spread: Math.abs(t.high - t.low) }))
    .sort((a, b) => b.spread - a.spread);

  // 2D Sensitivity Matrix: USD/IDR Shock (%) vs BI Rate Shock (bps)
  const fxGrid = [-5, 0, 5, 10, 15];
  const rateGrid = [-50, 0, 50, 100, 150];
  const sensitivityMatrix = fxGrid.map((fxVal) => ({
    fxDeltaPct: fxVal,
    cells: rateGrid.map((rateVal) => {
      const res = computeImpact({
        gdpDelta: input.gdpGrowthDeltaPct,
        cpiDelta: input.cpiDeltaPct,
        rateBps: rateVal,
        fxPct: fxVal,
        oilPct: input.oilDeltaPct,
        wagePct: input.wageDeltaPct,
      });
      return {
        rateDeltaBps: rateVal,
        netProfitDeltaIdr: res.netProfitDeltaIdr,
        simNetProfit: res.simNetProfit,
        simNetMarginPct: res.simNetMarginPct,
      };
    }),
  }));

  // Monte Carlo Simulation around scenario mean shocks
  const iterations = Math.min(2000, Math.max(200, Number(input.monteCarloIterations || 500)));
  const rand = mulberry32(20261208);
  const mcProfits: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const res = computeImpact({
      gdpDelta: input.gdpGrowthDeltaPct + normalSample(rand, 0, 0.7),
      cpiDelta: input.cpiDeltaPct + normalSample(rand, 0, 0.65),
      rateBps: input.biRateDeltaBps + normalSample(rand, 0, 45),
      fxPct: input.usdIdrDeltaPct + normalSample(rand, 0, 3.2),
      oilPct: input.oilDeltaPct + normalSample(rand, 0, 9.0),
      wagePct: input.wageDeltaPct + normalSample(rand, 0, 1.2),
    });
    mcProfits.push(res.simNetProfit);
  }
  mcProfits.sort((a, b) => a - b);
  const pct = (q: number) => mcProfits[Math.min(iterations - 1, Math.max(0, Math.floor(iterations * q)))];

  // Build 8 histogram bins
  const minMc = mcProfits[0];
  const maxMc = mcProfits[mcProfits.length - 1];
  const span = Math.max(1, maxMc - minMc);
  const bins = Array.from({ length: 8 }, (_, bIdx) => {
    const lo = minMc + (span * bIdx) / 8;
    const hi = minMc + (span * (bIdx + 1)) / 8;
    const count = mcProfits.filter((v) => v >= lo && (bIdx === 7 ? v <= hi : v < hi)).length;
    return {
      label: `${Math.round(((lo + hi) / 2) / 1e6)} Jt`,
      midpointIdr: Math.round((lo + hi) / 2),
      count,
      probabilityPct: roundFinancial((count / iterations) * 100, 1),
    };
  });

  const domainImpacts = [
    { domain: '01 Financial Accounting (P&L)', metric: 'Proyeksi Laba Bersih', deltaIdr: primary.netProfitDeltaIdr, note: `Margin bersih bergeser dari ${evalBase.netMarginPct}% ke ${primary.simNetMarginPct}%.` },
    { domain: '02 Cost Accounting (COGS)', metric: 'Tekanan Biaya Produksi & Impor', deltaIdr: roundIdr(primary.simCogs - evalBase.cogs), note: `Kandungan impor ${(importShare * 100).toFixed(0)}% terkena pass-through kurs & inflasi.` },
    { domain: '03 Budget Control', metric: 'Tekanan Variansi Anggaran', deltaIdr: primary.budgetOverrunPressureIdr, note: 'Potensi kebutuhan realokasi anggaran OPEX/COGS jika harga input melampaui pagu.' },
    { domain: '04 Procurement & Supply Chain', metric: 'Biaya Landed Cost & Logistik', deltaIdr: roundIdr(evalBase.cogs * 0.14 * (input.oilDeltaPct / 100) + evalBase.cogs * importShare * (input.usdIdrDeltaPct / 100)), note: 'Kontrak pemasok valas dan tarif angkutan BBM terpengaruh langsung.' },
    { domain: '07 Treasury & Debt', metric: 'Beban Bunga & Translasi Kas Valas', deltaIdr: roundIdr(primary.fxCashTranslationGain - primary.extraInterestCost), note: `Bunga utang mengambang ${input.biRateDeltaBps >= 0 ? '+' : ''}${input.biRateDeltaBps} bps vs revaluasi kas USD.` },
    { domain: '08 Tax Compliance (PPh 22%)', metric: 'Estimasi Perubahan Beban PPh Badan', deltaIdr: roundIdr(primary.simTax - evalBase.taxExpense), note: 'Penyesuaian otomatis tarif efektif PPh Badan Pasal 17 (22%).' },
  ];

  // Persist scenario run if scenarioId provided
  if (input.scenarioId) {
    const runId = `ESRUN-${Date.now()}`;
    const existingScen = db.prepare(`SELECT id FROM economic_scenarios WHERE id = ?`).get(input.scenarioId);
    if (existingScen) {
      db.prepare(`
        INSERT INTO economic_scenario_runs (id, scenario_id, entity_id, horizon_months, params_json, impact_summary_json, domain_impacts_json, monte_carlo_json, sensitivity_matrix_json, tornado_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        runId,
        input.scenarioId,
        input.entityId,
        Math.round(horizonFactor * 12),
        JSON.stringify(input),
        JSON.stringify(primary),
        JSON.stringify(domainImpacts),
        JSON.stringify({ iterations, p5: pct(0.05), p25: pct(0.25), p50: pct(0.5), p75: pct(0.75), p95: pct(0.95), bins }),
        JSON.stringify(sensitivityMatrix),
        JSON.stringify(tornadoFactors),
        new Date().toISOString()
      );
    }
  }

  return {
    dataClassification: 'SCENARIO_ASSUMPTION',
    baselineSource: evalBase.isCleanWorkspace
      ? 'NORMALIZED_10B_PROXY (Workspace belum memiliki transaksi GL aktual; menggunakan amplop referensi Rp 10 Miliar)'
      : 'LIVE_ENTERPRISE_LEDGER (Terhubung ke Buku Besar, Anggaran, Utang & Kas EIOS)',
    baseline: evalBase,
    simulated: primary,
    domainImpacts,
    tornado: tornadoFactors,
    sensitivityMatrix,
    monteCarlo: {
      iterations,
      p5: pct(0.05),
      p25: pct(0.25),
      p50: pct(0.5),
      p75: pct(0.75),
      p95: pct(0.95),
      lossProbabilityPct: roundFinancial((mcProfits.filter((v) => v < 0).length / iterations) * 100, 1),
      bins,
    },
  };
}
