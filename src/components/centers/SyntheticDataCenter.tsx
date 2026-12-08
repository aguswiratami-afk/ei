import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FlaskConical,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatCurrency, GlobalContextData, PersonaRole } from '../../types/eios';
import {
  EmptyState,
  FeedbackBanner,
  KpiCard,
  LoadingState,
  PageHeader,
  Panel,
  StatusLabel,
} from '../ui/SharedPrimitives';
import {
  ComboBarLineEChart,
  RadialGaugeEChart,
  RoseOrDonutEChart,
  SplineAreaEChart,
} from '../ui/ModernECharts';

type TabKey = 'generator' | 'analytics' | 'validation' | 'datasets' | 'tests';

interface ValidationCheck {
  code: string;
  category: string;
  name: string;
  passed: boolean;
  violations: number;
  detail: string;
}

interface ValidationReport {
  generatedAt: string;
  idPrefix: string;
  totalSyntheticRecords: number;
  duplicateCount: number;
  referentialIntegrityErrors: number;
  businessRuleViolations: number;
  statisticalAnomalies: number;
  temporalErrors: number;
  dashboardReconciliationPassed: boolean;
  qualityScore: number;
  statisticalProfile: {
    journalMeanIdr: number;
    journalStdDevIdr: number;
    journalMinIdr: number;
    journalMaxIdr: number;
    zeroOrSmallInvoiceRatioPct: number;
    paretoTop20SupplierSharePct: number;
  };
  checks: ValidationCheck[];
}

interface SyntheticOverview {
  summary: {
    totalSyntheticRecords: number;
    tableBreakdown: Record<string, number>;
    datasetCount: number;
    completedCount: number;
    latestStatus: string;
    lastGeneratedAt: string | null;
    activeScenario: string;
    avgQualityScore: number;
  };
  scenarioPresets: Record<string, ScenarioParams>;
  datasets: Array<{
    id: string;
    dataset_code: string;
    version: number;
    id_prefix: string;
    domain: string;
    industry: string;
    module: string;
    target_records: number;
    actual_records: number;
    counts: Record<string, number>;
    seed: string;
    scenario: string;
    date_start: string;
    date_end: string;
    granularity: string;
    status: string;
    progress_pct: number;
    processing_speed_rps: number;
    generation_ms: number;
    insertion_ms: number;
    quality_score: number;
    validationReport: ValidationReport | null;
    benchmark: any;
    created_at: string;
    completed_at: string | null;
    error_message?: string;
  }>;
  benchmarks: Array<{
    id: string;
    dataset_id: string;
    target_records: number;
    actual_records: number;
    generation_ms: number;
    insertion_ms: number;
    query_ms: number;
    validation_ms: number;
    memory_mb: number;
    records_per_sec: number;
    created_at: string;
  }>;
  scenarioRuns: any[];
  liveJob: any;
}

interface ScenarioParams {
  revenueGrowthPct: number;
  costInflationPct: number;
  demandShockPct: number;
  paymentDelayDays: number;
  downtimeMultiplier: number;
  fxDepreciationPct: number;
  ibrDeltaBps: number;
}

const VOLUME_PRESETS = [1_000, 5_000, 10_000, 50_000, 100_000, 500_000, 1_000_000];

const SCENARIO_LABELS: Record<string, string> = {
  BASE_CASE: 'Base Case (Normal)',
  BULL_CASE: 'Bull Case (Ekspansi)',
  BEAR_CASE: 'Bear Case (Kontraksi)',
  STRESS_TEST: 'Stress Test (Krisis)',
  RECOVERY_CASE: 'Recovery Case (Pemulihan)',
};

export function SyntheticDataCenter({
  contextData,
  entityId,
  role,
  currency,
  usdRate,
  onRefreshContext,
}: {
  contextData: GlobalContextData;
  entityId: string;
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
  onRefreshContext: () => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>('generator');
  const [overview, setOverview] = useState<SyntheticOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Generator config
  const [domain, setDomain] = useState('ALL_ENTERPRISE');
  const [industry, setIndustry] = useState('MANUFACTURING');
  const [moduleName, setModuleName] = useState('ALL');
  const [targetRecords, setTargetRecords] = useState(10_000);
  const [seed, setSeed] = useState('EIOS-SIM-2026');
  const [scenario, setScenario] = useState('BASE_CASE');
  const [dateStart, setDateStart] = useState('2026-01-01');
  const [dateEnd, setDateEnd] = useState('2026-12-31');
  const [granularity, setGranularity] = useState('MONTHLY');
  const [genMode, setGenMode] = useState<'NEW' | 'APPEND'>('NEW');

  // Active job polling
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [liveJob, setLiveJob] = useState<any | null>(null);

  // Scenario simulation & filters
  const [simScenario, setSimScenario] = useState('BASE_CASE');
  const [simParams, setSimParams] = useState<ScenarioParams>({
    revenueGrowthPct: 6,
    costInflationPct: 3,
    demandShockPct: 0,
    paymentDelayDays: 0,
    downtimeMultiplier: 1.0,
    fxDepreciationPct: 0,
    ibrDeltaBps: 0,
  });
  const [simResult, setSimResult] = useState<any | null>(null);
  const [simRunning, setSimRunning] = useState(false);

  // Analytics explorer filters
  const [filterEntity, setFilterEntity] = useState(entityId || 'ALL');
  const [filterDateStart, setFilterDateStart] = useState('2026-01-01');
  const [filterDateEnd, setFilterDateEnd] = useState('2026-12-31');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [analytics, setAnalytics] = useState<any | null>(null);

  // Validation
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [validating, setValidating] = useState(false);

  // Export & Import
  const [exportTable, setExportTable] = useState('journal_entries');
  const [exportLimit, setExportLimit] = useState(5000);
  const [importTargetTable, setImportTargetTable] = useState('ap_ar_invoices');
  const [importJsonText, setImportJsonText] = useState('');
  const [importing, setImporting] = useState(false);

  // Automated Test Suite
  const [testReport, setTestReport] = useState<any | null>(null);
  const [runningTests, setRunningTests] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiRequest<SyntheticOverview>('/synthetic/overview', { role });
      setOverview(res);
      if (res.liveJob && (res.liveJob.status === 'RUNNING' || res.liveJob.status === 'PAUSED')) {
        setActiveJobId(res.liveJob.id);
        setLiveJob(res.liveJob);
      }
      const latestCompleted = res.datasets.find((d) => d.status === 'COMPLETED' && d.validationReport);
      if (latestCompleted?.validationReport) {
        setValidationReport(latestCompleted.validationReport);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [role]);

  const loadAnalytics = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        entityId: filterEntity,
        dateStart: filterDateStart,
        dateEnd: filterDateEnd,
        category: filterCategory,
        status: filterStatus,
      });
      const res = await apiRequest<any>(`/synthetic/analytics?${qs.toString()}`, { role });
      setAnalytics(res);
    } catch {
      // Ignore analytics fetch errors if empty
    }
  }, [filterEntity, filterDateStart, filterDateEnd, filterCategory, filterStatus, role]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'analytics') {
      loadAnalytics();
    }
  }, [activeTab, loadAnalytics]);

  // Poll live generation job
  useEffect(() => {
    if (!activeJobId) return;
    const timer = setInterval(async () => {
      try {
        const job = await apiRequest<any>(`/synthetic/jobs/${activeJobId}`, { role });
        setLiveJob(job);
        if (['COMPLETED', 'CANCELLED', 'FAILED'].includes(job.status)) {
          setActiveJobId(null);
          await loadOverview();
          await onRefreshContext();
          if (job.status === 'COMPLETED') {
            setFeedback({
              type: 'success',
              message: `Berhasil menghasilkan ${Number(job.actualRecords || 0).toLocaleString('id-ID')} record sintetis (${job.processingSpeedRps?.toLocaleString('id-ID') || 0} rec/s).`,
            });
          } else if (job.status === 'FAILED') {
            setFeedback({ type: 'error', message: `Generasi gagal: ${job.errorMessage}` });
          } else {
            setFeedback({ type: 'info', message: 'Proses generasi dibatalkan oleh pengguna.' });
          }
        }
      } catch {
        setActiveJobId(null);
      }
    }, 350);
    return () => clearInterval(timer);
  }, [activeJobId, role, loadOverview, onRefreshContext]);

  async function handleStartGeneration(e?: React.FormEvent, overrideRecords?: number) {
    if (e) e.preventDefault();
    setFeedback(null);
    const recordsToMake = overrideRecords ?? targetRecords;
    try {
      const res = await apiRequest<{ datasetId: string; datasetCode: string }>('/synthetic/generate', {
        method: 'POST',
        role,
        body: {
          domain,
          industry,
          module: moduleName,
          targetRecords: recordsToMake,
          seed,
          scenario,
          dateStart,
          dateEnd,
          granularity,
          mode: genMode,
        },
      });
      setActiveJobId(res.datasetId);
      setLiveJob({
        id: res.datasetId,
        datasetCode: res.datasetCode,
        status: 'RUNNING',
        targetRecords: recordsToMake,
        actualRecords: 0,
        progressPct: 1,
        processingSpeedRps: 0,
        counts: {},
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleJobControl(action: 'pause' | 'resume' | 'cancel') {
    if (!activeJobId) return;
    try {
      await apiRequest(`/synthetic/jobs/${activeJobId}/${action}`, { method: 'POST', role });
      const job = await apiRequest<any>(`/synthetic/jobs/${activeJobId}`, { role });
      setLiveJob(job);
      if (action === 'cancel') {
        setActiveJobId(null);
        await loadOverview();
        await onRefreshContext();
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleResetSimulation() {
    setFeedback(null);
    try {
      const res = await apiRequest<{ deletedRows: number }>('/synthetic/reset', { method: 'POST', role });
      setLiveJob(null);
      setActiveJobId(null);
      setValidationReport(null);
      setSimResult(null);
      await loadOverview();
      await loadAnalytics();
      await onRefreshContext();
      setFeedback({
        type: 'success',
        message: `Reset simulasi selesai: ${res.deletedRows.toLocaleString('id-ID')} record sintetis dihapus. Seluruh data asli pengguna tetap utuh.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleRunScenario() {
    setSimRunning(true);
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/synthetic/scenarios/simulate', {
        method: 'POST',
        role,
        body: {
          scenarioName: simScenario,
          customParams: simParams,
          entityId: filterEntity,
          dateStart: filterDateStart,
          dateEnd: filterDateEnd,
        },
      });
      setSimResult(res);
      await onRefreshContext();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSimRunning(false);
    }
  }

  function handleSelectScenarioPreset(name: string) {
    setSimScenario(name);
    const preset = overview?.scenarioPresets?.[name];
    if (preset) {
      setSimParams(preset);
    }
  }

  async function handleRunValidation(prefix = 'SYN-') {
    setValidating(true);
    setFeedback(null);
    try {
      const report = await apiRequest<ValidationReport>('/synthetic/validate', {
        method: 'POST',
        role,
        body: { idPrefix: prefix },
      });
      setValidationReport(report);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setValidating(false);
    }
  }

  async function handleRegenerate(dsId: string) {
    setFeedback(null);
    try {
      const res = await apiRequest<{ datasetId: string; datasetCode: string }>(`/synthetic/datasets/${dsId}/regenerate`, {
        method: 'POST',
        role,
      });
      setActiveTab('generator');
      setActiveJobId(res.datasetId);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleDeleteDataset(dsId: string) {
    setFeedback(null);
    try {
      const res = await apiRequest<{ deletedRows: number }>(`/synthetic/datasets/${dsId}`, {
        method: 'DELETE',
        role,
      });
      await loadOverview();
      await onRefreshContext();
      setFeedback({
        type: 'success',
        message: `Dataset dihapus terisolasi (${res.deletedRows.toLocaleString('id-ID')} baris sintetis dibersihkan).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  function handleExportDataset(dsId: string, format: 'csv' | 'json' | 'xls') {
    const url = `/api/v1/synthetic/datasets/${encodeURIComponent(dsId)}/export?format=${format}&table=${encodeURIComponent(exportTable)}&limit=${exportLimit}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function handleImportJsonFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportJsonText(text);
    } catch {
      setFeedback({ type: 'error', message: 'Gagal membaca file JSON.' });
    }
  }

  async function handleImportSubmit(e: React.FormEvent) {
    e.preventDefault();
    setImporting(true);
    setFeedback(null);
    try {
      const parsed = JSON.parse(importJsonText);
      const records = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.records) ? parsed.records : [];
      if (!records.length) {
        throw new Error('Format JSON harus berupa array objek atau { records: [...] }.');
      }
      const res = await apiRequest<{ datasetCode: string; imported: number }>('/synthetic/import', {
        method: 'POST',
        role,
        body: {
          datasetName: `Import_${importTargetTable}`,
          targetTable: importTargetTable,
          records,
          seed: 'JSON-IMPORT',
        },
      });
      setImportJsonText('');
      await loadOverview();
      await onRefreshContext();
      setFeedback({
        type: 'success',
        message: `Berhasil mengimpor ${res.imported.toLocaleString('id-ID')} record sintetis (${res.datasetCode}).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setImporting(false);
    }
  }

  async function handleRunAutomatedTests() {
    setRunningTests(true);
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/synthetic/tests/run', { method: 'POST', role });
      setTestReport(res);
      await loadOverview();
      await onRefreshContext();
      setFeedback({
        type: res.allPassed ? 'success' : 'error',
        message: `Automated Acceptance Suite selesai: ${res.passedTests}/${res.totalTests} lulus.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setRunningTests(false);
    }
  }

  if (loading) {
    return <LoadingState label="Memuat Universal Synthetic Data & Simulation Engine..." />;
  }

  const summary = overview?.summary;
  const isRunning = liveJob?.status === 'RUNNING' || liveJob?.status === 'PAUSED';

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Simulation Engine · Deterministic PRNG"
        title="Synthetic Data & Simulation Center"
        subtitle="Bangkitkan 1K–1M+ data dummy realistis, uji skenario What-If, dan validasi integritas SQL."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => loadOverview()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              onClick={handleResetSimulation}
              disabled={(summary?.totalSyntheticRecords || 0) === 0 && (overview?.datasets.length || 0) === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Simulasi
            </button>
          </div>
        }
      />

      {/* Explicit Isolation Banner whenever synthetic records exist */}
      {(summary?.totalSyntheticRecords || 0) > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2 font-medium min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="font-mono font-semibold shrink-0">SYNTHETIC DATA</span>
            <span className="text-amber-800 dark:text-amber-300 truncate">
              · {summary?.totalSyntheticRecords.toLocaleString('id-ID')} record simulasi (<span className="font-mono">SYN-</span>). Data asli tetap aman.
            </span>
          </div>
          <span className="font-mono text-[11px] shrink-0">{summary?.activeScenario}</span>
        </div>
      )}

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onClose={() => setFeedback(null)}
        />
      )}

      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard
          label="Record Sintetis"
          value={(summary?.totalSyntheticRecords || 0).toLocaleString('id-ID')}
          meta="Prefix SYN-"
          tone={(summary?.totalSyntheticRecords || 0) > 0 ? 'warning' : 'neutral'}
        />
        <KpiCard
          label="Dataset Snapshot"
          value={`${summary?.completedCount || 0} / ${summary?.datasetCount || 0}`}
          meta="Versi tersimpan"
        />
        <KpiCard
          label="Status Job"
          value={liveJob?.status || summary?.latestStatus || 'IDLE'}
          meta={liveJob?.processingSpeedRps ? `${liveJob.processingSpeedRps.toLocaleString('id-ID')} rec/s` : 'Siap dijalankan'}
          tone={liveJob?.status === 'RUNNING' ? 'warning' : summary?.latestStatus === 'COMPLETED' ? 'positive' : 'neutral'}
        />
        <KpiCard
          label="Generasi Terakhir"
          value={summary?.lastGeneratedAt ? summary.lastGeneratedAt.slice(11, 19) : 'Belum Ada'}
          meta={summary?.lastGeneratedAt ? summary.lastGeneratedAt.slice(0, 10) : 'Clean'}
        />
        <KpiCard
          label="Skenario Aktif"
          value={(summary?.activeScenario || 'BASE_CASE').replace('_CASE', '')}
          meta="Non-destruktif"
        />
        <KpiCard
          label="Skor Kualitas"
          value={`${summary?.avgQualityScore || 0}%`}
          meta="PK/FK & Statistik"
          tone={(summary?.avgQualityScore || 0) >= 90 ? 'positive' : 'neutral'}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {([
          { id: 'generator', label: 'Generator & Monitor', icon: FlaskConical },
          { id: 'analytics', label: 'Skenario & Analitik', icon: Sliders },
          { id: 'validation', label: 'Validasi & Kualitas', icon: ShieldCheck },
          { id: 'datasets', label: 'Dataset, Ekspor & Impor', icon: Database },
          { id: 'tests', label: 'Benchmark & Test Suite', icon: CheckCircle2 },
        ] as const).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GENERATOR & MONITOR */}
      {activeTab === 'generator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Panel
            title="Konfigurasi Universal Data Generator"
            subtitle="Pilih skala dataset (1K – 1M+), industri, distribusi temporal, dan random seed deterministik"
            className="lg:col-span-7"
          >
            <form onSubmit={(e) => handleStartGeneration(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori Industri
                  </label>
                  <select
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="MANUFACTURING">Manufacturing & Operations</option>
                    <option value="RETAIL_ECOMMERCE">Retail & E-Commerce</option>
                    <option value="BANKING_FINANCE">Banking & Investment</option>
                    <option value="LOGISTICS_SUPPLY_CHAIN">Inventory & Supply Chain</option>
                    <option value="HEALTHCARE_EDUCATION">Healthcare & Education</option>
                    <option value="GENERAL_ENTERPRISE">General Enterprise & HR/Projects</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Domain & Fokus Tabel
                  </label>
                  <select
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="ALL_ENTERPRISE">Seluruh Enterprise (Full Cross-Domain)</option>
                    <option value="FINANCE_ACCOUNTING">Finance, GL & AP/AR Invoices</option>
                    <option value="COST_BUDGET">Cost Intelligence & Budget Control</option>
                    <option value="PROCUREMENT_ASSETS">Procurement, Vendor & Fixed Assets</option>
                    <option value="TREASURY_LEASE_TAX_RISK">Treasury, PSAK 116 Lease, Tax & Risk</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Skenario Pembangkitan Awal
                  </label>
                  <select
                    value={scenario}
                    onChange={(e) => setScenario(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(SCENARIO_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Deterministic Random Seed
                  </label>
                  <input
                    type="text"
                    value={seed}
                    onChange={(e) => setSeed(e.target.value)}
                    placeholder="Contoh: EIOS-SIM-2026"
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Volume Preset Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Jumlah Target Record
                  </label>
                  <span className="text-xs font-mono text-sky-700 dark:text-sky-400 tabular-nums">
                    {targetRecords.toLocaleString('id-ID')} records
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {VOLUME_PRESETS.map((vol) => (
                    <button
                      type="button"
                      key={vol}
                      onClick={() => setTargetRecords(vol)}
                      className={`px-2.5 py-1 rounded border text-xs font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                        targetRecords === vol
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-500'
                      }`}
                    >
                      {vol >= 1_000_000 ? '1,000,000+' : vol.toLocaleString('id-ID')}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="number"
                    min={100}
                    max={2000000}
                    step={500}
                    value={targetRecords}
                    onChange={(e) => setTargetRecords(Math.max(100, Math.min(2_000_000, Number(e.target.value || 1000))))}
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={genMode}
                    onChange={(e) => setGenMode(e.target.value as 'NEW' | 'APPEND')}
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="NEW">Mode: Versi Snapshot Baru (Unik)</option>
                    <option value="APPEND">Mode: Tambah Inkremental (Append)</option>
                  </select>
                </div>
              </div>

              {/* Temporal Parameters */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Tanggal Mulai</label>
                  <input
                    type="date"
                    value={dateStart}
                    onChange={(e) => setDateStart(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Tanggal Akhir</label>
                  <input
                    type="date"
                    value={dateEnd}
                    onChange={(e) => setDateEnd(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Granularitas</label>
                  <select
                    value={granularity}
                    onChange={(e) => setGranularity(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="DAILY">Daily (Harian)</option>
                    <option value="WEEKLY">Weekly (Mingguan)</option>
                    <option value="MONTHLY">Monthly (Bulanan)</option>
                    <option value="QUARTERLY">Quarterly (Kuartal)</option>
                    <option value="YEARLY">Yearly (Tahunan)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Label Modul</label>
                  <input
                    type="text"
                    value={moduleName}
                    onChange={(e) => setModuleName(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={isRunning}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  Generate {targetRecords.toLocaleString('id-ID')} Data Sintetis
                </button>
                {liveJob?.status === 'RUNNING' && (
                  <button
                    type="button"
                    onClick={() => handleJobControl('pause')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                )}
                {liveJob?.status === 'PAUSED' && (
                  <button
                    type="button"
                    onClick={() => handleJobControl('resume')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </button>
                )}
                {isRunning && (
                  <button
                    type="button"
                    onClick={() => handleJobControl('cancel')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </Panel>

          {/* Live Execution Monitor */}
          <Panel
            title="Monitor Eksekusi & Distribusi Tabel"
            subtitle="Progres chunked transaction SQLite real-time dan rincian record per tabel"
            className="lg:col-span-5"
          >
            <div className="space-y-4">
              {liveJob ? (
                <div className="space-y-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold font-mono text-slate-900 dark:text-slate-100">
                      {liveJob.datasetCode}
                    </div>
                    <StatusLabel status={liveJob.status} />
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-600 dark:bg-sky-500 transition-all duration-200"
                      style={{ width: `${Math.min(100, liveJob.progressPct || 0)}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                    <div>
                      <div className="text-[11px] text-slate-500">Progres</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{liveJob.progressPct || 0}%</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Dihasilkan</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {Number(liveJob.actualRecords || 0).toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Kecepatan</div>
                      <div className="font-semibold text-sky-700 dark:text-sky-400">
                        {Number(liveJob.processingSpeedRps || 0).toLocaleString('id-ID')} rec/s
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                  Belum ada job aktif berjalan. Klik tombol Generate untuk memulai pipeline chunked transaction.
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                  Inventaris Record Sintetis Aktif per Tabel
                </div>
                {summary?.totalSyntheticRecords ? (
                  <div className="space-y-4">
                    <RoseOrDonutEChart
                      variant="donut"
                      centerLabel={`${summary.totalSyntheticRecords.toLocaleString('id-ID')}\nRecords`}
                      height={200}
                      items={Object.entries(summary.tableBreakdown)
                        .filter(([, count]) => count > 0)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 6)
                        .map(([tbl, count]) => ({ name: tbl, value: count }))}
                    />
                    <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800">
                      {Object.entries(summary.tableBreakdown)
                        .filter(([, count]) => count > 0)
                        .sort((a, b) => b[1] - a[1])
                        .map(([tbl, count]) => (
                          <div key={tbl} className="flex items-center justify-between px-3 py-1.5 text-xs">
                            <span className="font-mono text-slate-700 dark:text-slate-300">{tbl}</span>
                            <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                              {count.toLocaleString('id-ID')}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    title="Belum Ada Record Sintetis"
                    description="Workspace dalam kondisi bersih. Pilih skala volume di kiri dan jalankan generator."
                  />
                )}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 2: SCENARIO & ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="space-y-4">
          <Panel
            title="Simulasi Skenario Bisnis (What-If Non-Destruktif)"
            subtitle="Uji dampak skenario makro & operasional terhadap proyeksi pendapatan, laba bersih, dan kas tanpa mengubah data dasar"
            rightSlot={
              <button
                onClick={handleRunScenario}
                disabled={simRunning}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {simRunning ? 'Menghitung...' : 'Jalankan Simulasi'}
              </button>
            }
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {Object.entries(SCENARIO_LABELS).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectScenarioPreset(key)}
                    className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      simScenario === key
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600 dark:text-slate-400">Pertumbuhan Revenue</span>
                    <span className="font-mono tabular-nums font-medium">{simParams.revenueGrowthPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={-35}
                    max={40}
                    value={simParams.revenueGrowthPct}
                    onChange={(e) => setSimParams({ ...simParams, revenueGrowthPct: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600 dark:text-slate-400">Inflasi Biaya (COGS/OPEX)</span>
                    <span className="font-mono tabular-nums font-medium">{simParams.costInflationPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={40}
                    value={simParams.costInflationPct}
                    onChange={(e) => setSimParams({ ...simParams, costInflationPct: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600 dark:text-slate-400">Delay Pembayaran AR (Hari)</span>
                    <span className="font-mono tabular-nums font-medium">{simParams.paymentDelayDays} hr</span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={60}
                    value={simParams.paymentDelayDays}
                    onChange={(e) => setSimParams({ ...simParams, paymentDelayDays: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600 dark:text-slate-400">Pengali Downtime Mesin</span>
                    <span className="font-mono tabular-nums font-medium">{simParams.downtimeMultiplier.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={3.0}
                    step={0.1}
                    value={simParams.downtimeMultiplier}
                    onChange={(e) => setSimParams({ ...simParams, downtimeMultiplier: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </div>
              </div>

              {simResult && (
                <div className="space-y-4 pt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <KpiCard
                      label="Revenue Simulasi vs Dasar"
                      value={formatCurrency(simResult.simulated.revenue, currency, usdRate, true)}
                      meta={`Delta: ${simResult.simulated.revenueDeltaPct >= 0 ? '+' : ''}${simResult.simulated.revenueDeltaPct}%`}
                      tone={simResult.simulated.revenueDeltaPct >= 0 ? 'positive' : 'danger'}
                    />
                    <KpiCard
                      label="Laba Bersih Simulasi"
                      value={formatCurrency(simResult.simulated.netProfit, currency, usdRate, true)}
                      meta={`Selisih: ${formatCurrency(simResult.simulated.netProfitDelta, currency, usdRate, true)}`}
                      tone={simResult.simulated.netProfitDelta >= 0 ? 'positive' : 'danger'}
                    />
                    <KpiCard
                      label="Net Margin Simulasi"
                      value={`${simResult.simulated.netMarginPct}%`}
                      meta={`Baseline: ${simResult.baseline.netMarginPct}%`}
                      tone={simResult.simulated.netMarginPct >= simResult.baseline.netMarginPct ? 'positive' : 'warning'}
                    />
                    <KpiCard
                      label="Proyeksi Kas Bebas"
                      value={formatCurrency(simResult.simulated.availableCash, currency, usdRate, true)}
                      meta={`Dampak Kas: ${formatCurrency(simResult.simulated.cashDelta, currency, usdRate, true)}`}
                      tone={simResult.simulated.cashDelta >= 0 ? 'positive' : 'warning'}
                    />
                  </div>

                  {simResult.timeSeries?.length > 0 && (
                    <ScenarioTrendChart series={simResult.timeSeries} currency={currency} usdRate={usdRate} />
                  )}
                </div>
              )}
            </div>
          </Panel>

          {/* Interactive Multi-Filter Explorer */}
          <Panel
            title="Filter & Analisis Distribusi Multi-Dimensi"
            subtitle="Histogram transaksi, konsentrasi Pareto pemasok, pivot entitas, dan sampel transaksi terfilter"
          >
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <select
                  value={filterEntity}
                  onChange={(e) => setFilterEntity(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">Semua Entitas</option>
                  {contextData.entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.name}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={filterDateStart}
                  onChange={(e) => setFilterDateStart(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
                <input
                  type="date"
                  value={filterDateEnd}
                  onChange={(e) => setFilterDateEnd(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">Semua Tipe Jurnal</option>
                  <option value="SALES_REVENUE">Sales Revenue</option>
                  <option value="COGS_RECOGNITION">COGS Recognition</option>
                  <option value="OPERATING_EXPENSE">Operating Expense</option>
                  <option value="CASH_COLLECTION">Cash Collection</option>
                  <option value="AP_SETTLEMENT">AP Settlement</option>
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">Semua Status Faktur</option>
                  <option value="PAID">PAID</option>
                  <option value="PARTIAL">PARTIAL</option>
                  <option value="OPEN">OPEN</option>
                </select>
                <button
                  type="button"
                  onClick={loadAnalytics}
                  className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap"
                >
                  Terapkan Filter
                </button>
              </div>

              {analytics ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      Histogram Distribusi Ukuran Transaksi Jurnal
                    </div>
                    <div className="text-[11px] text-slate-500 mb-2">
                      Distribusi Log-Normal (Right-Skewed) untuk mencegah nilai seragam buatan
                    </div>
                    <ComboBarLineEChart
                      height={220}
                      labels={(analytics.histogram || []).map((h: any) => h.label)}
                      barFormatter={(v) => `${v.toLocaleString('id-ID')} trx`}
                      lineFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                      bars={[
                        {
                          name: 'Jumlah Transaksi',
                          data: (analytics.histogram || []).map((h: any) => h.count),
                          colorTop: '#0ea5e9',
                          colorBottom: '#6366f144',
                        },
                      ]}
                      line={{
                        name: 'Total Nilai',
                        data: (analytics.histogram || []).map((h: any) => h.amount),
                        color: '#10b981',
                        separateAxis: true,
                      }}
                    />
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Konsentrasi Pareto Pemasok (Spend & Kumulatif %)
                    </div>
                    {(analytics.paretoSuppliers || []).length > 0 && (
                      <ComboBarLineEChart
                        height={180}
                        labels={(analytics.paretoSuppliers || []).slice(0, 8).map((s: any) => s.supplier_code)}
                        barFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                        lineFormatter={(v) => `${v}%`}
                        bars={[
                          {
                            name: 'Spend YTD',
                            data: (analytics.paretoSuppliers || []).slice(0, 8).map((s: any) => s.total_spend_ytd_idr),
                            colorTop: '#8b5cf6',
                            colorBottom: '#6366f144',
                          },
                        ]}
                        line={{
                          name: 'Kumulatif %',
                          data: (analytics.paretoSuppliers || []).slice(0, 8).map((s: any) => s.cumulativePct),
                          color: '#f59e0b',
                          yAxisSuffix: '%',
                          separateAxis: true,
                        }}
                      />
                    )}
                    <div className="overflow-x-auto max-h-40">
                      <table className="w-full text-xs">
                        <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="text-left py-1.5 font-medium">Pemasok</th>
                            <th className="text-right py-1.5 font-medium">Spend YTD</th>
                            <th className="text-right py-1.5 font-medium">Pangsa</th>
                            <th className="text-right py-1.5 font-medium">Kumulatif</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(analytics.paretoSuppliers || []).map((s: any) => (
                            <tr key={s.supplier_code}>
                              <td className="py-1.5 truncate max-w-[180px]">{s.name}</td>
                              <td className="py-1.5 text-right font-mono tabular-nums">
                                {formatCurrency(s.total_spend_ytd_idr, currency, usdRate, true)}
                              </td>
                              <td className="py-1.5 text-right font-mono tabular-nums">{s.sharePct}%</td>
                              <td className="py-1.5 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">
                                {s.cumulativePct}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Entity Pivot Summary */}
                  <div className="lg:col-span-2 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                      Tabel Pivot Kinerja Lintas Entitas
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="text-left py-2 font-medium">Entitas</th>
                            <th className="text-right py-2 font-medium">Jurnal</th>
                            <th className="text-right py-2 font-medium">Revenue</th>
                            <th className="text-right py-2 font-medium">COGS</th>
                            <th className="text-right py-2 font-medium">OPEX</th>
                            <th className="text-right py-2 font-medium">Laba Operasional</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(analytics.pivotSummary || []).map((row: any) => (
                            <tr key={row.entity_code}>
                              <td className="py-2 font-medium">{row.entity_name}</td>
                              <td className="py-2 text-right font-mono tabular-nums">{Number(row.tx_count).toLocaleString('id-ID')}</td>
                              <td className="py-2 text-right font-mono tabular-nums">{formatCurrency(row.revenue, currency, usdRate, true)}</td>
                              <td className="py-2 text-right font-mono tabular-nums">{formatCurrency(row.cogs, currency, usdRate, true)}</td>
                              <td className="py-2 text-right font-mono tabular-nums">{formatCurrency(row.opex, currency, usdRate, true)}</td>
                              <td className="py-2 text-right font-mono tabular-nums font-semibold">{formatCurrency(row.netProfit, currency, usdRate, true)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <LoadingState label="Menghitung analitik distribusi..." />
              )}
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 3: VALIDATION ENGINE */}
      {activeTab === 'validation' && (
        <Panel
          title="Laporan Validasi Integritas, Bisnis & Statistik"
          subtitle="Audit otomatis keunikan PK, Foreign Key, keseimbangan Double-Entry GL, matematika PO, distribusi statistik, dan rekonsiliasi SQL"
          rightSlot={
            <button
              onClick={() => handleRunValidation('SYN-')}
              disabled={validating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {validating ? 'Memvalidasi...' : 'Jalankan Validasi Ulang'}
            </button>
          }
        >
          {validationReport ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                <KpiCard label="Skor Kualitas" value={`${validationReport.qualityScore}%`} meta="Target >= 95%" tone={validationReport.qualityScore >= 95 ? 'positive' : 'warning'} />
                <KpiCard label="Duplikat PK" value={String(validationReport.duplicateCount)} meta="Wajib 0" tone={validationReport.duplicateCount === 0 ? 'positive' : 'danger'} />
                <KpiCard label="Error FK" value={String(validationReport.referentialIntegrityErrors)} meta="Orphan check" tone={validationReport.referentialIntegrityErrors === 0 ? 'positive' : 'danger'} />
                <KpiCard label="Rule Bisnis" value={String(validationReport.businessRuleViolations)} meta="GL / PO / Asset" tone={validationReport.businessRuleViolations === 0 ? 'positive' : 'danger'} />
                <KpiCard label="Anomali Stat" value={String(validationReport.statisticalAnomalies)} meta="Variansi & Pareto" tone={validationReport.statisticalAnomalies === 0 ? 'positive' : 'warning'} />
                <KpiCard label="Error Temporal" value={String(validationReport.temporalErrors)} meta="Due >= Inv Date" tone={validationReport.temporalErrors === 0 ? 'positive' : 'danger'} />
                <KpiCard label="Rekon SQL" value={validationReport.dashboardReconciliationPassed ? 'COCOK' : 'SELISIH'} meta="Trial Balance = Budget" tone={validationReport.dashboardReconciliationPassed ? 'positive' : 'danger'} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-xs">
                <RadialGaugeEChart
                  title="Quality Score"
                  value={validationReport.qualityScore}
                  max={100}
                  unit="%"
                  colorStart="#10b981"
                  colorEnd="#0ea5e9"
                  segmented
                  height={140}
                />
                <div>
                  <span className="text-slate-500">Rata-rata Transaksi Jurnal (Mean):</span>
                  <div className="font-mono font-semibold tabular-nums mt-0.5">
                    {formatCurrency(validationReport.statisticalProfile.journalMeanIdr, currency, usdRate)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Standar Deviasi (Variansi Log-Normal):</span>
                  <div className="font-mono font-semibold tabular-nums mt-0.5">
                    {formatCurrency(validationReport.statisticalProfile.journalStdDevIdr, currency, usdRate)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Pangsa Spend Top-20% Pemasok (Pareto):</span>
                  <div className="font-mono font-semibold tabular-nums mt-0.5 text-sky-700 dark:text-sky-400">
                    {validationReport.statisticalProfile.paretoTop20SupplierSharePct}%
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="text-left px-3 py-2 font-medium">Kode</th>
                      <th className="text-left px-3 py-2 font-medium">Kategori</th>
                      <th className="text-left px-3 py-2 font-medium">Pemeriksaan</th>
                      <th className="text-left px-3 py-2 font-medium">Status</th>
                      <th className="text-right px-3 py-2 font-medium">Pelanggaran</th>
                      <th className="text-left px-3 py-2 font-medium">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {validationReport.checks.map((c) => (
                      <tr key={c.code}>
                        <td className="px-3 py-2 font-mono">{c.code}</td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{c.category}</td>
                        <td className="px-3 py-2 font-medium">{c.name}</td>
                        <td className="px-3 py-2">
                          <StatusLabel status={c.passed ? 'PASSED' : 'FAILED'} tone={c.passed ? 'success' : 'danger'} />
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{c.violations}</td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{c.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <EmptyState
              title="Belum Ada Laporan Validasi"
              description="Generate dataset sintetis atau klik tombol 'Jalankan Validasi Ulang' untuk mengaudit integritas data."
            />
          )}
        </Panel>
      )}

      {/* TAB 4: DATASETS, EXPORT & IMPORT */}
      {activeTab === 'datasets' && (
        <div className="space-y-4">
          <Panel
            title="Registri Versi Dataset Sintetis & Ekspor (CSV / JSON / Excel)"
            subtitle="Setiap snapshot berlabel SYNTHETIC DATA — NOT REAL BUSINESS DATA, dapat diregenerasi dari seed yang sama, diekspor, atau dihapus terisolasi"
            rightSlot={
              <div className="flex items-center gap-2">
                <select
                  value={exportTable}
                  onChange={(e) => setExportTable(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="journal_entries">Tabel: Journal Entries</option>
                  <option value="ap_ar_invoices">Tabel: AP/AR Invoices</option>
                  <option value="purchase_orders">Tabel: Purchase Orders</option>
                  <option value="budgets">Tabel: Budgets</option>
                  <option value="fixed_assets">Tabel: Fixed Assets</option>
                </select>
                <select
                  value={exportLimit}
                  onChange={(e) => setExportLimit(Number(e.target.value))}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value={1000}>Max 1,000 baris</option>
                  <option value={5000}>Max 5,000 baris</option>
                  <option value={25000}>Max 25,000 baris</option>
                  <option value={50000}>Max 50,000 baris</option>
                </select>
              </div>
            }
          >
            {overview?.datasets.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="text-left py-2 pr-3 font-medium">Dataset & Versi</th>
                      <th className="text-left py-2 pr-3 font-medium">Industri / Domain</th>
                      <th className="text-left py-2 pr-3 font-medium">Seed & Skenario</th>
                      <th className="text-right py-2 pr-3 font-medium">Record</th>
                      <th className="text-right py-2 pr-3 font-medium">Kualitas</th>
                      <th className="text-left py-2 pr-3 font-medium">Status</th>
                      <th className="text-right py-2 font-medium">Aksi & Ekspor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.datasets.map((ds) => (
                      <tr key={ds.id}>
                        <td className="py-1.5 pr-3">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{ds.dataset_code}</div>
                          <div className="text-[11px] font-mono text-slate-500">Prefix: {ds.id_prefix}</div>
                        </td>
                        <td className="py-1.5 pr-3">
                          <div>{ds.industry}</div>
                          <div className="text-[11px] text-slate-500">{ds.domain}</div>
                        </td>
                        <td className="py-1.5 pr-3">
                          <div className="font-mono">{ds.seed}</div>
                          <div className="text-[11px] text-slate-500">{ds.scenario}</div>
                        </td>
                        <td className="py-1.5 pr-3 text-right font-mono tabular-nums font-medium">
                          {ds.actual_records.toLocaleString('id-ID')}
                        </td>
                        <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                          {ds.quality_score}%
                        </td>
                        <td className="py-1.5 pr-3">
                          <StatusLabel status={ds.status} />
                        </td>
                        <td className="py-1.5 text-right">
                          <div className="inline-flex items-center gap-1.5 flex-nowrap">
                            <button
                              onClick={() => handleExportDataset(ds.id, 'csv')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] whitespace-nowrap"
                              title="Unduh CSV"
                            >
                              <Download className="w-3 h-3" /> CSV
                            </button>
                            <button
                              onClick={() => handleExportDataset(ds.id, 'json')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] whitespace-nowrap"
                              title="Unduh JSON"
                            >
                              JSON
                            </button>
                            <button
                              onClick={() => handleExportDataset(ds.id, 'xls')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] whitespace-nowrap"
                              title="Unduh Excel (.xls)"
                            >
                              Excel
                            </button>
                            <button
                              onClick={() => handleRegenerate(ds.id)}
                              className="px-2 py-1 rounded border border-sky-500/30 text-sky-700 dark:text-sky-400 hover:bg-sky-500/10 text-[11px] whitespace-nowrap"
                              title="Regenerasi dengan seed & konfigurasi yang sama"
                            >
                              Regen
                            </button>
                            <button
                              onClick={() => handleDeleteDataset(ds.id)}
                              className="p-1 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                              title="Hapus dataset ini saja"
                              aria-label="Hapus dataset"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="Belum Ada Riwayat Dataset Sintetis"
                description="Jalankan generator pada tab pertama untuk membuat snapshot dataset berversi."
              />
            )}
          </Panel>

          <Panel
            title="Impor Dataset Sintetis (JSON)"
            subtitle="Unggah file ekspor JSON atau tempel array record JSON untuk dimuat ke namespace SYN-IMP-"
          >
            <form onSubmit={handleImportSubmit} className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={importTargetTable}
                  onChange={(e) => setImportTargetTable(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ap_ar_invoices">Target: ap_ar_invoices (Faktur AP/AR)</option>
                  <option value="suppliers">Target: suppliers (Pemasok)</option>
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs cursor-pointer hover:border-sky-500">
                  <Upload className="w-3.5 h-3.5" />
                  Pilih File .JSON
                  <input type="file" accept=".json,application/json" onChange={handleImportJsonFile} className="hidden" />
                </label>
              </div>
              <textarea
                rows={4}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder='Tempel JSON array atau hasil ekspor JSON (misal: [{"invoice_type":"AR","counterparty_name":"PT Demo","amount_idr":15000000,"paid_idr":15000000,"status":"PAID"}])'
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={importing || !importJsonText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-40 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {importing ? 'Mengimpor...' : 'Impor ke Simulasi'}
              </button>
            </form>
          </Panel>
        </div>
      )}

      {/* TAB 5: BENCHMARK & AUTOMATED TEST SUITE */}
      {activeTab === 'tests' && (
        <div className="space-y-4">
          <Panel
            title="Automated Acceptance Test Suite & Benchmark Skalabilitas"
            subtitle="Menjalankan uji end-to-end otomatis: 1K, 10K, 100K records, PK/FK integrity, logika bisnis, distribusi statistik, rekonsiliasi SQL, skenario What-If, dan isolasi reset"
            rightSlot={
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setActiveTab('generator');
                    handleStartGeneration(undefined, 1_000_000);
                  }}
                  disabled={isRunning || runningTests}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Benchmark 1,000,000 Records
                </button>
                <button
                  onClick={handleRunAutomatedTests}
                  disabled={runningTests || isRunning}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {runningTests ? 'Menjalankan Uji...' : 'Jalankan Acceptance Suite (1K–100K)'}
                </button>
              </div>
            }
          >
            {testReport ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs">
                  <span>
                    Hasil Eksekusi ({testReport.executedAt?.slice(11, 19)} UTC):{' '}
                    <strong className="font-mono">{testReport.passedTests} / {testReport.totalTests} Lulus</strong>
                  </span>
                  <StatusLabel status={testReport.allPassed ? 'PASSED' : 'FAILED'} tone={testReport.allPassed ? 'success' : 'danger'} />
                </div>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="text-left px-3 py-2 font-medium">Test ID</th>
                        <th className="text-left px-3 py-2 font-medium">Pengujian</th>
                        <th className="text-left px-3 py-2 font-medium">Status</th>
                        <th className="text-right px-3 py-2 font-medium">Durasi</th>
                        <th className="text-left px-3 py-2 font-medium">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {testReport.results.map((r: any) => (
                        <tr key={r.testId}>
                          <td className="px-3 py-2 font-mono">{r.testId}</td>
                          <td className="px-3 py-2 font-medium">{r.name}</td>
                          <td className="px-3 py-2">
                            <StatusLabel status={r.passed ? 'PASSED' : 'FAILED'} tone={r.passed ? 'success' : 'danger'} />
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{r.durationMs} ms</td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{r.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <EmptyState
                title="Acceptance Suite Belum Dijalankan"
                description="Klik 'Jalankan Acceptance Suite (1K–100K)' untuk memverifikasi seluruh pengujian otomatis secara real-time."
              />
            )}
          </Panel>

          <Panel
            title="Riwayat Benchmark Performa & Memori"
            subtitle="Pengukuran riil throughput (records/detik), durasi SQLite bulk insert, query agregasi, validasi, dan konsumsi RAM"
          >
            {overview?.benchmarks.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="text-left py-2 pr-3 font-medium">Timestamp</th>
                      <th className="text-right py-2 pr-3 font-medium">Record Dihasilkan</th>
                      <th className="text-right py-2 pr-3 font-medium">Throughput</th>
                      <th className="text-right py-2 pr-3 font-medium">Generasi (ms)</th>
                      <th className="text-right py-2 pr-3 font-medium">Insert SQLite (ms)</th>
                      <th className="text-right py-2 pr-3 font-medium">Query (ms)</th>
                      <th className="text-right py-2 pr-3 font-medium">Validasi (ms)</th>
                      <th className="text-right py-2 font-medium">Memori RSS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.benchmarks.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 pr-3 font-mono text-slate-500">{b.created_at.replace('T', ' ').slice(0, 19)}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums font-semibold">{b.actual_records.toLocaleString('id-ID')}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">
                          {b.records_per_sec.toLocaleString('id-ID')} rec/s
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{b.generation_ms.toLocaleString('id-ID')}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{b.insertion_ms.toLocaleString('id-ID')}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{b.query_ms}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{b.validation_ms}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{b.memory_mb} MB</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="Belum Ada Catatan Benchmark"
                description="Benchmark tercatat otomatis setiap kali proses generasi dataset selesai."
              />
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}

function ScenarioTrendChart({
  series,
  currency,
  usdRate,
}: {
  series: Array<{ period: string; baseRevenue: number; simRevenue: number; baseNetProfit: number; simNetProfit: number }>;
  currency: 'IDR' | 'USD';
  usdRate: number;
}) {
  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4">
      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
        Tren Proyeksi Time-Series (ECharts Spline Gradient Area): Baseline vs Skenario Simulasi
      </div>
      <SplineAreaEChart
        height={240}
        labels={series.map((s) => s.period)}
        valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
        series={[
          {
            name: 'Base Revenue',
            data: series.map((s) => s.baseRevenue),
            color: '#94a3b8',
            dashed: true,
            area: false,
          },
          {
            name: 'Simulated Revenue',
            data: series.map((s) => s.simRevenue),
            color: '#0ea5e9',
          },
          {
            name: 'Simulated Net Profit',
            data: series.map((s) => s.simNetProfit),
            color: '#10b981',
          },
        ]}
      />
    </div>
  );
}
