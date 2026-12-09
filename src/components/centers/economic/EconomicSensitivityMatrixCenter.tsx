import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Grid3x3,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { PersonaRole, formatIdr } from '../../../types/eios';
import {
  ActionMessage,
  DataTable,
  DrillDownDrawer,
  KpiCard,
  LoadingBlock,
  PageHeader,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';
import {
  ENTERPRISE_PALETTE,
  EnterpriseBarChart,
  FinancialWaterfall,
  TrendLineChart,
} from '../../charts';

type AnalysisMode = 'TWO_WAY' | 'ONE_WAY' | 'MULTI_VARIABLE' | 'SCENARIO_BASED' | 'MODEL_BUILDER' | 'REPORTS';
type Timeframe = 'MONTHLY' | 'QUARTERLY' | 'ANNUALLY' | 'ROLLING_12M';

function formatOutputCompact(value: number, unit: string): string {
  if (!Number.isFinite(value)) return '0';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'x') return `${value.toFixed(2)}x`;
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}M`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}Jt`;
  return Math.round(value).toLocaleString('id-ID');
}

function getHeatmapCellStyle(intensityScore: number, isZeroBaseline: boolean) {
  if (isZeroBaseline) {
    return 'bg-slate-600/25 dark:bg-slate-700/70 text-slate-900 dark:text-white ring-1 ring-inset ring-sky-500/60';
  }
  if (intensityScore >= 0.65) return 'bg-emerald-600 text-white';
  if (intensityScore >= 0.35) return 'bg-emerald-600/75 text-white';
  if (intensityScore >= 0.1) return 'bg-emerald-700/45 text-emerald-950 dark:text-emerald-100';
  if (intensityScore > -0.1) return 'bg-amber-600/25 text-slate-900 dark:text-slate-100';
  if (intensityScore > -0.35) return 'bg-amber-600/55 text-white';
  if (intensityScore > -0.65) return 'bg-rose-700/70 text-white';
  return 'bg-rose-700 text-white';
}

export function EconomicSensitivityMatrixCenter({ entityId, role }: { entityId: string; role: PersonaRole }) {
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [overview, setOverview] = useState<any>(null);
  const [snapshot, setSnapshot] = useState<any>(null);

  // Controls
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('TWO_WAY');
  const [timeframe, setTimeframe] = useState<Timeframe>('QUARTERLY');
  const [windowPeriods, setWindowPeriods] = useState<number>(12);
  const [industryCode, setIndustryCode] = useState<string>('MANUFACTURING');
  const [primaryOutput, setPrimaryOutput] = useState<string>('EBITDA');
  const [rowVar, setRowVar] = useState<string>('COMMODITY_PRICE');
  const [colVar, setColVar] = useState<string>('FX_USD_IDR');
  const [linkedScenarioId, setLinkedScenarioId] = useState<string>('');
  const [nonlinearEnabled, setNonlinearEnabled] = useState<boolean>(true);
  const [interactionEnabled, setInteractionEnabled] = useState<boolean>(true);

  // Left variable tree state
  const [varSearch, setVarSearch] = useState('');
  const [openGroups, setOpenGroups] = useState<{ econ: boolean; biz: boolean; out: boolean }>({
    econ: true,
    biz: false,
    out: false,
  });
  const [selectedVars, setSelectedVars] = useState<string[]>([
    'INFLATION',
    'INTEREST_RATE',
    'FX_USD_IDR',
    'GDP_GROWTH',
    'COMMODITY_PRICE',
    'LABOR_COST',
    'FREIGHT_RATE',
    'ENERGY_COST',
    'SELLING_PRICE',
    'RAW_MATERIAL_COST',
    'DEBT',
  ]);
  const [customShocks, setCustomShocks] = useState<Record<string, number>>({
    FX_USD_IDR: 5,
    COMMODITY_PRICE: 10,
    INFLATION: 1,
    INTEREST_RATE: 1,
    GDP_GROWTH: -1,
  });

  // Drill-downs & editors
  const [selectedCell, setSelectedCell] = useState<any>(null);
  const [showCalcDrawer, setShowCalcDrawer] = useState(false);
  const [showThresholdForm, setShowThresholdForm] = useState(false);
  const [formulaBarExpanded, setFormulaBarExpanded] = useState(false);

  // Threshold form state
  const [thrMetric, setThrMetric] = useState('GROSS_MARGIN');
  const [thrOp, setThrOp] = useState('>');
  const [thrVal, setThrVal] = useState('30');
  const [thrDriver, setThrDriver] = useState('COMMODITY_PRICE');
  const [thrNote, setThrNote] = useState('Batas margin minimum kebijakan komite risiko');

  // Parameter editor state
  const [editParamVar, setEditParamVar] = useState('FX_USD_IDR');
  const [editElast, setEditElast] = useState('-1.35');
  const [editConvex, setEditConvex] = useState('0.18');
  const [editInteract, setEditInteract] = useState('0.24');
  const [editPassThrough, setEditPassThrough] = useState('0.55');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        entityId,
        industryCode,
        timeframe,
        outputCode: primaryOutput,
        rowVar,
        colVar,
      });
      if (linkedScenarioId) qs.set('scenarioId', linkedScenarioId);
      const data = await apiRequest<any>(`/sensitivity/overview?${qs.toString()}`, { role });
      setOverview(data);
      setSnapshot(data.snapshot);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [entityId, industryCode, timeframe, primaryOutput, rowVar, colVar, linkedScenarioId, role]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function runSensitivityCalculation(persist = true) {
    setRunning(true);
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/sensitivity/calculate', {
        method: 'POST',
        role,
        body: {
          entityId,
          industryCode,
          scenarioId: linkedScenarioId || null,
          analysisMode: analysisMode === 'MODEL_BUILDER' || analysisMode === 'REPORTS' ? 'TWO_WAY' : analysisMode,
          timeframe,
          windowPeriods,
          primaryOutputCode: primaryOutput,
          rowVariableCode: rowVar,
          colVariableCode: colVar,
          selectedVariables: selectedVars,
          shocks: customShocks,
          nonlinearEnabled,
          interactionEnabled,
          persist,
        },
      });
      setSnapshot(res);
      setFeedback({
        tone: 'success',
        message: `Perhitungan sensitivitas (${res.runCode}) selesai · Driver utama: ${res.kpis.mostInfluentialVariable}.`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  }

  async function saveCustomThreshold(e: React.FormEvent) {
    e.preventDefault();
    try {
      const outMeta = (overview?.outputs || []).find((o: any) => o.output_code === thrMetric);
      await apiRequest('/sensitivity/thresholds', {
        method: 'POST',
        role,
        body: {
          metricCode: thrMetric,
          metricLabel: `${outMeta?.output_name || thrMetric} ${thrOp} ${thrVal}${outMeta?.unit === '%' ? '%' : outMeta?.unit === 'x' ? 'x' : ''}`,
          operator: thrOp,
          thresholdValue: Number(thrVal),
          unit: outMeta?.unit || '%',
          driverVariableCode: thrDriver,
          policyNote: thrNote,
        },
      });
      setShowThresholdForm(false);
      setFeedback({ tone: 'success', message: `Ambang batas kebijakan ${thrMetric} berhasil diperbarui.` });
      await runSensitivityCalculation(false);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  }

  async function saveCalibrationParameter(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/sensitivity/parameters', {
        method: 'POST',
        role,
        body: {
          industryCode,
          variableCode: editParamVar,
          linearElasticity: Number(editElast),
          convexityFactor: Number(editConvex),
          fxInteractionCoeff: Number(editInteract),
          passThroughRatio: Number(editPassThrough),
        },
      });
      setFeedback({ tone: 'success', message: `Koefisien non-linear ${editParamVar} (${industryCode}) disimpan & diterapkan.` });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  }

  async function handleGenerateReport() {
    setRunning(true);
    try {
      const rep = await apiRequest<any>('/sensitivity/reports', {
        method: 'POST',
        role,
        body: { runId: snapshot?.runId || null },
      });
      setFeedback({ tone: 'success', message: `Laporan 10 pertanyaan diagnostik (${rep.report_code}) tersimpan.` });
      await loadOverview();
      setAnalysisMode('REPORTS');
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  }

  function handleExport(format: 'csv' | 'json') {
    if (!snapshot?.matrix) return;
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sensitivity-matrix-${industryCode}-${timeframe}.json`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const header = ['RowVar', 'RowDelta%', 'ColVar', 'ColDelta%', 'OutputMetric', 'OutputValue', 'DeltaFromBase', 'PctFromBase', 'LinearDelta', 'InteractionDelta'].join(',');
    const rows = (snapshot.matrix.cells || []).map((c: any) =>
      [c.rowVariableCode, c.rowDeltaPct, c.colVariableCode, c.colDeltaPct, c.outputCode, c.outputValue, c.deltaFromBaseline, c.pctFromBaseline, c.linearDelta, c.nonlinearInteractionDelta].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sensitivity-matrix-${industryCode}-${timeframe}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const allInputs: any[] = overview?.inputs || [];
  const allOutputs: any[] = overview?.outputs || [];
  const activeOutputMeta = useMemo(
    () => allOutputs.find((o) => o.output_code === primaryOutput) || { output_name: 'EBITDA', unit: 'IDR', formula_expression: 'EBITDA = Revenue - COGS - OPEX' },
    [allOutputs, primaryOutput]
  );

  const filteredEconInputs = useMemo(
    () => allInputs.filter((i) => i.dimension_type === 'ECONOMIC' && i.variable_name.toLowerCase().includes(varSearch.toLowerCase())),
    [allInputs, varSearch]
  );
  const filteredBizInputs = useMemo(
    () => allInputs.filter((i) => i.dimension_type === 'BUSINESS' && i.variable_name.toLowerCase().includes(varSearch.toLowerCase())),
    [allInputs, varSearch]
  );

  const tornadoChartData = useMemo(() => {
    return (snapshot?.tornado || []).slice(0, 6).map((t: any) => ({
      label: t.variableName.replace(/\s*\([^)]*\)/g, '').slice(0, 14),
      positive: t.highDeltaPct > 0 ? Math.abs(t.highDeltaPct) : t.lowDeltaPct > 0 ? Math.abs(t.lowDeltaPct) : 0,
      negative: t.highDeltaPct < 0 ? Math.abs(t.highDeltaPct) : t.lowDeltaPct < 0 ? Math.abs(t.lowDeltaPct) : 0,
      magnitude: t.maxAbsImpactPct,
    }));
  }, [snapshot]);

  const timeSeriesData = useMemo(() => {
    return (snapshot?.timeSeries || []).map((pt: any) => ({
      label: pt.period,
      historical: pt.historicalSensitivity,
      forecast: pt.forecastSensitivity,
    }));
  }, [snapshot]);

  const matrixRowSteps: number[] = snapshot?.matrix?.rowSteps || [];
  const matrixColSteps: number[] = snapshot?.matrix?.colSteps || [];
  const matrixCellMap = useMemo(() => {
    const m = new Map<string, any>();
    for (const c of snapshot?.matrix?.cells || []) {
      m.set(`${c.rowDeltaPct}:${c.colDeltaPct}`, c);
    }
    return m;
  }, [snapshot]);

  if (loading && !snapshot) {
    return <LoadingBlock label="Menghubungkan mesin matriks sensitivitas non-linear EIOS..." />;
  }

  const kpis = snapshot?.kpis || {};
  const activeModel = (overview?.models || [])[0];

  return (
    <div className="space-y-4">
      {/* Header matching EIOS & reference cockpit controls */}
      <PageHeader
        domainLabel="Economic Intelligence · Sensitivity Engine"
        title="Economic Sensitivity Matrix"
        subtitle="Enterprise Economic & Financial Sensitivity Analysis Engine — non-linear elasticity, two-way shock matrix, tornado & reverse threshold monitor."
        actions={
          <>
            <select
              value={industryCode}
              onChange={(e) => setIndustryCode(e.target.value)}
              aria-label="Industri Kalibrasi"
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {(overview?.industries || []).map((ind: any) => (
                <option key={ind.industry_code} value={ind.industry_code}>
                  {ind.industry_name}
                </option>
              ))}
            </select>
            <select
              value={windowPeriods}
              onChange={(e) => setWindowPeriods(Number(e.target.value))}
              aria-label="Jendela Periode"
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value={8}>Last 8 Periods</option>
              <option value={12}>Last 12 Quarters</option>
              <option value={16}>Last 16 Quarters</option>
              <option value={24}>Last 24 Months</option>
            </select>
            <button
              onClick={() => setAnalysisMode('MODEL_BUILDER')}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Model {activeModel?.active_version || 'v2.3.0'}
            </button>
            <button
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              onClick={() => runSensitivityCalculation(true)}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Run Matrix
            </button>
          </>
        }
      />

      {feedback && (
        <ActionMessage tone={feedback.tone} message={feedback.message} onClose={() => setFeedback(null)} />
      )}

      {/* Top 4 Headline KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="EBITDA Impact (±10% FX)"
          value={`${kpis.ebitdaImpact10FxPct >= 0 ? '+' : ''}${Number(kpis.ebitdaImpact10FxPct || 0).toFixed(1)}%`}
          meta={`${formatIdr(kpis.ebitdaImpact10FxAbs || 0, true)} (${timeframe})`}
          tone={Number(kpis.ebitdaImpact10FxPct || 0) < 0 ? 'danger' : 'positive'}
          onClick={() => setPrimaryOutput('EBITDA')}
        />
        <KpiCard
          label="FX Sensitivity (per +5%)"
          value={`${kpis.fxSensitivity5Pct >= 0 ? '+' : ''}${Number(kpis.fxSensitivity5Pct || 0).toFixed(1)}%`}
          meta={`${formatIdr(kpis.fxSensitivity5Abs || 0, true)} terhadap baseline`}
          tone={Number(kpis.fxSensitivity5Pct || 0) < 0 ? 'warning' : 'positive'}
        />
        <KpiCard
          label="Inflation Elasticity"
          value={`${Number(kpis.inflationElasticity || 0).toFixed(2)}`}
          meta={`% Δ in ${activeOutputMeta.output_name} per +1% CPI`}
          tone={Math.abs(Number(kpis.inflationElasticity || 0)) >= 1 ? 'warning' : 'neutral'}
        />
        <KpiCard
          label="Cash Flow Reverse Threshold"
          value={
            kpis.cashFlowBreachFxPct !== null && kpis.cashFlowBreachFxPct !== undefined
              ? `${kpis.cashFlowBreachFxPct > 0 ? '+' : ''}${kpis.cashFlowBreachFxPct}% FX`
              : 'Safe > 60%'
          }
          meta={`Batas toleransi FX sebelum OCF < 0`}
          tone={Math.abs(Number(kpis.cashFlowBreachFxPct ?? 99)) <= 10 ? 'danger' : 'warning'}
          onClick={() => setShowCalcDrawer(true)}
        />
      </div>

      {/* Mode Switch Bar + Timeframe Selector + Nonlinear toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['TWO_WAY', 'Two-Way Matrix'],
              ['ONE_WAY', 'One-Way'],
              ['MULTI_VARIABLE', 'Multi-Variable'],
              ['SCENARIO_BASED', 'Scenario-Linked'],
              ['MODEL_BUILDER', 'Parameters & Model'],
              ['REPORTS', '10-Q Report & Validation'],
            ] as Array<[AnalysisMode, string]>
          ).map(([m, label]) => (
            <button
              key={m}
              onClick={() => setAnalysisMode(m)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                analysisMode === m
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-0.5 rounded-md border border-slate-200 dark:border-slate-800">
            {(['MONTHLY', 'QUARTERLY', 'ANNUALLY', 'ROLLING_12M'] as Timeframe[]).map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  timeframe === tf
                    ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tf === 'ROLLING_12M' ? 'Rolling 12M' : tf.charAt(0) + tf.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={nonlinearEnabled}
              onChange={(e) => setNonlinearEnabled(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            Nonlinear
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={interactionEnabled}
              onChange={(e) => setInteractionEnabled(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            FX×Cmd Interaction
          </label>
        </div>
      </div>

      {/* Main 3-Column Analytical Cockpit (Left Variable Rail | Center Matrix / View | Right Tornado) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch">
        {/* LEFT RAIL: VARIABLE SELECTION (10 Econ + 13 Biz + 15 Outputs) */}
        <div className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">Variable Selection</span>
            <span className="text-[11px] font-mono text-slate-500">{selectedVars.length} aktif</span>
          </div>

          <div className="p-3 space-y-2.5 flex-1 overflow-y-auto max-h-[540px]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={varSearch}
                onChange={(e) => setVarSearch(e.target.value)}
                placeholder="Search variables..."
                className="w-full pl-8 pr-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>

            {/* Scenario Lab Integration Selector */}
            <div>
              <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Link Scenario Lab Preset (Opsional)
              </label>
              <select
                value={linkedScenarioId}
                onChange={(e) => setLinkedScenarioId(e.target.value)}
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="">-- Shock Manual / Standalone --</option>
                {(overview?.scenarios || []).map((sc: any) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name} ({sc.scenario_category})
                  </option>
                ))}
              </select>
            </div>

            {/* Economic Variables (10) */}
            <div>
              <button
                onClick={() => setOpenGroups((g) => ({ ...g, econ: !g.econ }))}
                className="w-full flex items-center justify-between py-1 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <span className="flex items-center gap-1">
                  {openGroups.econ ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  Economic Variables (10)
                </span>
              </button>
              {openGroups.econ && (
                <div className="mt-1 space-y-1 pl-1">
                  {filteredEconInputs.map((v) => {
                    const checked = selectedVars.includes(v.variable_code);
                    return (
                      <div key={v.id} className="flex items-center justify-between gap-1.5 text-xs py-0.5">
                        <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedVars((prev) =>
                                e.target.checked
                                  ? [...prev, v.variable_code]
                                  : prev.filter((x) => x !== v.variable_code)
                              );
                            }}
                            className="rounded border-slate-300 dark:border-slate-700"
                          />
                          <span className="truncate text-slate-700 dark:text-slate-300">{v.variable_name}</span>
                        </label>
                        <input
                          type="number"
                          step={v.step_pct}
                          value={customShocks[v.variable_code] ?? 0}
                          onChange={(e) =>
                            setCustomShocks((prev) => ({ ...prev, [v.variable_code]: Number(e.target.value) }))
                          }
                          title={`Shock (${v.unit})`}
                          className="w-14 px-1.5 py-0.5 text-right font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Business Variables (13) */}
            <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setOpenGroups((g) => ({ ...g, biz: !g.biz }))}
                className="w-full flex items-center justify-between py-1 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <span className="flex items-center gap-1">
                  {openGroups.biz ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  Business Variables (13)
                </span>
              </button>
              {openGroups.biz && (
                <div className="mt-1 space-y-1 pl-1">
                  {filteredBizInputs.map((v) => {
                    const checked = selectedVars.includes(v.variable_code);
                    return (
                      <div key={v.id} className="flex items-center justify-between gap-1.5 text-xs py-0.5">
                        <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedVars((prev) =>
                                e.target.checked
                                  ? [...prev, v.variable_code]
                                  : prev.filter((x) => x !== v.variable_code)
                              );
                            }}
                            className="rounded border-slate-300 dark:border-slate-700"
                          />
                          <span className="truncate text-slate-700 dark:text-slate-300">{v.variable_name}</span>
                        </label>
                        <input
                          type="number"
                          step={v.step_pct}
                          value={customShocks[v.variable_code] ?? 0}
                          onChange={(e) =>
                            setCustomShocks((prev) => ({ ...prev, [v.variable_code]: Number(e.target.value) }))
                          }
                          title={`Shock (${v.unit})`}
                          className="w-14 px-1.5 py-0.5 text-right font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Financial Outputs (15) */}
            <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setOpenGroups((g) => ({ ...g, out: !g.out }))}
                className="w-full flex items-center justify-between py-1 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <span className="flex items-center gap-1">
                  {openGroups.out ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  Financial Outputs (15)
                </span>
              </button>
              {openGroups.out && (
                <div className="mt-1 space-y-1 pl-1">
                  {allOutputs.map((o) => (
                    <label key={o.id} className="flex items-center gap-2 text-xs py-0.5 cursor-pointer">
                      <input
                        type="radio"
                        name="primaryOutputRadio"
                        checked={primaryOutput === o.output_code}
                        onChange={() => setPrimaryOutput(o.output_code)}
                      />
                      <span className="truncate text-slate-700 dark:text-slate-300">{o.output_name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* CENTER VIEWPORT */}
        <div className="xl:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col">
          {(analysisMode === 'TWO_WAY' || analysisMode === 'SCENARIO_BASED') && (
            <>
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Grid3x3 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    Two-Way Sensitivity Matrix · {activeOutputMeta.output_name}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={rowVar}
                    onChange={(e) => setRowVar(e.target.value)}
                    aria-label="Variabel Baris Matriks"
                    className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                  >
                    {allInputs.map((i) => (
                      <option key={i.variable_code} value={i.variable_code}>
                        Row: {i.variable_name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={colVar}
                    onChange={(e) => setColVar(e.target.value)}
                    aria-label="Variabel Kolom Matriks"
                    className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                  >
                    {allInputs.map((i) => (
                      <option key={i.variable_code} value={i.variable_code}>
                        Col: {i.variable_name}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => setShowCalcDrawer(true)}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Drill Down
                  </button>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Baseline {snapshot?.matrix?.colVariable?.variable_name}:{' '}
                    <strong className="font-mono text-slate-800 dark:text-slate-200">
                      {snapshot?.matrix?.colVariable?.baseline_value?.toLocaleString('id-ID')} {snapshot?.matrix?.colVariable?.unit}
                    </strong>{' '}
                    | {snapshot?.matrix?.rowVariable?.variable_name}:{' '}
                    <strong className="font-mono text-slate-800 dark:text-slate-200">
                      {snapshot?.matrix?.rowVariable?.baseline_value?.toLocaleString('id-ID')} {snapshot?.matrix?.rowVariable?.unit}
                    </strong>
                  </span>
                  <span className="font-mono">
                    Base {activeOutputMeta.output_name}: {formatOutputCompact(snapshot?.matrix?.baselineOutput || 0, activeOutputMeta.unit)}
                  </span>
                </div>

                {/* Color-Scaled Matrix Table */}
                <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-xs border-collapse tabular-nums">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 px-2.5 text-left font-semibold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800">
                          {snapshot?.matrix?.rowVariable?.variable_name?.split(' ')[0]} Δ \ {snapshot?.matrix?.colVariable?.variable_name?.split(' ')[0]} Δ
                        </th>
                        {matrixColSteps.map((cStep) => (
                          <th key={cStep} className="py-2 px-2 text-center font-mono font-semibold text-slate-700 dark:text-slate-200">
                            {cStep > 0 ? `+${cStep}%` : `${cStep}%`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {matrixRowSteps.map((rStep) => (
                        <tr key={rStep}>
                          <td className="py-2.5 px-2.5 font-mono font-semibold bg-slate-50 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                            {rStep > 0 ? `+${rStep}%` : `${rStep}%`}
                          </td>
                          {matrixColSteps.map((cStep) => {
                            const cell = matrixCellMap.get(`${rStep}:${cStep}`);
                            if (!cell) return <td key={cStep} className="p-2 text-center">-</td>;
                            const isZero = rStep === 0 && cStep === 0;
                            const cls = getHeatmapCellStyle(cell.intensityScore, isZero);
                            return (
                              <td key={cStep} className="p-0.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedCell(cell)}
                                  title={`Klik untuk formula detail (Delta: ${cell.pctFromBaseline}%)`}
                                  className={`w-full py-2.5 px-1.5 rounded text-center font-mono text-xs font-semibold transition-transform hover:scale-[1.02] ${cls}`}
                                >
                                  <div>{formatOutputCompact(cell.outputValue, activeOutputMeta.unit)}</div>
                                  <div className="text-[10px] opacity-85 font-normal">
                                    {cell.pctFromBaseline >= 0 ? '+' : ''}{cell.pctFromBaseline.toFixed(1)}%
                                  </div>
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Inline Selected Cell Detail Pillless Strip */}
                {selectedCell ? (
                  <div className="rounded-md border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2 font-semibold text-slate-900 dark:text-slate-100">
                      <span>
                        Sel Terpilih: {selectedCell.rowVariableCode} ({selectedCell.rowDeltaPct > 0 ? '+' : ''}{selectedCell.rowDeltaPct}%) ×{' '}
                        {selectedCell.colVariableCode} ({selectedCell.colDeltaPct > 0 ? '+' : ''}{selectedCell.colDeltaPct}%)
                      </span>
                      <span className="font-mono text-sky-700 dark:text-sky-300">
                        {formatOutputCompact(selectedCell.outputValue, activeOutputMeta.unit)} ({selectedCell.pctFromBaseline >= 0 ? '+' : ''}{selectedCell.pctFromBaseline}%)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                      Linear Component: {formatIdr(selectedCell.linearDelta, true)} · Nonlinear/Interaction: {formatIdr(selectedCell.nonlinearInteractionDelta, true)}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Klik sel matriks mana pun untuk melihat dekomposisi efek linear vs interaksi non-linear dan formula perhitungan lengkap.
                  </div>
                )}
              </div>
            </>
          )}

          {(analysisMode === 'ONE_WAY' || analysisMode === 'MULTI_VARIABLE') && (
            <div className="p-4 space-y-3 overflow-y-auto max-h-[540px]">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {analysisMode === 'ONE_WAY'
                    ? `One-Way Partial Derivative & Finite Difference (${activeOutputMeta.output_name})`
                    : 'Multi-Variable Nonlinear Combined Impact (15 Financial Outputs)'}
                </h2>
                <StatusLabel status={interactionEnabled ? 'NONLINEAR + INTERACTION' : 'LINEAR ONLY'} tone="info" />
              </div>

              {analysisMode === 'MULTI_VARIABLE' ? (
                <>
                  <FinancialWaterfall
                    height={190}
                    data={[
                      { label: 'Base EBITDA', value: snapshot?.baselineOutputs?.EBITDA || 0, stepType: 'start' },
                      { label: 'Linear Effect', value: snapshot?.multiVariableResult?.decomposition?.linearDeltaEbitda || 0, stepType: 'delta' },
                      { label: 'Convexity', value: snapshot?.multiVariableResult?.decomposition?.convexityDeltaEbitda || 0, stepType: 'delta' },
                      { label: 'FX×Cmd Cross', value: snapshot?.multiVariableResult?.decomposition?.interactionDeltaEbitda || 0, stepType: 'delta' },
                      { label: 'Sim EBITDA', value: snapshot?.multiVariableResult?.outputs?.EBITDA || 0, stepType: 'total' },
                    ]}
                    valueFormatter={(v) => formatIdr(v, true)}
                  />
                  <DataTable
                    columns={[
                      { key: 'output_name', label: 'Output Finansial' },
                      {
                        key: 'baseline',
                        label: 'Baseline',
                        align: 'right',
                        render: (r) => <span className="font-mono">{formatOutputCompact(r.baseline, r.unit)}</span>,
                      },
                      {
                        key: 'simulated',
                        label: 'Simulasi',
                        align: 'right',
                        render: (r) => <span className="font-mono font-semibold">{formatOutputCompact(r.simulated, r.unit)}</span>,
                      },
                      {
                        key: 'pct',
                        label: '% Δ',
                        align: 'right',
                        render: (r) => (
                          <span className={`font-mono ${r.pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {r.pct >= 0 ? '+' : ''}{r.pct.toFixed(2)}%
                          </span>
                        ),
                      },
                    ]}
                    rows={allOutputs.map((o) => ({
                      id: o.id,
                      output_name: o.output_name,
                      unit: o.unit,
                      baseline: snapshot?.baselineOutputs?.[o.output_code] ?? 0,
                      simulated: snapshot?.multiVariableResult?.outputs?.[o.output_code] ?? 0,
                      pct: snapshot?.multiVariableResult?.pctDeltas?.[o.output_code] ?? 0,
                    }))}
                  />
                </>
              ) : (
                <DataTable
                  columns={[
                    { key: 'variableName', label: 'Variabel Driver' },
                    { key: 'shockLabel', label: 'Shock', align: 'right' },
                    {
                      key: 'percentageDelta',
                      label: '% Δ Output',
                      align: 'right',
                      render: (r) => (
                        <span className={`font-mono font-semibold ${r.percentageDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {r.percentageDelta >= 0 ? '+' : ''}{r.percentageDelta.toFixed(2)}%
                        </span>
                      ),
                    },
                    {
                      key: 'partialDerivative',
                      label: '∂Y/∂X (Forward)',
                      align: 'right',
                      render: (r) => <span className="font-mono text-[11px]">{formatOutputCompact(r.partialDerivative, activeOutputMeta.unit)}</span>,
                    },
                    {
                      key: 'finiteDifference',
                      label: 'Finite Diff (Central)',
                      align: 'right',
                      render: (r) => <span className="font-mono text-[11px]">{formatOutputCompact(r.finiteDifference, activeOutputMeta.unit)}</span>,
                    },
                  ]}
                  rows={snapshot?.oneWayResults || []}
                />
              )}
            </div>
          )}

          {analysisMode === 'MODEL_BUILDER' && (
            <div className="p-4 space-y-4 overflow-y-auto max-h-[540px]">
              <div>
                <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Calibrate Reusable Model Parameters ({industryCode} · {activeModel?.active_version || 'v2.3.0'})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Parameter elastisitas, faktor konveksitas non-linear, dan efek interaksi FX×Komoditas disimpan per industri tanpa hardcoding statis.
                </p>
              </div>

              <form onSubmit={saveCalibrationParameter} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end border border-slate-200 dark:border-slate-800 rounded-md p-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[10px] text-slate-500 mb-1">Variabel</label>
                  <select
                    value={editParamVar}
                    onChange={(e) => setEditParamVar(e.target.value)}
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs"
                  >
                    {(overview?.parameters || []).map((p: any) => (
                      <option key={p.variable_code} value={p.variable_code}>{p.variable_code}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Elasticity</label>
                  <input type="number" step="0.01" value={editElast} onChange={(e) => setEditElast(e.target.value)} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Convexity</label>
                  <input type="number" step="0.01" value={editConvex} onChange={(e) => setEditConvex(e.target.value)} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">FX Interact</label>
                  <input type="number" step="0.01" value={editInteract} onChange={(e) => setEditInteract(e.target.value)} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs font-mono" />
                </div>
                <button type="submit" className="rounded bg-sky-600 hover:bg-sky-700 text-white px-3 py-1 text-xs font-medium">
                  Simpan Parameter
                </button>
              </form>

              <DataTable
                columns={[
                  { key: 'variable_code', label: 'Variable' },
                  { key: 'linear_elasticity', label: 'Elasticity', align: 'right' },
                  { key: 'convexity_factor', label: 'Convexity', align: 'right' },
                  { key: 'fx_interaction_coeff', label: 'FX Interact', align: 'right' },
                  { key: 'pass_through_ratio', label: 'Pass-Through', align: 'right' },
                ]}
                rows={overview?.parameters || []}
              />
            </div>
          )}

          {analysisMode === 'REPORTS' && (
            <div className="p-4 space-y-3 overflow-y-auto max-h-[540px]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Financial Impact & 10-Question Diagnostic Report
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Jawaban terkuantifikasi atas 10 pertanyaan sensitivitas strategis & hasil uji validasi model.
                  </p>
                </div>
                <button
                  onClick={handleGenerateReport}
                  disabled={running}
                  className="inline-flex items-center gap-1 rounded bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1 text-xs font-medium whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Buat Laporan Baru
                </button>
              </div>

              {(overview?.reports || []).length > 0 ? (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {overview.reports[0].title} · <span className="font-mono text-sky-600 dark:text-sky-400">{overview.reports[0].report_code}</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                    {(overview.reports[0].ten_questions || []).map((q: any) => (
                      <div key={q.qNo} className="p-2.5 text-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{q.qNo}. {q.question}</div>
                        <div className="mt-0.5 text-slate-600 dark:text-slate-300">{q.answer}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-md">
                  Belum ada laporan tersimpan. Klik "Buat Laporan Baru" untuk menghasilkan jawaban 10 pertanyaan kuantitatif.
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT RAIL: TORNADO ANALYSIS */}
        <div className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">Tornado Analysis</span>
            <select
              value={primaryOutput}
              onChange={(e) => setPrimaryOutput(e.target.value)}
              aria-label="Output Finansial Tornado"
              className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:text-slate-200"
            >
              {allOutputs.map((o) => (
                <option key={o.output_code} value={o.output_code}>{o.output_name}</option>
              ))}
            </select>
          </div>
          <div className="p-3 flex-1 flex flex-col justify-between space-y-2">
            <EnterpriseBarChart
              height={260}
              layout="vertical"
              data={tornadoChartData}
              series={[
                { key: 'positive', label: 'Positive Impact (%)', color: ENTERPRISE_PALETTE.primary },
                { key: 'negative', label: 'Negative Impact (%)', color: ENTERPRISE_PALETTE.warning },
              ]}
              valueFormatter={(v) => `${Number(v).toFixed(1)}%`}
              showLegend={true}
            />
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              {(snapshot?.tornado || []).slice(0, 5).map((t: any) => (
                <div key={t.variableCode} className="flex items-center justify-between gap-2">
                  <span className="truncate text-slate-700 dark:text-slate-300">{t.variableName}</span>
                  <span className={`font-mono font-semibold shrink-0 ${t.dominantDirection === 'POSITIVE' ? 'text-sky-600 dark:text-sky-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    ±{t.maxAbsImpactPct.toFixed(1)}% ({t.shockLabel})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* LOWER 3-PANEL ROW: Elasticity Analysis | Threshold Monitor | Historical vs Forecast Sensitivity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Panel 1: Elasticity Analysis */}
        <Panel
          title="Elasticity Analysis"
          subtitle="% Δ Output per % Δ Input + ∂Y/∂X"
          className="lg:col-span-4"
        >
          <DataTable
            columns={[
              {
                key: 'variableName',
                label: 'Variable',
                render: (r) => <span className="truncate font-medium">{r.variableName.replace(/\s*\([^)]*\)/g, '')}</span>,
              },
              {
                key: 'elasticity',
                label: 'Elasticity',
                align: 'right',
                render: (r) => <span className="font-mono font-semibold">{Number(r.elasticity).toFixed(2)}</span>,
              },
              {
                key: 'interpretation',
                label: 'Interpretation',
                render: (r) => (
                  <span
                    className={`text-[11px] font-medium ${
                      r.interpretation === 'High Sensitivity'
                        ? 'text-amber-600 dark:text-amber-400'
                        : r.interpretation === 'Moderate'
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {r.interpretation}
                  </span>
                ),
              },
            ]}
            rows={(snapshot?.elasticities || []).slice(0, 6)}
          />
        </Panel>

        {/* Panel 2: Threshold Monitor + Policy Threshold Editor */}
        <Panel
          title="Threshold Monitor"
          subtitle="Policy limits & reverse sensitivity breach tolerance"
          className="lg:col-span-4"
          rightSlot={
            <button
              onClick={() => setShowThresholdForm((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              {showThresholdForm ? 'Tutup' : 'Atur Threshold'}
            </button>
          }
        >
          {showThresholdForm && (
            <form onSubmit={saveCustomThreshold} className="mb-3 p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 grid grid-cols-2 gap-2 text-xs">
              <select value={thrMetric} onChange={(e) => setThrMetric(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                {allOutputs.map((o) => <option key={o.output_code} value={o.output_code}>{o.output_name}</option>)}
              </select>
              <div className="flex gap-1">
                <select value={thrOp} onChange={(e) => setThrOp(e.target.value)} className="w-14 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-1 font-mono">
                  <option value=">">&gt;</option>
                  <option value=">=">&gt;=</option>
                  <option value="<">&lt;</option>
                  <option value="<=">&lt;=</option>
                </select>
                <input type="number" step="0.1" value={thrVal} onChange={(e) => setThrVal(e.target.value)} className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
              </div>
              <select value={thrDriver} onChange={(e) => setThrDriver(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                {allInputs.slice(0, 10).map((i) => <option key={i.variable_code} value={i.variable_code}>Driver: {i.variable_name}</option>)}
              </select>
              <button type="submit" className="rounded bg-sky-600 hover:bg-sky-700 text-white px-2 py-1 font-medium">Simpan Batas</button>
            </form>
          )}
          <DataTable
            columns={[
              { key: 'metric_label', label: 'Metric' },
              {
                key: 'current_value',
                label: 'Current',
                align: 'right',
                render: (r) => <span className="font-mono">{formatOutputCompact(r.current_value ?? 0, r.unit)}</span>,
              },
              {
                key: 'reverse_breach_delta_pct',
                label: 'Breach Limit',
                align: 'right',
                render: (r) => (
                  <span className="font-mono text-[11px]">
                    {r.reverse_breach_delta_pct !== null && r.reverse_breach_delta_pct !== undefined
                      ? `${r.reverse_breach_delta_pct > 0 ? '+' : ''}${r.reverse_breach_delta_pct}%`
                      : 'Safe'}
                  </span>
                ),
              },
              {
                key: 'breach_status',
                label: 'Status',
                align: 'center',
                render: (r) => (
                  <StatusLabel
                    status={r.breach_status}
                    tone={r.breach_status === 'BREACHED' ? 'danger' : r.breach_status === 'WARNING' ? 'warning' : 'success'}
                  />
                ),
              },
            ]}
            rows={snapshot?.thresholdMonitor || []}
          />
        </Panel>

        {/* Panel 3: Historical vs Forecast Sensitivity */}
        <Panel
          title="Historical vs Forecast Sensitivity"
          subtitle={`Time-varying sensitivity index (${timeframe})`}
          className="lg:col-span-4"
        >
          <TrendLineChart
            height={215}
            variant="line"
            data={timeSeriesData}
            series={[
              { key: 'historical', label: 'Historical', color: ENTERPRISE_PALETTE.primary },
              { key: 'forecast', label: 'Forecast', color: ENTERPRISE_PALETTE.warning },
            ]}
            valueFormatter={(v) => `${Number(v).toFixed(2)}x`}
          />
        </Panel>
      </div>

      {/* Bottom Formula Inspection & Model Validation Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-2.5">
          <button
            onClick={() => setFormulaBarExpanded((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">Formula Inspection</span>
              <span className="font-mono text-slate-600 dark:text-slate-300 truncate">{activeOutputMeta.formula_expression}</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${formulaBarExpanded ? 'rotate-180' : ''}`} />
          </button>
          {formulaBarExpanded && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px]">
              {(snapshot?.multiVariableResult?.formulaBreakdown || []).map((step: any, i: number) => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{step.step}:</span>{' '}
                    <span className="font-mono text-slate-500 dark:text-slate-400">{step.formula}</span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 shrink-0">{step.valueDisplay}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">Model Assumptions:</strong>{' '}
            {nonlinearEnabled ? 'Nonlinear' : 'Linear'} · {interactionEnabled ? 'Includes FX×Cmd Interaction Effects' : 'No Interaction'} ·{' '}
            Monte Carlo {snapshot?.monteCarlo?.iterations || 600} Runs · {snapshot?.baselineSource}
          </div>
          <button
            onClick={() => setShowCalcDrawer(true)}
            className="rounded border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 px-3 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 whitespace-nowrap"
          >
            View Calculation Details →
          </button>
        </div>
      </div>

      {/* Calculation & Validation Drill-Down Drawer */}
      <DrillDownDrawer
        open={showCalcDrawer}
        title="Model Validation, Monte Carlo & Calculation Audit"
        subtitle={`Model ${activeModel?.active_version || 'v2.3.0'} · ${industryCode} · ${timeframe}`}
        onClose={() => setShowCalcDrawer(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <KpiCard label="MC P5 (Downside)" value={formatOutputCompact(snapshot?.monteCarlo?.p5 || 0, activeOutputMeta.unit)} meta="5th percentile" tone="danger" />
            <KpiCard label="MC P50 (Median)" value={formatOutputCompact(snapshot?.monteCarlo?.p50 || 0, activeOutputMeta.unit)} meta="50th percentile" />
            <KpiCard label="MC P95 (Upside)" value={formatOutputCompact(snapshot?.monteCarlo?.p95 || 0, activeOutputMeta.unit)} meta="95th percentile" tone="positive" />
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">Automated Model Validation Checks</h4>
            <div className="space-y-1.5">
              {(snapshot?.validationChecks?.checks || []).map((c: any) => (
                <div key={c.name} className="rounded border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{c.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{c.detail}</div>
                  </div>
                  <StatusLabel status={c.status} tone={c.status === 'PASS' ? 'success' : 'danger'} />
                </div>
              ))}
            </div>
          </div>

          {snapshot?.regressionSummary && (
            <div className="rounded border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Historical OLS Regression Benchmark (R² = {snapshot.regressionSummary.rSquared})
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Sample Size: {snapshot.regressionSummary.sampleSize} observasi historis · Adjusted R² = {snapshot.regressionSummary.adjustedRSquared}
              </div>
            </div>
          )}

          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">Traceable Nonlinear Formula Chain</h4>
            <DataTable
              columns={[
                { key: 'step', label: 'Step' },
                { key: 'formula', label: 'Formula' },
                { key: 'valueDisplay', label: 'Result', align: 'right' },
              ]}
              rows={snapshot?.multiVariableResult?.formulaBreakdown || []}
            />
          </div>
        </div>
      </DrillDownDrawer>
    </div>
  );
}
