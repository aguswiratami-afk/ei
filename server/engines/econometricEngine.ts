import { roundFinancial } from '../engines.ts';
import { calcForecastAccuracy } from './economicCalculationEngine.ts';

export interface DescriptiveStatsResult {
  count: number;
  mean: number;
  median: number;
  stdDev: number;
  min: number;
  max: number;
  q25: number;
  q75: number;
  iqr: number;
  skewness: number;
  kurtosisExcess: number;
}

export function computeDescriptiveStats(values: number[]): DescriptiveStatsResult {
  const clean = values.filter((v) => Number.isFinite(v)).slice().sort((a, b) => a - b);
  const n = clean.length;
  if (n === 0) {
    return { count: 0, mean: 0, median: 0, stdDev: 0, min: 0, max: 0, q25: 0, q75: 0, iqr: 0, skewness: 0, kurtosisExcess: 0 };
  }
  const mean = clean.reduce((s, v) => s + v, 0) / n;
  const percentile = (p: number) => {
    const idx = (n - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return lo === hi ? clean[lo] : clean[lo] + (clean[hi] - clean[lo]) * (idx - lo);
  };
  const median = percentile(0.5);
  const q25 = percentile(0.25);
  const q75 = percentile(0.75);
  const variance = clean.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, n - 1);
  const stdDev = Math.sqrt(Math.max(0, variance));

  let skew = 0;
  let kurt = 0;
  if (stdDev > 1e-12 && n >= 3) {
    skew = clean.reduce((s, v) => s + ((v - mean) / stdDev) ** 3, 0) / n;
    kurt = clean.reduce((s, v) => s + ((v - mean) / stdDev) ** 4, 0) / n - 3;
  }

  return {
    count: n,
    mean: roundFinancial(mean, 4),
    median: roundFinancial(median, 4),
    stdDev: roundFinancial(stdDev, 4),
    min: roundFinancial(clean[0], 4),
    max: roundFinancial(clean[n - 1], 4),
    q25: roundFinancial(q25, 4),
    q75: roundFinancial(q75, 4),
    iqr: roundFinancial(q75 - q25, 4),
    skewness: roundFinancial(skew, 3),
    kurtosisExcess: roundFinancial(kurt, 3),
  };
}

export function computePearsonCorrelation(x: number[], y: number[]): { correlation: number; covariance: number; n: number } {
  const n = Math.min(x.length, y.length);
  if (n < 2) return { correlation: 0, covariance: 0, n };
  const xs = x.slice(0, n);
  const ys = y.slice(0, n);
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;

  let covSum = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    covSum += dx * dy;
    sx += dx * dx;
    sy += dy * dy;
  }
  const cov = covSum / Math.max(1, n - 1);
  const denom = Math.sqrt(sx * sy);
  return {
    correlation: denom > 1e-12 ? roundFinancial(covSum / denom, 4) : 0,
    covariance: roundFinancial(cov, 4),
    n,
  };
}

export function computeCorrelationMatrix(seriesMap: Record<string, number[]>): {
  keys: string[];
  matrix: Array<{ rowKey: string; colKey: string; correlation: number; n: number }>;
  note: string;
} {
  const keys = Object.keys(seriesMap);
  const matrix: Array<{ rowKey: string; colKey: string; correlation: number; n: number }> = [];
  for (const r of keys) {
    for (const c of keys) {
      if (r === c) {
        matrix.push({ rowKey: r, colKey: c, correlation: 1, n: seriesMap[r].length });
      } else {
        const res = computePearsonCorrelation(seriesMap[r], seriesMap[c]);
        matrix.push({ rowKey: r, colKey: c, correlation: res.correlation, n: res.n });
      }
    }
  }
  return {
    keys,
    matrix,
    note: 'STATISTICAL_CORRELATION: Korelasi Pearson hanya mengukur ko-pergerakan linear historis dan TIDAK membuktikan hubungan kausal.',
  };
}

// Gaussian elimination solver for (X^T X + ridge*I) beta = X^T y
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const m = A.length;
  const aug = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < m; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) pivotRow = r;
    }
    [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    const diag = Math.abs(aug[col][col]) < 1e-12 ? 1e-12 : aug[col][col];
    for (let j = col; j <= m; j++) aug[col][j] /= diag;
    for (let r = 0; r < m; r++) {
      if (r !== col) {
        const factor = aug[r][col];
        for (let j = col; j <= m; j++) aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row[m]);
}

function invertMatrix(A: number[][]): number[][] {
  const m = A.length;
  const aug = A.map((row, i) => [
    ...row,
    ...Array.from({ length: m }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < m; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) pivotRow = r;
    }
    [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    const diag = Math.abs(aug[col][col]) < 1e-12 ? 1e-12 : aug[col][col];
    for (let j = 0; j < 2 * m; j++) aug[col][j] /= diag;
    for (let r = 0; r < m; r++) {
      if (r !== col) {
        const factor = aug[r][col];
        for (let j = 0; j < 2 * m; j++) aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row.slice(m));
}

export interface OlsRegressionResult {
  sampleSize: number;
  intercept: number;
  coefficients: Array<{ name: string; beta: number; stdError: number; tStat: number }>;
  rSquared: number;
  adjustedRSquared: number;
  accuracy: { rmse: number; mae: number; mapePct: number };
  fitted: number[];
  residuals: number[];
  disclaimer: string;
}

export function runMultipleOlsRegression(
  y: number[],
  features: Array<{ name: string; values: number[] }>
): OlsRegressionResult {
  const n = Math.min(y.length, ...features.map((f) => f.values.length));
  const p = features.length;
  if (n < Math.max(4, p + 2)) {
    throw new Error(`Sampel minimal tidak mencukupi untuk regresi OLS (${n} baris tersedia, butuh >= ${Math.max(4, p + 2)}).`);
  }

  const Y = y.slice(0, n);
  const X = Array.from({ length: n }, (_, i) => [1, ...features.map((f) => f.values[i])]);
  const cols = p + 1;

  // X^T X with light ridge guard (1e-8) for numerical stability
  const XtX = Array.from({ length: cols }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += X[i][r] * X[i][c];
      return r === c && r > 0 ? s + 1e-8 : s;
    })
  );
  const XtY = Array.from({ length: cols }, (_, r) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[i][r] * Y[i];
    return s;
  });

  const betas = solveLinearSystem(XtX, XtY);
  const invXtX = invertMatrix(XtX);

  const fitted = X.map((row) => row.reduce((s, val, idx) => s + val * betas[idx], 0));
  const residuals = Y.map((val, i) => val - fitted[i]);
  const meanY = Y.reduce((s, v) => s + v, 0) / n;
  const ssTot = Y.reduce((s, v) => s + (v - meanY) ** 2, 0);
  const ssRes = residuals.reduce((s, v) => s + v * v, 0);
  const r2 = ssTot > 1e-12 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;
  const adjR2 = n > p + 1 ? 1 - ((1 - r2) * (n - 1)) / (n - p - 1) : r2;
  const dof = Math.max(1, n - cols);
  const mse = ssRes / dof;

  const coefficients = features.map((f, idx) => {
    const j = idx + 1;
    const se = Math.sqrt(Math.max(1e-12, mse * Math.max(0, invXtX[j][j])));
    const beta = betas[j];
    return {
      name: f.name,
      beta: roundFinancial(beta, 5),
      stdError: roundFinancial(se, 5),
      tStat: roundFinancial(beta / se, 3),
    };
  });

  const acc = calcForecastAccuracy(Y, fitted);

  return {
    sampleSize: n,
    intercept: roundFinancial(betas[0], 5),
    coefficients,
    rSquared: roundFinancial(r2, 4),
    adjustedRSquared: roundFinancial(adjR2, 4),
    accuracy: { rmse: acc.rmse, mae: acc.mae, mapePct: acc.mapePct },
    fitted: fitted.map((v) => roundFinancial(v, 4)),
    residuals: residuals.map((v) => roundFinancial(v, 4)),
    disclaimer: 'MODEL_ESTIMATE: Regresi OLS mengestimasi hubungan asosiatif historis antarvariabel dan tidak otomatis membuktikan kausalitas struktural.',
  };
}

export function checkStationarityDiagnostic(series: number[]): {
  sampleSize: number;
  ar1Rho: number;
  levelMeanShiftPct: number;
  firstDiffStdRatio: number;
  assessment: 'LIKELY_STATIONARY' | 'BORDERLINE_NON_STATIONARY' | 'LIKELY_NON_STATIONARY';
  recommendation: string;
} {
  const n = series.length;
  if (n < 6) {
    return {
      sampleSize: n,
      ar1Rho: 0,
      levelMeanShiftPct: 0,
      firstDiffStdRatio: 1,
      assessment: 'BORDERLINE_NON_STATIONARY',
      recommendation: 'Jumlah observasi (<6) belum cukup untuk uji stasioneritas yang andal.',
    };
  }
  const half = Math.floor(n / 2);
  const m1 = series.slice(0, half).reduce((s, v) => s + v, 0) / half;
  const m2 = series.slice(half).reduce((s, v) => s + v, 0) / (n - half);
  const levelMeanShiftPct = Math.abs(m1) > 1e-9 ? roundFinancial(Math.abs((m2 - m1) / m1) * 100, 2) : 0;

  const yPrev = series.slice(0, n - 1);
  const yCurr = series.slice(1);
  const corr = computePearsonCorrelation(yPrev, yCurr).correlation;

  const diffs = yCurr.map((v, i) => v - yPrev[i]);
  const stdLevel = computeDescriptiveStats(series).stdDev;
  const stdDiff = computeDescriptiveStats(diffs).stdDev;
  const ratio = stdLevel > 1e-9 ? roundFinancial(stdDiff / stdLevel, 3) : 1;

  const assessment =
    Math.abs(corr) >= 0.92 || levelMeanShiftPct > 25
      ? 'LIKELY_NON_STATIONARY'
      : Math.abs(corr) >= 0.78
      ? 'BORDERLINE_NON_STATIONARY'
      : 'LIKELY_STATIONARY';

  return {
    sampleSize: n,
    ar1Rho: corr,
    levelMeanShiftPct,
    firstDiffStdRatio: ratio,
    assessment,
    recommendation:
      assessment === 'LIKELY_NON_STATIONARY'
        ? 'Seri menunjukkan tren kuat / persistensi tinggi (unit-root proxy). Gunakan diferensiasi orde-1 (ARIMA d=1) sebelum regresi.'
        : 'Seri relatif stabil terhadap rata-rata jangka panjang.',
  };
}

export interface ForecastPoint {
  step: number;
  pointForecast: number;
  lowerCi80: number;
  upperCi80: number;
  lowerCi95: number;
  upperCi95: number;
}

export function forecastHoltAndArimaProxy(
  series: number[],
  horizonSteps = 6,
  method: 'HOLT_TREND' | 'ARIMA_DIFF_AR1' = 'HOLT_TREND'
): {
  method: string;
  inSampleAccuracy: { rmse: number; mae: number; mapePct: number };
  forecasts: ForecastPoint[];
} {
  if (series.length < 3) {
    throw new Error('Minimal 3 titik historis diperlukan untuk menghasilkan proyeksi.');
  }
  const n = series.length;
  const fitted: number[] = [series[0]];

  if (method === 'ARIMA_DIFF_AR1') {
    const diffs: number[] = [];
    for (let i = 1; i < n; i++) diffs.push(series[i] - series[i - 1]);
    const meanD = diffs.reduce((s, v) => s + v, 0) / diffs.length;
    const num = diffs.slice(1).reduce((s, d, i) => s + (d - meanD) * (diffs[i] - meanD), 0);
    const den = diffs.slice(0, -1).reduce((s, d) => s + (d - meanD) ** 2, 0);
    const phi = den > 1e-12 ? Math.max(-0.85, Math.min(0.85, num / den)) : 0.25;

    for (let i = 1; i < n; i++) {
      const prevDiff = i >= 2 ? series[i - 1] - series[i - 2] : meanD;
      fitted.push(series[i - 1] + meanD + phi * (prevDiff - meanD));
    }
    const resids = series.map((v, i) => v - fitted[i]);
    const sigma = Math.max(1e-6, computeDescriptiveStats(resids).stdDev);
    const acc = calcForecastAccuracy(series.slice(1), fitted.slice(1));

    const forecasts: ForecastPoint[] = [];
    let lastVal = series[n - 1];
    let lastDiff = diffs[diffs.length - 1];
    for (let h = 1; h <= horizonSteps; h++) {
      const nextDiff = meanD + phi * (lastDiff - meanD);
      const nextVal = lastVal + nextDiff;
      const se = sigma * Math.sqrt(h);
      forecasts.push({
        step: h,
        pointForecast: roundFinancial(nextVal, 4),
        lowerCi80: roundFinancial(nextVal - 1.2816 * se, 4),
        upperCi80: roundFinancial(nextVal + 1.2816 * se, 4),
        lowerCi95: roundFinancial(nextVal - 1.96 * se, 4),
        upperCi95: roundFinancial(nextVal + 1.96 * se, 4),
      });
      lastVal = nextVal;
      lastDiff = nextDiff;
    }
    return { method: 'ARIMA(1,1,0) Differenced Autoregressive', inSampleAccuracy: { rmse: acc.rmse, mae: acc.mae, mapePct: acc.mapePct }, forecasts };
  }

  // Holt's Linear Exponential Smoothing (alpha=0.45, beta=0.20)
  const alpha = 0.45;
  const beta = 0.2;
  let level = series[0];
  let trend = series[1] - series[0];
  for (let i = 1; i < n; i++) {
    fitted.push(level + trend);
    const prevLevel = level;
    level = alpha * series[i] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }
  const resids = series.map((v, i) => v - fitted[i]);
  const sigma = Math.max(1e-6, computeDescriptiveStats(resids).stdDev);
  const acc = calcForecastAccuracy(series.slice(1), fitted.slice(1));

  const forecasts: ForecastPoint[] = [];
  for (let h = 1; h <= horizonSteps; h++) {
    const pt = level + h * trend;
    const se = sigma * Math.sqrt(1 + (h - 1) * 0.45);
    forecasts.push({
      step: h,
      pointForecast: roundFinancial(pt, 4),
      lowerCi80: roundFinancial(pt - 1.2816 * se, 4),
      upperCi80: roundFinancial(pt + 1.2816 * se, 4),
      lowerCi95: roundFinancial(pt - 1.96 * se, 4),
      upperCi95: roundFinancial(pt + 1.96 * se, 4),
    });
  }
  return { method: 'Holt Linear Exponential Smoothing (α=0.45, β=0.20)', inSampleAccuracy: { rmse: acc.rmse, mae: acc.mae, mapePct: acc.mapePct }, forecasts };
}

export function computeEwmaAndGarchVolatility(series: number[], periodsPerYear = 12): {
  ewmaVolAnnualizedPct: number;
  garch11VolAnnualizedPct: number;
  latestShockPct: number;
  regimeLabel: 'LOW_VOLATILITY' | 'MODERATE_VOLATILITY' | 'HIGH_VOLATILITY';
} {
  const valid = series.filter((x) => Number.isFinite(x) && x > 0);
  if (valid.length < 3) {
    return { ewmaVolAnnualizedPct: 0, garch11VolAnnualizedPct: 0, latestShockPct: 0, regimeLabel: 'LOW_VOLATILITY' };
  }
  const returns: number[] = [];
  for (let i = 1; i < valid.length; i++) returns.push(Math.log(valid[i] / valid[i - 1]));

  const meanR = returns.reduce((s, v) => s + v, 0) / returns.length;
  const initVar = Math.max(1e-8, returns.reduce((s, v) => s + (v - meanR) ** 2, 0) / Math.max(1, returns.length - 1));

  // EWMA (lambda = 0.94 RiskMetrics)
  let ewmaVar = initVar;
  for (const r of returns) {
    ewmaVar = 0.94 * ewmaVar + 0.06 * (r - meanR) ** 2;
  }

  // GARCH(1,1): omega + alpha*e^2 + beta*sigma^2 (omega=0.05*initVar, alpha=0.10, beta=0.85)
  let garchVar = initVar;
  const omega = 0.05 * initVar;
  for (const r of returns) {
    garchVar = omega + 0.1 * (r - meanR) ** 2 + 0.85 * garchVar;
  }

  const ewmaAnn = Math.sqrt(ewmaVar) * Math.sqrt(periodsPerYear) * 100;
  const garchAnn = Math.sqrt(garchVar) * Math.sqrt(periodsPerYear) * 100;
  const latestShockPct = roundFinancial(returns[returns.length - 1] * 100, 3);
  const regimeLabel = garchAnn > 15 ? 'HIGH_VOLATILITY' : garchAnn > 7 ? 'MODERATE_VOLATILITY' : 'LOW_VOLATILITY';

  return {
    ewmaVolAnnualizedPct: roundFinancial(ewmaAnn, 2),
    garch11VolAnnualizedPct: roundFinancial(garchAnn, 2),
    latestShockPct,
    regimeLabel,
  };
}

export function testLeadLagGrangerProxy(xSeries: number[], ySeries: number[], maxLag = 3): {
  bestLag: number;
  lagCorrelations: Array<{ lag: number; correlation: number; sampleSize: number }>;
  warning: string;
} {
  const results: Array<{ lag: number; correlation: number; sampleSize: number }> = [];
  for (let lag = 1; lag <= maxLag; lag++) {
    if (xSeries.length <= lag + 2 || ySeries.length <= lag + 2) continue;
    const xLagged = xSeries.slice(0, xSeries.length - lag);
    const yFuture = ySeries.slice(lag);
    const res = computePearsonCorrelation(xLagged, yFuture);
    results.push({ lag, correlation: res.correlation, sampleSize: res.n });
  }
  const best = results.reduce((top, cur) => (Math.abs(cur.correlation) > Math.abs(top.correlation) ? cur : top), results[0] || { lag: 1, correlation: 0, sampleSize: 0 });
  return {
    bestLag: best.lag,
    lagCorrelations: results,
    warning: 'NON_CAUSAL_PRECEDENCE_WARNING: Korelasi lead-lag Granger hanya mengindikasikan predictive temporal precedence, BUKAN bukti kausalitas struktural.',
  };
}
