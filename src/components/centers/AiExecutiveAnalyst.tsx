import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Cpu,
  Database,
  Download,
  FileText,
  GitBranch,
  Globe2,
  History,
  Layers,
  MessageSquarePlus,
  Network,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { PersonaRole } from '../../types/eios';
import {
  ActionMessage,
  DataTable,
  KpiCard,
  LoadingBlock,
  PageHeader,
  Panel,
  StatusLabel,
} from '../ui/SharedPrimitives';

interface Props {
  entityId: string;
  role: PersonaRole;
}

type ResearchMode = 'COPILOT' | 'ECONOMIC' | 'ENTERPRISE';
type WorkspaceTab = 'report' | 'workflow' | 'evidence' | 'models' | 'governance';

const ENTERPRISE_AGENTS = [
  'Executive Orchestrator',
  'Financial Analyst Agent',
  'Cost & Budget Analyst Agent',
  'Procurement & Supply Agent',
  'Fixed Asset & Lease Agent',
  'Treasury & Liquidity Agent',
  'Tax & Risk Analyst Agent',
];

const ECONOMIC_AGENTS = [
  'Auto-Classify Research Agent',
  'Macro Economist',
  'Monetary & FX Strategist',
  'Inflation & Commodity Analyst',
  'Supply Chain & Trade Analyst',
  'Labor & Regional Analyst',
  'Quantitative Econometrician',
  'Corporate Impact & Risk Officer',
];

const COPILOT_PROMPTS = [
  'Analisis dampak kenaikan suku bunga BI terhadap sektor properti dan beban utang perusahaan Indonesia.',
  'Bagaimana pelemahan rupiah memengaruhi industri manufaktur yang bergantung pada bahan baku impor?',
  'Bandingkan prospek ekonomi Kalimantan Selatan dengan Kalimantan Timur beserta kesiapan observasinya.',
  'Bagaimana dampak kenaikan harga batubara terhadap perusahaan pertambangan dan struktur COGS?',
  'Analisis hubungan inflasi, upah minimum, dan biaya operasional perusahaan.',
  'Bagaimana kondisi ekonomi Indonesia dalam 12 bulan mendatang berdasarkan data dan model yang tersedia?',
];

const ENTERPRISE_PROMPTS = [
  'Evaluasi kinerja keuangan, margin laba, dan posisi kas bebas seluruh entitas hukum yang tercatat saat ini.',
  'Analisis struktur anggaran, komitmen pengadaan (PR/PO), dan potensi varians biaya di tiap cost center.',
  'Ringkas kewajiban sewa PSAK 116, fasilitas utang, serta status kepatuhan pelaporan pajak SPT Masa.',
  'Identifikasi risiko enterprise dengan skor tertinggi beserta efektivitas kontrol internal dan rencana mitigasinya.',
];

const ECONOMIC_PROMPTS = [
  'Analisis tren PDB, inflasi CPI, dan volatilitas USD/IDR Indonesia serta transmisinya terhadap margin dan beban bunga perusahaan.',
  'Bagaimana posisi ekonomi regional Kalimantan Selatan & Kota Banjarbaru saat ini, dan observasi apa yang masih perlu diinput?',
  'Simulasikan dampak skenario pelemahan Rupiah +5% dan kenaikan BI Rate +75 bps terhadap COGS, utang mengambang, dan arus kas EIOS.',
  'Evaluasi risiko korelasi vs kausalitas pada peramalan inflasi dan implikasinya terhadap pengadaan dan penganggaran korporasi.',
];

export function AiExecutiveAnalyst({ entityId, role }: Props) {
  const [researchMode, setResearchMode] = useState<ResearchMode>('COPILOT');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('report');

  // Shared Feedback
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);

  // Copilot Multi-Agent Terminal State
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [projectBundle, setProjectBundle] = useState<any>(null);
  const [governanceBundle, setGovernanceBundle] = useState<any>(null);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotSubmitting, setCopilotSubmitting] = useState(false);

  const [newQuestion, setNewQuestion] = useState('');
  const [countryIso3, setCountryIso3] = useState('IDN');
  const [regionCode, setRegionCode] = useState('IDN-NAT');
  const [followUpQuestion, setFollowUpQuestion] = useState('');
  const [annotationNote, setAnnotationNote] = useState('');

  // Legacy Quick Modes State (preserved per Rule O)
  const [enterpriseAgent, setEnterpriseAgent] = useState(ENTERPRISE_AGENTS[0]);
  const [economicAgent, setEconomicAgent] = useState(ECONOMIC_AGENTS[0]);
  const [quickQuestion, setQuickQuestion] = useState('');
  const [quickLoading, setQuickLoading] = useState(false);
  const [enterpriseResult, setEnterpriseResult] = useState<any>(null);
  const [economicResult, setEconomicResult] = useState<any>(null);

  const loadCopilotLibrary = useCallback(async () => {
    setCopilotLoading(true);
    try {
      const [pRes, gRes] = await Promise.all([
        apiRequest<any>('/research/projects', { role }),
        apiRequest<any>('/research/governance', { role }),
      ]);
      setProjects(pRes.projects || []);
      setGovernanceBundle(gRes);
      if (!selectedProjectId && pRes.projects?.length > 0) {
        setSelectedProjectId(pRes.projects[0].id);
      }
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal memuat Research Library.' });
    } finally {
      setCopilotLoading(false);
    }
  }, [role, selectedProjectId]);

  const loadProjectDetail = useCallback(
    async (pid: string) => {
      if (!pid) return;
      try {
        const res = await apiRequest<any>(`/research/projects/${encodeURIComponent(pid)}`, { role });
        setProjectBundle(res);
      } catch (err: any) {
        setFeedback({ tone: 'error', message: err.message || 'Gagal memuat detail riset.' });
      }
    },
    [role]
  );

  useEffect(() => {
    if (researchMode === 'COPILOT') {
      loadCopilotLibrary();
    }
  }, [researchMode, loadCopilotLibrary]);

  useEffect(() => {
    if (selectedProjectId && researchMode === 'COPILOT') {
      loadProjectDetail(selectedProjectId);
    }
  }, [selectedProjectId, researchMode, loadProjectDetail]);

  // Poll while active project status is RUNNING
  useEffect(() => {
    const status = projectBundle?.project?.status;
    if (researchMode !== 'COPILOT' || !selectedProjectId || (status !== 'RUNNING' && status !== 'QUEUED')) {
      return;
    }
    const timer = setInterval(() => {
      loadProjectDetail(selectedProjectId);
      loadCopilotLibrary();
    }, 1500);
    return () => clearInterval(timer);
  }, [researchMode, selectedProjectId, projectBundle?.project?.status, loadProjectDetail, loadCopilotLibrary]);

  async function handleStartCopilotResearch(e?: React.FormEvent, presetQ?: string) {
    if (e) e.preventDefault();
    const q = (presetQ ?? newQuestion).trim();
    if (!q) return;
    if (presetQ) setNewQuestion(presetQ);

    setCopilotSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/research/query', {
        method: 'POST',
        role,
        body: {
          question: q,
          entityId,
          countryIso3,
          regionCode,
          asyncMode: true,
        },
      });
      setNewQuestion('');
      setSelectedProjectId(res.projectId);
      await loadCopilotLibrary();
      await loadProjectDetail(res.projectId);
      setWorkspaceTab('workflow');
      setFeedback({
        tone: 'info',
        message: `Riset multi-agent ${res.projectCode} dimulai (${res.classification?.selectedAgentCodes?.length || 6} agent). Memantau progres 12 tahap...`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal memulai riset multi-agent.' });
    } finally {
      setCopilotSubmitting(false);
    }
  }

  async function handleContinueProject(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProjectId || !followUpQuestion.trim()) return;
    setCopilotSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest<any>(`/research/projects/${encodeURIComponent(selectedProjectId)}/continue`, {
        method: 'POST',
        role,
        body: { question: followUpQuestion.trim(), asyncMode: true },
      });
      setFollowUpQuestion('');
      await loadProjectDetail(selectedProjectId);
      setWorkspaceTab('workflow');
      setFeedback({ tone: 'info', message: 'Riset lanjutan dijalankan dengan mempertahankan konteks & temuan sebelumnya.' });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal melanjutkan proyek riset.' });
    } finally {
      setCopilotSubmitting(false);
    }
  }

  async function handleAddAnnotation(annotationType: 'ANALYST_NOTE' | 'REVIEW_SIGNOFF' | 'FOLLOW_UP_TASK', reviewDecision?: string) {
    if (!selectedProjectId) return;
    const content =
      annotationNote.trim() ||
      (annotationType === 'REVIEW_SIGNOFF' ? `Laporan disetujui secara institusional oleh ${role}.` : '');
    if (!content) return;

    setCopilotSubmitting(true);
    try {
      await apiRequest<any>(`/research/projects/${encodeURIComponent(selectedProjectId)}/annotations`, {
        method: 'POST',
        role,
        body: { annotationType, content, reviewDecision },
      });
      setAnnotationNote('');
      await loadProjectDetail(selectedProjectId);
      await loadCopilotLibrary();
      setFeedback({
        tone: 'success',
        message:
          annotationType === 'REVIEW_SIGNOFF'
            ? `Keputusan Human-in-the-Loop (${reviewDecision || 'APPROVED'}) tercatat.`
            : 'Anotasi riset berhasil disimpan.',
      });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setCopilotSubmitting(false);
    }
  }

  async function handleExport(format: 'markdown' | 'pdf' | 'docx') {
    if (!selectedProjectId) return;
    try {
      const res = await apiRequest<{ mimeType: string; filename: string; content: string }>(
        `/research/projects/${encodeURIComponent(selectedProjectId)}/export`,
        {
          method: 'POST',
          role,
          body: { format },
        }
      );
      const blob = new Blob([res.content], { type: res.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback({ tone: 'success', message: `Berhasil mengekspor ${res.filename}.` });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Ekspor gagal.' });
    }
  }

  async function handleQuickAsk(e?: React.FormEvent, customQuestion?: string) {
    if (e) e.preventDefault();
    const q = (customQuestion ?? quickQuestion).trim();
    if (!q) return;
    if (customQuestion) setQuickQuestion(customQuestion);

    setQuickLoading(true);
    setFeedback(null);
    try {
      if (researchMode === 'ECONOMIC') {
        const res = await apiRequest<any>('/economic/ai/research', {
          method: 'POST',
          role,
          body: {
            question: q,
            entityId,
            countryIso3,
            regionCode,
            agentMode: economicAgent === 'Auto-Classify Research Agent' ? undefined : economicAgent,
          },
        });
        setEconomicResult(res);
      } else {
        const res = await apiRequest('/ai/ask', {
          method: 'POST',
          role,
          body: { question: q, entityId, agentMode: enterpriseAgent },
        });
        setEnterpriseResult(res);
      }
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setQuickLoading(false);
    }
  }

  const proj = projectBundle?.project;
  const planStages: any[] = projectBundle?.plan?.stages || [];
  const reportSec: Record<string, any> = projectBundle?.report?.sections || {};
  const evidenceList: any[] = projectBundle?.evidence || [];
  const claimsList: any[] = projectBundle?.claims || [];
  const citationsList: any[] = projectBundle?.citations || [];

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic Intelligence · AI Economic Research Copilot"
        title="AI Economic Research Copilot & Multi-Agent Terminal"
        subtitle="Terminal riset institusional dengan 11 agent spesialis, pipeline terverifikasi 12 tahap, integrasi Knowledge Graph, audit sitasi & laporan 17 bagian."
        actions={
          <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden text-xs">
            <button
              onClick={() => setResearchMode('COPILOT')}
              className={`px-2.5 py-1.5 font-medium whitespace-nowrap ${
                researchMode === 'COPILOT' ? 'bg-sky-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 inline mr-1" />
              Research Copilot (11-Agent)
            </button>
            <button
              onClick={() => setResearchMode('ECONOMIC')}
              className={`px-2.5 py-1.5 font-medium whitespace-nowrap ${
                researchMode === 'ECONOMIC' ? 'bg-sky-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Globe2 className="w-3.5 h-3.5 inline mr-1" />
              Quick Economic (12-Sec)
            </button>
            <button
              onClick={() => setResearchMode('ENTERPRISE')}
              className={`px-2.5 py-1.5 font-medium whitespace-nowrap ${
                researchMode === 'ENTERPRISE' ? 'bg-sky-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 inline mr-1" />
              Enterprise 9-Domain
            </button>
          </div>
        }
      />

      {feedback && (
        <ActionMessage tone={feedback.tone} message={feedback.message} onClose={() => setFeedback(null)} />
      )}

      {/* ===================================================================== */}
      {/* MODE 1: INSTITUTIONAL AI ECONOMIC RESEARCH COPILOT (11 AGENTS)        */}
      {/* ===================================================================== */}
      {researchMode === 'COPILOT' && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <KpiCard
              label="Proyek Riset Tersimpan"
              value={String(projects.length)}
              meta={`${governanceBundle?.governanceSummary?.approvedProjects || 0} disetujui eksekutif`}
            />
            <KpiCard
              label="Agent Orkestrasi Terdaftar"
              value={String(governanceBundle?.governanceSummary?.totalAgents || 11)}
              meta={`${governanceBundle?.governanceSummary?.totalModels || 5} model deterministik & LLM`}
            />
            <KpiCard
              label="Proyek Aktif & Progres"
              value={proj ? `${proj.progress_pct}%` : '-'}
              meta={proj ? `${proj.project_code} · ${proj.status}` : 'Pilih proyek dari Research Library'}
              tone={proj?.status === 'FAILED' ? 'danger' : proj?.status === 'COMPLETED' ? 'positive' : 'warning'}
            />
            <KpiCard
              label="Cakupan Sitasi & Bukti"
              value={projectBundle?.report ? `${projectBundle.report.citation_coverage_pct}%` : '-'}
              meta={`${evidenceList.length} bukti · ${claimsList.length} klaim · ${projectBundle?.report?.hallucination_check_status || 'PENDING'}`}
              tone="positive"
            />
            <KpiCard
              label="Token Audit & Reprodusibilitas"
              value={(proj?.tokenUsage?.totalTokens || 0).toLocaleString('id-ID')}
              meta={proj?.reproducibility_hash ? `Hash: ${proj.reproducibility_hash.slice(0, 12)}` : 'Otorisasi: ' + role}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* LEFT COLUMN (4 cols): New Research Launcher + Prompts + Research Library */}
            <div className="xl:col-span-4 space-y-4">
              <Panel
                title="New Institutional Research"
                subtitle={`Otorisasi: ${role} · Lingkup: ${entityId}`}
              >
                <form onSubmit={(e) => handleStartCopilotResearch(e)} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Fokus Negara</label>
                      <select
                        value={countryIso3}
                        onChange={(e) => setCountryIso3(e.target.value)}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-xs"
                      >
                        {['IDN', 'USA', 'CHN', 'SGP', 'JPN'].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Fokus Wilayah</label>
                      <select
                        value={regionCode}
                        onChange={(e) => setRegionCode(e.target.value)}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-xs"
                      >
                        <option value="IDN-NAT">Indonesia Nasional</option>
                        <option value="IDN-KAL">Koridor Kalimantan</option>
                        <option value="IDN-KS">Kalimantan Selatan</option>
                        <option value="IDN-KT">Kalimantan Timur</option>
                        <option value="IDN-KS-BJB">Kota Banjarbaru</option>
                        <option value="IDN-JKT">DKI Jakarta</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Pertanyaan Riset Ekonomi & Bisnis
                    </label>
                    <textarea
                      rows={3}
                      value={newQuestion}
                      onChange={(e) => setNewQuestion(e.target.value)}
                      placeholder="Contoh: Analisis dampak kenaikan suku bunga BI terhadap sektor properti Indonesia..."
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={copilotSubmitting || !newQuestion.trim()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {copilotSubmitting ? 'Mengorkestrasi 11 Agent...' : 'Jalankan Riset Multi-Agent (12 Tahap)'}
                  </button>
                </form>

                <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500">Kueri Institusional Siap Uji:</div>
                  {COPILOT_PROMPTS.map((p, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleStartCopilotResearch(undefined, p)}
                      disabled={copilotSubmitting}
                      className="w-full text-left px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 text-[11px] text-slate-700 dark:text-slate-300 leading-snug"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </Panel>

              <Panel
                title={`Research Library & History (${projects.length})`}
                subtitle="Konteks, versi & temuan tersimpan permanen"
                rightSlot={
                  <button
                    onClick={loadCopilotLibrary}
                    className="text-[11px] text-sky-600 dark:text-sky-400 inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Muat Ulang
                  </button>
                }
              >
                {copilotLoading && projects.length === 0 ? (
                  <LoadingBlock label="Memuat Research Library..." />
                ) : (
                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                    {projects.map((p) => {
                      const active = p.id === selectedProjectId;
                      return (
                        <button
                          key={p.id}
                          onClick={() => setSelectedProjectId(p.id)}
                          className={`w-full text-left p-2.5 rounded-lg border transition-colors text-xs ${
                            active
                              ? 'border-sky-500 bg-sky-500/10'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                              {p.project_code}
                            </span>
                            <StatusLabel status={p.status} />
                          </div>
                          <div className="font-medium text-slate-900 dark:text-slate-100 mt-1 line-clamp-2">
                            {p.title}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-slate-500">
                            <span>
                              {p.primary_domain} · {p.country_iso3}/{p.region_code}
                            </span>
                            <span>
                              {p.evidence_count || 0} bukti · {p.question_count || 1} q
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </div>

            {/* RIGHT COLUMN (8 cols): Institutional Workspace Tabs */}
            <div className="xl:col-span-8 space-y-4">
              {/* Workspace Sub-Navigation */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'report', label: 'Laporan 17 Bagian & Kontinuitas', icon: FileText },
                      { id: 'workflow', label: 'Rencana 12 Tahap & Aktivitas Agent', icon: Activity },
                      { id: 'evidence', label: 'Bukti, Klaim & Verifikasi Sitasi', icon: ShieldCheck },
                      { id: 'models', label: 'Kalkulasi, Model & Knowledge Graph', icon: Network },
                      { id: 'governance', label: 'AI Governance & Registry', icon: Cpu },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = workspaceTab === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => setWorkspaceTab(t.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                          active
                            ? 'bg-sky-600 text-white'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Error banner if background async project failed (e.g. missing GEMINI_API_KEY) */}
              {proj?.status === 'FAILED' && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-900 dark:text-rose-200">
                  <div className="font-semibold">Pipeline Riset Terhenti ({proj.current_stage})</div>
                  <p className="mt-1">{proj.error_message || 'Terjadi kegagalan saat menjalankan sintesis AI.'}</p>
                  <p className="mt-1 text-[11px] opacity-80">
                    Catatan: Tahap data retrieval, Knowledge Graph, kalkulasi ekonometrik, dan model deterministik (tahap 1–8) tetap tercatat di tab Workflow & Models.
                  </p>
                </div>
              )}

              {/* TAB 1: 17-SECTION INSTITUTIONAL REPORT + MEMORY & CONTINUATION */}
              {workspaceTab === 'report' && (
                <div className="space-y-4">
                  <Panel
                    title={reportSec.title || proj?.title || 'Laporan Riset Institusional (17 Bagian)'}
                    subtitle={
                      proj
                        ? `${proj.project_code} · Versi v1.${(projectBundle?.report?.version_no || 1) - 1}.0 · Review: ${proj.review_status} · Cakupan Sitasi: ${projectBundle?.report?.citation_coverage_pct || 0}%`
                        : 'Pilih proyek riset di sebelah kiri'
                    }
                    rightSlot={
                      projectBundle?.report && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            onClick={() => handleExport('markdown')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            Markdown
                          </button>
                          <button
                            onClick={() => handleExport('pdf')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            Print / PDF
                          </button>
                          <button
                            onClick={() => handleExport('docx')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            Word (.doc)
                          </button>
                        </div>
                      )
                    }
                  >
                    {!projectBundle?.report ? (
                      <div className="py-10 text-center text-xs text-slate-500">
                        {proj?.status === 'RUNNING'
                          ? 'Pipeline multi-agent sedang memproses laporan 17 bagian...'
                          : 'Belum ada laporan terbit pada proyek ini. Lihat detail eksekusi di tab Workflow atau Models.'}
                      </div>
                    ) : (
                      <div className="space-y-3 text-xs">
                        {[
                          { num: '1', label: 'Judul Penelitian', val: reportSec.title, highlight: false },
                          { num: '2', label: 'Executive Summary', val: reportSec.executiveSummary, highlight: true },
                          { num: '3', label: 'Research Question', val: reportSec.researchQuestion, highlight: false },
                          { num: '4', label: 'Scope & Methodology', val: reportSec.scopeAndMethodology, highlight: false },
                          { num: '5', label: 'Current Conditions', val: reportSec.currentConditions, highlight: false },
                          { num: '6', label: 'Historical Analysis', val: reportSec.historicalAnalysis, highlight: false },
                          { num: '7', label: 'Key Drivers', val: reportSec.keyDrivers, isList: true },
                          { num: '8', label: 'Statistical Evidence', val: reportSec.statisticalEvidence, highlight: false },
                          { num: '9', label: 'Economic Relationships', val: reportSec.economicRelationships, highlight: false },
                          { num: '10', label: 'Industry Implications', val: reportSec.industryImplications, highlight: false },
                          { num: '11', label: 'Business Impact (P&L, Kas & Risiko)', val: reportSec.businessImpact, highlight: true },
                          { num: '12', label: 'Forecast & Assumptions', val: reportSec.forecast, highlight: false },
                          { num: '13', label: 'Scenario Analysis', val: reportSec.scenarioAnalysis, highlight: false },
                          { num: '14', label: 'Risk & Opportunity', val: reportSec.risksAndOpportunities, highlight: false },
                          { num: '15', label: 'Strategic Considerations (Human-in-the-Loop)', val: reportSec.strategicConsiderations, isList: true },
                          { num: '16', label: 'Limitations & Data Gaps', val: reportSec.limitations, highlight: false },
                          { num: '17', label: 'References & Verified Citations', val: reportSec.references, isList: true },
                        ].map((sec) => (
                          <div
                            key={sec.num}
                            className={`p-3 rounded-lg border ${
                              sec.highlight
                                ? 'border-sky-500/30 bg-sky-500/5'
                                : 'border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 mb-1">
                              {sec.num}. {sec.label}
                            </div>
                            {sec.isList ? (
                              <ul className="list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                                {(Array.isArray(sec.val) ? sec.val : []).map((item: string, i: number) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{sec.val || '-'}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </Panel>

                  {/* Memory & Research Continuity + Human Review */}
                  {proj && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <Panel
                        title="Kontinuitas Riset (Pertanyaan Lanjutan)"
                        subtitle={`Riwayat ${projectBundle?.questions?.length || 1} pertanyaan · Mempertahankan temuan & versi`}
                      >
                        <form onSubmit={handleContinueProject} className="space-y-2.5">
                          <textarea
                            rows={2}
                            value={followUpQuestion}
                            onChange={(e) => setFollowUpQuestion(e.target.value)}
                            placeholder="Lanjutkan riset ini (mis. tambahkan stress test kenaikan BI Rate +100 bps atau substitusi bahan baku)..."
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="submit"
                            disabled={copilotSubmitting || !followUpQuestion.trim()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            Lanjutkan & Buat Versi Baru
                          </button>
                        </form>

                        <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1 text-[11px]">
                          <div className="font-semibold text-slate-500">Riwayat Versi Laporan:</div>
                          {(projectBundle?.versions || []).map((v: any) => (
                            <div key={v.id} className="flex justify-between font-mono text-slate-600 dark:text-slate-300">
                              <span>
                                {v.version_tag} · {v.change_summary}
                              </span>
                              <span className="text-slate-400">{v.reproducibility_hash.slice(0, 10)}</span>
                            </div>
                          ))}
                        </div>
                      </Panel>

                      <Panel
                        title="Human-in-the-Loop Review & Anotasi"
                        subtitle={`Status Review Saat Ini: ${proj.review_status}`}
                        rightSlot={<StatusLabel status={proj.review_status} />}
                      >
                        <div className="space-y-2.5">
                          <textarea
                            rows={2}
                            value={annotationNote}
                            onChange={(e) => setAnnotationNote(e.target.value)}
                            placeholder="Catatan eksekutif, koreksi asumsi, atau instruksi tindak lanjut..."
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              onClick={() => handleAddAnnotation('ANALYST_NOTE')}
                              disabled={copilotSubmitting || !annotationNote.trim()}
                              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap"
                            >
                              Simpan Catatan
                            </button>
                            <button
                              onClick={() => handleAddAnnotation('REVIEW_SIGNOFF', 'APPROVED')}
                              disabled={copilotSubmitting}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve Laporan
                            </button>
                          </div>

                          <div className="max-h-32 overflow-y-auto space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                            {(projectBundle?.annotations || []).map((a: any) => (
                              <div key={a.id} className="p-2 rounded bg-slate-50 dark:bg-slate-900/60 text-[11px]">
                                <div className="flex justify-between font-mono text-slate-500">
                                  <span>
                                    {a.annotation_type} · {a.author_role}
                                  </span>
                                  <span>{a.created_at.slice(0, 16)}</span>
                                </div>
                                <div className="mt-0.5 text-slate-700 dark:text-slate-300">{a.content}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </Panel>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: 12-STAGE WORKFLOW & 11-AGENT ACTIVITY */}
              {workspaceTab === 'workflow' && (
                <div className="space-y-4">
                  <Panel
                    title="Eksekusi Pipeline Riset 12 Tahap"
                    subtitle={projectBundle?.plan?.methodology_notes || 'Alur orkestrasi terstruktur bebas fabrikasi'}
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {planStages.map((st: any) => (
                        <div
                          key={st.code}
                          className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{st.label}</span>
                            <StatusLabel status={st.status} />
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{st.summary}</p>
                        </div>
                      ))}
                    </div>
                  </Panel>

                  <Panel
                    title={`Aktivitas & Tugas Multi-Agent (${projectBundle?.tasks?.length || 0})`}
                    subtitle="Eksekusi agent spesialis, ekonom, ekonometrika, dan validasi"
                  >
                    <DataTable
                      rows={projectBundle?.tasks || []}
                      columns={[
                        {
                          key: 'agent_code',
                          label: 'Agent Spesialis',
                          render: (r) => <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">{r.agent_code}</span>,
                        },
                        { key: 'task_title', label: 'Tugas Riset' },
                        { key: 'task_type', label: 'Tipe' },
                        { key: 'status', label: 'Status', render: (r) => <StatusLabel status={r.status} /> },
                        { key: 'output_summary', label: 'Ringkasan Output' },
                      ]}
                    />
                  </Panel>
                </div>
              )}

              {/* TAB 3: EVIDENCE, CLAIMS & CITATION VERIFICATION */}
              {workspaceTab === 'evidence' && (
                <div className="space-y-4">
                  <Panel
                    title={`Evidence Registry Resmi & Internal (${evidenceList.length})`}
                    subtitle="Sumber primer (BI, BPS, World Bank, ECB) dan internal EIOS beserta status verifikasi"
                  >
                    <DataTable
                      rows={evidenceList}
                      columns={[
                        {
                          key: 'evidence_code',
                          label: 'Evidence ID',
                          render: (r) => <span className="font-mono font-semibold">{r.evidence_code}</span>,
                        },
                        {
                          key: 'source_name',
                          label: 'Sumber & Kategori',
                          render: (r) => (
                            <div>
                              <div className="font-medium text-slate-900 dark:text-slate-100">{r.source_name}</div>
                              <div className="font-mono text-[10px] text-slate-500">
                                {r.source_category} · {r.data_period}
                              </div>
                            </div>
                          ),
                        },
                        { key: 'extract_text', label: 'Ekstrak Data & Temuan' },
                        { key: 'reliability_assessment', label: 'Reliabilitas', render: (r) => <StatusLabel status={r.reliability_assessment} /> },
                        { key: 'verification_status', label: 'Verifikasi', render: (r) => <StatusLabel status={r.verification_status} /> },
                      ]}
                    />
                  </Panel>

                  <Panel
                    title={`Audit Klaim & Verifikasi Sitasi (${claimsList.length} Klaim · ${citationsList.length} Sitasi)`}
                    subtitle="Citation Verification Agent memastikan pemisahan ACTUAL vs CORRELATION vs MODEL_ESTIMATE"
                  >
                    <DataTable
                      rows={claimsList}
                      columns={[
                        { key: 'claim_code', label: 'Kode', render: (r) => <span className="font-mono">{r.claim_code}</span> },
                        { key: 'epistemic_tag', label: 'Klasifikasi Epistemik', render: (r) => <StatusLabel status={r.epistemic_tag} tone="info" /> },
                        { key: 'claim_text', label: 'Pernyataan Klaim' },
                        { key: 'verification_status', label: 'Status Sitasi', render: (r) => <StatusLabel status={r.verification_status} /> },
                      ]}
                    />
                  </Panel>
                </div>
              )}

              {/* TAB 4: DETERMINISTIC CALCULATIONS, TOOL LOGS & KNOWLEDGE GRAPH CONTEXT */}
              {workspaceTab === 'models' && (
                <div className="space-y-4">
                  <Panel
                    title="Konteks Economic Ontology Knowledge Graph"
                    subtitle="Entitas & relasi kausal berbukti empiris yang disuntikkan ke penelitian ini"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-500 mb-2">
                          Entitas Kanonik Terkait ({projectBundle?.graphContext?.entities?.length || 0})
                        </div>
                        <div className="space-y-1.5">
                          {(projectBundle?.graphContext?.entities || []).map((e: any) => (
                            <div key={e.id} className="flex items-center justify-between">
                              <span className="font-medium text-slate-900 dark:text-slate-100">{e.name}</span>
                              <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400">
                                {e.domain} · {e.code}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-500 mb-2">
                          Relasi & Jalur Transmisi Terground ({projectBundle?.graphContext?.relationships?.length || 0})
                        </div>
                        <div className="space-y-1.5">
                          {(projectBundle?.graphContext?.relationships || []).map((r: any) => (
                            <div key={r.id} className="text-[11px]">
                              <div className="font-medium text-slate-800 dark:text-slate-200">
                                {r.from} <span className="font-mono text-sky-600 dark:text-sky-400">—[{r.type}]→</span> {r.to}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                Bobot {r.weight} · Lag {r.lagMonths}m · {r.evidence || 'Terverifikasi'}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </Panel>

                  <Panel
                    title={`Log Eksekusi Tool Deterministik (${projectBundle?.toolLogs?.length || 0})`}
                    subtitle="Setiap pemanggilan SQLite, Ekonometrika, Transmission Map, Sensitivity & Ontology tercatat teraudit"
                  >
                    <DataTable
                      rows={projectBundle?.toolLogs || []}
                      columns={[
                        { key: 'tool_name', label: 'Nama Tool', render: (r) => <span className="font-mono font-semibold">{r.tool_name}</span> },
                        { key: 'agent_code', label: 'Pemanggil' },
                        { key: 'module_source', label: 'Sumber Modul EIOS' },
                        { key: 'execution_ms', label: 'Durasi', align: 'right', render: (r) => <span className="font-mono">{r.execution_ms} ms</span> },
                        { key: 'authorized_role', label: 'Peran Otorisasi' },
                        { key: 'status', label: 'Status', render: (r) => <StatusLabel status={r.status} /> },
                      ]}
                    />
                  </Panel>
                </div>
              )}

              {/* TAB 5: AI GOVERNANCE, 11-AGENT REGISTRY & MODEL VERSIONS */}
              {workspaceTab === 'governance' && (
                <div className="space-y-4">
                  <Panel
                    title="Registry 11 Agent Spesialis AI Economic Research Copilot"
                    subtitle="Pembatasan tool & cakupan domain untuk pencegahan halusinasi dan otorisasi data"
                  >
                    <DataTable
                      rows={governanceBundle?.agents || []}
                      columns={[
                        { key: 'agent_name', label: 'Agent', render: (r) => <span className="font-semibold">{r.agent_name}</span> },
                        { key: 'category', label: 'Kategori' },
                        { key: 'domain_scope', label: 'Domain' },
                        {
                          key: 'allowedTools',
                          label: 'Tool Terotorisasi',
                          render: (r) => <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400">{(r.allowedTools || []).join(', ')}</span>,
                        },
                      ]}
                    />
                  </Panel>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <Panel title="AI & Quantitative Model Registry" subtitle="Versi model LLM dan mesin deterministik aktif">
                      <DataTable
                        rows={governanceBundle?.models || []}
                        columns={[
                          { key: 'model_id', label: 'Model ID', render: (r) => <span className="font-mono font-semibold">{r.model_id}</span> },
                          { key: 'model_type', label: 'Tipe' },
                          { key: 'version_tag', label: 'Versi' },
                          { key: 'status', label: 'Status', render: (r) => <StatusLabel status={r.status} /> },
                        ]}
                      />
                    </Panel>

                    <Panel title="Prompt Versioning & Guardrails" subtitle="Kendali anti-fabrikasi dan pemisahan kausal">
                      <div className="space-y-2.5 text-xs">
                        {(governanceBundle?.prompts || []).map((pr: any) => (
                          <div key={pr.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                            <div className="flex justify-between font-mono text-[11px]">
                              <span className="font-semibold text-sky-600 dark:text-sky-400">{pr.id} ({pr.version_tag})</span>
                              <span>{pr.created_by_role}</span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300">{pr.system_prompt}</p>
                          </div>
                        ))}
                      </div>
                    </Panel>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 2 & 3: PRESERVED QUICK ECONOMIC & ENTERPRISE 9-DOMAIN MODES      */}
      {/* ===================================================================== */}
      {researchMode !== 'COPILOT' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="xl:col-span-5 space-y-4">
            <Panel
              title={researchMode === 'ECONOMIC' ? 'Konfigurasi Riset Ekonomi Cepat' : 'Konfigurasi Agent Enterprise 9-Domain'}
              subtitle={`Otorisasi: ${role}`}
            >
              <form onSubmit={(e) => handleQuickAsk(e)} className="space-y-3">
                {researchMode === 'ECONOMIC' ? (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Spesialis Riset Ekonomi
                      </label>
                      <select
                        value={economicAgent}
                        onChange={(e) => setEconomicAgent(e.target.value)}
                        className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                      >
                        {ECONOMIC_AGENTS.map((a) => (
                          <option key={a} value={a}>{a}</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Fokus Negara</label>
                        <select
                          value={countryIso3}
                          onChange={(e) => setCountryIso3(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                        >
                          {['IDN', 'USA', 'CHN', 'SGP', 'JPN', 'DEU'].map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Fokus Wilayah</label>
                        <select
                          value={regionCode}
                          onChange={(e) => setRegionCode(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                        >
                          <option value="IDN-NAT">Indonesia Nasional</option>
                          <option value="IDN-KAL">Koridor Kalimantan</option>
                          <option value="IDN-KS">Kalimantan Selatan</option>
                          <option value="IDN-KS-BJB">Kota Banjarbaru</option>
                          <option value="IDN-JKT">DKI Jakarta</option>
                        </select>
                      </div>
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Domain Agent</label>
                    <select
                      value={enterpriseAgent}
                      onChange={(e) => setEnterpriseAgent(e.target.value)}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    >
                      {ENTERPRISE_AGENTS.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Pertanyaan Analitik</label>
                  <textarea
                    rows={3}
                    value={quickQuestion}
                    onChange={(e) => setQuickQuestion(e.target.value)}
                    placeholder="Ajukan pertanyaan analitik..."
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={quickLoading}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-sky-700 hover:bg-sky-800 text-white disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {quickLoading ? 'Memproses...' : researchMode === 'ECONOMIC' ? 'Hasilkan Laporan 12 Bagian' : 'Jalankan Analisis AI'}
                </button>
              </form>
            </Panel>

            <Panel title="Prompt Siap Pakai" subtitle="Klik untuk eksekusi langsung">
              <div className="space-y-1.5">
                {(researchMode === 'ECONOMIC' ? ECONOMIC_PROMPTS : ENTERPRISE_PROMPTS).map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleQuickAsk(undefined, p)}
                    disabled={quickLoading}
                    className="w-full text-left px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 text-[11px] text-slate-700 dark:text-slate-300"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </Panel>
          </div>

          <div className="xl:col-span-7">
            {researchMode === 'ECONOMIC' ? (
              <Panel
                title="Laporan Riset Ekonomi Cepat (12 Bagian)"
                subtitle={economicResult?.metadata ? `${economicResult.agent} · ${economicResult.metadata.observationsGrounded} observasi` : 'Menunggu kueri'}
                rightSlot={economicResult?.agent ? <StatusLabel status={economicResult.agent} tone="info" /> : null}
              >
                {!economicResult && !quickLoading && (
                  <div className="py-10 text-center space-y-1.5 text-xs text-slate-500">
                    <Sparkles className="w-5 h-5 text-sky-600 mx-auto" />
                    <div>Siap menjalankan sintesis 12 bagian tergrounded.</div>
                  </div>
                )}
                {quickLoading && <LoadingBlock label="Mengambil data makro & menyusun laporan..." />}
                {economicResult?.report && !quickLoading && (
                  <div className="space-y-3 text-xs">
                    <div className="p-3 rounded-lg border border-sky-500/30 bg-sky-500/5">
                      <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 mb-1">1. Ringkasan Eksekutif</div>
                      <p>{economicResult.report.executiveSummary}</p>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 mb-1">2. Kondisi Terkini & Transmisi</div>
                      <p>{economicResult.report.currentConditions}</p>
                      <p className="mt-2">{economicResult.report.economicTransmission}</p>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 mb-1">3. Dampak Bisnis & Skenario</div>
                      <p>{economicResult.report.businessImpact}</p>
                      <p className="mt-2">{economicResult.report.scenarioAnalysis}</p>
                    </div>
                  </div>
                )}
              </Panel>
            ) : (
              <Panel
                title="Hasil Analisis Enterprise 9-Domain"
                subtitle={enterpriseResult?.metadata ? `${enterpriseResult.metadata.agent} · ${enterpriseResult.metadata.scope}` : 'Menunggu kueri'}
              >
                {!enterpriseResult && !quickLoading && (
                  <div className="py-10 text-center space-y-1.5 text-xs text-slate-500">
                    <Database className="w-5 h-5 text-sky-600 mx-auto" />
                    <div>Analisis berbasis snapshot SQLite lintas 9 domain.</div>
                  </div>
                )}
                {quickLoading && <LoadingBlock label="Mengambil snapshot lintas 9 domain..." />}
                {enterpriseResult && !quickLoading && (
                  <div className="space-y-3 text-xs">
                    <div className="p-3 rounded-lg border border-sky-500/30 bg-sky-500/5">
                      <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 mb-1">Ringkasan Eksekutif</div>
                      <p>{enterpriseResult.executiveSummary}</p>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Fakta Terobservasi</div>
                      <ul className="list-disc list-inside space-y-1">
                        {(enterpriseResult.observedFacts || []).map((f: string, i: number) => <li key={i}>{f}</li>)}
                      </ul>
                    </div>
                  </div>
                )}
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
