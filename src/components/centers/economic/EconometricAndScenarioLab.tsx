import React, { useCallback, useEffect, useState } from 'react';
import { LineChart as LineIcon, Play, Sliders, Sigma } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { formatIdr } from '../../../types/eios';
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
import { EnterpriseBarChart, EnterpriseScatterChart, TrendLineChart, ENTERPRISE_PALETTE } from '../../charts';

export function EconometricAndScenarioLab({ entityId, role }: { entityId: string; role: string }) {
  const [tab, setTab] = useState<'ECONOMETRICS' | 'SIMULATOR'>('ECONOMETRICS');

  // Econometric state
  const [targetIndicator, setTargetIndicator] = useState('CPI_INFLATION_YOY');
  const [featureIndicator, setFeatureIndicator] = useState('GDP_GROWTH_YOY');
  const [countryIso3, setCountryIso3] = useState('IDN');
  const [forecastMethod, setForecastMethod] = useState<'HOLT_TREND' | 'ARIMA_DIFF_AR1'>('HOLT_TREND');
  const [horizonSteps, setHorizonSteps] = useState(5);
  const [econResult, setEconResult] = useState<any>(null);
  const [econLoading, setEconLoading] = useState(false);
  const [econError, setEconError] = useState<string | null>(null);

  // Macro-to-Business Scenario state
  const [presets, setPresets] = useState<any[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState('SCN-STAG');
  const [shocks, setShocks] = useState({
    gdpGrowthDeltaPct: -1.5,
    cpiDeltaPct: 2.2,
    biRateDeltaBps: 100,
    usdIdrDeltaPct: 6.5,
    oilDeltaPct: 25.0,
    wageDeltaPct: 6.0,
    importContentSharePct: 35,
    fxRevenueSharePct: 12,
  });
  const [simResult, setSimResult] = useState<any>(null);
  const [simLoading, setSimLoading] = useState(false);

  const runEconometricAnalysis = useCallback(async () => {
    setEconLoading(true);
    setEconError(null);
    try {
      const res = await apiRequest<any>('/economic/econometrics/analyze', {
        method: 'POST',
        role,
        body: {
          targetIndicator,
          featureIndicators: featureIndicator === targetIndicator ? [] : [featureIndicator],
          countryIso3,
          forecastMethod,
          horizonSteps,
        },
      });
      setEconResult(res);
    } catch (err: any) {
      setEconError(err.message);
    } finally {
      setEconLoading(false);
    }
  }, [targetIndicator, featureIndicator, countryIso3, forecastMethod, horizonSteps, role]);

  const loadPresetsAndRunSim = useCallback(async () => {
    setSimLoading(true);
    try {
      const sc = await apiRequest<{ scenarios: any[] }>('/economic/scenarios', { role });
      setPresets(sc.scenarios || []);
      const sim = await apiRequest<any>('/economic/scenarios/simulate', {
        method: 'POST',
        role,
        body: { scenarioId: selectedScenarioId, entityId, ...shocks, horizonMonths: 12, monteCarloIterations: 500 },
      });
      setSimResult(sim);
    } catch {
      // Ignore transient errors
    } finally {
      setSimLoading(false);
    }
  }, [entityId, role]);

  useEffect(() => {
    runEconometricAnalysis();
    loadPresetsAndRunSim();
  }, [runEconometricAnalysis, loadPresetsAndRunSim]);

  async function executeScenarioSim(overrideShocks = shocks, scenId = selectedScenarioId) {
    setSimLoading(true);
    try {
      const sim = await apiRequest<any>('/economic/scenarios/simulate', {
        method: 'POST',
        role,
        body: { scenarioId: scenId, entityId, ...overrideShocks, horizonMonths: 12, monteCarloIterations: 500 },
      });
      setSimResult(sim);
    } finally {
      setSimLoading(false);
    }
  }

  function applyPreset(sc: any) {
    setSelectedScenarioId(sc.id);
    const next = {
      ...shocks,
      gdpGrowthDeltaPct: sc.shocks?.gdpGrowthDeltaPct ?? 0,
      cpiDeltaPct: sc.shocks?.cpiDeltaPct ?? 0,
      biRateDeltaBps: sc.shocks?.biRateDeltaBps ?? 0,
      usdIdrDeltaPct: sc.shocks?.usdIdrDeltaPct ?? 0,
      oilDeltaPct: sc.shocks?.oilDeltaPct ?? 0,
      wageDeltaPct: sc.shocks?.wageDeltaPct ?? 3.5,
    };
    setShocks(next);
    executeScenarioSim(next, sc.id);
  }

  const fanChartData = econResult
    ? [
        ...econResult.historicalPoints.map((p: any) => ({
          label: p.period_code,
          actual: p.value,
          forecast: null,
          upper95: null,
          lower95: null,
        })),
        ...econResult.forecast.forecasts.map((f: any, idx: number) => {
          const lastHistYear = Number(econResult.historicalPoints[econResult.historicalPoints.length - 1]?.period_date?.slice(0, 4)) || 2025;
          return {
            label: `${lastHistYear + idx + 1} (F)`,
            actual: null,
            forecast: f.pointForecast,
            upper95: f.upperCi95,
            lower95: f.lowerCi95,
          };
        }),
      ]
    : [];

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Analytics & Modeling · Econometrics & Macro Stress Simulator"
        title="Econometric Forecasting Lab & Economic Scenario Engine"
        subtitle="Estimasi OLS multivariat, uji stasioneritas, peramalan deret waktu (Holt / ARIMA) dengan CI 80%/95%, Tornado Chart, Matriks Sensitivitas 2D, dan Monte Carlo."
        actions={
          <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden text-xs">
            <button
              onClick={() => setTab('ECONOMETRICS')}
              className={`px-3 py-1.5 font-medium cursor-pointer ${
                tab === 'ECONOMETRICS' ? 'bg-sky-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sigma className="w-3.5 h-3.5 inline mr-1" />
              Econometric Lab
            </button>
            <button
              onClick={() => setTab('SIMULATOR')}
              className={`px-3 py-1.5 font-medium cursor-pointer ${
                tab === 'SIMULATOR' ? 'bg-sky-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 inline mr-1" />
              Macro Scenario Simulator
            </button>
          </div>
        }
      />

      {tab === 'ECONOMETRICS' ? (
        <div className="space-y-4">
          <Panel title="Parameter Estimasi Ekonometrika & Peramalan" subtitle="Semua proyeksi dilabeli FORECAST dan dipisahkan tegas dari observasi ACTUAL">
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 items-end text-xs">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Negara</label>
                <select value={countryIso3} onChange={(e) => setCountryIso3(e.target.value)} className="w-full px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  {['IDN', 'USA', 'CHN', 'SGP', 'JPN', 'DEU'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Variabel Target (Y)</label>
                <select value={targetIndicator} onChange={(e) => setTargetIndicator(e.target.value)} className="w-full px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <option value="CPI_INFLATION_YOY">Inflasi CPI YoY (%)</option>
                  <option value="GDP_GROWTH_YOY">Pertumbuhan PDB YoY (%)</option>
                  <option value="UNEMPLOYMENT_RATE">Pengangguran (%)</option>
                  <option value="TRADE_PCT_GDP">Trade % PDB</option>
                  <option value="FX_USD_IDR">Kurs USD/IDR</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Prediktor OLS (X)</label>
                <select value={featureIndicator} onChange={(e) => setFeatureIndicator(e.target.value)} className="w-full px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <option value="GDP_GROWTH_YOY">Pertumbuhan PDB YoY</option>
                  <option value="CPI_INFLATION_YOY">Inflasi CPI YoY</option>
                  <option value="TRADE_PCT_GDP">Trade % PDB</option>
                  <option value="UNEMPLOYMENT_RATE">Pengangguran</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Metode Peramalan</label>
                <select value={forecastMethod} onChange={(e) => setForecastMethod(e.target.value as any)} className="w-full px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <option value="HOLT_TREND">Holt Linear Smoothing</option>
                  <option value="ARIMA_DIFF_AR1">ARIMA(1,1,0) Differenced</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Horizon (Periode)</label>
                <input type="number" min={1} max={10} value={horizonSteps} onChange={(e) => setHorizonSteps(Number(e.target.value))} className="w-full px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
              </div>
              <button
                onClick={runEconometricAnalysis}
                disabled={econLoading}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-medium cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {econLoading ? 'Menghitung...' : 'Jalankan Model'}
              </button>
            </div>
          </Panel>

          {econError && <ActionMessage tone="warning" message={econError} />}

          {econResult && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <KpiCard label="Observasi Sampel" value={String(econResult.descriptive.count)} meta={`Mean: ${econResult.descriptive.mean} | Std: ${econResult.descriptive.stdDev}`} />
                <KpiCard label="Stasioneritas (AR1 ρ)" value={String(econResult.stationarity.ar1Rho)} meta={econResult.stationarity.assessment} tone={econResult.stationarity.assessment === 'LIKELY_NON_STATIONARY' ? 'warning' : 'positive'} />
                <KpiCard label="Volatilitas GARCH(1,1)" value={`${econResult.volatility.garch11VolAnnualizedPct}%`} meta={`Regime: ${econResult.volatility.regimeLabel}`} />
                <KpiCard label="Akurasi In-Sample (MAPE)" value={`${econResult.forecast.inSampleAccuracy.mapePct}%`} meta={`RMSE: ${econResult.forecast.inSampleAccuracy.rmse}`} />
                <KpiCard label="OLS R-Squared" value={econResult.regression ? String(econResult.regression.rSquared) : 'N/A'} meta={econResult.regression ? `Adj.R² ${econResult.regression.adjustedRSquared}` : 'Pilih X berbeda'} />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <Panel
                  className="xl:col-span-2"
                  title={`Fan Chart Proyeksi ${targetIndicator} (${countryIso3}) — CI 95%`}
                  subtitle={`${econResult.forecast.method} · Garis putus-putus adalah FORECAST`}
                >
                  <TrendLineChart
                    data={fanChartData}
                    series={[
                      { key: 'actual', label: 'Aktual Historis', color: ENTERPRISE_PALETTE.primary },
                      { key: 'forecast', label: 'Point Forecast', color: ENTERPRISE_PALETTE.positive, dashed: true },
                      { key: 'upper95', label: 'Batas Atas CI 95%', color: ENTERPRISE_PALETTE.warning, dashed: true },
                      { key: 'lower95', label: 'Batas Bawah CI 95%', color: ENTERPRISE_PALETTE.negative, dashed: true },
                    ]}
                    height={260}
                  />
                </Panel>

                <Panel title="Diagnostik Statistik & Korelasi Non-Kausal" subtitle="Peringatan metodologi: korelasi ≠ kausalitas">
                  <div className="space-y-3 text-xs">
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                      <div className="font-semibold text-slate-800 dark:text-slate-100">Uji Stasioneritas</div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{econResult.stationarity.recommendation}</p>
                    </div>
                    {econResult.regression && (
                      <div className="rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">Koefisien Regresi OLS</div>
                        <div className="text-[11px] font-mono">Intercept: {econResult.regression.intercept}</div>
                        {econResult.regression.coefficients.map((c: any) => (
                          <div key={c.name} className="text-[11px] font-mono flex justify-between">
                            <span>{c.name}:</span>
                            <span>β={c.beta} (t={c.tStat})</span>
                          </div>
                        ))}
                        <p className="text-[10px] text-amber-700 dark:text-amber-400 pt-1">{econResult.regression.disclaimer}</p>
                      </div>
                    )}
                    {econResult.leadLag && (
                      <div className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5 text-[11px]">
                        <div className="font-semibold">Uji Precedence Lead-Lag (Best Lag = {econResult.leadLag.bestLag})</div>
                        <div className="text-slate-500 mt-0.5">{econResult.leadLag.warning}</div>
                      </div>
                    )}
                  </div>
                </Panel>
              </div>

              {/* Correlation Matrix Heatmap + Observed vs Fitted Scatter Plot */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <Panel
                  title="Correlation Matrix Heatmap (Pearson r)"
                  subtitle={econResult.correlationMatrix?.note || 'Korelasi linear antar seri indikator'}
                >
                  {econResult.correlationMatrix?.keys?.length > 1 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr>
                            <th className="py-1.5 px-2 text-left text-slate-500">Variabel</th>
                            {econResult.correlationMatrix.keys.map((k: string) => (
                              <th key={k} className="py-1.5 px-2 text-center font-mono text-[10px] text-slate-500">{k.replace(/_/g, ' ')}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {econResult.correlationMatrix.keys.map((rowK: string) => (
                            <tr key={rowK}>
                              <td className="py-1.5 px-2 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300">{rowK}</td>
                              {econResult.correlationMatrix.keys.map((colK: string) => {
                                const cell = econResult.correlationMatrix.matrix.find((m: any) => m.rowKey === rowK && m.colKey === colK);
                                const rVal = cell ? Number(cell.correlation) : 0;
                                const absR = Math.abs(rVal);
                                const bg =
                                  rowK === colK
                                    ? 'bg-slate-200/70 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                                    : rVal > 0
                                    ? absR > 0.6
                                      ? 'bg-emerald-600/25 text-emerald-800 dark:text-emerald-200'
                                      : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : absR > 0.6
                                    ? 'bg-rose-600/25 text-rose-800 dark:text-rose-200'
                                    : 'bg-rose-500/10 text-rose-700 dark:text-rose-300';
                                return (
                                  <td key={colK} className={`py-2 px-2 text-center font-mono tabular-nums border border-slate-100 dark:border-slate-800 ${bg}`}>
                                    {rVal.toFixed(3)}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyState title="Pilih Prediktor X Berbeda" message="Pilih indikator X yang berbeda dari Y untuk melihat matriks korelasi multivariat." />
                  )}
                </Panel>

                <Panel
                  title="OLS Diagnostic: Observed (Aktual) vs Fitted (Model)"
                  subtitle="Titik lebih dekat ke sumbu proporsional mengindikasikan kecocokan regresi yang lebih baik"
                >
                  <EnterpriseScatterChart
                    data={(econResult.regressionPairs || []).map((p: any) => ({
                      x: p.observed,
                      y: p.fitted,
                      label: `Periode ${p.period} (Residual: ${p.residual})`,
                    }))}
                    xLabel={`Observed (${targetIndicator})`}
                    yLabel="Fitted (OLS)"
                    seriesName="Observasi vs Estimasi OLS"
                    height={230}
                    emptyMessage="Pilih variabel X berbeda dari Y dengan >=4 periode selaras untuk melihat scatter regresi OLS."
                  />
                </Panel>
              </div>

              {/* Persisted Forecast Model Registry */}
              <Panel
                title="Econometric Model Registry & Versi Tersimpan"
                subtitle="Riwayat pelatihan model OLS / Holt / ARIMA beserta metrik error RMSE, MAE, dan MAPE"
              >
                <DataTable
                  columns={[
                    { key: 'model_id', label: 'Model ID' },
                    { key: 'target_indicator', label: 'Target' },
                    { key: 'category', label: 'Metode' },
                    { key: 'version_tag', label: 'Versi' },
                    { key: 'r_squared', label: 'R²', align: 'right', render: (r) => <span className="font-mono">{r.r_squared !== null ? Number(r.r_squared).toFixed(4) : '-'}</span> },
                    { key: 'rmse', label: 'RMSE', align: 'right', render: (r) => <span className="font-mono">{Number(r.rmse).toFixed(3)}</span> },
                    { key: 'mape', label: 'MAPE (%)', align: 'right', render: (r) => <span className="font-mono">{Number(r.mape).toFixed(2)}%</span> },
                    { key: 'sample_size', label: 'Sampel', align: 'right' },
                  ]}
                  rows={econResult.modelRegistry || []}
                />
              </Panel>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <Panel title="Preset Skenario Makroekonomi & Shock Slider" subtitle="SCENARIO_ASSUMPTION: Mengukur transmisi shock ekonomi ke P&L, Kas, Utang, dan Anggaran">
            <div className="flex flex-wrap gap-2 mb-3">
              {presets.map((sc) => (
                <button
                  key={sc.id}
                  onClick={() => applyPreset(sc)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                    selectedScenarioId === sc.id
                      ? 'bg-sky-600 border-sky-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {sc.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs items-end">
              {[
                { key: 'gdpGrowthDeltaPct', label: 'Δ PDB (%)', step: 0.25 },
                { key: 'cpiDeltaPct', label: 'Δ Inflasi (%)', step: 0.25 },
                { key: 'biRateDeltaBps', label: 'Δ BI Rate (bps)', step: 25 },
                { key: 'usdIdrDeltaPct', label: 'Δ USD/IDR (%)', step: 0.5 },
                { key: 'oilDeltaPct', label: 'Δ Minyak (%)', step: 2.5 },
                { key: 'wageDeltaPct', label: 'Kenaikan UMP (%)', step: 0.5 },
                { key: 'importContentSharePct', label: 'Impor COGS (%)', step: 5 },
              ].map((fld) => (
                <div key={fld.key}>
                  <label className="block text-[10px] font-medium text-slate-500 mb-1">{fld.label}</label>
                  <input
                    type="number"
                    step={fld.step}
                    value={(shocks as any)[fld.key]}
                    onChange={(e) => setShocks((prev) => ({ ...prev, [fld.key]: Number(e.target.value) }))}
                    className="w-full px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
              ))}
              <button
                onClick={() => executeScenarioSim()}
                disabled={simLoading}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-medium cursor-pointer"
              >
                <LineIcon className="w-3.5 h-3.5" />
                {simLoading ? 'Simulasi...' : 'Hitung Dampak'}
              </button>
            </div>
          </Panel>

          {simLoading && !simResult ? (
            <LoadingBlock label="Menjalankan simulasi transmisi makro & Monte Carlo..." />
          ) : simResult ? (
            <>
              <div className="text-[11px] px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300">
                Basis Perhitungan: <span className="font-semibold text-slate-900 dark:text-slate-100">{simResult.baselineSource}</span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <KpiCard label="Proyeksi Pendapatan" value={formatIdr(simResult.simulated.simRevenue, true)} meta={`Baseline: ${formatIdr(simResult.baseline.revenue, true)}`} />
                <KpiCard
                  label="Proyeksi Laba Bersih"
                  value={formatIdr(simResult.simulated.simNetProfit, true)}
                  meta={`Delta: ${simResult.simulated.netProfitDeltaIdr >= 0 ? '+' : ''}${formatIdr(simResult.simulated.netProfitDeltaIdr, true)}`}
                  tone={simResult.simulated.netProfitDeltaIdr < 0 ? 'danger' : 'positive'}
                />
                <KpiCard label="Margin Bersih Simulasi" value={`${simResult.simulated.simNetMarginPct}%`} meta={`Baseline: ${simResult.baseline.netMarginPct}%`} />
                <KpiCard label="Monte Carlo Median (P50)" value={formatIdr(simResult.monteCarlo.p50, true)} meta={`P5: ${formatIdr(simResult.monteCarlo.p5, true)} | P95: ${formatIdr(simResult.monteCarlo.p95, true)}`} />
                <KpiCard
                  label="Probabilitas Rugi (500 Run)"
                  value={`${simResult.monteCarlo.lossProbabilityPct}%`}
                  meta="Stokastik volatilitas makro"
                  tone={simResult.monteCarlo.lossProbabilityPct > 15 ? 'danger' : 'neutral'}
                />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <Panel title="Tornado Sensitivity Analysis (Dampak Laba Bersih per Faktor)" subtitle="Mengurutkan faktor makro dengan rentang ayunan risiko terbesar">
                  <EnterpriseBarChart
                    data={simResult.tornado.map((t: any) => ({
                      label: t.factor.split('(')[0].trim(),
                      upside: Math.max(t.low, t.high),
                      downside: Math.min(t.low, t.high),
                    }))}
                    series={[
                      { key: 'upside', label: 'Dampak Terbaik (IDR)', color: ENTERPRISE_PALETTE.positive },
                      { key: 'downside', label: 'Dampak Terburuk (IDR)', color: ENTERPRISE_PALETTE.negative },
                    ]}
                    height={250}
                    valueFormatter={(v) => formatIdr(v, true)}
                  />
                </Panel>

                <Panel title="Distribusi Monte Carlo Laba Bersih (500 Simulasi Stokastik)" subtitle="Histogram probabilitas hasil di bawah ketidakpastian makro bersama">
                  <EnterpriseBarChart
                    data={simResult.monteCarlo.bins}
                    series={[{ key: 'probabilityPct', label: 'Probabilitas (%)', color: ENTERPRISE_PALETTE.secondary }]}
                    height={250}
                    valueFormatter={(v) => `${v}%`}
                  />
                </Panel>
              </div>

              <Panel title="Matriks Sensitivitas 2D: Kurs USD/IDR (%) vs Suku Bunga BI Rate (bps)" subtitle="Nilai sel menunjukkan perubahan Laba Bersih (Delta IDR) dari baseline">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2 px-3 text-left">USD/IDR \ BI Rate</th>
                        {[-50, 0, 50, 100, 150].map((r) => (
                          <th key={r} className="py-2 px-3 text-right font-mono">{r >= 0 ? `+${r}` : r} bps</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {simResult.sensitivityMatrix.map((row: any) => (
                        <tr key={row.fxDeltaPct}>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {row.fxDeltaPct >= 0 ? `+${row.fxDeltaPct}%` : `${row.fxDeltaPct}%`}
                          </td>
                          {row.cells.map((cell: any) => (
                            <td
                              key={cell.rateDeltaBps}
                              className={`py-2 px-3 text-right font-mono ${
                                cell.netProfitDeltaIdr < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {cell.netProfitDeltaIdr >= 0 ? '+' : ''}
                              {formatIdr(cell.netProfitDeltaIdr, true)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </>
          ) : (
            <EmptyState title="Simulasi Belum Tersedia" message="Klik Hitung Dampak untuk memicu simulasi transmisi makro." />
          )}
        </div>
      )}
    </div>
  );
}
