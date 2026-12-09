import { db } from '../db.ts';
import { roundFinancial, roundIdr, writeAuditLog } from '../engines.ts';
import { loadEnterpriseFinancialBaseline } from './transmissionAndScenarioEngine.ts';

// ---------------------------------------------------------------------------
// 1. PURE QUANTITATIVE TRANSMISSION FORMULAS (SECTION G)
// ---------------------------------------------------------------------------

/** Import Cost = Foreign Currency Purchase * Exchange Rate */
export function calcImportCostIdr(foreignCurrencyPurchase: number, exchangeRate: number): number {
  return roundIdr(Math.max(0, foreignCurrencyPurchase) * Math.max(0, exchangeRate));
}

/** New Input Price = Base Input Price * (1 + Price Change * Pass-Through Coefficient) */
export function calcNewInputPrice(
  baseInputPrice: number,
  priceChangePct: number,
  passThroughCoefficient: number
): number {
  return roundFinancial(baseInputPrice * (1 + (priceChangePct / 100) * passThroughCoefficient), 4);
}

/** Interest Expense = Average Interest-Bearing Debt * Effective Interest Rate */
export function calcInterestExpenseIdr(
  averageInterestBearingDebt: number,
  effectiveInterestRatePct: number
): number {
  return roundIdr(Math.max(0, averageInterestBearingDebt) * (effectiveInterestRatePct / 100));
}

/** Labor Cost = Employee Count * Average Wage * Payroll Period */
export function calcLaborCostIdr(
  employeeCount: number,
  averageMonthlyWageIdr: number,
  payrollPeriods: number
): number {
  return roundIdr(Math.max(0, employeeCount) * Math.max(0, averageMonthlyWageIdr) * Math.max(0, payrollPeriods));
}

/** Revenue Impact = Base Revenue * Demand Elasticity * Demand Change */
export function calcRevenueImpactIdr(
  baseRevenue: number,
  demandElasticity: number,
  demandChangePct: number
): number {
  return roundIdr(baseRevenue * demandElasticity * (demandChangePct / 100));
}

/** Gross Profit = Revenue - COGS */
export function calcGrossProfitIdr(revenue: number, cogs: number): number {
  return roundIdr(revenue - cogs);
}

/** EBITDA = Revenue - COGS - OPEX */
export function calcEbitdaIdr(revenue: number, cogs: number, opex: number): number {
  return roundIdr(revenue - cogs - opex);
}

// ---------------------------------------------------------------------------
// 2. LIVE REGISTRY SYNC AGAINST SHARED economic_observations
// ---------------------------------------------------------------------------

export function getTransmissionVariablesWithLiveSync() {
  const vars = db.prepare(`SELECT * FROM transmission_variables ORDER BY variable_group, id`).all() as any[];

  // Pull latest observations per indicator_code from shared economic_observations
  const latestObsRows = db.prepare(`
    SELECT o.indicator_code, o.country_iso3, o.period_code, o.period_date, o.value, o.source_name, o.data_classification
    FROM economic_observations o
    INNER JOIN (
      SELECT indicator_code, MAX(period_date) as max_date
      FROM economic_observations
      WHERE data_classification IN ('ACTUAL','USER_INPUT','ESTIMATED')
      GROUP BY indicator_code
    ) m ON m.indicator_code = o.indicator_code AND m.max_date = o.period_date
  `).all() as Array<{
    indicator_code: string;
    country_iso3: string;
    period_code: string;
    period_date: string;
    value: number;
    source_name: string;
    data_classification: string;
  }>;

  const obsMap = new Map<string, typeof latestObsRows[number]>();
  for (const row of latestObsRows) {
    // Prefer IDN if multiple countries exist on same latest date
    const existing = obsMap.get(row.indicator_code);
    if (!existing || row.country_iso3 === 'IDN') {
      obsMap.set(row.indicator_code, row);
    }
  }

  return vars.map((v) => {
    const live = obsMap.get(v.indicator_code);
    const series = (() => {
      try {
        return JSON.parse(v.historical_series_json || '[]');
      } catch {
        return [];
      }
    })();

    return {
      ...v,
      latest_value: live ? live.value : v.latest_value,
      publication_date: live ? live.period_date : v.publication_date,
      source: live ? `${live.source_name} (Live Shared)` : v.source,
      data_quality_status: live ? 'VERIFIED_LIVE' : v.data_quality_status,
      is_live_synced: Boolean(live),
      historical_series: series,
    };
  });
}

// ---------------------------------------------------------------------------
// 3. TRANSMISSION SIMULATION & IMPACT QUANTIFICATION ENGINE
// ---------------------------------------------------------------------------

export interface TransmissionShockInput {
  title?: string;
  industryCode: string;
  entityId: string;
  horizonMonths?: number;
  inflationDeltaPct: number;        // e.g. +2.0 (% points)
  interestRateDeltaBps: number;     // e.g. +100 (bps)
  usdIdrDeltaPct: number;           // e.g. +8.0 (% depreciation)
  commodityPriceDeltaPct: number;   // e.g. +15.0 (% energy/raw commodity shock)
  gdpDemandDeltaPct: number;        // e.g. -1.2 (% aggregate demand change)
  wageDeltaPct: number;             // e.g. +5.5 (% wage adjustment)
  freightRateDeltaPct: number;      // e.g. +18.0 (% shipping freight shock)
  creditGrowthDeltaPct: number;     // e.g. -2.5 (% credit availability change)
  customPassThroughOverride?: number;
  hedgeCoverageOverridePct?: number;
  persist?: boolean;
  actorRole?: string;
}

export interface AccountImpactLine {
  accountLine: string;
  accountLabel: string;
  baselineIdr: number;
  directImpactIdr: number;
  indirectImpactIdr: number;
  firstRoundIdr: number;
  secondRoundIdr: number;
  totalImpactIdr: number;
  projectedIdr: number;
  pctChange: number;
  lagBreakdown: { t0: number; t1m: number; t3m: number; t6m: number; t12m: number };
  formulaTrace: string;
}

export function resolveIndustryCoefficients(industryCode: string, entityId: string) {
  const normalizedCode = industryCode.toUpperCase();
  const specific = entityId !== 'ALL'
    ? (db.prepare(`SELECT * FROM transmission_coefficients WHERE industry_code = ? AND entity_id = ?`).get(normalizedCode, entityId) as any)
    : null;
  if (specific) return specific;

  const indRow = db.prepare(`SELECT * FROM transmission_coefficients WHERE industry_code = ? AND entity_id = 'ALL'`).get(normalizedCode) as any;
  if (indRow) return indRow;

  const fallback = db.prepare(`SELECT * FROM transmission_coefficients WHERE industry_code = 'MANUFACTURING' AND entity_id = 'ALL'`).get() as any;
  return fallback;
}

export function executeTransmissionCalculation(input: TransmissionShockInput) {
  const industryCode = (input.industryCode || 'MANUFACTURING').toUpperCase();
  const entityId = input.entityId || 'ALL';
  const horizonMonths = Math.max(3, Math.min(24, Number(input.horizonMonths || 12)));

  const industryProfile = db.prepare(`SELECT * FROM industry_exposures WHERE industry_code = ?`).get(industryCode) as any;
  if (!industryProfile) {
    throw new Error(`Industri '${industryCode}' tidak ditemukan pada registry.`);
  }

  const coeff = resolveIndustryCoefficients(industryCode, entityId);
  const entBaseline = loadEnterpriseFinancialBaseline(entityId);

  // Pull company exposures for hedging & specific entity weighting
  const compExposures = db.prepare(
    entityId !== 'ALL'
      ? `SELECT * FROM company_exposures WHERE entity_id = ?`
      : `SELECT * FROM company_exposures`
  ).all(...(entityId !== 'ALL' ? [entityId] : [])) as any[];

  const avgHedgeRatio = compExposures.length > 0
    ? compExposures.reduce((s, r) => s + Number(r.hedge_ratio_pct || 0), 0) / compExposures.length / 100
    : 0.15;
  const hedgeCoverage = input.hedgeCoverageOverridePct !== undefined
    ? Math.max(0, Math.min(1, input.hedgeCoverageOverridePct / 100))
    : avgHedgeRatio;

  const usingProxyBaseline = entBaseline.revenue <= 0;
  const baseRevenue = usingProxyBaseline ? 120_000_000_000 : entBaseline.revenue;
  const baseCogs = usingProxyBaseline ? 78_000_000_000 : entBaseline.cogs;
  const baseOpex = usingProxyBaseline ? 22_000_000_000 : entBaseline.operatingExpenses;
  const baseDebtPrincipal = entBaseline.totalDebtIdr > 0 ? entBaseline.totalDebtIdr : 42_000_000_000;
  const baseInterest = entBaseline.annualDebtInterestIdr > 0
    ? entBaseline.annualDebtInterestIdr + entBaseline.annualLeaseInterestIdr
    : calcInterestExpenseIdr(baseDebtPrincipal, 8.75);
  const baseGrossProfit = calcGrossProfitIdr(baseRevenue, baseCogs);
  const baseEbitda = calcEbitdaIdr(baseRevenue, baseCogs, baseOpex);
  const baseEbt = roundIdr(baseEbitda - baseInterest);
  const baseTax = Math.max(0, roundIdr(baseEbt * 0.22));
  const baseNetIncome = roundIdr(baseEbt - baseTax);
  const baseWorkingCapital = entBaseline.workingCapital !== 0 ? entBaseline.workingCapital : 18_500_000_000;
  const baseCashFlow = roundIdr(baseEbitda - baseInterest - baseTax);

  const fxPt = input.customPassThroughOverride !== undefined
    ? Number(input.customPassThroughOverride)
    : Number(coeff.fx_pass_through);
  const infPt = input.customPassThroughOverride !== undefined
    ? Number(input.customPassThroughOverride)
    : Number(coeff.inflation_cost_pass_through);

  const horizonScale = horizonMonths / 12;

  // --- A. REVENUE TRANSMISSION ---
  // 1) GDP & Demand channel + Interest rate consumer demand channel
  const demandDirectDelta = calcRevenueImpactIdr(
    baseRevenue,
    Number(coeff.demand_elasticity),
    input.gdpDemandDeltaPct
  );
  const rateDemandDrag = roundIdr(
    baseRevenue * Number(coeff.credit_demand_sensitivity) * (-(input.interestRateDeltaBps / 100) * 0.008)
  );
  // 2) Commodity producer revenue windfall (Mining, Plantation, Energy, Agriculture)
  const isCommodityProducer = ['MINING', 'PLANTATION', 'ENERGY', 'AGRICULTURE'].includes(industryCode);
  const commodityRevGain = isCommodityProducer
    ? roundIdr(baseRevenue * Number(coeff.commodity_pass_through) * (input.commodityPriceDeltaPct / 100) * 0.55)
    : 0;
  // 3) Export FX natural gain (stronger USD lifts USD export revenue)
  const fxExportShare = isCommodityProducer ? 0.55 : industryCode === 'MANUFACTURING' ? 0.24 : 0.08;
  const fxRevenueGain = roundIdr(baseRevenue * fxExportShare * (input.usdIdrDeltaPct / 100));
  // 4) Second-round price pass-through (firms pass part of inflation to customers, tempered by price elasticity)
  const priceVolumeErosion = roundIdr(
    baseRevenue * Number(coeff.price_elasticity) * (Math.max(0, input.inflationDeltaPct) * 0.25 / 100)
  );
  const revDirect = roundIdr((demandDirectDelta + commodityRevGain + fxRevenueGain) * horizonScale);
  const revIndirect = roundIdr((rateDemandDrag + priceVolumeErosion) * horizonScale);
  const revFirstRound = roundIdr((demandDirectDelta + fxRevenueGain + commodityRevGain) * horizonScale);
  const revSecondRound = roundIdr((rateDemandDrag + priceVolumeErosion) * horizonScale);
  const revTotal = roundIdr(revDirect + revIndirect);

  // --- B. COGS TRANSMISSION (Using Import Cost & New Input Price Formulas) ---
  const importedPurchaseUsd = (baseCogs * Number(coeff.fx_import_share)) / 15850;
  const baseImportIdr = calcImportCostIdr(importedPurchaseUsd, 15850);
  const shockedImportIdr = calcImportCostIdr(importedPurchaseUsd, 15850 * (1 + input.usdIdrDeltaPct / 100));
  const unhedgedFxImportCostDelta = (shockedImportIdr - baseImportIdr) * (1 - hedgeCoverage) * fxPt;

  const baseMaterialIdr = baseCogs * Number(coeff.material_share_of_cogs);
  const newMaterialPriceFactor = calcNewInputPrice(100, input.inflationDeltaPct, infPt) / 100;
  const materialInflationDelta = baseMaterialIdr * (newMaterialPriceFactor - 1);

  const baseEnergyIdr = baseCogs * Number(coeff.energy_share_of_cogs);
  const energyCommodityDelta = baseEnergyIdr * (input.commodityPriceDeltaPct / 100) * Number(coeff.commodity_pass_through);

  const baseLogisticsCogsIdr = baseCogs * Number(coeff.logistics_share_of_cogs);
  const freightCogsDelta = baseLogisticsCogsIdr * (input.freightRateDeltaPct / 100) * Number(coeff.freight_pass_through);

  // Cross-variable interaction: USD/IDR shock amplifies imported USD-denominated commodities
  const crossInteractionFxComm = baseEnergyIdr * (input.usdIdrDeltaPct / 100) * (input.commodityPriceDeltaPct / 100) * 0.5;

  const cogsDirect = roundIdr((unhedgedFxImportCostDelta + materialInflationDelta + energyCommodityDelta) * horizonScale);
  const cogsIndirect = roundIdr((freightCogsDelta + crossInteractionFxComm) * horizonScale);
  const cogsFirstRound = roundIdr((unhedgedFxImportCostDelta + energyCommodityDelta) * horizonScale);
  const cogsSecondRound = roundIdr((materialInflationDelta + freightCogsDelta + crossInteractionFxComm) * horizonScale);
  const cogsTotal = roundIdr(cogsDirect + cogsIndirect);

  // --- C. OPEX TRANSMISSION (Using Labor Cost Formula + Freight/Inflation) ---
  const avgEmployeeWageAnnual = 96_000_000;
  const impliedEmployees = Math.max(10, Math.round((baseOpex * Number(coeff.wage_share_of_opex)) / avgEmployeeWageAnnual));
  const baseLaborCost = calcLaborCostIdr(impliedEmployees, avgEmployeeWageAnnual / 12, 12);
  // Wage growth combines baseline wage shock + second-round inflation catchup
  const effectiveWageDeltaPct = input.wageDeltaPct + Math.max(0, input.inflationDeltaPct) * Number(coeff.wage_pass_through) * 0.45;
  const newLaborCost = calcLaborCostIdr(impliedEmployees, (avgEmployeeWageAnnual / 12) * (1 + effectiveWageDeltaPct / 100), 12);
  const laborOpexDelta = newLaborCost - baseLaborCost;

  const nonLaborOpex = Math.max(0, baseOpex - baseLaborCost);
  const nonLaborInfDelta = nonLaborOpex * (input.inflationDeltaPct / 100) * infPt * 0.55;
  const outboundFreightDelta = nonLaborOpex * 0.25 * (input.freightRateDeltaPct / 100) * Number(coeff.freight_pass_through);

  const opexDirect = roundIdr(laborOpexDelta * horizonScale);
  const opexIndirect = roundIdr((nonLaborInfDelta + outboundFreightDelta) * horizonScale);
  const opexFirstRound = roundIdr((baseLaborCost * (input.wageDeltaPct / 100)) * horizonScale);
  const opexSecondRound = roundIdr(((laborOpexDelta - baseLaborCost * (input.wageDeltaPct / 100)) + nonLaborInfDelta + outboundFreightDelta) * horizonScale);
  const opexTotal = roundIdr(opexDirect + opexIndirect);

  // --- D. INTEREST EXPENSE (Using Interest Expense Formula) ---
  const floatingDebt = baseDebtPrincipal * Number(coeff.floating_debt_share);
  const rateShiftPctPoints = (input.interestRateDeltaBps / 100) * Number(coeff.rate_debt_pass_through);
  const baseFloatingInterest = calcInterestExpenseIdr(floatingDebt, 8.75);
  const newFloatingInterest = calcInterestExpenseIdr(floatingDebt, 8.75 + rateShiftPctPoints);
  const rateInterestDelta = newFloatingInterest - baseFloatingInterest;

  // FX debt translation impact
  const fxDebtShare = compExposures.length > 0
    ? (compExposures.reduce((s, r) => s + Number(r.fx_share_pct || 0), 0) / compExposures.length) / 100 * 0.35
    : 0.12;
  const fxDebtTranslationCost = (baseDebtPrincipal * fxDebtShare) * (input.usdIdrDeltaPct / 100) * (1 - hedgeCoverage) * 0.25;

  const intDirect = roundIdr(rateInterestDelta * horizonScale);
  const intIndirect = roundIdr(fxDebtTranslationCost * horizonScale);
  const intTotal = roundIdr(intDirect + intIndirect);

  // --- E. ACCOUNTING CASCADE IDENTITIES (Gross Profit, EBITDA, EBT, Net Income, Working Capital, Cash Flow) ---
  const gpDirect = calcGrossProfitIdr(revDirect, cogsDirect);
  const gpIndirect = calcGrossProfitIdr(revIndirect, cogsIndirect);
  const gpFirst = calcGrossProfitIdr(revFirstRound, cogsFirstRound);
  const gpSecond = calcGrossProfitIdr(revSecondRound, cogsSecondRound);
  const gpTotal = calcGrossProfitIdr(revTotal, cogsTotal);

  const ebitdaDirect = calcEbitdaIdr(revDirect, cogsDirect, opexDirect);
  const ebitdaIndirect = calcEbitdaIdr(revIndirect, cogsIndirect, opexIndirect);
  const ebitdaFirst = calcEbitdaIdr(revFirstRound, cogsFirstRound, opexFirstRound);
  const ebitdaSecond = calcEbitdaIdr(revSecondRound, cogsSecondRound, opexSecondRound);
  const ebitdaTotal = calcEbitdaIdr(revTotal, cogsTotal, opexTotal);

  const ebtDirect = roundIdr(ebitdaDirect - intDirect);
  const ebtIndirect = roundIdr(ebitdaIndirect - intIndirect);
  const ebtTotal = roundIdr(ebitdaTotal - intTotal);

  // Tax shield/impact (22% corporate income tax)
  const projectedEbt = baseEbt + ebtTotal;
  const projectedTax = Math.max(0, roundIdr(projectedEbt * 0.22));
  const taxDelta = roundIdr(projectedTax - baseTax);
  const netIncomeTotal = roundIdr(ebtTotal - taxDelta);
  const netIncomeDirect = roundIdr(ebtDirect * 0.78);
  const netIncomeIndirect = roundIdr(netIncomeTotal - netIncomeDirect);

  // Working Capital Absorption (Freight lead-time -> inventory DIO + credit tightening + revenue scale)
  const wcInventoryAbsorption = roundIdr(
    (baseCogs / 12) * (Math.max(0, input.freightRateDeltaPct) / 100) * Number(coeff.freight_pass_through) * 0.45 +
    cogsTotal * 0.14
  );
  const wcCreditSqueeze = roundIdr(baseWorkingCapital * (Math.max(0, -input.creditGrowthDeltaPct) / 100) * 0.35);
  const wcTotal = roundIdr(wcInventoryAbsorption + wcCreditSqueeze);

  // Cash Flow Impact = Net Income delta - Working Capital absorption (or EBITDA delta - Interest - Tax - dWC)
  const cfDirect = roundIdr(ebitdaDirect - intDirect - Math.round(taxDelta * 0.65));
  const cfIndirect = roundIdr(ebitdaIndirect - intIndirect - (taxDelta - Math.round(taxDelta * 0.65)) - wcTotal);
  const cfTotal = roundIdr(cfDirect + cfIndirect);

  // Helper to allocate time-lag weights (T+0, T+1M, T+3M, T+6M, T+12M)
  const w0 = Number(coeff.lag_t0_weight);
  const w1 = Number(coeff.lag_t1_weight);
  const w3 = Number(coeff.lag_t3_weight);
  const w6 = Number(coeff.lag_t6_weight);
  const w12 = Number(coeff.lag_t12_weight);
  const wSum = Math.max(0.01, w0 + w1 + w3 + w6 + w12);

  const splitLag = (val: number, customShift = false) => {
    const s0 = customShift ? w0 * 0.5 : w0;
    const s1 = w1;
    const s3 = w3;
    const s6 = customShift ? w6 + w0 * 0.5 : w6;
    const s12 = w12;
    const tot = s0 + s1 + s3 + s6 + s12;
    return {
      t0: roundIdr((val * s0) / tot),
      t1m: roundIdr((val * s1) / tot),
      t3m: roundIdr((val * s3) / tot),
      t6m: roundIdr((val * s6) / tot),
      t12m: roundIdr((val * s12) / tot),
    };
  };

  const makeLine = (
    accountLine: string,
    accountLabel: string,
    baselineIdr: number,
    directImpactIdr: number,
    indirectImpactIdr: number,
    firstRoundIdr: number,
    secondRoundIdr: number,
    totalImpactIdr: number,
    formulaTrace: string,
    shiftLag = false
  ): AccountImpactLine => ({
    accountLine,
    accountLabel,
    baselineIdr: roundIdr(baselineIdr),
    directImpactIdr: roundIdr(directImpactIdr),
    indirectImpactIdr: roundIdr(indirectImpactIdr),
    firstRoundIdr: roundIdr(firstRoundIdr),
    secondRoundIdr: roundIdr(secondRoundIdr),
    totalImpactIdr: roundIdr(totalImpactIdr),
    projectedIdr: roundIdr(baselineIdr + totalImpactIdr),
    pctChange: baselineIdr !== 0 ? roundFinancial((totalImpactIdr / Math.abs(baselineIdr)) * 100, 2) : 0,
    lagBreakdown: splitLag(totalImpactIdr, shiftLag),
    formulaTrace,
  });

  const results: AccountImpactLine[] = [
    makeLine('REVENUE', 'Pendapatan Usaha (Revenue)', baseRevenue, revDirect, revIndirect, revFirstRound, revSecondRound, revTotal,
      `BaseRev * Elast(${coeff.demand_elasticity}) * dDemand(${input.gdpDemandDeltaPct}%) + FX/CommExport - CreditDrag`),
    makeLine('COGS', 'Harga Pokok Penjualan (COGS)', baseCogs, cogsDirect, cogsIndirect, cogsFirstRound, cogsSecondRound, cogsTotal,
      `FX_Import(${(coeff.fx_import_share * 100).toFixed(0)}%, Hedge ${(hedgeCoverage * 100).toFixed(0)}%) * PT(${fxPt}) + MaterialInf(${infPt}) + Energy(${coeff.energy_share_of_cogs * 100}%) + Freight`),
    makeLine('GROSS_PROFIT', 'Laba Kotor (Gross Profit)', baseGrossProfit, gpDirect, gpIndirect, gpFirst, gpSecond, gpTotal,
      'Gross Profit = Revenue - COGS (Identitas Akuntansi Kausal)', false),
    makeLine('OPEX', 'Beban Operasional (OPEX)', baseOpex, opexDirect, opexIndirect, opexFirstRound, opexSecondRound, opexTotal,
      `LaborCost(Emp=${impliedEmployees}, dWage=${effectiveWageDeltaPct.toFixed(2)}%) + NonLaborInf + OutboundFreight`, true),
    makeLine('EBITDA', 'EBITDA Operasional', baseEbitda, ebitdaDirect, ebitdaIndirect, ebitdaFirst, ebitdaSecond, ebitdaTotal,
      'EBITDA = Revenue - COGS - OPEX', false),
    makeLine('INTEREST_EXPENSE', 'Beban Bunga & Kurs Utang', baseInterest, intDirect, intIndirect, intDirect, intIndirect, intTotal,
      `AvgFloatingDebt(${(coeff.floating_debt_share * 100).toFixed(0)}%) * EffRateShift(${rateShiftPctPoints.toFixed(2)}%) + FXDebtTranslation`, true),
    makeLine('EBT', 'Laba Sebelum Pajak (EBT)', baseEbt, ebtDirect, ebtIndirect, roundIdr(ebitdaFirst - intDirect), roundIdr(ebitdaSecond - intIndirect), ebtTotal,
      'EBT = EBITDA - Interest & FX Debt Expense'),
    makeLine('NET_INCOME', 'Laba Bersih (Net Income, PPh 22%)', baseNetIncome, netIncomeDirect, netIncomeIndirect, roundIdr((ebitdaFirst - intDirect) * 0.78), roundIdr(netIncomeTotal - (ebitdaFirst - intDirect) * 0.78), netIncomeTotal,
      'Net Income = EBT - PPh Badan (22%)'),
    makeLine('WORKING_CAPITAL', 'Kebutuhan Modal Kerja (Working Capital)', baseWorkingCapital, wcInventoryAbsorption, wcCreditSqueeze, wcInventoryAbsorption, wcCreditSqueeze, wcTotal,
      'dWC = FreightLeadTimeBuffer + COGS_Inflation_Absorption + CreditSqueeze', true),
    makeLine('CASH_FLOW', 'Arus Kas Bersih Operasi (Operating Cash Flow)', baseCashFlow, cfDirect, cfIndirect, roundIdr(ebitdaFirst - intDirect), roundIdr(cfTotal - (ebitdaFirst - intDirect)), cfTotal,
      'Operating Cash Flow = EBITDA - Interest - Tax - dWorkingCapital'),
  ];

  // Time-lag cumulative trajectory for charts (T+0, T+1M, T+3M, T+6M, T+12M)
  const ebitdaLine = results.find((r) => r.accountLine === 'EBITDA')!;
  const revLine = results.find((r) => r.accountLine === 'REVENUE')!;
  const cogsLine = results.find((r) => r.accountLine === 'COGS')!;
  const cfLine = results.find((r) => r.accountLine === 'CASH_FLOW')!;

  const timeLagCurve = [
    { period: 'T+0 (Immediate)', ebitdaDelta: ebitdaLine.lagBreakdown.t0, revenueDelta: revLine.lagBreakdown.t0, cogsDelta: cogsLine.lagBreakdown.t0, cashFlowDelta: cfLine.lagBreakdown.t0, weightPct: roundFinancial((w0 / wSum) * 100, 1) },
    { period: 'T+1M', ebitdaDelta: ebitdaLine.lagBreakdown.t1m, revenueDelta: revLine.lagBreakdown.t1m, cogsDelta: cogsLine.lagBreakdown.t1m, cashFlowDelta: cfLine.lagBreakdown.t1m, weightPct: roundFinancial((w1 / wSum) * 100, 1) },
    { period: 'T+3M', ebitdaDelta: ebitdaLine.lagBreakdown.t3m, revenueDelta: revLine.lagBreakdown.t3m, cogsDelta: cogsLine.lagBreakdown.t3m, cashFlowDelta: cfLine.lagBreakdown.t3m, weightPct: roundFinancial((w3 / wSum) * 100, 1) },
    { period: 'T+6M', ebitdaDelta: ebitdaLine.lagBreakdown.t6m, revenueDelta: revLine.lagBreakdown.t6m, cogsDelta: cogsLine.lagBreakdown.t6m, cashFlowDelta: cfLine.lagBreakdown.t6m, weightPct: roundFinancial((w6 / wSum) * 100, 1) },
    { period: 'T+12M', ebitdaDelta: ebitdaLine.lagBreakdown.t12m, revenueDelta: revLine.lagBreakdown.t12m, cogsDelta: cogsLine.lagBreakdown.t12m, cashFlowDelta: cfLine.lagBreakdown.t12m, weightPct: roundFinancial((w12 / wSum) * 100, 1) },
  ];

  // Cross-industry ranking for the exact same shock vector
  const allIndustries = db.prepare(`SELECT industry_code, industry_name FROM industry_exposures ORDER BY industry_name`).all() as Array<{ industry_code: string; industry_name: string }>;
  const crossIndustryRanking = allIndustries.map((ind) => {
    const c = resolveIndustryCoefficients(ind.industry_code, 'ALL');
    const isProd = ['MINING', 'PLANTATION', 'ENERGY', 'AGRICULTURE'].includes(ind.industry_code);
    const indRevDeltaPct =
      c.demand_elasticity * input.gdpDemandDeltaPct +
      (isProd ? c.commodity_pass_through * input.commodityPriceDeltaPct * 0.45 : 0) +
      (isProd ? 0.45 : 0.12) * input.usdIdrDeltaPct -
      c.credit_demand_sensitivity * (input.interestRateDeltaBps / 100) * 0.6;
    const indCostPressurePct =
      c.fx_import_share * c.fx_pass_through * input.usdIdrDeltaPct +
      c.material_share_of_cogs * c.inflation_cost_pass_through * input.inflationDeltaPct +
      c.energy_share_of_cogs * c.commodity_pass_through * input.commodityPriceDeltaPct +
      c.wage_share_of_opex * 0.25 * input.wageDeltaPct;
    const netEbitdaImpactPct = roundFinancial(indRevDeltaPct * 2.2 - indCostPressurePct * 1.8 - c.floating_debt_share * c.rate_debt_pass_through * (input.interestRateDeltaBps / 100) * 1.4, 2);
    return {
      industryCode: ind.industry_code,
      industryName: ind.industry_name,
      netEbitdaImpactPct,
      revImpactPct: roundFinancial(indRevDeltaPct, 2),
      costPressurePct: roundFinancial(indCostPressurePct, 2),
    };
  }).sort((a, b) => a.netEbitdaImpactPct - b.netEbitdaImpactPct);

  // Path analysis for this industry
  const topPaths = computeRankedTransmissionPaths(industryCode, ebitdaTotal);

  const runId = `TCALC-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
  const runCode = `TMAP-${industryCode.slice(0, 4)}-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 899))}`;
  const now = new Date().toISOString();

  const summaryMetrics = {
    industryCode,
    industryName: industryProfile.industry_name,
    entityId,
    baselineSource: usingProxyBaseline ? 'MODEL_PROXY_BASELINE' : 'EIOS_ACTUAL_LEDGER',
    horizonMonths,
    hedgeCoveragePct: roundFinancial(hedgeCoverage * 100, 1),
    revenueImpactIdr: revTotal,
    cogsImpactIdr: cogsTotal,
    opexImpactIdr: opexTotal,
    ebitdaImpactIdr: ebitdaTotal,
    ebitdaImpactPct: ebitdaLine.pctChange,
    netIncomeImpactIdr: netIncomeTotal,
    cashFlowImpactIdr: cfTotal,
    workingCapitalImpactIdr: wcTotal,
    vulnerabilityScore: industryProfile.overall_vulnerability_score,
  };

  if (input.persist !== false) {
    const insCalc = db.prepare(`
      INSERT INTO transmission_calculations
      (id, run_code, title, model_version_id, industry_code, entity_id, horizon_months, shocks_json, assumptions_json, baseline_snapshot_json, summary_metrics_json, status, created_by, created_at)
      VALUES (?, ?, ?, 'MVER-TMAP-10', ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?)
    `);
    insCalc.run(
      runId,
      runCode,
      input.title || `Simulasi Transmisi ${industryProfile.industry_name}`,
      industryCode,
      entityId,
      horizonMonths,
      JSON.stringify({
        inflationDeltaPct: input.inflationDeltaPct,
        interestRateDeltaBps: input.interestRateDeltaBps,
        usdIdrDeltaPct: input.usdIdrDeltaPct,
        commodityPriceDeltaPct: input.commodityPriceDeltaPct,
        gdpDemandDeltaPct: input.gdpDemandDeltaPct,
        wageDeltaPct: input.wageDeltaPct,
        freightRateDeltaPct: input.freightRateDeltaPct,
        creditGrowthDeltaPct: input.creditGrowthDeltaPct,
      }),
      JSON.stringify({
        fxPassThrough: fxPt,
        inflationPassThrough: infPt,
        hedgeCoveragePct: roundFinancial(hedgeCoverage * 100, 1),
        coefficientsUsed: coeff,
      }),
      JSON.stringify({
        revenue: baseRevenue,
        cogs: baseCogs,
        opex: baseOpex,
        ebitda: baseEbitda,
        netIncome: baseNetIncome,
        workingCapital: baseWorkingCapital,
        cashFlow: baseCashFlow,
        debtPrincipal: baseDebtPrincipal,
      }),
      JSON.stringify(summaryMetrics),
      input.actorRole || 'CFO',
      now
    );

    const insRes = db.prepare(`
      INSERT INTO transmission_results
      (id, calculation_id, account_line, account_label, baseline_idr, direct_impact_idr, indirect_impact_idr, first_round_idr, second_round_idr, total_impact_idr, projected_idr, pct_change, lag_breakdown_json, formula_trace)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    results.forEach((r, i) => {
      insRes.run(
        `TRES-${Date.now()}-${i}-${Math.floor(Math.random() * 999)}`,
        runId,
        r.accountLine,
        r.accountLabel,
        r.baselineIdr,
        r.directImpactIdr,
        r.indirectImpactIdr,
        r.firstRoundIdr,
        r.secondRoundIdr,
        r.totalImpactIdr,
        r.projectedIdr,
        r.pctChange,
        JSON.stringify(r.lagBreakdown),
        r.formulaTrace
      );
    });

    const insPath = db.prepare(`
      INSERT INTO transmission_paths
      (id, calculation_id, source_node_id, target_node_id, path_nodes_json, path_labels_json, hop_count, cumulative_weight, cumulative_lag_months, estimated_impact_idr, epistemic_classification)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    topPaths.slice(0, 10).forEach((p, i) => {
      insPath.run(
        `TPATH-${Date.now()}-${i}-${Math.floor(Math.random() * 999)}`,
        runId,
        p.sourceNodeId,
        p.targetNodeId,
        JSON.stringify(p.pathNodes),
        JSON.stringify(p.pathLabels),
        p.hopCount,
        p.cumulativeWeight,
        p.cumulativeLagMonths,
        p.estimatedImpactIdr,
        p.epistemicClassification
      );
    });

    writeAuditLog({
      actorRole: input.actorRole || 'CFO',
      action: 'RUN_MACRO_TRANSMISSION_CALCULATION',
      objectType: 'TransmissionCalculation',
      objectId: runId,
      newValue: { runCode, industryCode, entityId, ebitdaImpactIdr: ebitdaTotal, cashFlowImpactIdr: cfTotal },
      reason: `Eksekusi model transmisi makro (${industryProfile.industry_name})`,
    });
  }

  return {
    runId,
    runCode,
    summaryMetrics,
    coefficients: coeff,
    industryProfile,
    results,
    timeLagCurve,
    crossIndustryRanking,
    topPaths,
  };
}

// ---------------------------------------------------------------------------
// 4. GRAPH BUILDER & MULTI-HOP PATH ANALYSIS
// ---------------------------------------------------------------------------

export function buildTransmissionGraph(filters?: {
  industryCode?: string;
  variableGroup?: string;
  edgeType?: string;
  maxDepth?: number;
  sourceFilter?: string;
}) {
  const industryCode = (filters?.industryCode || 'ALL').toUpperCase();
  const edgeFilter = filters?.edgeType && filters.edgeType !== 'ALL' ? filters.edgeType.toUpperCase() : null;
  const maxDepth = Math.max(1, Math.min(6, Number(filters?.maxDepth || 5)));

  const relRows = db.prepare(`
    SELECT * FROM transmission_relationships
    WHERE is_active = 1
      AND (industry_scope = 'ALL' OR industry_scope = ?)
    ORDER BY id
  `).all(industryCode) as any[];

  const filteredRels = edgeFilter
    ? relRows.filter((r) => r.edge_type === edgeFilter)
    : relRows;

  // Build node dictionary from edges + attach cumulative cascade impact weight
  const nodeMap = new Map<string, {
    id: string;
    label: string;
    nodeType: string;
    ringTier: 'OUTER_VARIABLE' | 'MIDDLE_TRANSMISSION' | 'INNER_ENTERPRISE';
    inDegree: number;
    outDegree: number;
    cascadeWeight: number;
  }>();

  const classifyTier = (nodeType: string): 'OUTER_VARIABLE' | 'MIDDLE_TRANSMISSION' | 'INNER_ENTERPRISE' => {
    if (nodeType === 'EconomicVariable') return 'OUTER_VARIABLE';
    if (['Company', 'FinancialAccount', 'Risk', 'Opportunity'].includes(nodeType)) return 'INNER_ENTERPRISE';
    return 'MIDDLE_TRANSMISSION';
  };

  for (const r of filteredRels) {
    if (!nodeMap.has(r.source_node_id)) {
      nodeMap.set(r.source_node_id, {
        id: r.source_node_id,
        label: r.source_label,
        nodeType: r.source_node_type,
        ringTier: classifyTier(r.source_node_type),
        inDegree: 0,
        outDegree: 0,
        cascadeWeight: 0,
      });
    }
    if (!nodeMap.has(r.target_node_id)) {
      nodeMap.set(r.target_node_id, {
        id: r.target_node_id,
        label: r.target_label,
        nodeType: r.target_node_type,
        ringTier: classifyTier(r.target_node_type),
        inDegree: 0,
        outDegree: 0,
        cascadeWeight: 0,
      });
    }
    const src = nodeMap.get(r.source_node_id)!;
    const tgt = nodeMap.get(r.target_node_id)!;
    src.outDegree += 1;
    src.cascadeWeight += Math.abs(Number(r.coefficient || 0)) * Number(r.confidence_score || 0.8);
    tgt.inDegree += 1;
    tgt.cascadeWeight += Math.abs(Number(r.coefficient || 0)) * Number(r.confidence_score || 0.8) * 1.15;
  }

  // Optional BFS subgraph filter from a source node
  let activeNodes = Array.from(nodeMap.values());
  let activeEdges = filteredRels;

  if (filters?.sourceFilter && filters.sourceFilter !== 'ALL' && nodeMap.has(filters.sourceFilter)) {
    const visited = new Set<string>([filters.sourceFilter]);
    let frontier = [filters.sourceFilter];
    for (let d = 0; d < maxDepth; d++) {
      const next: string[] = [];
      for (const e of filteredRels) {
        if (frontier.includes(e.source_node_id) && !visited.has(e.target_node_id)) {
          visited.add(e.target_node_id);
          next.push(e.target_node_id);
        }
      }
      if (!next.length) break;
      frontier = next;
    }
    activeEdges = filteredRels.filter((e) => visited.has(e.source_node_id) && visited.has(e.target_node_id));
    activeNodes = activeNodes.filter((n) => visited.has(n.id));
  }

  // Filter by variable group if specified (keeps edges connected to variables of that group or inner paths)
  if (filters?.variableGroup && filters.variableGroup !== 'ALL') {
    const varsInGroup = new Set(
      (db.prepare(`SELECT id FROM transmission_variables WHERE variable_group = ?`).all(filters.variableGroup) as any[]).map((x) => x.id)
    );
    const reachable = new Set<string>(varsInGroup);
    for (let step = 0; step < maxDepth; step++) {
      for (const e of activeEdges) {
        if (reachable.has(e.source_node_id)) reachable.add(e.target_node_id);
      }
    }
    activeEdges = activeEdges.filter((e) => reachable.has(e.source_node_id) && reachable.has(e.target_node_id));
    activeNodes = activeNodes.filter((n) => reachable.has(n.id));
  }

  const paths = computeRankedTransmissionPaths(industryCode, 0, filters?.sourceFilter);

  const outerCount = activeNodes.filter((n) => n.ringTier === 'OUTER_VARIABLE').length;
  const middleCount = activeNodes.filter((n) => n.ringTier === 'MIDDLE_TRANSMISSION').length;
  const innerCount = activeNodes.filter((n) => n.ringTier === 'INNER_ENTERPRISE').length;
  const distinctEdgeTypes = new Set(activeEdges.map((e) => e.edge_type)).size;

  return {
    nodes: activeNodes.map((n) => ({
      ...n,
      cascadeWeight: roundFinancial(n.cascadeWeight, 2),
    })),
    edges: activeEdges,
    paths,
    stats: {
      totalNodes: activeNodes.length,
      totalEdges: activeEdges.length,
      outerVariableNodes: outerCount,
      middleTransmissionNodes: middleCount,
      innerEnterpriseNodes: innerCount,
      distinctEdgeTypes,
    },
  };
}

export function computeRankedTransmissionPaths(
  industryCode: string,
  referenceEbitdaImpactIdr = 0,
  sourceNodeFilter?: string
) {
  const rels = db.prepare(`
    SELECT * FROM transmission_relationships
    WHERE is_active = 1 AND (industry_scope = 'ALL' OR industry_scope = ?)
  `).all(industryCode.toUpperCase()) as any[];

  const adj = new Map<string, any[]>();
  const labels = new Map<string, string>();
  const roots: string[] = [];

  for (const r of rels) {
    labels.set(r.source_node_id, r.source_label);
    labels.set(r.target_node_id, r.target_label);
    const list = adj.get(r.source_node_id) || [];
    list.push(r);
    adj.set(r.source_node_id, list);
    if (r.source_node_type === 'EconomicVariable' && !roots.includes(r.source_node_id)) {
      roots.push(r.source_node_id);
    }
  }

  const targetAccounts = new Set(['ACC-EBITDA', 'ACC-CASHFLOW', 'ACC-GROSS-PROFIT', 'ACC-COGS', 'ACC-OPEX', 'ACC-REVENUE', 'RSK-MARGIN']);
  const results: Array<{
    sourceNodeId: string;
    targetNodeId: string;
    pathNodes: string[];
    pathLabels: string[];
    hopCount: number;
    cumulativeWeight: number;
    cumulativeLagMonths: number;
    estimatedImpactIdr: number;
    epistemicClassification: string;
  }> = [];

  const startRoots = sourceNodeFilter && sourceNodeFilter !== 'ALL' && adj.has(sourceNodeFilter)
    ? [sourceNodeFilter]
    : roots;

  const dfs = (
    curr: string,
    rootId: string,
    nodes: string[],
    lbls: string[],
    weight: number,
    lag: number,
    epistemics: string[]
  ) => {
    if (nodes.length > 6) return;
    if (nodes.length >= 2 && targetAccounts.has(curr)) {
      const pathEpistemic = epistemics.includes('STATISTICAL_CORRELATION')
        ? 'STATISTICAL_CORRELATION'
        : epistemics.includes('MODEL_ESTIMATE')
        ? 'MODEL_ESTIMATE'
        : epistemics.every((e) => e === 'CAUSAL')
        ? 'CAUSAL'
        : 'TRANSMISSION_PASS_THROUGH';
      results.push({
        sourceNodeId: rootId,
        targetNodeId: curr,
        pathNodes: [...nodes],
        pathLabels: [...lbls],
        hopCount: nodes.length - 1,
        cumulativeWeight: roundFinancial(weight, 3),
        cumulativeLagMonths: lag,
        estimatedImpactIdr: roundIdr((referenceEbitdaImpactIdr || -1_500_000_000) * Math.min(1, weight) * 0.25),
        epistemicClassification: pathEpistemic,
      });
    }
    const edges = adj.get(curr) || [];
    for (const e of edges) {
      if (nodes.includes(e.target_node_id)) continue;
      dfs(
        e.target_node_id,
        rootId,
        [...nodes, e.target_node_id],
        [...lbls, e.target_label],
        weight * Math.max(0.15, Math.abs(Number(e.coefficient || 0.5))),
        lag + Number(e.lag_period_months || 0),
        [...epistemics, e.epistemic_classification]
      );
    }
  };

  for (const rId of startRoots) {
    dfs(rId, rId, [rId], [labels.get(rId) || rId], 1.0, 0, []);
  }

  return results
    .sort((a, b) => b.cumulativeWeight - a.cumulativeWeight)
    .slice(0, 18);
}

// ---------------------------------------------------------------------------
// 5. STRUCTURED 10-QUESTION TRANSMISSION REPORT BUILDER (SECTION B)
// ---------------------------------------------------------------------------

export function generateTransmissionReport(params: {
  calculationId?: string;
  compareCalculationId?: string;
  industryCode?: string;
  entityId?: string;
  actorRole?: string;
}) {
  let calcRow = params.calculationId
    ? (db.prepare(`SELECT * FROM transmission_calculations WHERE id = ?`).get(params.calculationId) as any)
    : (db.prepare(`SELECT * FROM transmission_calculations ORDER BY created_at DESC LIMIT 1`).get() as any);

  // If no run exists yet, execute a clean baseline shock calculation so report is never empty
  if (!calcRow) {
    const fresh = executeTransmissionCalculation({
      title: 'Laporan Transmisi Standar Industri',
      industryCode: params.industryCode || 'MANUFACTURING',
      entityId: params.entityId || 'ALL',
      horizonMonths: 12,
      inflationDeltaPct: 1.5,
      interestRateDeltaBps: 75,
      usdIdrDeltaPct: 5.0,
      commodityPriceDeltaPct: 12.0,
      gdpDemandDeltaPct: -0.8,
      wageDeltaPct: 5.2,
      freightRateDeltaPct: 10.0,
      creditGrowthDeltaPct: -1.5,
      persist: true,
      actorRole: params.actorRole || 'CFO',
    });
    calcRow = db.prepare(`SELECT * FROM transmission_calculations WHERE id = ?`).get(fresh.runId) as any;
  }

  const resRows = db.prepare(`SELECT * FROM transmission_results WHERE calculation_id = ?`).all(calcRow.id) as any[];
  const indProfile = db.prepare(`SELECT * FROM industry_exposures WHERE industry_code = ?`).get(calcRow.industry_code) as any;
  const shocks = JSON.parse(calcRow.shocks_json);
  const summary = JSON.parse(calcRow.summary_metrics_json);

  const ebitdaRow = resRows.find((r) => r.account_line === 'EBITDA') || {};
  const revRow = resRows.find((r) => r.account_line === 'REVENUE') || {};
  const cogsRow = resRows.find((r) => r.account_line === 'COGS') || {};
  const opexRow = resRows.find((r) => r.account_line === 'OPEX') || {};
  const cfRow = resRows.find((r) => r.account_line === 'CASH_FLOW') || {};
  const wcRow = resRows.find((r) => r.account_line === 'WORKING_CAPITAL') || {};
  const lagEbitda = ebitdaRow.lag_breakdown_json ? JSON.parse(ebitdaRow.lag_breakdown_json) : {};

  const shocksDesc = [
    shocks.inflationDeltaPct ? `Inflasi ${shocks.inflationDeltaPct > 0 ? '+' : ''}${shocks.inflationDeltaPct}%` : null,
    shocks.interestRateDeltaBps ? `Suku Bunga ${shocks.interestRateDeltaBps > 0 ? '+' : ''}${shocks.interestRateDeltaBps} bps` : null,
    shocks.usdIdrDeltaPct ? `USD/IDR ${shocks.usdIdrDeltaPct > 0 ? '+' : ''}${shocks.usdIdrDeltaPct}%` : null,
    shocks.commodityPriceDeltaPct ? `Komoditas ${shocks.commodityPriceDeltaPct > 0 ? '+' : ''}${shocks.commodityPriceDeltaPct}%` : null,
    shocks.gdpDemandDeltaPct ? `Permintaan PDB ${shocks.gdpDemandDeltaPct > 0 ? '+' : ''}${shocks.gdpDemandDeltaPct}%` : null,
  ].filter(Boolean).join(', ');

  const tenQuestions = [
    {
      no: 1,
      question: 'Apa indikator ekonomi yang mengalami perubahan?',
      answer: shocksDesc || 'Perubahan moderat lintas indikator makro, moneter, nilai tukar, komoditas, dan perdagangan.',
    },
    {
      no: 2,
      question: 'Faktor apa yang menyebabkan perubahan tersebut?',
      answer: `Tekanan biaya rantai pasok global (freight ${shocks.freightRateDeltaPct || 0}%), penyesuaian kebijakan moneter (${shocks.interestRateDeltaBps || 0} bps), serta dinamika kurs USD/IDR (${shocks.usdIdrDeltaPct || 0}%).`,
    },
    {
      no: 3,
      question: 'Variabel ekonomi apa yang terpengaruh?',
      answer: `PPI produsen, suku bunga kredit modal kerja (Lending Rate), upah nominal (${shocks.wageDeltaPct || 0}%), daya beli konsumen, dan biaya logistik impor.`,
    },
    {
      no: 4,
      question: 'Industri mana yang mempunyai exposure?',
      answer: `Fokus analisis pada ${indProfile?.industry_name || calcRow.industry_code} dengan skor kerentanan ${indProfile?.overall_vulnerability_score || 70}/100 (jalur utama: ${indProfile?.primary_transmission_channel || 'CH_FX_IMPORT_COST'}).`,
    },
    {
      no: 5,
      question: 'Bagaimana perubahan tersebut diteruskan ke perusahaan?',
      answer: `Melalui biaya landed cost bahan baku impor, eskalasi harga vendor, penyesuaian upah berkala, bunga pinjaman floating, dan elastisitas permintaan pelanggan.`,
    },
    {
      no: 6,
      question: 'Bagaimana dampaknya terhadap Revenue, COGS, OPEX, EBITDA, Cash Flow, dan Working Capital?',
      answer: `Revenue ${(revRow.total_impact_idr / 1e9).toFixed(2)} M (${revRow.pct_change}%), COGS ${(cogsRow.total_impact_idr / 1e9).toFixed(2)} M (${cogsRow.pct_change}%), OPEX ${(opexRow.total_impact_idr / 1e9).toFixed(2)} M, EBITDA ${(ebitdaRow.total_impact_idr / 1e9).toFixed(2)} M, Working Capital ${(wcRow.total_impact_idr / 1e9).toFixed(2)} M, Cash Flow ${(cfRow.total_impact_idr / 1e9).toFixed(2)} M.`,
    },
    {
      no: 7,
      question: 'Berapa estimasi dampak finansialnya?',
      answer: `Estimasi total dampak EBITDA sebesar Rp ${((summary.ebitdaImpactIdr || 0) / 1e9).toFixed(2)} Miliar dan dampak Arus Kas Operasi sebesar Rp ${((summary.cashFlowImpactIdr || 0) / 1e9).toFixed(2)} Miliar selama horizon ${calcRow.horizon_months} bulan.`,
    },
    {
      no: 8,
      question: 'Bagaimana hubungan dampak tersebut berubah berdasarkan waktu?',
      answer: `Distribusi time-lag EBITDA: T+0 (Rp ${(lagEbitda.t0 / 1e6 || 0).toFixed(0)} Jt), T+1M (Rp ${(lagEbitda.t1m / 1e6 || 0).toFixed(0)} Jt), T+3M (Rp ${(lagEbitda.t3m / 1e6 || 0).toFixed(0)} Jt), T+6M (Rp ${(lagEbitda.t6m / 1e6 || 0).toFixed(0)} Jt), dan T+12M (Rp ${(lagEbitda.t12m / 1e6 || 0).toFixed(0)} Jt).`,
    },
    {
      no: 9,
      question: 'Apa risiko dan peluang yang dapat diidentifikasi?',
      answer: `Risiko: ${(JSON.parse(indProfile?.risks_json || '[]') as string[]).join('; ')}. Peluang: ${(JSON.parse(indProfile?.opportunities_json || '[]') as string[]).join('; ')}.`,
    },
    {
      no: 10,
      question: 'Apa alternatif respons bisnis yang dapat dipertimbangkan?',
      answer: (JSON.parse(indProfile?.mitigation_options_json || '[]') as string[]).join('; ') || 'Optimalkan lindung nilai valas, kontrak eskalasi harga bertahap, dan pengendalian modal kerja.',
    },
  ];

  // Multi-period / Run Comparison if compareCalculationId supplied or previous run exists
  const compareRow = params.compareCalculationId
    ? (db.prepare(`SELECT * FROM transmission_calculations WHERE id = ?`).get(params.compareCalculationId) as any)
    : (db.prepare(`SELECT * FROM transmission_calculations WHERE id != ? ORDER BY created_at DESC LIMIT 1`).get(calcRow.id) as any);

  let comparison: any = {};
  if (compareRow) {
    const cmpSum = JSON.parse(compareRow.summary_metrics_json);
    comparison = {
      baselineRunCode: compareRow.run_code,
      currentRunCode: calcRow.run_code,
      ebitdaDiffIdr: roundIdr((summary.ebitdaImpactIdr || 0) - (cmpSum.ebitdaImpactIdr || 0)),
      cashFlowDiffIdr: roundIdr((summary.cashFlowImpactIdr || 0) - (cmpSum.cashFlowImpactIdr || 0)),
      revenueDiffIdr: roundIdr((summary.revenueImpactIdr || 0) - (cmpSum.revenueImpactIdr || 0)),
    };
  }

  const reportId = `TREP-${Date.now()}`;
  const reportCode = `RPT-TMAP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 899))}`;
  const title = `Transmission Impact Report: ${indProfile?.industry_name || calcRow.industry_code} (${calcRow.run_code})`;
  const executiveSummary = `Analisis transmisi ${calcRow.run_code} untuk sektor ${indProfile?.industry_name || calcRow.industry_code} memproyeksikan perubahan EBITDA sebesar ${ebitdaRow.pct_change ?? 0}% (Rp ${((summary.ebitdaImpactIdr || 0) / 1e9).toFixed(2)} M) dan Arus Kas Operasi Rp ${((summary.cashFlowImpactIdr || 0) / 1e9).toFixed(2)} M selama ${calcRow.horizon_months} bulan.`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO transmission_reports
    (id, report_code, calculation_id, title, industry_code, entity_id, executive_summary, ten_questions_json, comparison_json, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    reportId,
    reportCode,
    calcRow.id,
    title,
    calcRow.industry_code,
    calcRow.entity_id,
    executiveSummary,
    JSON.stringify(tenQuestions),
    JSON.stringify(comparison),
    params.actorRole || 'CFO',
    now
  );

  return {
    id: reportId,
    report_code: reportCode,
    calculation_id: calcRow.id,
    run_code: calcRow.run_code,
    title,
    industry_code: calcRow.industry_code,
    entity_id: calcRow.entity_id,
    executive_summary: executiveSummary,
    ten_questions: tenQuestions,
    comparison,
    created_at: now,
  };
}
