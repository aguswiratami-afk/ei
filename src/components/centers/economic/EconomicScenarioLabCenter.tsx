import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart2,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  FlaskConical,
  GitCompare,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sliders,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { PersonaRole, formatIdr } from '../../../types/eios';
import {
  ActionMessage,
  DataTable,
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

type LabTab = 'overview' | 'builder' | 'montecarlo' | 'compare' | 'governance';

const MODELING_MODES = ['STATIC', 'DYNAMIC', 'MULTI_VARIABLE', 'LINKED', 'PROBABILISTIC', 'PATH_BASED', 'CONDITIONAL'] as const;
const SIM_METHODS = ['MONTE_CARLO', 'MULTI_PERIOD', 'HISTORICAL_SHOCK', 'DETERMINISTIC_STRESS', 'REVERSE_STRESS', 'SENSITIVITY', 'CORRELATED_VARIABLE', 'RECOVERY_PATH'] as const;
const DISTRIBUTIONS = ['NORMAL', 'LOGNORMAL', 'UNIFORM', 'TRIANGULAR', 'EMPIRICAL', 'USER_DEFINED'] as const;
const RECOVERY_PROFILES = ['V_SHAPED', 'U_SHAPED', 'L_SHAPED', 'GRADUAL_LINEAR'] as const;
const HORIZONS = [3, 6, 12, 24, 36] as const;

export function EconomicScenarioLabCenter({ entityId, role }: { entityId: string; role: PersonaRole }) {
  const [tab, setTab] = useState<LabTab>('overview');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [catalogData, setCatalogData] = useState<any>(null);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('SCN-LAB-STAGFL');
  const [scenarioDetail, setScenarioDetail] = useState<any>(null);
  const [activeResult, setActiveResult] = useState<any>(null);

  // Left Control Rail parameters
  const [simMethod, setSimMethod] = useState<string>('MONTE_CARLO');
  const [distribution, setDistribution] = useState<string>('NORMAL');
  const [horizonMonths, setHorizonMonths] = useState<number>(12);
  const [iterations, setIterations] = useState<number>(500);
  const [randomSeed, setRandomSeed] = useState<number>(20261208);
  const [historicalPreset, setHistoricalPreset] = useState<string>('2022_INFLATION_HIKE');

  // Builder / Edit state
  const [editVars, setEditVars] = useState<any[]>([]);
  const [editName, setEditName] = useState<string>('');
  const [editDesc, setEditDesc] = useState<string>('');
  const [editMode, setEditMode] = useState<string>('MULTI_VARIABLE');
  const [editIndustry, setEditIndustry] = useState<string>('MANUFACTURING');
  const [editProb, setEditProb] = useState<number>(15);
  const [editRecovery, setEditRecovery] = useState<string>('U_SHAPED');
  const [changeNote, setChangeNote] = useState<string>('Penyesuaian asumsi variabel makro');

  // Create New Scenario form
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('CUSTOM');
  const [newTemplateCode, setNewTemplateCode] = useState('CUSTOM');
  const [newIndustry, setNewIndustry] = useState('MANUFACTURING');
  const [newHorizon, setNewHorizon] = useState(12);
  const [newProb, setNewProb] = useState(15);

  // Comparison state
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparisonResult, setComparisonResult] = useState<any>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<any>('/scenarios', { role });
      setCatalogData(data);
      const list: any[] = data.scenarios || [];
      if (list.length > 0 && !list.some((s) => s.id === selectedScenarioId)) {
        setSelectedScenarioId(list[0].id);
      }
      if (list.length >= 3 && compareIds.length === 0) {
        setCompareIds(list.slice(0, 3).map((s) => s.id));
      }
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [role]);

  const loadScenarioDetail = useCallback(async (scenId: string) => {
    if (!scenId) return;
    try {
      const detail = await apiRequest<any>(`/scenarios/${encodeURIComponent(scenId)}`, { role });
      setScenarioDetail(detail);
      const s = detail.scenario;
      setEditName(s.name);
      setEditDesc(s.description);
      setEditMode(s.modeling_mode);
      setEditIndustry(s.industry_code);
      setEditProb(s.probability_assumption_pct);
      setEditRecovery(s.recovery_profile);
      setHorizonMonths(s.forecast_horizon_months);
      setEditVars(detail.variables || []);

      if (detail.results && detail.results.length > 0) {
        const latest = detail.results[0];
        setActiveResult({
          jobId: latest.job_id,
          resultId: latest.id,
          randomSeed: latest.random_seed,
          executedAt: latest.executed_at,
          validationStatus: latest.validation_status,
          outputSummary: JSON.parse(latest.output_summary_json),
          businessImpact: JSON.parse(latest.business_impact_json),
          multiPeriod: JSON.parse(latest.multi_period_json),
          monteCarlo: JSON.parse(latest.monte_carlo_json),
          stressTesting: JSON.parse(latest.stress_testing_json),
          sensitivityTornado: JSON.parse(latest.sensitivity_tornado_json),
          mitigationAlternatives: JSON.parse(latest.mitigation_test_json),
        });
      } else {
        // Trigger initial deterministic/Monte Carlo run automatically so charts show immediately
        const runOut = await apiRequest<any>(`/scenarios/${encodeURIComponent(scenId)}/run`, {
          method: 'POST',
          role,
          body: { simulationMethod: 'MONTE_CARLO', distributionType: 'NORMAL', iterations: 400, randomSeed: 20261208 },
        });
        setActiveResult(runOut);
      }
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  }, [role]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (selectedScenarioId) {
      loadScenarioDetail(selectedScenarioId);
    }
  }, [selectedScenarioId, loadScenarioDetail]);

  const handleRunSimulation = async () => {
    if (!selectedScenarioId) return;
    setRunning(true);
    setFeedback(null);
    try {
      const out = await apiRequest<any>(`/scenarios/${encodeURIComponent(selectedScenarioId)}/run`, {
        method: 'POST',
        role,
        body: {
          simulationMethod: simMethod,
          distributionType: distribution,
          iterations,
          randomSeed,
          horizonMonths,
          historicalPreset,
        },
      });
      setActiveResult(out);
      setFeedback({
        tone: 'success',
        message: `Simulasi ${out.outputSummary.scenarioCode} (${simMethod} / ${distribution}, ${iterations} iterasi, seed ${randomSeed}) selesai dalam ${out.durationMs} ms.`,
      });
      await loadCatalog();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleSaveScenarioVersion = async () => {
    if (!selectedScenarioId) return;
    setRunning(true);
    setFeedback(null);
    try {
      const out = await apiRequest<any>(`/scenarios/${encodeURIComponent(selectedScenarioId)}`, {
        method: 'PUT',
        role,
        body: {
          name: editName,
          description: editDesc,
          modelingMode: editMode,
          industryCode: editIndustry,
          entityId,
          forecastHorizonMonths: horizonMonths,
          probabilityAssumptionPct: editProb,
          recoveryProfile: editRecovery,
          changeNote,
          variables: editVars,
        },
      });
      setFeedback({ tone: 'success', message: `Skenario diperbarui ke versi v${out.version_no}.0.` });
      await loadScenarioDetail(selectedScenarioId);
      await loadCatalog();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleCreateScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setFeedback(null);
    try {
      const created = await apiRequest<any>('/scenarios', {
        method: 'POST',
        role,
        body: {
          name: newName,
          scenarioCategory: newCategory,
          templateCode: newTemplateCode,
          industryCode: newIndustry,
          entityId,
          forecastHorizonMonths: newHorizon,
          probabilityAssumptionPct: newProb,
        },
      });
      setShowNewModal(false);
      setNewName('');
      await loadCatalog();
      setSelectedScenarioId(created.id);
      setFeedback({ tone: 'success', message: `Skenario baru ${created.scenario_code} dibuat.` });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleQuickStartTemplate = async (tpl: any) => {
    // Select existing seeded scenario matching category if available, else create one from template
    const match = (catalogData?.scenarios || []).find((s: any) => s.scenario_category === tpl.scenario_category);
    if (match) {
      setSelectedScenarioId(match.id);
      return;
    }
    setRunning(true);
    try {
      const created = await apiRequest<any>('/scenarios', {
        method: 'POST',
        role,
        body: {
          name: `${tpl.name} (${new Date().toLocaleDateString('id-ID')})`,
          scenarioCategory: tpl.scenario_category,
          templateCode: tpl.code,
          industryCode: editIndustry || 'MANUFACTURING',
          entityId,
          forecastHorizonMonths: tpl.default_horizon_months,
          probabilityAssumptionPct: tpl.default_probability_pct,
        },
      });
      await loadCatalog();
      setSelectedScenarioId(created.id);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleCloneScenario = async () => {
    if (!selectedScenarioId) return;
    setRunning(true);
    try {
      const cloned = await apiRequest<any>(`/scenarios/${encodeURIComponent(selectedScenarioId)}/clone`, {
        method: 'POST',
        role,
        body: { name: `${editName} (Variant)` },
      });
      await loadCatalog();
      setSelectedScenarioId(cloned.id);
      setFeedback({ tone: 'success', message: `Skenario dikloning menjadi ${cloned.scenario_code}.` });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleApproval = async (decision: 'APPROVED' | 'PENDING' | 'REJECTED') => {
    if (!selectedScenarioId) return;
    setRunning(true);
    try {
      await apiRequest(`/scenarios/${encodeURIComponent(selectedScenarioId)}/approve`, {
        method: 'POST',
        role,
        body: { decision, comments: `${decision} via Economic Scenario Lab` },
      });
      await loadScenarioDetail(selectedScenarioId);
      await loadCatalog();
      setFeedback({ tone: 'success', message: `Status tata kelola skenario diperbarui (${decision}).` });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleArchiveScenario = async () => {
    if (!selectedScenarioId) return;
    setRunning(true);
    try {
      await apiRequest(`/scenarios/${encodeURIComponent(selectedScenarioId)}/archive`, { method: 'POST', role });
      await loadScenarioDetail(selectedScenarioId);
      await loadCatalog();
      setFeedback({ tone: 'info', message: 'Skenario diarsipkan.' });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleCompare = async () => {
    if (compareIds.length < 2) {
      setFeedback({ tone: 'error', message: 'Centang minimal 2 skenario untuk perbandingan.' });
      return;
    }
    setRunning(true);
    try {
      const out = await apiRequest<any>('/scenarios/compare', {
        method: 'POST',
        role,
        body: { scenarioIds: compareIds },
      });
      setComparisonResult(out);
      setFeedback({ tone: 'success', message: `Perbandingan ${out.scenarios.length} skenario selesai (Expected EBITDA: ${formatIdr(out.probWeightedEbitdaIdr, true)}).` });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!selectedScenarioId) return;
    setRunning(true);
    try {
      const rep = await apiRequest<any>(`/scenarios/${encodeURIComponent(selectedScenarioId)}/report`, {
        method: 'POST',
        role,
      });
      await loadCatalog();
      setFeedback({ tone: 'success', message: `Laporan ${rep.report_code} (10 pertanyaan & mitigasi) berhasil dibuat.` });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  const handleExportResultJson = () => {
    if (!activeResult) return;
    const blob = new Blob([JSON.stringify(activeResult, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scenario-${activeResult.outputSummary?.scenarioCode || 'sim'}-seed-${activeResult.randomSeed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const biz = activeResult?.businessImpact || {};
  const summary = activeResult?.outputSummary || {};
  const mp: any[] = activeResult?.multiPeriod || [];
  const mc = activeResult?.monteCarlo || {};
  const tornado: any[] = activeResult?.sensitivityTornado || [];

  const waterfallData = useMemo(() => {
    if (!biz.baseline || !biz.impacts) return [];
    return [
      { label: 'Base EBITDA', value: Math.round(biz.baseline.ebitda / 1e6), stepType: 'start' as const },
      { label: 'Revenue Δ', value: Math.round(biz.impacts.revenueImpactIdr / 1e6), stepType: 'delta' as const },
      { label: 'COGS Δ', value: -Math.round(biz.impacts.cogsImpactIdr / 1e6), stepType: 'delta' as const },
      { label: 'OPEX Δ', value: -Math.round(biz.impacts.opexImpactIdr / 1e6), stepType: 'delta' as const },
      { label: 'Proj EBITDA', value: Math.round(biz.projected.ebitda / 1e6), stepType: 'total' as const },
    ];
  }, [biz]);

  const statementRows = useMemo(() => {
    if (!biz.baseline || !biz.projected || !biz.impacts) return [];
    return [
      { line: 'Revenue (Pendapatan)', base: biz.baseline.revenue, delta: biz.impacts.revenueImpactIdr, proj: biz.projected.revenue },
      { line: 'COGS (Harga Pokok)', base: biz.baseline.cogs, delta: biz.impacts.cogsImpactIdr, proj: biz.projected.cogs },
      { line: 'Gross Profit (Laba Kotor)', base: biz.baseline.grossProfit, delta: biz.impacts.grossProfitImpactIdr, proj: biz.projected.grossProfit },
      { line: 'OPEX (Beban Operasional)', base: biz.baseline.opex, delta: biz.impacts.opexImpactIdr, proj: biz.projected.opex },
      { line: 'EBITDA', base: biz.baseline.ebitda, delta: biz.impacts.ebitdaImpactIdr, proj: biz.projected.ebitda },
      { line: 'EBIT', base: biz.baseline.ebit, delta: biz.impacts.ebitImpactIdr, proj: biz.projected.ebit },
      { line: 'Debt Service / Interest', base: biz.baseline.debtService, delta: biz.impacts.debtServiceImpactIdr, proj: biz.projected.debtService },
      { line: 'EBT (Laba Sebelum Pajak)', base: biz.baseline.ebt, delta: biz.impacts.ebtImpactIdr, proj: biz.projected.ebt },
      { line: 'Net Income (Laba Bersih)', base: biz.baseline.netIncome, delta: biz.impacts.netIncomeImpactIdr, proj: biz.projected.netIncome },
      { line: 'Operating Cash Flow', base: biz.baseline.cashFlow, delta: biz.impacts.cashFlowImpactIdr, proj: biz.projected.cashFlow },
      { line: 'Working Capital', base: biz.baseline.workingCapital, delta: biz.impacts.workingCapitalImpactIdr, proj: biz.projected.workingCapital },
      { line: 'Available Cash / Liquidity', base: biz.baseline.cashBalance, delta: biz.impacts.liquidityImpactIdr, proj: biz.projected.cashBalance },
    ];
  }, [biz]);

  if (loading && !catalogData) {
    return <LoadingBlock label="Memuat Economic Scenario Lab & Mesin Monte Carlo..." />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic Intelligence · Master Prompt 02"
        title="Economic Scenario Lab"
        subtitle="Platform simulasi skenario makro-ke-bisnis multi-periode (3–36 bulan), Monte Carlo reproducible, Reverse Stress Testing, perbandingan skenario & tata kelola persetujuan."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setShowNewModal((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Buat Skenario Baru
            </button>
            <button
              onClick={handleExportResultJson}
              disabled={!activeResult}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" /> Export JSON
            </button>
            <button
              onClick={loadCatalog}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        }
      />

      {feedback && (
        <ActionMessage tone={feedback.tone} message={feedback.message} onClose={() => setFeedback(null)} />
      )}

      {/* Optional Create New Scenario Inline Drawer */}
      {showNewModal && (
        <Panel title="Buat Skenario Ekonomi Baru (Dari Template atau Kustom)" subtitle="Mendukung 8 kategori skenario dan seluruh 17 variabel makro/korporat.">
          <form onSubmit={handleCreateScenario} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-[10px] text-slate-500 mb-0.5">Nama Skenario</label>
              <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="mis. Stress Test Kenaikan BI Rate 2027" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Template Dasar</label>
              <select value={newTemplateCode} onChange={(e) => { setNewTemplateCode(e.target.value); setNewCategory(e.target.value); }} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5">
                {(catalogData?.templates || []).map((t: any) => <option key={t.code} value={t.code}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Industri</label>
              <select value={newIndustry} onChange={(e) => setNewIndustry(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5">
                {(catalogData?.industries || []).map((i: any) => <option key={i.industry_code} value={i.industry_code}>{i.industry_name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Horizon</label>
                <select value={newHorizon} onChange={(e) => setNewHorizon(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 font-mono">
                  {HORIZONS.map((h) => <option key={h} value={h}>{h} bln</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Prob %</label>
                <input type="number" value={newProb} onChange={(e) => setNewProb(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 font-mono" />
              </div>
            </div>
            <div className="flex items-end gap-1.5">
              <button type="submit" disabled={running} className="flex-1 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white font-medium">Simpan</button>
              <button type="button" onClick={() => setShowNewModal(false)} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700">Batal</button>
            </div>
          </form>
        </Panel>
      )}

      {/* Main Split Workspace inspired by attached Reference UI (Left Simulation Controls + Right Multi-Panel Lab) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT CONTROL RAIL */}
        <aside className="lg:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">Simulation Controls</span>
            {scenarioDetail?.scenario && <StatusLabel status={scenarioDetail.scenario.status} />}
          </div>

          {/* Active Scenario Selector */}
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-500">Skenario Aktif</label>
            <select
              value={selectedScenarioId}
              onChange={(e) => setSelectedScenarioId(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs font-medium"
            >
              {(catalogData?.scenarios || []).map((s: any) => (
                <option key={s.id} value={s.id}>{s.name} (v{s.current_version_no}.0)</option>
              ))}
            </select>
          </div>

          {/* Scenario Templates (Quick Start) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Scenario Templates (Quick Start)</div>
            <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
              {(catalogData?.templates || []).map((tpl: any) => {
                const isSelected = scenarioDetail?.scenario?.scenario_category === tpl.scenario_category;
                return (
                  <button
                    key={tpl.id}
                    onClick={() => handleQuickStartTemplate(tpl)}
                    className={`w-full text-left px-2.5 py-1.5 rounded border text-[11px] transition-colors ${
                      isSelected
                        ? 'border-sky-500 bg-sky-500/10 text-sky-800 dark:text-sky-200 font-medium'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="truncate">{tpl.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">{tpl.modeling_mode} · Prob {tpl.default_probability_pct}%</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Simulation Parameters */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Simulation Parameters</div>

            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Metode Simulasi (8 Engine)</label>
              <select value={simMethod} onChange={(e) => setSimMethod(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs">
                {SIM_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>

            {simMethod === 'HISTORICAL_SHOCK' && (
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Preset Krisis Historis</label>
                <select value={historicalPreset} onChange={(e) => setHistoricalPreset(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs">
                  <option value="1998_ASIAN_FX">1998 Asian Currency Crisis</option>
                  <option value="2008_GFC">2008 Global Financial Crisis</option>
                  <option value="2020_PANDEMIC">2020 Pandemic Demand Shock</option>
                  <option value="2022_INFLATION_HIKE">2022 Inflation & Rate Hike</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Distribusi Probabilitas (6 Tipe)</label>
              <select value={distribution} onChange={(e) => setDistribution(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs">
                {DISTRIBUTIONS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Horizon Simulasi</span>
                <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">{horizonMonths} Bulan</span>
              </div>
              <div className="grid grid-cols-5 gap-1 mt-1">
                {HORIZONS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHorizonMonths(h)}
                    className={`py-1 rounded text-[10px] font-mono border ${
                      horizonMonths === h
                        ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {h}M
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Iterasi Monte Carlo</span>
                <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">{iterations}</span>
              </div>
              <input type="range" min={100} max={5000} step={100} value={iterations} onChange={(e) => setIterations(Number(e.target.value))} className="w-full mt-1" />
            </div>

            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">Random Seed (Reproducible)</label>
              <input type="number" value={randomSeed} onChange={(e) => setRandomSeed(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-mono" />
            </div>

            <button
              onClick={handleRunSimulation}
              disabled={running}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Menjalankan Simulasi...' : `Run Simulation (${horizonMonths}M)`}
            </button>
          </div>
        </aside>

        {/* RIGHT WORKSPACE */}
        <div className="lg:col-span-9 space-y-4">
          {/* 4 BOLD KPI CARDS matching Reference Layout */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <KpiCard
              label="EBITDA Impact vs Baseline"
              value={formatIdr(summary.ebitdaImpactIdr || 0, true)}
              meta={`Perubahan ${summary.ebitdaImpactPct ?? 0}% · Projected ${formatIdr(biz.projected?.ebitda || 0, true)}`}
              tone={(summary.ebitdaImpactIdr || 0) >= 0 ? 'positive' : 'danger'}
            />
            <KpiCard
              label="Revenue & Demand Delta"
              value={formatIdr(summary.revenueImpactIdr || 0, true)}
              meta={`Sektor ${summary.industryCode || 'MANUFACTURING'} · Mode ${summary.modelingMode || 'MULTI'}`}
              tone={(summary.revenueImpactIdr || 0) >= 0 ? 'positive' : 'warning'}
            />
            <KpiCard
              label="Cash Flow & Liquidity"
              value={formatIdr(summary.cashFlowImpactIdr || 0, true)}
              meta={`Coverage: ${summary.liquidityCoverageMonths ?? 0} bulan kas operasi`}
              tone={(summary.cashFlowImpactIdr || 0) >= 0 ? 'positive' : 'danger'}
            />
            <KpiCard
              label="Monte Carlo VaR (95%) & Budget"
              value={formatIdr(summary.var95EbitdaIdr || 0, true)}
              meta={`Budget Var: ${biz.impacts?.budgetVariancePct ?? 0}% · Seed ${activeResult?.randomSeed || randomSeed}`}
              tone="warning"
            />
          </div>

          {/* SUB-TAB NAVIGATION */}
          <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
            {[
              { id: 'overview', label: 'Overview & Multi-Period', icon: BarChart2 },
              { id: 'builder', label: 'Scenario Builder (17 Vars)', icon: Sliders },
              { id: 'montecarlo', label: 'Monte Carlo & Stress Lab', icon: FlaskConical },
              { id: 'compare', label: 'Comparison & Heatmap', icon: GitCompare },
              { id: 'governance', label: 'Versioning, Approvals & Reports', icon: FileText },
            ].map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id as LabTab)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: OVERVIEW & MULTI-PERIOD TRAJECTORIES */}
          {tab === 'overview' && (
            <div className="space-y-4">
              {activeResult?.stressTesting?.conditionalRuleNote && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Provenance:</strong> Model {scenarioDetail?.scenario?.model_version || 'SLAB-V1.0'} · Seed{' '}
                    <span className="font-mono">{activeResult.randomSeed}</span> · Status{' '}
                    <span className="font-mono">{activeResult.validationStatus}</span> · {activeResult.stressTesting.conditionalRuleNote}
                  </span>
                  <span className="text-[11px] text-slate-500">Data aktual tidak berubah</span>
                </div>
              )}

              {/* Dual Trajectory Line / Fan Charts matching Reference Screenshot */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Panel
                  title="EBITDA Trajectory & Fan Chart (P5 – P95 Confidence)"
                  subtitle={`Evolusi proyeksi EBITDA selama ${horizonMonths} bulan (${scenarioDetail?.scenario?.recovery_profile || 'U_SHAPED'}) dalam Juta IDR.`}
                >
                  <TrendLineChart
                    data={mp.map((m) => ({
                      label: m.periodLabel,
                      ebitda: Math.round(m.ebitda / 1e6),
                      baseline: Math.round(m.baselineEbitda / 1e6),
                      p5: Math.round(m.p5Ebitda / 1e6),
                      p95: Math.round(m.p95Ebitda / 1e6),
                    }))}
                    series={[
                      { key: 'ebitda', label: 'Scenario EBITDA (Jt)', color: ENTERPRISE_PALETTE.primary },
                      { key: 'baseline', label: 'Baseline (Jt)', color: ENTERPRISE_PALETTE.neutral },
                      { key: 'p5', label: 'P5 Downside (Jt)', color: ENTERPRISE_PALETTE.negative },
                      { key: 'p95', label: 'P95 Upside (Jt)', color: ENTERPRISE_PALETTE.positive },
                    ]}
                    variant="line"
                    height={230}
                    valueFormatter={(v) => `${Number(v).toLocaleString('id-ID')} Jt`}
                  />
                </Panel>

                <Panel
                  title="Macro Trajectory (GDP Growth & Inflation %)"
                  subtitle="Lintasan perkembangan indikator makro pendorong selama periode skenario."
                >
                  <TrendLineChart
                    data={mp.map((m) => ({
                      label: m.periodLabel,
                      gdp: m.gdp,
                      inflation: m.inflation,
                      rate: m.rate,
                    }))}
                    series={[
                      { key: 'gdp', label: 'GDP Growth (%)', color: ENTERPRISE_PALETTE.positive },
                      { key: 'inflation', label: 'Inflation (%)', color: ENTERPRISE_PALETTE.negative },
                      { key: 'rate', label: 'Interest Rate (%)', color: ENTERPRISE_PALETTE.warning },
                    ]}
                    variant="line"
                    height={230}
                    valueFormatter={(v) => `${v}%`}
                  />
                </Panel>
              </div>

              {/* Waterfall & Cash Flow Projection */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Panel title="Waterfall Impact (Base ke Projected EBITDA)" subtitle="Kontribusi perubahan pendapatan, COGS, dan OPEX (Juta IDR).">
                  <FinancialWaterfall
                    data={waterfallData}
                    height={230}
                    valueFormatter={(v) => `${Number(v).toLocaleString('id-ID')} Jt`}
                  />
                </Panel>

                <Panel title="Multi-Period Cash Flow Projection" subtitle="Arus kas operasi kumulatif di setiap titik periode (Juta IDR).">
                  <EnterpriseBarChart
                    data={mp.map((m) => ({
                      label: m.periodLabel,
                      cashFlow: Math.round(m.cashFlow / 1e6),
                    }))}
                    series={[{ key: 'cashFlow', label: 'Projected Cash Flow (Jt)', color: ENTERPRISE_PALETTE.secondary }]}
                    height={230}
                    showZeroLine
                    valueFormatter={(v) => `${Number(v).toLocaleString('id-ID')} Jt`}
                  />
                </Panel>
              </div>

              {/* Integrated Enterprise Business Impact Table */}
              <Panel
                title="Integrated Business Impact Statement (Financial, Cost, Budget, Treasury & Liquidity)"
                subtitle="Perhitungan khusus perusahaan tanpa mengubah jurnal aktual atau observasi historis."
              >
                <DataTable
                  columns={[
                    { key: 'line', label: 'Pos Keuangan / Likuiditas', render: (r) => <span className="font-medium text-slate-900 dark:text-slate-100">{r.line}</span> },
                    { key: 'base', label: 'Baseline', align: 'right', render: (r) => <span className="font-mono tabular-nums">{formatIdr(r.base, true)}</span> },
                    {
                      key: 'delta',
                      label: 'Scenario Δ',
                      align: 'right',
                      render: (r) => (
                        <span className={`font-mono font-semibold tabular-nums ${r.delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {r.delta >= 0 ? '+' : ''}{formatIdr(r.delta, true)}
                        </span>
                      ),
                    },
                    { key: 'proj', label: 'Projected', align: 'right', render: (r) => <span className="font-mono tabular-nums">{formatIdr(r.proj, true)}</span> },
                  ]}
                  rows={statementRows}
                />
              </Panel>
            </div>
          )}

          {/* TAB 2: SCENARIO BUILDER & 17 VARIABLE ENGINE */}
          {tab === 'builder' && (
            <div className="space-y-4">
              <Panel
                title="Scenario Definition & Modeling Configuration"
                subtitle="Konfigurasi kategori, mode pemodelan (Static, Dynamic, Linked, Conditional, Path-Based), industri, dan bobot probabilitas."
                rightSlot={
                  <div className="flex gap-1.5">
                    <button
                      onClick={handleCloneScenario}
                      disabled={running}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Copy className="w-3 h-3" /> Clone
                    </button>
                    <button
                      onClick={handleSaveScenarioVersion}
                      disabled={running}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                    >
                      <Save className="w-3 h-3" /> Simpan Versi Baru
                    </button>
                  </div>
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[10px] text-slate-500">Nama Skenario</label>
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Modeling Mode (7 Tipe)</label>
                    <select value={editMode} onChange={(e) => setEditMode(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5">
                      {MODELING_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Industri Target (14 Sektor)</label>
                    <select value={editIndustry} onChange={(e) => setEditIndustry(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5">
                      {(catalogData?.industries || []).map((i: any) => <option key={i.industry_code} value={i.industry_code}>{i.industry_name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Recovery Profile</label>
                    <select value={editRecovery} onChange={(e) => setEditRecovery(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5">
                      {RECOVERY_PROFILES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Probability Assumption (%)</label>
                    <input type="number" min={0} max={100} value={editProb} onChange={(e) => setEditProb(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Catatan Perubahan Versi</label>
                    <input value={changeNote} onChange={(e) => setChangeNote(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] text-slate-500">Deskripsi Skenario</label>
                    <input value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                  </div>
                </div>
              </Panel>

              <Panel
                title="Scenario Variable Engine (17 Variabel Multi-Input)"
                subtitle="Ubah nilai skenario tiap variabel; perubahan absolut & persentase terhadap baseline otomatis terhitung."
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500">
                        <th className="py-2 px-2 text-left">Variabel</th>
                        <th className="py-2 px-2 text-left">Kategori</th>
                        <th className="py-2 px-2 text-right">Baseline</th>
                        <th className="py-2 px-2 text-right">Scenario Value</th>
                        <th className="py-2 px-2 text-right">Δ Absolut</th>
                        <th className="py-2 px-2 text-right">Δ %</th>
                        <th className="py-2 px-2 text-left">Unit</th>
                        <th className="py-2 px-2 text-left">Periode Efektif</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {editVars.map((v, idx) => {
                        const base = Number(v.baseline_value ?? 0);
                        const val = Number(v.scenario_value ?? base);
                        const abs = Number((val - base).toFixed(2));
                        const pct = base !== 0 ? Number(((abs / Math.abs(base)) * 100).toFixed(1)) : 0;
                        return (
                          <tr key={v.id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-1.5 px-2 font-medium text-slate-900 dark:text-slate-100">{v.variable_name}</td>
                            <td className="py-1.5 px-2 text-slate-500">{v.category}</td>
                            <td className="py-1.5 px-2 text-right font-mono">{base.toLocaleString('id-ID')}</td>
                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                step="any"
                                value={val}
                                onChange={(e) => {
                                  const nextVal = Number(e.target.value);
                                  setEditVars((prev) =>
                                    prev.map((row, rIdx) => (rIdx === idx ? { ...row, scenario_value: nextVal, absolute_change: nextVal - base } : row))
                                  );
                                }}
                                className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-right font-mono"
                              />
                            </td>
                            <td className={`py-1.5 px-2 text-right font-mono ${abs > 0 ? 'text-amber-600' : abs < 0 ? 'text-sky-600' : 'text-slate-500'}`}>
                              {abs >= 0 ? '+' : ''}{abs}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">{pct >= 0 ? '+' : ''}{pct}%</td>
                            <td className="py-1.5 px-2 text-slate-500">{v.unit}</td>
                            <td className="py-1.5 px-2 text-slate-500 font-mono">{v.effective_period}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}

          {/* TAB 3: MONTE CARLO DISTRIBUTION, TORNADO SENSITIVITY & REVERSE STRESS TEST */}
          {tab === 'montecarlo' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Panel
                  title={`Distribusi Probabilitas Monte Carlo (${mc.distribution || distribution}, N=${mc.iterations || iterations})`}
                  subtitle={`P5: ${formatIdr(mc.p5EbitdaIdr || 0, true)} · P50: ${formatIdr(mc.p50EbitdaIdr || 0, true)} · P95: ${formatIdr(mc.p95EbitdaIdr || 0, true)}`}
                >
                  <EnterpriseBarChart
                    data={(mc.histogram || []).map((b: any) => ({
                      label: b.label,
                      freq: b.frequency,
                    }))}
                    series={[{ key: 'freq', label: 'Frekuensi Simulasi', color: ENTERPRISE_PALETTE.primary }]}
                    height={250}
                  />
                </Panel>

                <Panel
                  title="Tornado Sensitivity Analysis (One-at-a-Time)"
                  subtitle="Pengaruh +/- variasi tiap asumsi makro terhadap EBITDA (Juta IDR)."
                >
                  <EnterpriseBarChart
                    data={tornado.map((t) => ({
                      label: t.driver,
                      upside: Math.round(t.upsideEbitdaIdr / 1e6),
                      downside: Math.round(t.downsideEbitdaIdr / 1e6),
                    }))}
                    series={[
                      { key: 'upside', label: 'Upside Δ (Jt)', color: ENTERPRISE_PALETTE.positive },
                      { key: 'downside', label: 'Downside Δ (Jt)', color: ENTERPRISE_PALETTE.negative },
                    ]}
                    height={250}
                    showZeroLine
                    valueFormatter={(v) => `${Number(v).toLocaleString('id-ID')} Jt`}
                  />
                </Panel>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Panel title="Reverse Stress Testing & Tail Risk (VaR / CVaR)" subtitle="Menghitung titik ambang batas shock yang memicu tekanan likuiditas atau penurunan EBITDA >= 25%.">
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] text-slate-500">Breach Multiplier</div>
                        <div className="font-mono font-semibold text-rose-600 dark:text-rose-400 text-base">
                          {activeResult?.stressTesting?.reverseStressBreachMultiplier ?? 1}x
                        </div>
                      </div>
                      <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] text-slate-500">EBITDA VaR 95%</div>
                        <div className="font-mono font-semibold text-base">
                          {formatIdr(activeResult?.stressTesting?.var95EbitdaIdr || 0, true)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] text-slate-500">Expected Shortfall (CVaR)</div>
                        <div className="font-mono font-semibold text-base">
                          {formatIdr(activeResult?.stressTesting?.cvar95EbitdaIdr || 0, true)}
                        </div>
                      </div>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeResult?.stressTesting?.reverseStressThresholdNote}
                    </p>
                  </div>
                </Panel>

                <Panel title="Alternatif Mitigasi yang Diuji" subtitle="Kuantifikasi perlindungan EBITDA dari opsi mitigasi finansial & operasional.">
                  <DataTable
                    columns={[
                      { key: 'name', label: 'Strategi Mitigasi', render: (r) => <span className="font-medium">{r.name}</span> },
                      { key: 'ebitdaSavedIdr', label: 'EBITDA Diselamatkan', align: 'right', render: (r) => <span className="font-mono text-emerald-600 dark:text-emerald-400">+{formatIdr(r.ebitdaSavedIdr, true)}</span> },
                      { key: 'feasibility', label: 'Kelayakan', render: (r) => <StatusLabel status={r.feasibility} tone={r.feasibility === 'HIGH' ? 'success' : 'warning'} /> },
                    ]}
                    rows={activeResult?.mitigationAlternatives || []}
                  />
                </Panel>
              </div>
            </div>
          )}

          {/* TAB 4: SCENARIO COMPARISON & HEATMAP */}
          {tab === 'compare' && (
            <div className="space-y-4">
              <Panel
                title="Pilih Skenario untuk Perbandingan (Base vs Optimistic vs Pessimistic vs Recession)"
                subtitle="Menghitung EBITDA tertimbang probabilitas dan matriks heatmap lintas skenario."
                rightSlot={
                  <button
                    onClick={handleCompare}
                    disabled={running}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
                  >
                    <GitCompare className="w-3.5 h-3.5" /> Bandingkan Terpilih ({compareIds.length})
                  </button>
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  {(catalogData?.scenarios || []).map((s: any) => {
                    const checked = compareIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`flex items-start gap-2 p-2.5 rounded border cursor-pointer ${
                          checked
                            ? 'border-sky-500 bg-sky-500/10'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCompareIds((prev) => (prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]))
                          }
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{s.name}</div>
                          <div className="text-[10px] text-slate-500">{s.scenario_category} · Prob {s.probability_assumption_pct}%</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </Panel>

              {comparisonResult && (
                <>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <Panel
                      title="Scenario Comparison Chart (Projected EBITDA & Cash Flow)"
                      subtitle={`Probability-Weighted Expected EBITDA: ${formatIdr(comparisonResult.probWeightedEbitdaIdr, true)}`}
                    >
                      <EnterpriseBarChart
                        data={comparisonResult.scenarios.map((c: any) => ({
                          label: c.name.slice(0, 18),
                          ebitda: Math.round(c.projected.ebitda / 1e6),
                          cashFlow: Math.round(c.projected.cashFlow / 1e6),
                        }))}
                        series={[
                          { key: 'ebitda', label: 'Projected EBITDA (Jt)', color: ENTERPRISE_PALETTE.primary },
                          { key: 'cashFlow', label: 'Projected Cash Flow (Jt)', color: ENTERPRISE_PALETTE.positive },
                        ]}
                        height={250}
                        showZeroLine
                        valueFormatter={(v) => `${Number(v).toLocaleString('id-ID')} Jt`}
                      />
                    </Panel>

                    <Panel title="Scenario Impact Heatmap" subtitle="Intensitas dampak relatif terhadap pendapatan, EBITDA, varians anggaran & likuiditas.">
                      <DataTable
                        columns={[
                          { key: 'scenarioName', label: 'Skenario', render: (r) => <span className="font-medium">{r.scenarioName}</span> },
                          { key: 'revenuePct', label: 'Rev %', align: 'right', render: (r) => <span className="font-mono">{r.revenuePct}%</span> },
                          {
                            key: 'ebitdaPct',
                            label: 'EBITDA %',
                            align: 'right',
                            render: (r) => (
                              <StatusLabel
                                status={`${r.ebitdaPct}%`}
                                tone={r.ebitdaPct >= 0 ? 'success' : r.ebitdaPct > -12 ? 'warning' : 'danger'}
                              />
                            ),
                          },
                          { key: 'budgetVariancePct', label: 'Budget Var', align: 'right', render: (r) => <span className="font-mono">{r.budgetVariancePct}%</span> },
                          { key: 'liquidityMonths', label: 'Kas (Bln)', align: 'right', render: (r) => <span className="font-mono">{r.liquidityMonths}</span> },
                        ]}
                        rows={comparisonResult.heatmap || []}
                      />
                    </Panel>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 5: VERSIONING, APPROVAL WORKFLOW & 10-QUESTION REPORTS */}
          {tab === 'governance' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Panel
                  title="Scenario Governance & Approval Workflow"
                  subtitle="Persetujuan resmi skenario perusahaan (role CEO/CFO/COO/Controller) serta pengarsipan."
                  rightSlot={
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => handleApproval('APPROVED')}
                        disabled={running}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Approve Resmi
                      </button>
                      <button
                        onClick={() => handleApproval('PENDING')}
                        disabled={running}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs"
                      >
                        Submit Review
                      </button>
                      <button
                        onClick={handleArchiveScenario}
                        disabled={running}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs"
                      >
                        <Archive className="w-3 h-3" /> Archive
                      </button>
                    </div>
                  }
                >
                  <DataTable
                    columns={[
                      { key: 'version_no', label: 'Ver', align: 'right', render: (r) => <span className="font-mono">v{r.version_no}</span> },
                      { key: 'approver_role', label: 'Approver' },
                      { key: 'decision', label: 'Keputusan', render: (r) => <StatusLabel status={r.decision} /> },
                      { key: 'comments', label: 'Catatan' },
                      { key: 'decided_at', label: 'Waktu', render: (r) => <span className="text-[11px] font-mono">{new Date(r.decided_at).toLocaleDateString('id-ID')}</span> },
                    ]}
                    rows={scenarioDetail?.approvals || []}
                  />
                </Panel>

                <Panel title="Riwayat Versi Skenario (Immutable Snapshots)" subtitle="Setiap modifikasi asumsi/variabel mencatat snapshot versi baru.">
                  <DataTable
                    columns={[
                      { key: 'version_tag', label: 'Tag', render: (r) => <span className="font-mono font-semibold">{r.version_tag}</span> },
                      { key: 'change_note', label: 'Catatan Perubahan' },
                      { key: 'created_by', label: 'Oleh' },
                      { key: 'created_at', label: 'Dibuat', render: (r) => <span className="text-[11px] font-mono">{new Date(r.created_at).toLocaleDateString('id-ID')}</span> },
                    ]}
                    rows={scenarioDetail?.versions || []}
                  />
                </Panel>
              </div>

              <Panel
                title="Scenario Reports (10 Pertanyaan Kunci & Rekomendasi Mitigasi)"
                subtitle="Laporan terstruktur lengkap dengan snapshot input, asumsi, random seed, dan jawaban 10 pertanyaan Section B."
                rightSlot={
                  <button
                    onClick={handleGenerateReport}
                    disabled={running}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
                  >
                    <FileText className="w-3.5 h-3.5" /> Buat Laporan 10-Pertanyaan
                  </button>
                }
              >
                {(catalogData?.reports || []).length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">
                    Belum ada laporan skenario. Klik "Buat Laporan 10-Pertanyaan" untuk menyusun ringkasan eksekutif.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(catalogData?.reports || []).slice(0, 2).map((rep: any) => (
                      <div key={rep.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                          <div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{rep.title}</div>
                            <div className="text-[11px] text-slate-500">{rep.report_code} · {new Date(rep.created_at).toLocaleString('id-ID')}</div>
                          </div>
                          <StatusLabel status="VALIDATED" tone="success" />
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{rep.executive_summary}</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {(rep.ten_questions || []).map((q: any) => (
                            <div key={q.no} className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-2.5 text-xs">
                              <div className="font-semibold text-sky-700 dark:text-sky-400">{q.no}. {q.question}</div>
                              <div className="mt-1 text-slate-600 dark:text-slate-300 leading-snug">{q.answer}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
