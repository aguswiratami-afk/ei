import { roundFinancial } from '../engines.ts';

export interface EconomicFormulaDefinition {
  code: string;
  version: string;
  effectiveDate: string;
  name: string;
  domain: string;
  equation: string;
  unit: string;
  description: string;
}

export const ECONOMIC_FORMULA_REGISTRY: EconomicFormulaDefinition[] = [
  { code: 'ECON-GDP-001', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Pertumbuhan PDB Riil (YoY / QoQ)', domain: 'Macroeconomic', equation: '((GDP_t - GDP_{t-k}) / GDP_{t-k}) * 100', unit: '%', description: 'Mengukur ekspansi output riil antarperiode tahunan atau kuartalan.' },
  { code: 'ECON-INF-001', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Inflasi IHK (MoM / YoY / YTD)', domain: 'Inflation', equation: '((CPI_t - CPI_{t-k}) / CPI_{t-k}) * 100', unit: '%', description: 'Perubahan tingkat harga konsumen relatif terhadap periode pembanding.' },
  { code: 'ECON-INF-002', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Erosi Daya Beli Riil (Purchasing Power)', domain: 'Inflation', equation: '(1 / (1 + pi) - 1) * 100', unit: '%', description: 'Penurunan nilai riil kas atau pendapatan tetap akibat inflasi kumulatif.' },
  { code: 'ECON-MON-001', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Suku Bunga Riil (Fisher Exact)', domain: 'Monetary', equation: '(((1 + r_nom) / (1 + pi)) - 1) * 100', unit: '%', description: 'Imbal hasil atau biaya dana riil setelah mendiskontokan ekspektasi/realisasi inflasi.' },
  { code: 'ECON-FX-001', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Return & Volatilitas Kurs Valas (Annualized)', domain: 'FX & External', equation: 'ln(FX_t / FX_{t-1}); Vol = std(r) * sqrt(252)', unit: '%', description: 'Mengukur depresiasi/apresiasi nilai tukar dan volatilitas risiko kurs tahunan.' },
  { code: 'ECON-FX-002', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Indeks REER Proksi (Real Effective Exchange Rate)', domain: 'FX & External', equation: 'NEER_Index * (CPI_domestic / CPI_foreign)', unit: 'Index', description: 'Mengukur daya saing nilai tukar riil dengan mempertimbangkan diferensial inflasi.' },
  { code: 'ECON-TRD-001', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Neraca Perdagangan & Rasio Eksternal', domain: 'Global Trade', equation: 'TradeBalance = Exports - Imports; Openness = (Exports + Imports) / GDP * 100', unit: 'Currency / %', description: 'Surplus/defisit perdagangan barang & jasa serta keterbukaan eksternal.' },
  { code: 'ECON-LAB-001', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Produktivitas Tenaga Kerja & Unit Labor Cost', domain: 'Labor', equation: 'Prod = RealOutput / Employment; ULC = TotalCompensation / RealOutput', unit: 'Output/Worker', description: 'Mengukur efisiensi output per pekerja dan tekanan biaya upah per unit output.' },
  { code: 'ECON-EVAL-001', version: 'v1.0', effectiveDate: '2026-01-01', name: 'Akurasi Model Prediksi (RMSE, MAE, MAPE)', domain: 'Econometrics', equation: 'RMSE=sqrt(mean(e^2)), MAE=mean(|e|), MAPE=mean(|e/y|)*100', unit: 'Error Units / %', description: 'Evaluasi penyimpangan prediksi model ekonometrika terhadap data aktual.' },
];

export function calcGrowthRatePct(current: number, previous: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || Math.abs(previous) < 1e-12) return 0;
  return roundFinancial(((current - previous) / Math.abs(previous)) * 100, 3);
}

export function calcRealInterestRateFisher(nominalPct: number, inflationPct: number): {
  exactRealRatePct: number;
  approxRealRatePct: number;
} {
  const nom = nominalPct / 100;
  const inf = inflationPct / 100;
  const exact = 1 + inf <= 1e-6 ? 0 : (((1 + nom) / (1 + inf)) - 1) * 100;
  return {
    exactRealRatePct: roundFinancial(exact, 3),
    approxRealRatePct: roundFinancial(nominalPct - inflationPct, 3),
  };
}

export function calcPurchasingPowerErosion(cumulativeInflationPct: number, nominalCashIdr = 100_000_000): {
  realPurchasingPowerIdr: number;
  erosionPct: number;
} {
  const inf = cumulativeInflationPct / 100;
  const factor = 1 + inf <= 1e-6 ? 1 : 1 / (1 + inf);
  return {
    realPurchasingPowerIdr: Math.round(nominalCashIdr * factor),
    erosionPct: roundFinancial((factor - 1) * 100, 2),
  };
}

export function calcFxVolatilityAndReturn(series: number[], periodsPerYear = 252): {
  periodReturnPct: number;
  annualizedVolPct: number;
  minRate: number;
  maxRate: number;
} {
  const valid = series.filter((x) => Number.isFinite(x) && x > 0);
  if (valid.length < 2) {
    const single = valid[0] || 0;
    return { periodReturnPct: 0, annualizedVolPct: 0, minRate: single, maxRate: single };
  }
  const returns: number[] = [];
  for (let i = 1; i < valid.length; i++) {
    returns.push(Math.log(valid[i] / valid[i - 1]));
  }
  const meanR = returns.reduce((s, v) => s + v, 0) / returns.length;
  const variance = returns.reduce((s, v) => s + (v - meanR) ** 2, 0) / Math.max(1, returns.length - 1);
  const stdDaily = Math.sqrt(Math.max(0, variance));
  const totalRet = ((valid[valid.length - 1] - valid[0]) / valid[0]) * 100;
  return {
    periodReturnPct: roundFinancial(totalRet, 3),
    annualizedVolPct: roundFinancial(stdDaily * Math.sqrt(periodsPerYear) * 100, 2),
    minRate: roundFinancial(Math.min(...valid), 2),
    maxRate: roundFinancial(Math.max(...valid), 2),
  };
}

export function calcReerProxy(neerIndex: number, domesticCpiIndex: number, foreignCpiIndex: number): number {
  if (foreignCpiIndex <= 0) return roundFinancial(neerIndex, 2);
  return roundFinancial(neerIndex * (domesticCpiIndex / foreignCpiIndex), 2);
}

export function calcLaborMetrics(realOutputIdr: number, employees: number, totalPayrollIdr: number): {
  productivityPerWorkerIdr: number;
  unitLaborCostRatio: number;
} {
  const emp = Math.max(1, employees);
  const out = Math.max(1, realOutputIdr);
  return {
    productivityPerWorkerIdr: Math.round(realOutputIdr / emp),
    unitLaborCostRatio: roundFinancial(totalPayrollIdr / out, 4),
  };
}

export function calcForecastAccuracy(actuals: number[], predicted: number[]): {
  rmse: number;
  mae: number;
  mapePct: number;
  bias: number;
  sampleSize: number;
} {
  const n = Math.min(actuals.length, predicted.length);
  if (n === 0) return { rmse: 0, mae: 0, mapePct: 0, bias: 0, sampleSize: 0 };

  let sumSq = 0;
  let sumAbs = 0;
  let sumApe = 0;
  let apeCount = 0;
  let sumErr = 0;

  for (let i = 0; i < n; i++) {
    const a = actuals[i];
    const p = predicted[i];
    const err = a - p;
    sumErr += err;
    sumSq += err * err;
    sumAbs += Math.abs(err);
    if (Math.abs(a) > 1e-9) {
      sumApe += Math.abs(err / a) * 100;
      apeCount++;
    }
  }

  return {
    rmse: roundFinancial(Math.sqrt(sumSq / n), 4),
    mae: roundFinancial(sumAbs / n, 4),
    mapePct: apeCount > 0 ? roundFinancial(sumApe / apeCount, 2) : 0,
    bias: roundFinancial(sumErr / n, 4),
    sampleSize: n,
  };
}

export function runEconomicFormulaVerificationSuite() {
  const tests = [
    {
      code: 'TEST-ECON-GDP-001',
      name: 'Growth Rate YoY (1050 vs 1000 = +5.0%)',
      passed: calcGrowthRatePct(1050, 1000) === 5,
      actual: calcGrowthRatePct(1050, 1000),
      expected: 5,
    },
    {
      code: 'TEST-ECON-MON-001',
      name: 'Fisher Exact Real Rate (Nominal 6%, CPI 2.5% -> ~3.415%)',
      passed: Math.abs(calcRealInterestRateFisher(6.0, 2.5).exactRealRatePct - 3.415) < 0.01,
      actual: calcRealInterestRateFisher(6.0, 2.5).exactRealRatePct,
      expected: 3.415,
    },
    {
      code: 'TEST-ECON-INF-002',
      name: 'Purchasing Power Erosion (5% CPI on 100M -> 95.238M)',
      passed: Math.abs(calcPurchasingPowerErosion(5, 100_000_000).realPurchasingPowerIdr - 95_238_095) < 5,
      actual: calcPurchasingPowerErosion(5, 100_000_000).realPurchasingPowerIdr,
      expected: 95238095,
    },
    {
      code: 'TEST-ECON-EVAL-001',
      name: 'Forecast Accuracy Metrics (MAE/RMSE/MAPE)',
      passed: Math.abs(calcForecastAccuracy([100, 110], [98, 112]).mae - 2) < 0.001,
      actual: calcForecastAccuracy([100, 110], [98, 112]).mae,
      expected: 2,
    },
  ];
  return {
    allPassed: tests.every((t) => t.passed),
    totalTests: tests.length,
    passedCount: tests.filter((t) => t.passed).length,
    tests,
  };
}
