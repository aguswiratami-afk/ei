import { db } from '../db.ts';
import { roundFinancial, roundIdr, writeAuditLog } from '../engines.ts';
import { resolveIndustryCoefficients } from './macroTransmissionMapEngine.ts';
import { loadEnterpriseFinancialBaseline } from './transmissionAndScenarioEngine.ts';

export type DistributionType =
  | 'NORMAL'
  | 'LOGNORMAL'
  | 'UNIFORM'
  | 'TRIANGULAR'
  | 'EMPIRICAL'
  | 'USER_DEFINED';

export type SimulationMethod =
  | 'MONTE_CARLO'
  | 'HISTORICAL_SHOCK'
  | 'DETERMINISTIC_STRESS'
  | 'REVERSE_STRESS'
  | 'SENSITIVITY'
  | 'CORRELATED_VARIABLE'
  | 'MULTI_PERIOD'
  | 'RECOVERY_PATH';

// ---------------------------------------------------------------------------
// 1. DETERMINISTIC SEEDED PRNG & 6 PROBABILITY DISTRIBUTIONS
// ---------------------------------------------------------------------------

export function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 20261208;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function sampleDistribution(params: {
  rng: () => number;
  distribution: DistributionType;
  mean: number;
  stdDev: number;
  minVal?: number;
  maxVal?: number;
  empiricalSeries?: number[];
}): number {
  const { rng, distribution, mean, stdDev } = params;
  const sd = Math.max(1e-6, Math.abs(stdDev));
  const lo = params.minVal ?? mean - 2.5 * sd;
  const hi = params.maxVal ?? mean + 2.5 * sd;

  switch (distribution) {
    case 'NORMAL':
      return mean + sampleStandardNormal(rng) * sd;

    case 'LOGNORMAL': {
      // Shifted lognormal preserving mean and right-skewed tail
      const sigma = Math.min(0.65, sd / Math.max(1, Math.abs(mean) + 10));
      const z = sampleStandardNormal(rng);
      const scale = Math.exp(sigma * z - 0.5 * sigma * sigma);
      return mean >= 0
        ? Math.max(0.01, mean + 10) * scale - 10
        : mean - (Math.max(1, Math.abs(mean)) * (scale - 1));
    }

    case 'UNIFORM':
      return lo + rng() * (hi - lo);

    case 'TRIANGULAR': {
      const a = Math.min(lo, mean);
      const b = Math.max(hi, mean);
      const c = mean;
      const span = Math.max(1e-6, b - a);
      const fc = (c - a) / span;
      const u = rng();
      if (u < fc) {
        return a + Math.sqrt(u * span * Math.max(1e-6, c - a));
      }
      return b - Math.sqrt((1 - u) * span * Math.max(1e-6, b - c));
    }

    case 'EMPIRICAL': {
      const emp = params.empiricalSeries && params.empiricalSeries.length > 0
        ? params.empiricalSeries
        : [mean - 1.5 * sd, mean - 0.7 * sd, mean - 0.2 * sd, mean, mean + 0.3 * sd, mean + 0.9 * sd, mean + 1.8 * sd];
      const idx = Math.floor(rng() * emp.length);
      return emp[idx] + (rng() - 0.5) * 0.15 * sd;
    }

    case 'USER_DEFINED': {
      // Asymmetric stress-weighted piecewise sampler (50% center, 35% adverse tail, 15% upside)
      const u = rng();
      if (u < 0.35) return lo + rng() * (mean - lo);
      if (u < 0.85) return mean + (rng() - 0.5) * sd;
      return mean + rng() * (hi - mean);
    }
  }
}

// ---------------------------------------------------------------------------
// 2. RECOVERY PATH INTENSITY FUNCTION (3, 6, 12, 24, 36 MONTHS)
// ---------------------------------------------------------------------------

export function recoveryWeightAtMonth(
  month: number,
  horizonMonths: number,
  profile: string,
  durationMonths = 6
): number {
  const m = Math.max(1, month);
  const dur = Math.max(2, Math.min(horizonMonths, durationMonths));

  switch (profile) {
    case 'V_SHAPED': {
      // Peaks sharply around month 2-3 then recovers swiftly
      const peak = Math.max(2, Math.round(dur * 0.4));
      if (m <= peak) return m / peak;
      return Math.max(0.1, 1 - ((m - peak) / Math.max(2, dur - peak + 2)) * 0.9);
    }
    case 'U_SHAPED': {
      // Builds to plateau and recovers slowly over second half
      const onset = Math.max(2, Math.round(dur * 0.35));
      const endPlateau = Math.max(onset + 2, Math.round(dur * 0.85));
      if (m <= onset) return m / onset;
      if (m <= endPlateau) return 1.0;
      return Math.max(0.25, 1 - ((m - endPlateau) / Math.max(3, horizonMonths - endPlateau + 2)) * 0.75);
    }
    case 'L_SHAPED': {
      // Persistent structural regime shift
      const ramp = Math.max(2, Math.round(dur * 0.4));
      return m <= ramp ? m / ramp : 0.95;
    }
    default: // GRADUAL_LINEAR / STEP_PERSISTENT
      return Math.min(1.0, 0.35 + (m / Math.max(1, horizonMonths)) * 0.65);
  }
}

// ---------------------------------------------------------------------------
// 3. CORE BUSINESS IMPACT EVALUATOR (COMPANY-SPECIFIC + BUDGET INTEGRATION)
// ---------------------------------------------------------------------------

function computeBusinessImpactVector(params: {
  industryCode: string;
  entityId: string;
  shocks: {
    gdpDeltaPct: number;
    inflationDeltaPct: number;
    rateDeltaPct: number;
    fxDeltaPct: number;
    commodityDeltaPct: number;
    wageDeltaPct: number;
    freightDeltaPct: number;
    creditDeltaPct: number;
  };
  conditionalMultiplier: number;
  hedgeRatioPct?: number;
}) {
  const { industryCode, entityId, shocks, conditionalMultiplier } = params;
  const coeff = resolveIndustryCoefficients(industryCode, entityId);
  const baseline = loadEnterpriseFinancialBaseline(entityId);

  const compRows = db.prepare(
    entityId !== 'ALL' ? `SELECT * FROM company_exposures WHERE entity_id = ?` : `SELECT * FROM company_exposures`
  ).all(...(entityId !== 'ALL' ? [entityId] : [])) as any[];

  const avgHedgePct = params.hedgeRatioPct ?? (
    compRows.length > 0
      ? compRows.reduce((s, r) => s + Number(r.hedge_ratio_pct || 0), 0) / compRows.length
      : 15
  );
  const unhedged = 1 - Math.max(0, Math.min(1, avgHedgePct / 100));

  const usingProxy = baseline.revenue <= 0;
  const baseRevenue = usingProxy ? 120_000_000_000 : baseline.revenue;
  const baseCogs = usingProxy ? 78_000_000_000 : baseline.cogs;
  const baseOpex = usingProxy ? 22_000_000_000 : baseline.operatingExpenses;
  const baseDepreciation = roundIdr(baseCogs * 0.045 + baseOpex * 0.06);
  const baseDebt = baseline.totalDebtIdr > 0 ? baseline.totalDebtIdr : 42_000_000_000;
  const baseInterest = baseline.annualDebtInterestIdr > 0
    ? baseline.annualDebtInterestIdr + baseline.annualLeaseInterestIdr
    : roundIdr(baseDebt * 0.0875);
  const baseCash = baseline.totalCashIdr > 0 ? baseline.totalCashIdr : 24_000_000_000;
  const baseWc = baseline.workingCapital !== 0 ? baseline.workingCapital : 18_500_000_000;

  // Budget Integration (read-only lookup from budgets table)
  const budRow = db.prepare(
    entityId !== 'ALL'
      ? `SELECT COALESCE(SUM(approved_amount), 0) as app, COALESCE(SUM(actual_amount + committed_amount), 0) as cons FROM budgets WHERE entity_id = ?`
      : `SELECT COALESCE(SUM(approved_amount), 0) as app, COALESCE(SUM(actual_amount + committed_amount), 0) as cons FROM budgets`
  ).get(...(entityId !== 'ALL' ? [entityId] : [])) as { app: number; cons: number };

  const baseApprovedBudget = budRow.app > 0 ? budRow.app : roundIdr(baseCogs + baseOpex);

  const isProducer = ['MINING', 'PLANTATION', 'ENERGY', 'AGRICULTURE'].includes(industryCode.toUpperCase());

  // Revenue impact
  const revDemand = baseRevenue * Number(coeff.demand_elasticity) * (shocks.gdpDeltaPct / 100);
  const revRateDrag = baseRevenue * Number(coeff.credit_demand_sensitivity) * (-(shocks.rateDeltaPct * 0.008));
  const revComm = isProducer
    ? baseRevenue * Number(coeff.commodity_pass_through) * (shocks.commodityDeltaPct / 100) * 0.5
    : 0;
  const revFx = baseRevenue * (isProducer ? 0.5 : 0.14) * (shocks.fxDeltaPct / 100);
  const revenueDelta = roundIdr(revDemand + revRateDrag + revComm + revFx);

  // COGS impact (amplified if conditional cost pressure triggered)
  const fxCogs = baseCogs * Number(coeff.fx_import_share) * Number(coeff.fx_pass_through) * (shocks.fxDeltaPct / 100) * unhedged;
  const infCogs = baseCogs * Number(coeff.material_share_of_cogs) * Number(coeff.inflation_cost_pass_through) * (shocks.inflationDeltaPct / 100);
  const commCogs = baseCogs * Number(coeff.energy_share_of_cogs) * Number(coeff.commodity_pass_through) * (shocks.commodityDeltaPct / 100);
  const freightCogs = baseCogs * Number(coeff.logistics_share_of_cogs) * Number(coeff.freight_pass_through) * (shocks.freightDeltaPct / 100);
  const cogsDelta = roundIdr((fxCogs + infCogs + commCogs + freightCogs) * conditionalMultiplier);

  // OPEX impact
  const wageOpex = baseOpex * Number(coeff.wage_share_of_opex) * ((shocks.wageDeltaPct + Math.max(0, shocks.inflationDeltaPct) * Number(coeff.wage_pass_through) * 0.4) / 100);
  const genOpex = baseOpex * (1 - Number(coeff.wage_share_of_opex)) * Number(coeff.inflation_cost_pass_through) * (shocks.inflationDeltaPct / 100) * 0.55;
  const opexDelta = roundIdr((wageOpex + genOpex) * conditionalMultiplier);

  const projRev = roundIdr(baseRevenue + revenueDelta);
  const projCogs = roundIdr(baseCogs + cogsDelta);
  const projOpex = roundIdr(baseOpex + opexDelta);

  const baseGp = roundIdr(baseRevenue - baseCogs);
  const projGp = roundIdr(projRev - projCogs);
  const gpDelta = roundIdr(projGp - baseGp);

  const baseEbitda = roundIdr(baseGp - baseOpex);
  const projEbitda = roundIdr(projGp - projOpex);
  const ebitdaDelta = roundIdr(projEbitda - baseEbitda);

  const baseEbit = roundIdr(baseEbitda - baseDepreciation);
  const projEbit = roundIdr(projEbitda - baseDepreciation);
  const ebitDelta = roundIdr(projEbit - baseEbit);

  // Debt Service & Interest
  const floatingDebt = baseDebt * Number(coeff.floating_debt_share);
  const rateInterestDelta = roundIdr(floatingDebt * (shocks.rateDeltaPct * Number(coeff.rate_debt_pass_through) / 100));
  const fxDebtReval = roundIdr(baseDebt * 0.12 * (shocks.fxDeltaPct / 100) * unhedged * 0.25);
  const debtServiceDelta = roundIdr(rateInterestDelta + fxDebtReval);
  const projInterest = roundIdr(baseInterest + debtServiceDelta);

  const baseEbt = roundIdr(baseEbit - baseInterest);
  const projEbt = roundIdr(projEbit - projInterest);
  const ebtDelta = roundIdr(projEbt - baseEbt);

  const baseTax = Math.max(0, roundIdr(baseEbt * 0.22));
  const projTax = Math.max(0, roundIdr(projEbt * 0.22));
  const baseNetIncome = roundIdr(baseEbt - baseTax);
  const projNetIncome = roundIdr(projEbt - projTax);
  const netIncomeDelta = roundIdr(projNetIncome - baseNetIncome);

  // Working Capital & Liquidity
  const wcDelta = roundIdr(
    cogsDelta * 0.16 +
    baseWc * (Math.max(0, -shocks.creditDeltaPct) / 100) * 0.35 +
    (baseCogs / 12) * (Math.max(0, shocks.freightDeltaPct) / 100) * 0.35
  );
  const baseCashFlow = roundIdr(baseEbitda - baseInterest - baseTax);
  const projCashFlow = roundIdr(projEbitda - projInterest - projTax - wcDelta);
  const cashFlowDelta = roundIdr(projCashFlow - baseCashFlow);

  const projCashBalance = roundIdr(baseCash + cashFlowDelta);
  const monthlyBurn = Math.max(1, (projCogs + projOpex) / 12);
  const liquidityCoverageMonths = roundFinancial(projCashBalance / monthlyBurn, 2);

  // Budget Variance (positive = cost overrun vs budget)
  const budgetVarianceIdr = roundIdr(cogsDelta + opexDelta - (baseApprovedBudget * 0.02));
  const budgetVariancePct = baseApprovedBudget > 0 ? roundFinancial((budgetVarianceIdr / baseApprovedBudget) * 100, 2) : 0;

  return {
    baselineSource: usingProxy ? 'MODEL_PROXY_BASELINE' : 'EIOS_ACTUAL_LEDGER',
    baseline: {
      revenue: baseRevenue,
      cogs: baseCogs,
      grossProfit: baseGp,
      opex: baseOpex,
      ebitda: baseEbitda,
      ebit: baseEbit,
      ebt: baseEbt,
      netIncome: baseNetIncome,
      cashFlow: baseCashFlow,
      workingCapital: baseWc,
      debtService: baseInterest,
      cashBalance: baseCash,
    },
    projected: {
      revenue: projRev,
      cogs: projCogs,
      grossProfit: projGp,
      opex: projOpex,
      ebitda: projEbitda,
      ebit: projEbit,
      ebt: projEbt,
      netIncome: projNetIncome,
      cashFlow: projCashFlow,
      workingCapital: roundIdr(baseWc + wcDelta),
      debtService: projInterest,
      cashBalance: projCashBalance,
      liquidityCoverageMonths,
    },
    impacts: {
      revenueImpactIdr: revenueDelta,
      cogsImpactIdr: cogsDelta,
      grossProfitImpactIdr: gpDelta,
      opexImpactIdr: opexDelta,
      ebitdaImpactIdr: ebitdaDelta,
      ebitdaImpactPct: baseEbitda !== 0 ? roundFinancial((ebitdaDelta / Math.abs(baseEbitda)) * 100, 2) : 0,
      ebitImpactIdr: ebitDelta,
      ebtImpactIdr: ebtDelta,
      netIncomeImpactIdr: netIncomeDelta,
      cashFlowImpactIdr: cashFlowDelta,
      workingCapitalImpactIdr: wcDelta,
      debtServiceImpactIdr: debtServiceDelta,
      liquidityImpactIdr: roundIdr(projCashBalance - baseCash),
      budgetVarianceIdr,
      budgetVariancePct,
    },
  };
}

// ---------------------------------------------------------------------------
// 4. FULL SCENARIO SIMULATION ENGINE (8 METHODS + MULTI-PERIOD + MONTE CARLO)
// ---------------------------------------------------------------------------

export interface RunScenarioParams {
  scenarioId: string;
  simulationMethod?: SimulationMethod;
  distributionType?: DistributionType;
  iterations?: number;
  randomSeed?: number;
  horizonMonths?: number;
  historicalPreset?: '1998_ASIAN_FX' | '2008_GFC' | '2020_PANDEMIC' | '2022_INFLATION_HIKE';
  actorRole?: string;
}

export function runScenarioSimulationJob(params: RunScenarioParams) {
  const startMs = Date.now();
  const scen = db.prepare(`SELECT * FROM scenarios WHERE id = ?`).get(params.scenarioId) as any;
  if (!scen) throw new Error(`Scenario '${params.scenarioId}' tidak ditemukan.`);

  const method: SimulationMethod = params.simulationMethod || 'MONTE_CARLO';
  const dist: DistributionType = params.distributionType || 'NORMAL';
  const iterations = Math.max(100, Math.min(10_000, Number(params.iterations || 500)));
  const randomSeed = Number(params.randomSeed ?? 20261208);
  const horizonMonths = [3, 6, 12, 18, 24, 36].includes(Number(params.horizonMonths))
    ? Number(params.horizonMonths)
    : Number(scen.forecast_horizon_months || 12);

  const vars = db.prepare(`SELECT * FROM scenario_variables WHERE scenario_id = ?`).all(scen.id) as any[];
  const assumptions = db.prepare(`SELECT * FROM scenario_assumptions WHERE scenario_id = ?`).all(scen.id) as any[];
  const shocksList = db.prepare(`SELECT * FROM scenario_shocks WHERE scenario_id = ?`).all(scen.id) as any[];

  const jobId = `SJOB-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO scenario_simulation_jobs
    (id, scenario_id, simulation_method, distribution_type, iterations, random_seed, status, progress_pct, duration_ms, validation_status, created_by, started_at)
    VALUES (?, ?, ?, ?, ?, ?, 'RUNNING', 25, 0, 'VALIDATED', ?, ?)
  `).run(jobId, scen.id, method, dist, iterations, randomSeed, params.actorRole || 'CFO', now);

  try {
    // Helper to extract variable delta
    const varMap = new Map<string, any>(vars.map((v) => [v.variable_code, v]));
    const getDelta = (code: string) => Number(varMap.get(code)?.absolute_change ?? 0);
    const getScenVal = (code: string) => Number(varMap.get(code)?.scenario_value ?? 0);
    const getBaseVal = (code: string) => Number(varMap.get(code)?.baseline_value ?? 1);

    let gdpDeltaPct = getDelta('GDP_GROWTH');
    let inflationDeltaPct = getDelta('INFLATION');
    let rateDeltaPct = getDelta('INTEREST_RATE');
    const baseFx = Math.max(1, getBaseVal('EXCHANGE_RATE') || 15850);
    let fxDeltaPct = (getDelta('EXCHANGE_RATE') / baseFx) * 100;
    const baseComm = Math.max(1, getBaseVal('COMMODITY_PRICES') || 100);
    let commodityDeltaPct = (getDelta('COMMODITY_PRICES') / baseComm) * 100;
    let wageDeltaPct = getDelta('WAGE_GROWTH');
    const baseFrt = Math.max(1, getBaseVal('FREIGHT_RATES') || 2480);
    let freightDeltaPct = (getDelta('FREIGHT_RATES') / baseFrt) * 100;
    let creditDeltaPct = getDelta('CREDIT_GROWTH');

    // Mode 4: Linked Scenario inherits 50% of parent scenario deltas
    if (scen.modeling_mode === 'LINKED' && scen.parent_scenario_id) {
      const parentVars = db.prepare(`SELECT * FROM scenario_variables WHERE scenario_id = ?`).all(scen.parent_scenario_id) as any[];
      const pMap = new Map<string, any>(parentVars.map((v) => [v.variable_code, v]));
      gdpDeltaPct += Number(pMap.get('GDP_GROWTH')?.absolute_change ?? 0) * 0.5;
      inflationDeltaPct += Number(pMap.get('INFLATION')?.absolute_change ?? 0) * 0.5;
      rateDeltaPct += Number(pMap.get('INTEREST_RATE')?.absolute_change ?? 0) * 0.5;
      fxDeltaPct += (Number(pMap.get('EXCHANGE_RATE')?.absolute_change ?? 0) / baseFx) * 100 * 0.5;
    }

    // Historical Shock Preset Override
    if (method === 'HISTORICAL_SHOCK') {
      const hist = params.historicalPreset || '2022_INFLATION_HIKE';
      if (hist === '1998_ASIAN_FX') {
        gdpDeltaPct = -6.5; inflationDeltaPct = 14.0; rateDeltaPct = 6.0; fxDeltaPct = 45.0; commodityDeltaPct = 12; wageDeltaPct = 10; freightDeltaPct = 20; creditDeltaPct = -12;
      } else if (hist === '2008_GFC') {
        gdpDeltaPct = -2.4; inflationDeltaPct = 2.5; rateDeltaPct = 1.5; fxDeltaPct = 18.0; commodityDeltaPct = -30; wageDeltaPct = 1.5; freightDeltaPct = -25; creditDeltaPct = -8.5;
      } else if (hist === '2020_PANDEMIC') {
        gdpDeltaPct = -5.3; inflationDeltaPct = -1.2; rateDeltaPct = -1.25; fxDeltaPct = 9.5; commodityDeltaPct = -22; wageDeltaPct = -1.0; freightDeltaPct = 35; creditDeltaPct = -5.5;
      } else {
        // 2022 Inflation & Tightening Cycle
        gdpDeltaPct = -0.6; inflationDeltaPct = 3.2; rateDeltaPct = 2.25; fxDeltaPct = 8.5; commodityDeltaPct = 28; wageDeltaPct = 4.5; freightDeltaPct = 22; creditDeltaPct = -2.5;
      }
    } else if (method === 'DETERMINISTIC_STRESS') {
      gdpDeltaPct *= 1.65;
      inflationDeltaPct *= 1.65;
      rateDeltaPct *= 1.5;
      fxDeltaPct *= 1.65;
      commodityDeltaPct *= 1.5;
      freightDeltaPct *= 1.4;
    }

    // Mode 7: Conditional Scenario Trigger Check
    let conditionalMultiplier = 1.0;
    let conditionalTriggered = false;
    let conditionalRuleNote = 'Tidak ada kondisi pemicu aktif.';
    try {
      const rule = JSON.parse(scen.conditional_rule_json || '{}');
      if (rule.enabled && rule.variableCode) {
        const currentVal = getScenVal(rule.variableCode);
        const thresh = Number(rule.threshold ?? 5.0);
        const passed = rule.operator === '<' ? currentVal < thresh : currentVal > thresh;
        if (passed) {
          conditionalTriggered = true;
          conditionalMultiplier = 1.25;
          conditionalRuleNote = `TRIGGERED: ${rule.variableCode} (${currentVal}) ${rule.operator || '>'} ${thresh} -> Pengali tekanan biaya 1.25x aktif.`;
        } else {
          conditionalRuleNote = `STANDBY: ${rule.variableCode} (${currentVal}) belum melampaui ambang ${thresh}.`;
        }
      }
    } catch {
      // ignore malformed conditional rule
    }

    const baseShocks = {
      gdpDeltaPct,
      inflationDeltaPct,
      rateDeltaPct,
      fxDeltaPct,
      commodityDeltaPct,
      wageDeltaPct,
      freightDeltaPct,
      creditDeltaPct,
    };

    const bizImpact = computeBusinessImpactVector({
      industryCode: scen.industry_code,
      entityId: scen.entity_id,
      shocks: baseShocks,
      conditionalMultiplier,
    });

    // Multi-Period Trajectory across 3, 6, 12, 24, 36M (or selected horizon)
    const milestones = [1, 3, 6, 12, 18, 24, 36].filter((m) => m <= Math.max(12, horizonMonths));
    if (!milestones.includes(horizonMonths)) milestones.push(horizonMonths);
    const orderedMonths = Array.from(new Set(milestones)).sort((a, b) => a - b);

    const rng = createSeededRng(randomSeed);
    const ebitdaSamples: number[] = [];
    const cashFlowSamples: number[] = [];

    // Monte Carlo & Correlated Sampling
    for (let i = 0; i < iterations; i++) {
      // Common macro factor for correlated variable simulation
      const commonMacroShock = sampleStandardNormal(rng);
      const draw = (code: string, meanDelta: number, defaultSd: number, corrToMacro: number) => {
        const v = varMap.get(code);
        const sd = Number(v?.std_dev ?? defaultSd);
        const sampled = sampleDistribution({
          rng,
          distribution: dist,
          mean: meanDelta,
          stdDev: sd,
          minVal: v?.min_val != null ? Number(v.min_val) - Number(v.baseline_value) : undefined,
          maxVal: v?.max_val != null ? Number(v.max_val) - Number(v.baseline_value) : undefined,
        });
        if (method === 'CORRELATED_VARIABLE') {
          return meanDelta + corrToMacro * commonMacroShock * sd + (1 - Math.abs(corrToMacro)) * (sampled - meanDelta);
        }
        return sampled;
      };

      const sGdp = draw('GDP_GROWTH', gdpDeltaPct, 0.9, -0.55);
      const sInf = draw('INFLATION', inflationDeltaPct, 1.1, 0.65);
      const sRate = draw('INTEREST_RATE', rateDeltaPct, 0.75, 0.60);
      const sFx = (draw('EXCHANGE_RATE', (fxDeltaPct / 100) * baseFx, 680, 0.58) / baseFx) * 100;
      const sComm = (draw('COMMODITY_PRICES', (commodityDeltaPct / 100) * baseComm, 14, 0.45) / baseComm) * 100;

      const simOut = computeBusinessImpactVector({
        industryCode: scen.industry_code,
        entityId: scen.entity_id,
        shocks: {
          gdpDeltaPct: sGdp,
          inflationDeltaPct: sInf,
          rateDeltaPct: sRate,
          fxDeltaPct: sFx,
          commodityDeltaPct: sComm,
          wageDeltaPct,
          freightDeltaPct,
          creditDeltaPct,
        },
        conditionalMultiplier,
      });
      ebitdaSamples.push(simOut.projected.ebitda);
      cashFlowSamples.push(simOut.projected.cashFlow);
    }

    ebitdaSamples.sort((a, b) => a - b);
    cashFlowSamples.sort((a, b) => a - b);
    const pctAt = (arr: number[], p: number) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor((arr.length - 1) * p)))];
    const meanArr = (arr: number[]) => arr.reduce((s, v) => s + v, 0) / Math.max(1, arr.length);
    const ebitdaMean = roundIdr(meanArr(ebitdaSamples));
    const ebitdaStd = roundIdr(Math.sqrt(ebitdaSamples.reduce((s, v) => s + Math.pow(v - ebitdaMean, 2), 0) / Math.max(1, ebitdaSamples.length)));

    // 10-bin histogram for Monte Carlo Distribution chart
    const minBin = ebitdaSamples[0];
    const maxBin = ebitdaSamples[ebitdaSamples.length - 1];
    const binSpan = Math.max(1, (maxBin - minBin) / 10);
    const histogram = Array.from({ length: 10 }, (_, idx) => {
      const lo = minBin + idx * binSpan;
      const hi = idx === 9 ? maxBin + 1 : lo + binSpan;
      const count = ebitdaSamples.filter((x) => x >= lo && x < hi).length;
      return {
        label: `${Math.round((lo + hi) / 2 / 1e9)}M`,
        midpointIdr: roundIdr((lo + hi) / 2),
        frequency: count,
        probabilityPct: roundFinancial((count / iterations) * 100, 1),
      };
    });

    // Multi-Period Trajectory + Fan Chart bands
    const shockDuration = shocksList[0]?.duration_months ?? Math.min(horizonMonths, 8);
    db.prepare(`DELETE FROM scenario_paths WHERE scenario_id = ?`).run(scen.id);
    const insPath = db.prepare(`
      INSERT INTO scenario_paths (id, scenario_id, horizon_month, period_label, shock_intensity_factor, macro_trajectory_json, business_trajectory_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const multiPeriod = orderedMonths.map((m) => {
      const intensity = scen.modeling_mode === 'STATIC' ? 1.0 : recoveryWeightAtMonth(m, horizonMonths, scen.recovery_profile, shockDuration);
      const scalePeriod = m / 12;
      const periodEbitda = roundIdr(bizImpact.baseline.ebitda * scalePeriod + bizImpact.impacts.ebitdaImpactIdr * intensity * scalePeriod);
      const periodRev = roundIdr(bizImpact.baseline.revenue * scalePeriod + bizImpact.impacts.revenueImpactIdr * intensity * scalePeriod);
      const periodCf = roundIdr(bizImpact.baseline.cashFlow * scalePeriod + bizImpact.impacts.cashFlowImpactIdr * intensity * scalePeriod);
      const bandWidth = Math.round(ebitdaStd * Math.sqrt(m / 12) * 1.645);

      const macroSnap = {
        gdp: roundFinancial(getBaseVal('GDP_GROWTH') + gdpDeltaPct * intensity, 2),
        inflation: roundFinancial(getBaseVal('INFLATION') + inflationDeltaPct * intensity, 2),
        rate: roundFinancial(getBaseVal('INTEREST_RATE') + rateDeltaPct * intensity, 2),
        fx: roundIdr(baseFx * (1 + (fxDeltaPct * intensity) / 100)),
      };
      const bizSnap = {
        revenue: periodRev,
        ebitda: periodEbitda,
        cashFlow: periodCf,
        p5Ebitda: roundIdr(periodEbitda - bandWidth),
        p95Ebitda: roundIdr(periodEbitda + bandWidth),
      };

      insPath.run(
        `SPATH-${scen.id}-M${m}`,
        scen.id,
        m,
        `M+${m}`,
        roundFinancial(intensity, 3),
        JSON.stringify(macroSnap),
        JSON.stringify(bizSnap)
      );

      return {
        month: m,
        periodLabel: `M+${m}`,
        intensityFactor: roundFinancial(intensity, 3),
        ...macroSnap,
        ...bizSnap,
        baselineEbitda: roundIdr(bizImpact.baseline.ebitda * scalePeriod),
      };
    });

    // Sensitivity / Tornado Analysis (One-at-a-Time)
    const drivers: Array<{ key: keyof typeof baseShocks; label: string; step: number }> = [
      { key: 'fxDeltaPct', label: 'USD/IDR (+/- 10%)', step: 10 },
      { key: 'inflationDeltaPct', label: 'Inflasi (+/- 2%)', step: 2 },
      { key: 'gdpDeltaPct', label: 'Pertumbuhan PDB (+/- 2%)', step: 2 },
      { key: 'commodityDeltaPct', label: 'Harga Komoditas (+/- 20%)', step: 20 },
      { key: 'rateDeltaPct', label: 'Suku Bunga (+/- 150 bps)', step: 1.5 },
      { key: 'wageDeltaPct', label: 'Kenaikan Upah (+/- 5%)', step: 5 },
      { key: 'freightDeltaPct', label: 'Tarif Freight (+/- 25%)', step: 25 },
    ];

    const sensitivityTornado = drivers.map((d) => {
      const up = computeBusinessImpactVector({
        industryCode: scen.industry_code,
        entityId: scen.entity_id,
        shocks: { ...baseShocks, [d.key]: baseShocks[d.key] + d.step },
        conditionalMultiplier,
      }).impacts.ebitdaImpactIdr;
      const dn = computeBusinessImpactVector({
        industryCode: scen.industry_code,
        entityId: scen.entity_id,
        shocks: { ...baseShocks, [d.key]: baseShocks[d.key] - d.step },
        conditionalMultiplier,
      }).impacts.ebitdaImpactIdr;
      return {
        driver: d.label,
        upsideEbitdaIdr: up,
        downsideEbitdaIdr: dn,
        spreadIdr: Math.abs(up - dn),
      };
    }).sort((a, b) => b.spreadIdr - a.spreadIdr);

    // Reverse Stress Testing (Find shock multiplier where EBITDA falls >= 25% or Cash Coverage < 1.5 mo)
    let reverseBreachMultiplier = 1.0;
    for (let mult = 0.5; mult <= 5.0; mult += 0.25) {
      const testOut = computeBusinessImpactVector({
        industryCode: scen.industry_code,
        entityId: scen.entity_id,
        shocks: {
          gdpDeltaPct: (gdpDeltaPct || -1.0) * mult,
          inflationDeltaPct: (inflationDeltaPct || 1.5) * mult,
          rateDeltaPct: (rateDeltaPct || 1.0) * mult,
          fxDeltaPct: (fxDeltaPct || 5.0) * mult,
          commodityDeltaPct: (commodityDeltaPct || 10.0) * mult,
          wageDeltaPct: (wageDeltaPct || 4.0) * mult,
          freightDeltaPct,
          creditDeltaPct,
        },
        conditionalMultiplier,
      });
      if (testOut.impacts.ebitdaImpactPct <= -25 || testOut.projected.liquidityCoverageMonths < 1.5) {
        reverseBreachMultiplier = mult;
        break;
      }
      reverseBreachMultiplier = mult;
    }

    const stressTesting = {
      method,
      conditionalTriggered,
      conditionalRuleNote,
      reverseStressBreachMultiplier: reverseBreachMultiplier,
      reverseStressThresholdNote: `EBITDA turun >=25% atau likuiditas <1.5 bulan terjadi pada ${reverseBreachMultiplier.toFixed(2)}x intensitas shock dasar.`,
      var95EbitdaIdr: pctAt(ebitdaSamples, 0.05),
      cvar95EbitdaIdr: roundIdr(meanArr(ebitdaSamples.slice(0, Math.max(1, Math.floor(iterations * 0.05))))),
    };

    // Mitigation Alternatives Tested
    const mitigationAlternatives = [
      {
        name: 'FX Forward Hedging (60% Impor Terproteksi)',
        ebitdaSavedIdr: roundIdr(
          computeBusinessImpactVector({ industryCode: scen.industry_code, entityId: scen.entity_id, shocks: baseShocks, conditionalMultiplier, hedgeRatioPct: 60 }).impacts.ebitdaImpactIdr -
          bizImpact.impacts.ebitdaImpactIdr
        ),
        feasibility: 'HIGH',
      },
      {
        name: 'Refinancing Utang ke Bunga Tetap (Rate Shock -50%)',
        ebitdaSavedIdr: roundIdr(Math.abs(bizImpact.impacts.debtServiceImpactIdr) * 0.5),
        feasibility: 'MEDIUM',
      },
      {
        name: 'Efisiensi OPEX & Pengendalian Belanja Modal (-8%)',
        ebitdaSavedIdr: roundIdr(bizImpact.projected.opex * 0.08),
        feasibility: 'HIGH',
      },
    ];

    const monteCarloOut = {
      distribution: dist,
      iterations,
      randomSeed,
      ebitdaMeanIdr: ebitdaMean,
      ebitdaStdDevIdr: ebitdaStd,
      p5EbitdaIdr: pctAt(ebitdaSamples, 0.05),
      p25EbitdaIdr: pctAt(ebitdaSamples, 0.25),
      p50EbitdaIdr: pctAt(ebitdaSamples, 0.50),
      p75EbitdaIdr: pctAt(ebitdaSamples, 0.75),
      p95EbitdaIdr: pctAt(ebitdaSamples, 0.95),
      p5CashFlowIdr: pctAt(cashFlowSamples, 0.05),
      p50CashFlowIdr: pctAt(cashFlowSamples, 0.50),
      p95CashFlowIdr: pctAt(cashFlowSamples, 0.95),
      histogram,
    };

    const resultId = `SRES-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
    const executedAt = new Date().toISOString();
    const durationMs = Math.max(1, Date.now() - startMs);

    const outputSummary = {
      scenarioId: scen.id,
      scenarioCode: scen.scenario_code,
      scenarioName: scen.name,
      category: scen.scenario_category,
      modelingMode: scen.modeling_mode,
      industryCode: scen.industry_code,
      horizonMonths,
      probabilityPct: scen.probability_assumption_pct,
      ebitdaImpactIdr: bizImpact.impacts.ebitdaImpactIdr,
      ebitdaImpactPct: bizImpact.impacts.ebitdaImpactPct,
      revenueImpactIdr: bizImpact.impacts.revenueImpactIdr,
      cashFlowImpactIdr: bizImpact.impacts.cashFlowImpactIdr,
      netIncomeImpactIdr: bizImpact.impacts.netIncomeImpactIdr,
      budgetVarianceIdr: bizImpact.impacts.budgetVarianceIdr,
      liquidityCoverageMonths: bizImpact.projected.liquidityCoverageMonths,
      p50EbitdaIdr: monteCarloOut.p50EbitdaIdr,
      var95EbitdaIdr: stressTesting.var95EbitdaIdr,
    };

    db.prepare(`
      INSERT INTO scenario_simulation_results
      (id, job_id, scenario_id, model_version, random_seed, input_snapshot_json, assumption_snapshot_json, business_impact_json, multi_period_json, monte_carlo_json, stress_testing_json, sensitivity_tornado_json, mitigation_test_json, output_summary_json, validation_status, executed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VALIDATED', ?)
    `).run(
      resultId,
      jobId,
      scen.id,
      scen.model_version,
      randomSeed,
      JSON.stringify({ baseShocks, variables: vars }),
      JSON.stringify({ assumptions, conditionalRule: conditionalRuleNote, recoveryProfile: scen.recovery_profile }),
      JSON.stringify(bizImpact),
      JSON.stringify(multiPeriod),
      JSON.stringify(monteCarloOut),
      JSON.stringify(stressTesting),
      JSON.stringify(sensitivityTornado),
      JSON.stringify(mitigationAlternatives),
      JSON.stringify(outputSummary),
      executedAt
    );

    db.prepare(`
      UPDATE scenario_simulation_jobs
      SET status = 'COMPLETED', progress_pct = 100, duration_ms = ?, completed_at = ?
      WHERE id = ?
    `).run(durationMs, executedAt, jobId);

    writeAuditLog({
      actorRole: params.actorRole || 'CFO',
      action: 'RUN_SCENARIO_SIMULATION',
      objectType: 'ScenarioSimulationJob',
      objectId: jobId,
      newValue: { scenarioCode: scen.scenario_code, method, dist, iterations, randomSeed, ebitdaImpactIdr: bizImpact.impacts.ebitdaImpactIdr },
      reason: `Eksekusi simulasi skenario ${scen.name} (${method}/${dist})`,
    });

    return {
      jobId,
      resultId,
      scenario: scen,
      simulationMethod: method,
      distributionType: dist,
      iterations,
      randomSeed,
      durationMs,
      validationStatus: 'VALIDATED',
      executedAt,
      outputSummary,
      businessImpact: bizImpact,
      multiPeriod,
      monteCarlo: monteCarloOut,
      stressTesting,
      sensitivityTornado,
      mitigationAlternatives,
    };
  } catch (err: any) {
    db.prepare(`
      UPDATE scenario_simulation_jobs SET status = 'FAILED', error_message = ?, completed_at = ? WHERE id = ?
    `).run(err.message || 'Simulation error', new Date().toISOString(), jobId);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 5. SCENARIO COMPARISON ENGINE
// ---------------------------------------------------------------------------

export function compareScenarios(scenarioIds: string[], actorRole = 'CFO') {
  const uniqueIds = Array.from(new Set(scenarioIds)).filter(Boolean);
  if (uniqueIds.length < 2) {
    throw new Error('Pilih minimal 2 skenario untuk dibandingkan.');
  }

  const compared = uniqueIds.map((id) => {
    const scen = db.prepare(`SELECT * FROM scenarios WHERE id = ?`).get(id) as any;
    if (!scen) throw new Error(`Skenario ${id} tidak ditemukan.`);

    let latestRes = db.prepare(`SELECT * FROM scenario_simulation_results WHERE scenario_id = ? ORDER BY executed_at DESC LIMIT 1`).get(id) as any;
    if (!latestRes) {
      runScenarioSimulationJob({ scenarioId: id, iterations: 300, randomSeed: 20261208, actorRole });
      latestRes = db.prepare(`SELECT * FROM scenario_simulation_results WHERE scenario_id = ? ORDER BY executed_at DESC LIMIT 1`).get(id) as any;
    }

    const summary = JSON.parse(latestRes.output_summary_json);
    const biz = JSON.parse(latestRes.business_impact_json);
    const mp = JSON.parse(latestRes.multi_period_json);
    const mc = JSON.parse(latestRes.monte_carlo_json);

    return {
      scenarioId: id,
      scenarioCode: scen.scenario_code,
      name: scen.name,
      category: scen.scenario_category,
      probabilityPct: scen.probability_assumption_pct,
      summary,
      impacts: biz.impacts,
      projected: biz.projected,
      multiPeriod: mp,
      monteCarlo: mc,
    };
  });

  // Probability-weighted expected EBITDA across compared scenarios
  const totalProb = compared.reduce((s, c) => s + Number(c.probabilityPct || 0), 0);
  const probWeightedEbitdaIdr = totalProb > 0
    ? roundIdr(compared.reduce((s, c) => s + c.projected.ebitda * (Number(c.probabilityPct || 0) / totalProb), 0))
    : roundIdr(compared.reduce((s, c) => s + c.projected.ebitda, 0) / compared.length);

  // Heatmap matrix rows
  const heatmap = compared.map((c) => ({
    scenarioName: c.name,
    category: c.category,
    revenuePct: c.impacts.revenueImpactIdr !== 0 ? roundFinancial((c.impacts.revenueImpactIdr / Math.max(1, c.projected.revenue - c.impacts.revenueImpactIdr)) * 100, 1) : 0,
    ebitdaPct: c.impacts.ebitdaImpactPct,
    cashFlowIdr: c.impacts.cashFlowImpactIdr,
    budgetVariancePct: c.impacts.budgetVariancePct,
    liquidityMonths: c.projected.liquidityCoverageMonths,
  }));

  const compId = `SCMP-${Date.now()}`;
  db.prepare(`
    INSERT INTO scenario_comparisons (id, title, scenario_ids_json, comparison_metrics_json, heatmap_json, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    compId,
    `Comparison: ${compared.map((c) => c.scenarioCode).join(' vs ')}`,
    JSON.stringify(uniqueIds),
    JSON.stringify({ probWeightedEbitdaIdr, totalProbPct: totalProb }),
    JSON.stringify(heatmap),
    actorRole,
    new Date().toISOString()
  );

  return {
    id: compId,
    probWeightedEbitdaIdr,
    totalProbPct: totalProb,
    scenarios: compared,
    heatmap,
  };
}

// ---------------------------------------------------------------------------
// 6. STRUCTURED 10-QUESTION SCENARIO REPORT (SECTION B)
// ---------------------------------------------------------------------------

export function generateScenarioReport(scenarioId: string, actorRole = 'CFO') {
  const scen = db.prepare(`SELECT * FROM scenarios WHERE id = ?`).get(scenarioId) as any;
  if (!scen) throw new Error(`Skenario ${scenarioId} tidak ditemukan.`);

  let latestRes = db.prepare(`SELECT * FROM scenario_simulation_results WHERE scenario_id = ? ORDER BY executed_at DESC LIMIT 1`).get(scenarioId) as any;
  if (!latestRes) {
    runScenarioSimulationJob({ scenarioId, iterations: 500, randomSeed: 20261208, actorRole });
    latestRes = db.prepare(`SELECT * FROM scenario_simulation_results WHERE scenario_id = ? ORDER BY executed_at DESC LIMIT 1`).get(scenarioId) as any;
  }

  const biz = JSON.parse(latestRes.business_impact_json);
  const mc = JSON.parse(latestRes.monte_carlo_json);
  const mp = JSON.parse(latestRes.multi_period_json);
  const tornado = JSON.parse(latestRes.sensitivity_tornado_json);
  const mitigs = JSON.parse(latestRes.mitigation_test_json);
  const inputSnap = JSON.parse(latestRes.input_snapshot_json);
  const sh = inputSnap.baseShocks || {};

  const tenQuestions = [
    { no: 1, question: 'Apa yang terjadi jika inflasi meningkat?', answer: `Dengan asumsi Δ inflasi ${sh.inflationDeltaPct ?? 0}%, tekanan biaya material COGS dan penyesuaian upah OPEX berubah sebesar ${((biz.impacts.cogsImpactIdr + biz.impacts.opexImpactIdr) / 1e9).toFixed(2)} Miliar IDR.` },
    { no: 2, question: 'Apa yang terjadi jika suku bunga berubah?', answer: `Perubahan suku bunga ${sh.rateDeltaPct ?? 0}% menggeser beban bunga utang mengambang (Debt Service Δ Rp ${(biz.impacts.debtServiceImpactIdr / 1e9).toFixed(2)} M) dan menekan permintaan kredit.` },
    { no: 3, question: 'Bagaimana dampak pelemahan rupiah?', answer: `Pergeseran kurs USD/IDR ${(sh.fxDeltaPct ?? 0).toFixed(1)}% menaikkan biaya impor (yang tidak di-hedging) sekaligus memicu penyesuaian nilai ekspor dan kewajiban valas.` },
    { no: 4, question: 'Bagaimana dampak kenaikan harga komoditas?', answer: `Shock harga komoditas ${(sh.commodityDeltaPct ?? 0).toFixed(1)}% berdampak berbeda sesuai struktur sektor ${scen.industry_code} (input energi vs pendapatan produsen).` },
    { no: 5, question: 'Bagaimana dampak resesi / perlambatan global?', answer: `Kontraksi permintaan PDB ${(sh.gdpDeltaPct ?? 0).toFixed(1)}% mengurangi volume penjualan sebesar Rp ${(biz.impacts.revenueImpactIdr / 1e9).toFixed(2)} M dan meningkatkan kebutuhan modal kerja.` },
    { no: 6, question: 'Bagaimana kombinasi beberapa shock memengaruhi bisnis?', answer: `Kombinasi multi-variabel skenario ${scen.name} menghasilkan perubahan EBITDA gabungan sebesar ${biz.impacts.ebitdaImpactPct}% (Rp ${(biz.impacts.ebitdaImpactIdr / 1e9).toFixed(2)} M).` },
    { no: 7, question: 'Apa dampaknya terhadap revenue, cost, margin, dan cash flow?', answer: `Revenue Δ Rp ${(biz.impacts.revenueImpactIdr / 1e9).toFixed(2)} M, COGS Δ Rp ${(biz.impacts.cogsImpactIdr / 1e9).toFixed(2)} M, Laba Bersih Δ Rp ${(biz.impacts.netIncomeImpactIdr / 1e9).toFixed(2)} M, Arus Kas Δ Rp ${(biz.impacts.cashFlowImpactIdr / 1e9).toFixed(2)} M, Varians Anggaran ${biz.impacts.budgetVariancePct}%.` },
    { no: 8, question: 'Bagaimana skenario berkembang selama 3, 6, 12, 24, dan 36 bulan?', answer: `Pola pemulihan ${scen.recovery_profile}: ` + mp.map((p: any) => `${p.periodLabel}: EBITDA Rp ${(p.ebitda / 1e9).toFixed(2)} M`).join(' | ') },
    { no: 9, question: 'Seberapa sensitif hasil terhadap perubahan asumsi?', answer: `Penggerak paling sensitif adalah ${tornado[0]?.driver || 'USD/IDR'} (rentang spread Rp ${((tornado[0]?.spreadIdr || 0) / 1e9).toFixed(2)} M). Rentang Monte Carlo P5–P95: Rp ${(mc.p5EbitdaIdr / 1e9).toFixed(2)} M hingga Rp ${(mc.p95EbitdaIdr / 1e9).toFixed(2)} M (Seed ${latestRes.random_seed}).` },
    { no: 10, question: 'Apa alternatif mitigasi yang dapat diuji?', answer: mitigs.map((m: any) => `${m.name} (potensi selamatkan EBITDA Rp ${(m.ebitdaSavedIdr / 1e9).toFixed(2)} M)`).join('; ') },
  ];

  const reportId = `SREP-${Date.now()}`;
  const reportCode = `RPT-SLAB-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 899))}`;
  const execSummary = `Laporan Skenario ${scen.name} (${scen.scenario_code}) memproyeksikan EBITDA Rp ${(biz.projected.ebitda / 1e9).toFixed(2)} M (${biz.impacts.ebitdaImpactPct}%) dan cakupan likuiditas ${biz.projected.liquidityCoverageMonths} bulan pada horizon ${scen.forecast_horizon_months} bulan.`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO scenario_reports
    (id, report_code, scenario_id, result_id, title, executive_summary, ten_questions_json, mitigation_recommendations_json, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    reportId,
    reportCode,
    scen.id,
    latestRes.id,
    `Executive Scenario Report: ${scen.name}`,
    execSummary,
    JSON.stringify(tenQuestions),
    JSON.stringify(mitigs),
    actorRole,
    now
  );

  return {
    id: reportId,
    report_code: reportCode,
    scenario_id: scen.id,
    result_id: latestRes.id,
    title: `Executive Scenario Report: ${scen.name}`,
    executive_summary: execSummary,
    ten_questions: tenQuestions,
    mitigation_recommendations: mitigs,
    created_at: now,
  };
}
