import { roundFinancial, roundIdr } from '../engines.ts';

export type CashflowBasis = 'NOMINAL' | 'REAL';
export type TaxBasis = 'AFTER_TAX' | 'PRE_TAX';
export type LeverageBasis = 'UNLEVERED' | 'LEVERED';
export type EquityMethod = 'CAPM' | 'BUILD_UP' | 'DIVIDEND_GROWTH';

export interface CashflowYearInput {
  periodYear: number;
  capexIdr: number;
  revenueIdr: number;
  opexIdr: number;
  depreciationIdr: number;
  workingCapitalDeltaIdr: number;
  interestIdr: number;
  unitVolume?: number;
  unitPriceIdr?: number;
  variableCostPerUnitIdr?: number;
  fixedCostIdr?: number;
}

export interface ProjectScheduleRow extends CashflowYearInput {
  ebitdaIdr: number;
  ebitIdr: number;
  taxIdr: number;
  freeCashFlowIdr: number;
  cumulativeFcfIdr: number;
  discountedFcfIdr: number;
  cumulativeDiscountedFcfIdr: number;
}

export interface WaccInput {
  equityMethod: EquityMethod;
  cashflowBasis: CashflowBasis;
  currency?: string;
  riskFreeRatePct: number;
  equityRiskPremiumPct: number;
  beta: number;
  countryRiskPremiumPct?: number;
  altEquityPremiumPct?: number;
  dividendYieldPct?: number;
  dividendGrowthPct?: number;
  pretaxCostOfDebtPct: number;
  taxRatePct: number;
  debtWeightPct: number;
  inflationRatePct?: number;
}

export function calcWaccAndCostOfCapital(input: WaccInput) {
  const rf = Number(input.riskFreeRatePct || 0);
  const erp = Number(input.equityRiskPremiumPct || 0);
  const beta = Number(input.beta || 1);
  const crp = Number(input.countryRiskPremiumPct || 0);
  const altPrem = Number(input.altEquityPremiumPct || 0);
  const divY = Number(input.dividendYieldPct || 0);
  const divG = Number(input.dividendGrowthPct || 0);
  const kdPre = Number(input.pretaxCostOfDebtPct || 0);
  const tax = Math.min(60, Math.max(0, Number(input.taxRatePct ?? 22)));
  const wd = Math.min(95, Math.max(0, Number(input.debtWeightPct || 0))) / 100;
  const we = 1 - wd;

  let costOfEquityPct = 0;
  let equityFormulaUsed = '';
  if (input.equityMethod === 'DIVIDEND_GROWTH') {
    costOfEquityPct = divY + divG;
    equityFormulaUsed = `Ke = D1/P0 (${divY}%) + g (${divG}%)`;
  } else if (input.equityMethod === 'BUILD_UP') {
    costOfEquityPct = rf + beta * erp + crp + altPrem;
    equityFormulaUsed = `Ke = Rf (${rf}%) + Beta (${beta}) * ERP (${erp}%) + CRP (${crp}%) + Alpha (${altPrem}%)`;
  } else {
    costOfEquityPct = rf + beta * erp + crp;
    equityFormulaUsed = `Ke = Rf (${rf}%) + Beta (${beta}) * ERP (${erp}%) + CRP (${crp}%)`;
  }

  const afterTaxKdPct = kdPre * (1 - tax / 100);
  const nominalWaccPct = we * costOfEquityPct + wd * afterTaxKdPct;
  const infl = Number(input.inflationRatePct ?? 2.8) / 100;
  const effectiveWaccPct =
    input.cashflowBasis === 'REAL'
      ? ((1 + nominalWaccPct / 100) / (1 + infl) - 1) * 100
      : nominalWaccPct;

  // 5x5 Sensitivity Matrix: Debt Weight (wd) vs Risk-Free / Kd Shift (bps)
  const rateShiftsBps = [-100, -50, 0, 50, 100];
  const debtWeights = [20, 30, 40, 50, 60];
  const sensitivityMatrix = debtWeights.map((dw) => ({
    debtWeightPct: dw,
    cells: rateShiftsBps.map((bps) => {
      const shiftPct = bps / 100;
      const keAdj = costOfEquityPct + shiftPct * 0.7;
      const kdAdj = Math.max(1, kdPre + shiftPct) * (1 - tax / 100);
      const w = (1 - dw / 100) * keAdj + (dw / 100) * kdAdj;
      const wAdj = input.cashflowBasis === 'REAL' ? ((1 + w / 100) / (1 + infl) - 1) * 100 : w;
      return {
        rateShiftBps: bps,
        waccPct: roundFinancial(wAdj, 2),
      };
    }),
  }));

  return {
    equityMethod: input.equityMethod,
    cashflowBasis: input.cashflowBasis,
    equityFormulaUsed,
    costOfEquityPct: roundFinancial(costOfEquityPct, 2),
    pretaxCostOfDebtPct: roundFinancial(kdPre, 2),
    afterTaxCostOfDebtPct: roundFinancial(afterTaxKdPct, 2),
    debtWeightPct: roundFinancial(wd * 100, 1),
    equityWeightPct: roundFinancial(we * 100, 1),
    nominalWaccPct: roundFinancial(nominalWaccPct, 2),
    waccPct: roundFinancial(effectiveWaccPct, 2),
    sensitivityMatrix,
  };
}

export function buildProjectCashFlowSchedule(params: {
  years: CashflowYearInput[];
  discountRatePct: number;
  taxRatePct: number;
  inflationRatePct: number;
  cashflowBasis: CashflowBasis;
  taxBasis: TaxBasis;
  leverageBasis: LeverageBasis;
  terminalValueIdr?: number;
}): { schedule: ProjectScheduleRow[]; cashflowStream: number[] } {
  const r = Number(params.discountRatePct || 0) / 100;
  const taxRate = Math.min(60, Math.max(0, Number(params.taxRatePct ?? 22))) / 100;
  const infl = Number(params.inflationRatePct ?? 2.8) / 100;
  const n = params.years.length;

  let cumFcf = 0;
  let cumDiscFcf = 0;
  const schedule: ProjectScheduleRow[] = [];

  for (let i = 0; i < n; i++) {
    const yr = params.years[i];
    const t = yr.periodYear;
    const isTerminal = i === n - 1 && (params.terminalValueIdr || 0) > 0;
    const deflator = params.cashflowBasis === 'REAL' && t > 0 ? Math.pow(1 + infl, t) : 1;

    const rev = yr.revenueIdr / deflator;
    const opx = yr.opexIdr / deflator;
    const dep = yr.depreciationIdr / deflator;
    const capex = yr.capexIdr / deflator;
    const dWc = yr.workingCapitalDeltaIdr / deflator;
    const interest = yr.interestIdr / deflator;
    const tv = isTerminal ? (params.terminalValueIdr || 0) / deflator : 0;

    const ebitda = rev - opx;
    const ebit = ebitda - dep;
    const taxableIncome = params.leverageBasis === 'LEVERED' ? ebit - interest : ebit;
    const tax = params.taxBasis === 'AFTER_TAX' ? Math.max(0, taxableIncome * taxRate) : 0;

    const operatingCf =
      params.leverageBasis === 'LEVERED'
        ? ebit - interest - tax + dep
        : ebit - tax + dep;

    const fcf = roundIdr(operatingCf - capex - dWc + tv);
    cumFcf = roundIdr(cumFcf + fcf);
    const discFcf = roundIdr(fcf / Math.pow(1 + r, t));
    cumDiscFcf = roundIdr(cumDiscFcf + discFcf);

    schedule.push({
      ...yr,
      revenueIdr: roundIdr(rev),
      opexIdr: roundIdr(opx),
      depreciationIdr: roundIdr(dep),
      capexIdr: roundIdr(capex),
      workingCapitalDeltaIdr: roundIdr(dWc),
      interestIdr: roundIdr(interest),
      ebitdaIdr: roundIdr(ebitda),
      ebitIdr: roundIdr(ebit),
      taxIdr: roundIdr(tax),
      freeCashFlowIdr: fcf,
      cumulativeFcfIdr: cumFcf,
      discountedFcfIdr: discFcf,
      cumulativeDiscountedFcfIdr: cumDiscFcf,
    });
  }

  return {
    schedule,
    cashflowStream: schedule.map((s) => s.freeCashFlowIdr),
  };
}

export function calcNpv(cashflows: number[], discountRatePct: number): number {
  const r = discountRatePct / 100;
  let total = 0;
  for (let t = 0; t < cashflows.length; t++) {
    total += cashflows[t] / Math.pow(1 + r, t);
  }
  return roundIdr(total);
}

export function calcIrrWithSignCheck(cashflows: number[]): {
  irrPct: number | null;
  status: 'UNIQUE' | 'MULTIPLE_SIGN_CHANGES' | 'NO_REAL_IRR';
  signChanges: number;
  allRootsPct: number[];
  note: string;
} {
  const nonZero = cashflows.filter((c) => Math.abs(c) > 1e-6);
  let signChanges = 0;
  for (let i = 1; i < nonZero.length; i++) {
    if ((nonZero[i] > 0 && nonZero[i - 1] < 0) || (nonZero[i] < 0 && nonZero[i - 1] > 0)) {
      signChanges++;
    }
  }

  if (signChanges === 0) {
    return {
      irrPct: null,
      status: 'NO_REAL_IRR',
      signChanges,
      allRootsPct: [],
      note: 'Arus kas tidak mengalami perubahan tanda (semua positif atau semua negatif); IRR real tidak terdefinisi.',
    };
  }

  const npvAt = (rate: number) => {
    let acc = 0;
    for (let t = 0; t < cashflows.length; t++) {
      acc += cashflows[t] / Math.pow(1 + rate, t);
    }
    return acc;
  };

  // Scan interval [-0.85, 3.0] with step 0.01 to detect all sign crossings / roots
  const roots: number[] = [];
  let prevR = -0.85;
  let prevVal = npvAt(prevR);
  for (let r = -0.84; r <= 3.0; r += 0.01) {
    const val = npvAt(r);
    if (prevVal === 0 || (prevVal > 0 && val < 0) || (prevVal < 0 && val > 0)) {
      let lo = prevR;
      let hi = r;
      let vLo = prevVal;
      for (let iter = 0; iter < 60; iter++) {
        const mid = (lo + hi) / 2;
        const vMid = npvAt(mid);
        if (Math.abs(vMid) < 1e-4) {
          lo = mid;
          hi = mid;
          break;
        }
        if ((vLo > 0 && vMid > 0) || (vLo < 0 && vMid < 0)) {
          lo = mid;
          vLo = vMid;
        } else {
          hi = mid;
        }
      }
      const rootPct = roundFinancial(((lo + hi) / 2) * 100, 2);
      if (!roots.some((x) => Math.abs(x - rootPct) < 0.05)) {
        roots.push(rootPct);
      }
    }
    prevR = r;
    prevVal = val;
  }

  if (roots.length === 0) {
    return {
      irrPct: null,
      status: 'NO_REAL_IRR',
      signChanges,
      allRootsPct: [],
      note: 'Polinomial NPV tidak memotong sumbu nol pada rentang diskonto wajar (-85% s.d. +300%). Gunakan NPV & MIRR.',
    };
  }

  if (signChanges > 1 || roots.length > 1) {
    const primary = roots.find((x) => x > -50 && x < 200) ?? roots[0];
    return {
      irrPct: primary,
      status: 'MULTIPLE_SIGN_CHANGES',
      signChanges,
      allRootsPct: roots,
      note: `Terdeteksi ${signChanges} perubahan tanda arus kas (${roots.length} akar IRR: ${roots.map((r) => `${r}%`).join(', ')}). Gunakan MIRR dan NPV sebagai pengambil keputusan utama.`,
    };
  }

  return {
    irrPct: roots[0],
    status: 'UNIQUE',
    signChanges,
    allRootsPct: roots,
    note: 'Pola arus kas konvensional (1 perubahan tanda); IRR tunggal terkonvergensi.',
  };
}

export function calcMirr(cashflows: number[], financeRatePct: number, reinvestRatePct: number): number | null {
  if (cashflows.length < 2) return null;
  const n = cashflows.length - 1;
  const rf = financeRatePct / 100;
  const rr = reinvestRatePct / 100;

  let pvNeg = 0;
  let fvPos = 0;
  for (let t = 0; t <= n; t++) {
    const cf = cashflows[t];
    if (cf < 0) {
      pvNeg += Math.abs(cf) / Math.pow(1 + rf, t);
    } else if (cf > 0) {
      fvPos += cf * Math.pow(1 + rr, n - t);
    }
  }
  if (pvNeg <= 0 || fvPos <= 0) return null;
  const mirr = Math.pow(fvPos / pvNeg, 1 / n) - 1;
  return roundFinancial(mirr * 100, 2);
}

export function calcPaybackMetrics(cashflows: number[], discountRatePct: number): {
  paybackYears: number | null;
  discountedPaybackYears: number | null;
} {
  if (cashflows.length === 0) return { paybackYears: null, discountedPaybackYears: null };
  const r = discountRatePct / 100;

  let cumSimple = cashflows[0];
  let cumDisc = cashflows[0];
  let paybackYears: number | null = cumSimple >= 0 ? 0 : null;
  let discountedPaybackYears: number | null = cumDisc >= 0 ? 0 : null;

  for (let t = 1; t < cashflows.length; t++) {
    const prevSimple = cumSimple;
    cumSimple += cashflows[t];
    if (paybackYears === null && cumSimple >= 0 && cashflows[t] > 0) {
      paybackYears = roundFinancial(t - 1 + Math.abs(prevSimple) / cashflows[t], 2);
    }

    const discCf = cashflows[t] / Math.pow(1 + r, t);
    const prevDisc = cumDisc;
    cumDisc += discCf;
    if (discountedPaybackYears === null && cumDisc >= 0 && discCf > 0) {
      discountedPaybackYears = roundFinancial(t - 1 + Math.abs(prevDisc) / discCf, 2);
    }
  }

  return { paybackYears, discountedPaybackYears };
}

export function calcProfitabilityIndex(cashflows: number[], discountRatePct: number): number {
  if (cashflows.length === 0) return 0;
  const initialOutlay = Math.abs(cashflows[0]) > 0 ? Math.abs(cashflows[0]) : 1;
  const r = discountRatePct / 100;
  let pvFuture = 0;
  for (let t = 1; t < cashflows.length; t++) {
    pvFuture += cashflows[t] / Math.pow(1 + r, t);
  }
  return roundFinancial(pvFuture / initialOutlay, 3);
}

export function calcBreakEvenMetrics(params: {
  annualFixedCostIdr: number;
  unitPriceIdr: number;
  variableCostPerUnitIdr: number;
}) {
  const marginPerUnit = params.unitPriceIdr - params.variableCostPerUnitIdr;
  if (marginPerUnit <= 0 || params.unitPriceIdr <= 0) {
    return { breakEvenUnits: 0, breakEvenRevenueIdr: 0, contributionMarginPct: 0 };
  }
  const cmRatio = marginPerUnit / params.unitPriceIdr;
  const units = Math.ceil(params.annualFixedCostIdr / marginPerUnit);
  const revenue = roundIdr(params.annualFixedCostIdr / cmRatio);
  return {
    breakEvenUnits: units,
    breakEvenRevenueIdr: revenue,
    contributionMarginPct: roundFinancial(cmRatio * 100, 2),
  };
}

export interface AllocationCandidate {
  id: string;
  projectCode: string;
  name: string;
  entityId: string;
  capexIdr: number;
  npvIdr: number;
  irrPct: number | null;
  profitabilityIndex: number;
  paybackYears: number | null;
  strategicFitScore: number; // 0..100
  riskScore: number; // 0..100 (higher = riskier)
  dependencyProjectId?: string | null;
}

export function optimizeCapitalAllocation(params: {
  projects: AllocationCandidate[];
  capitalCeilingIdr: number;
  objectiveMode: 'MAX_NPV_OPTIMIZATION' | 'PI_RANKING' | 'MCDA_BALANCED' | 'IRR_BENCHMARK';
}) {
  const items = params.projects.slice(0, 18); // exact bitmask combinatorial limit
  const ceiling = Math.max(0, params.capitalCeilingIdr);

  const maxNpv = Math.max(1, ...items.map((p) => p.npvIdr));
  const maxPi = Math.max(1, ...items.map((p) => p.profitabilityIndex));

  const scoredItems = items.map((p) => {
    const mcdaScore =
      0.35 * (Math.max(0, p.npvIdr) / maxNpv) * 100 +
      0.25 * (Math.max(0, p.profitabilityIndex) / maxPi) * 100 +
      0.25 * p.strategicFitScore +
      0.15 * Math.max(0, 100 - p.riskScore);
    return { ...p, mcdaScore: roundFinancial(mcdaScore, 2) };
  });

  const runGreedy = (sorted: typeof scoredItems) => {
    const chosen: typeof scoredItems = [];
    const chosenIds = new Set<string>();
    let usedCapex = 0;
    for (const p of sorted) {
      if (p.dependencyProjectId && !chosenIds.has(p.dependencyProjectId)) continue;
      if (usedCapex + p.capexIdr <= ceiling && p.npvIdr > 0) {
        chosen.push(p);
        chosenIds.add(p.id);
        usedCapex += p.capexIdr;
      }
    }
    const totalNpv = chosen.reduce((s, c) => s + c.npvIdr, 0);
    return {
      chosen,
      usedCapex: roundIdr(usedCapex),
      totalNpv: roundIdr(totalNpv),
      weightedPi: usedCapex > 0 ? roundFinancial((totalNpv + usedCapex) / usedCapex, 3) : 0,
    };
  };

  // Exact 0/1 Knapsack integer optimization maximizing total portfolio NPV with dependency constraints
  let bestNpv = -1;
  let bestMask = 0;
  const n = scoredItems.length;
  const totalMasks = 1 << n;
  for (let mask = 0; mask < totalMasks; mask++) {
    let capex = 0;
    let npv = 0;
    let valid = true;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        const p = scoredItems[i];
        capex += p.capexIdr;
        if (capex > ceiling) {
          valid = false;
          break;
        }
        if (p.dependencyProjectId) {
          const depIdx = scoredItems.findIndex((x) => x.id === p.dependencyProjectId);
          if (depIdx >= 0 && !(mask & (1 << depIdx))) {
            valid = false;
            break;
          }
        }
        npv += p.npvIdr;
      }
    }
    if (valid && npv > bestNpv) {
      bestNpv = npv;
      bestMask = mask;
    }
  }
  const exactChosen = scoredItems.filter((_, i) => Boolean(bestMask & (1 << i)));
  const exactUsedCapex = exactChosen.reduce((s, c) => s + c.capexIdr, 0);
  const exactTotalNpv = exactChosen.reduce((s, c) => s + c.npvIdr, 0);

  const strategies = {
    MAX_NPV_OPTIMIZATION: {
      chosen: exactChosen,
      usedCapex: roundIdr(exactUsedCapex),
      totalNpv: roundIdr(exactTotalNpv),
      weightedPi: exactUsedCapex > 0 ? roundFinancial((exactTotalNpv + exactUsedCapex) / exactUsedCapex, 3) : 0,
    },
    PI_RANKING: runGreedy([...scoredItems].sort((a, b) => b.profitabilityIndex - a.profitabilityIndex)),
    MCDA_BALANCED: runGreedy([...scoredItems].sort((a, b) => b.mcdaScore - a.mcdaScore)),
    IRR_BENCHMARK: runGreedy([...scoredItems].sort((a, b) => (b.irrPct ?? -999) - (a.irrPct ?? -999))),
  };

  const activeResult = strategies[params.objectiveMode];
  const selectedIds = new Set(activeResult.chosen.map((c) => c.id));
  const rejected = scoredItems.filter((p) => !selectedIds.has(p.id));

  const irrGap = strategies.MAX_NPV_OPTIMIZATION.totalNpv - strategies.IRR_BENCHMARK.totalNpv;
  const rationaleSummary =
    irrGap > 0
      ? `Optimasi alokasi modal (${params.objectiveMode}) menghasilkan total NPV ${roundIdr(activeResult.totalNpv / 1e9)} M dengan utilisasi pagu ${roundFinancial((activeResult.usedCapex / Math.max(1, ceiling)) * 100, 1)}%. Pemeringkatan IRR semata tertinggal Rp ${roundIdr(irrGap / 1e9)} M karena mengabaikan skala investasi dan kendala pagu.`
      : `Portofolio terpilih memaksimalkan nilai penciptaan modal (Total NPV Rp ${roundIdr(activeResult.totalNpv / 1e9)} M) di bawah batas pagu modal dengan mempertimbangkan fit strategis dan profil risiko.`;

  return {
    objectiveMode: params.objectiveMode,
    capitalCeilingIdr: roundIdr(ceiling),
    selectedProjects: activeResult.chosen,
    rejectedProjects: rejected,
    totalCapexAllocatedIdr: activeResult.usedCapex,
    remainingBudgetIdr: roundIdr(Math.max(0, ceiling - activeResult.usedCapex)),
    totalPortfolioNpvIdr: activeResult.totalNpv,
    weightedPi: activeResult.weightedPi,
    rationaleSummary,
    strategyComparison: [
      { strategy: 'MAX_NPV_OPTIMIZATION (0/1 Knapsack)', ...strategies.MAX_NPV_OPTIMIZATION, count: strategies.MAX_NPV_OPTIMIZATION.chosen.length },
      { strategy: 'PI_RANKING (Capital Rationing)', ...strategies.PI_RANKING, count: strategies.PI_RANKING.chosen.length },
      { strategy: 'MCDA_BALANCED (Strategic + Risk + NPV)', ...strategies.MCDA_BALANCED, count: strategies.MCDA_BALANCED.chosen.length },
      { strategy: 'IRR_BENCHMARK (Highest IRR Only)', ...strategies.IRR_BENCHMARK, count: strategies.IRR_BENCHMARK.chosen.length },
    ],
  };
}

export function calcValuationAndEvBridge(params: {
  annualFcfsIdr: number[];
  waccPct: number;
  terminalGrowthPct: number;
  totalDebtIdr: number;
  cashAndEquivalentsIdr: number;
  ebitdaIdr: number;
  revenueIdr: number;
  netIncomeIdr: number;
  bookValueEquityIdr: number;
}) {
  const r = Math.max(0.02, params.waccPct / 100);
  const g = Math.min(r - 0.005, params.terminalGrowthPct / 100);
  const n = Math.max(1, params.annualFcfsIdr.length);

  let pvFcf = 0;
  for (let i = 0; i < n; i++) {
    pvFcf += params.annualFcfsIdr[i] / Math.pow(1 + r, i + 1);
  }
  const lastFcf = params.annualFcfsIdr[n - 1] || 0;
  const terminalValUndisc = (lastFcf * (1 + g)) / (r - g);
  const pvTerminal = terminalValUndisc / Math.pow(1 + r, n);
  const enterpriseValueIdr = roundIdr(pvFcf + pvTerminal);
  const netDebtIdr = roundIdr(params.totalDebtIdr - params.cashAndEquivalentsIdr);
  const equityValueIdr = roundIdr(enterpriseValueIdr - netDebtIdr);

  const waccRange = [params.waccPct - 1.5, params.waccPct - 0.75, params.waccPct, params.waccPct + 0.75, params.waccPct + 1.5];
  const gRange = [params.terminalGrowthPct - 1.0, params.terminalGrowthPct - 0.5, params.terminalGrowthPct, params.terminalGrowthPct + 0.5, params.terminalGrowthPct + 1.0];

  const sensitivityMatrix = waccRange.map((w) => ({
    waccPct: roundFinancial(w, 2),
    cells: gRange.map((gr) => {
      const rw = Math.max(0.02, w / 100);
      const rg = Math.min(rw - 0.005, gr / 100);
      let sPv = 0;
      for (let i = 0; i < n; i++) sPv += params.annualFcfsIdr[i] / Math.pow(1 + rw, i + 1);
      const sTv = ((lastFcf * (1 + rg)) / (rw - rg)) / Math.pow(1 + rw, n);
      return {
        terminalGrowthPct: roundFinancial(gr, 2),
        enterpriseValueIdr: roundIdr(sPv + sTv),
        equityValueIdr: roundIdr(sPv + sTv - netDebtIdr),
      };
    }),
  }));

  return {
    dcfPvFcfIdr: roundIdr(pvFcf),
    dcfPvTerminalIdr: roundIdr(pvTerminal),
    enterpriseValueIdr,
    totalDebtIdr: roundIdr(params.totalDebtIdr),
    cashAndEquivalentsIdr: roundIdr(params.cashAndEquivalentsIdr),
    netDebtIdr,
    equityValueIdr,
    evEbitdaMultiple: params.ebitdaIdr > 0 ? roundFinancial(enterpriseValueIdr / params.ebitdaIdr, 2) : 0,
    evRevenueMultiple: params.revenueIdr > 0 ? roundFinancial(enterpriseValueIdr / params.revenueIdr, 2) : 0,
    peRatio: params.netIncomeIdr > 0 ? roundFinancial(equityValueIdr / params.netIncomeIdr, 2) : 0,
    pbRatio: params.bookValueEquityIdr > 0 ? roundFinancial(equityValueIdr / params.bookValueEquityIdr, 2) : 0,
    sensitivityMatrix,
    consistencyNote:
      'Enterprise Value (EV) didiskonto menggunakan Unlevered FCF & WACC untuk seluruh penyedia modal; Equity Value = EV - Net Debt agar selaras dengan P/E dan P/B.',
  };
}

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

function sampleNormal(rand: () => number, std = 1): number {
  const u1 = Math.max(1e-10, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * std;
}

export function runInvestmentMonteCarlo(params: {
  initialInvestmentIdr: number;
  baseRevenuesIdr: number[];
  baseOpexIdr: number[];
  baseDepIdr: number[];
  baseWaccPct: number;
  taxRatePct: number;
  revenueShockPct?: number;
  opexShockPct?: number;
  rateDeltaBps?: number;
  iterations?: number;
  seed?: number;
}) {
  const nIter = Math.min(2500, Math.max(200, Number(params.iterations || 600)));
  const rand = mulberry32(params.seed ?? 20261210);
  const taxRate = (params.taxRatePct ?? 22) / 100;
  const revShift = 1 + (params.revenueShockPct ?? 0) / 100;
  const opxShift = 1 + (params.opexShockPct ?? 0) / 100;
  const waccMean = Math.max(2, params.baseWaccPct + (params.rateDeltaBps ?? 0) / 100);

  const npvs: number[] = [];
  for (let i = 0; i < nIter; i++) {
    const revMult = Math.max(0.5, revShift + sampleNormal(rand, 0.08));
    const opxMult = Math.max(0.6, opxShift + sampleNormal(rand, 0.06));
    const simWacc = Math.max(0.02, (waccMean + sampleNormal(rand, 0.9)) / 100);

    let pv = -Math.abs(params.initialInvestmentIdr);
    for (let t = 0; t < params.baseRevenuesIdr.length; t++) {
      const rev = params.baseRevenuesIdr[t] * revMult;
      const opx = params.baseOpexIdr[t] * opxMult;
      const dep = params.baseDepIdr[t] || 0;
      const ebit = rev - opx - dep;
      const tax = Math.max(0, ebit * taxRate);
      const fcf = ebit - tax + dep;
      pv += fcf / Math.pow(1 + simWacc, t + 1);
    }
    npvs.push(roundIdr(pv));
  }

  npvs.sort((a, b) => a - b);
  const pct = (q: number) => npvs[Math.min(nIter - 1, Math.max(0, Math.floor(nIter * q)))];
  const minNpv = npvs[0];
  const maxNpv = npvs[npvs.length - 1];
  const span = Math.max(1, maxNpv - minNpv);

  const histogram = Array.from({ length: 8 }, (_, idx) => {
    const lo = minNpv + (span * idx) / 8;
    const hi = minNpv + (span * (idx + 1)) / 8;
    const count = npvs.filter((v) => v >= lo && (idx === 7 ? v <= hi : v < hi)).length;
    return {
      label: `${Math.round((lo + hi) / 2 / 1e9)}M`,
      midpointIdr: roundIdr((lo + hi) / 2),
      count,
      probabilityPct: roundFinancial((count / nIter) * 100, 1),
    };
  });

  return {
    iterations: nIter,
    p5NpvIdr: pct(0.05),
    p25NpvIdr: pct(0.25),
    p50NpvIdr: pct(0.5),
    p75NpvIdr: pct(0.75),
    p95NpvIdr: pct(0.95),
    negativeNpvProbPct: roundFinancial((npvs.filter((v) => v < 0).length / nIter) * 100, 1),
    histogram,
  };
}

export function scoreInvestmentRisk(params: {
  likelihoodScore: number;
  impactScore: number;
  probabilityPct: number;
  exposureIdr: number;
  controlEffectivenessPct: number;
}) {
  const L = Math.min(5, Math.max(1, Math.round(params.likelihoodScore)));
  const I = Math.min(5, Math.max(1, Math.round(params.impactScore)));
  const ctrl = Math.min(95, Math.max(0, Number(params.controlEffectivenessPct || 0)));
  const inherentRiskScore = L * I;
  const residualRiskScore = roundFinancial(inherentRiskScore * (1 - ctrl / 100), 2);
  const expectedLossIdr = roundIdr((Math.min(100, Math.max(0, params.probabilityPct)) / 100) * params.exposureIdr);
  return {
    inherentRiskScore,
    residualRiskScore,
    expectedLossIdr,
    methodology: '5x5 Inherent Matrix (Likelihood * Impact), Residual = Inherent * (1 - Control Effectiveness %), Expected Loss = Probability * Exposure',
  };
}

export function appraiseFullProject(params: {
  initialInvestmentIdr: number;
  years: CashflowYearInput[];
  discountRatePct: number;
  financeRatePct: number;
  reinvestRatePct: number;
  taxRatePct: number;
  inflationRatePct: number;
  cashflowBasis: CashflowBasis;
  taxBasis: TaxBasis;
  leverageBasis: LeverageBasis;
  terminalValueIdr?: number;
}) {
  const { schedule } = buildProjectCashFlowSchedule({
    years: params.years,
    discountRatePct: params.discountRatePct,
    taxRatePct: params.taxRatePct,
    inflationRatePct: params.inflationRatePct,
    cashflowBasis: params.cashflowBasis,
    taxBasis: params.taxBasis,
    leverageBasis: params.leverageBasis,
    terminalValueIdr: params.terminalValueIdr,
  });

  const stream = [-Math.abs(params.initialInvestmentIdr), ...schedule.map((s) => s.freeCashFlowIdr)];
  const npvIdr = calcNpv(stream, params.discountRatePct);
  const irr = calcIrrWithSignCheck(stream);
  const mirrPct = calcMirr(stream, params.financeRatePct, params.reinvestRatePct);
  const payback = calcPaybackMetrics(stream, params.discountRatePct);
  const profitabilityIndex = calcProfitabilityIndex(stream, params.discountRatePct);

  const avgYr = schedule[Math.min(1, Math.max(0, schedule.length - 1))] || schedule[0];
  const bep = calcBreakEvenMetrics({
    annualFixedCostIdr: avgYr?.fixedCostIdr || avgYr?.opexIdr * 0.45 || 1_500_000_000,
    unitPriceIdr: avgYr?.unitPriceIdr || 5_000_000,
    variableCostPerUnitIdr: avgYr?.variableCostPerUnitIdr || 2_800_000,
  });

  // 1-way sensitivity grid for Discount Rate & Revenue
  const rateSensitivity = [-2, -1, 0, 1, 2].map((dRate) => {
    const r = Math.max(2, params.discountRatePct + dRate);
    return { discountRatePct: roundFinancial(r, 2), npvIdr: calcNpv(stream, r) };
  });

  return {
    cashflowBasis: params.cashflowBasis,
    taxBasis: params.taxBasis,
    leverageBasis: params.leverageBasis,
    discountRatePct: roundFinancial(params.discountRatePct, 2),
    schedule,
    cashflowStream: stream,
    npvIdr,
    irrPct: irr.irrPct,
    irrStatus: irr.status,
    irrNote: irr.note,
    irrAllRootsPct: irr.allRootsPct,
    mirrPct,
    paybackYears: payback.paybackYears,
    discountedPaybackYears: payback.discountedPaybackYears,
    profitabilityIndex,
    breakEvenUnits: bep.breakEvenUnits,
    breakEvenRevenueIdr: bep.breakEvenRevenueIdr,
    rateSensitivity,
    formulaVersion: 'INV-CALC-V1.0',
  };
}

export function runInvestmentFormulaVerificationSuite() {
  const sampleStream = [-10_000_000_000, 3_500_000_000, 4_200_000_000, 4_800_000_000, 5_000_000_000];
  const npvOut = calcNpv(sampleStream, 10);
  const irrOut = calcIrrWithSignCheck(sampleStream);
  const mirrOut = calcMirr(sampleStream, 8.5, 10.0);
  const piOut = calcProfitabilityIndex(sampleStream, 10);
  const waccOut = calcWaccAndCostOfCapital({
    equityMethod: 'CAPM',
    cashflowBasis: 'NOMINAL',
    riskFreeRatePct: 6.85,
    equityRiskPremiumPct: 5.5,
    beta: 1.1,
    countryRiskPremiumPct: 1.5,
    pretaxCostOfDebtPct: 9.0,
    taxRatePct: 22,
    debtWeightPct: 40,
  });
  const nonConventional = calcIrrWithSignCheck([-100, 230, -132]);

  return [
    { formulaId: 'INV-NPV-001', name: 'Net Present Value (NPV)', result: npvOut, passed: Math.abs(npvOut - 3_674_270_883) < 5000 },
    { formulaId: 'INV-IRR-001', name: 'IRR + Multi-Sign Detection', result: `${irrOut.irrPct}% / nonConv=${nonConventional.status}`, passed: irrOut.status === 'UNIQUE' && nonConventional.status === 'MULTIPLE_SIGN_CHANGES' },
    { formulaId: 'INV-MIRR-001', name: 'Modified IRR (MIRR)', result: mirrOut, passed: mirrOut !== null && mirrOut > 15 && mirrOut < 25 },
    { formulaId: 'INV-PI-001', name: 'Profitability Index (PI)', result: piOut, passed: Math.abs(piOut - 1.368) < 0.01 },
    { formulaId: 'INV-WACC-001', name: 'CAPM Cost of Equity & After-Tax WACC', result: waccOut.waccPct, passed: Math.abs(waccOut.waccPct - 11.45) < 0.1 },
  ];
}
