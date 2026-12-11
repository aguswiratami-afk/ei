import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  GitCompare,
  Globe2,
  GraduationCap,
  Layers,
  Link2,
  Network,
  NotebookPen,
  Plus,
  Quote,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { CenterId, PersonaRole } from '../../../types/eios';
import { EnterpriseBarChart, TrendLineChart } from '../../charts';

type KnowledgeTab =
  | 'overview'
  | 'library'
  | 'academic'
  | 'institutional'
  | 'doc-intel'
  | 'semantic-search'
  | 'comparison'
  | 'literature-review'
  | 'citations'
  | 'notebook'
  | 'knowledge-graph'
  | 'publication'
  | 'copilot';

interface Props {
  entityId: string;
  role: PersonaRole;
  onNavigate?: (center: CenterId) => void;
}

const TABS: Array<{ id: KnowledgeTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: Layers },
  { id: 'library', label: 'Research Library', icon: BookOpen },
  { id: 'academic', label: 'Academic Research', icon: GraduationCap },
  { id: 'institutional', label: 'Institutional', icon: Globe2 },
  { id: 'doc-intel', label: 'Doc Intelligence', icon: FileText },
  { id: 'semantic-search', label: 'Semantic Search', icon: Search },
  { id: 'comparison', label: 'Comparison', icon: GitCompare },
  { id: 'literature-review', label: 'Literature Review', icon: ShieldCheck },
  { id: 'citations', label: 'Citation Manager', icon: Quote },
  { id: 'notebook', label: 'Research Notebook', icon: NotebookPen },
  { id: 'knowledge-graph', label: 'Knowledge Graph', icon: Network },
  { id: 'publication', label: 'Publication', icon: Download },
  { id: 'copilot', label: 'AI Copilot', icon: Sparkles },
];

function triggerDownload(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function EconomicKnowledgeCenter({ entityId, role, onNavigate }: Props) {
  const [activeTab, setActiveTab] = useState<KnowledgeTab>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Core state
  const [overview, setOverview] = useState<any>(null);
  const [documents, setDocuments] = useState<any[]>([]);
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [docDetail, setDocDetail] = useState<any>(null);

  // Library filters & upload states
  const [libFilterTrack, setLibFilterTrack] = useState<string>('ALL');
  const [libFilterCountry, setLibFilterCountry] = useState<string>('ALL');
  const [libSearch, setLibSearch] = useState<string>('');
  const [showUploadPanel, setShowUploadPanel] = useState<boolean>(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadAuthors, setUploadAuthors] = useState('');
  const [uploadInstitution, setUploadInstitution] = useState('');
  const [uploadYear, setUploadYear] = useState(String(new Date().getFullYear()));
  const [uploadPubType, setUploadPubType] = useState('ECONOMIC_PAPER');
  const [uploadDoi, setUploadDoi] = useState('');
  const [uploadUrl, setUploadUrl] = useState('');
  const [uploadDomain, setUploadDomain] = useState('Macroeconomics & Cost Transmission');
  const [uploadCountry, setUploadCountry] = useState('IDN');
  const [uploadClassification, setUploadClassification] = useState('INTERNAL');
  const [uploadText, setUploadText] = useState('');
  const [uploadFileMeta, setUploadFileMeta] = useState<{ fileName: string; mimeType: string; base64Content: string } | null>(null);
  const [runAiExtract, setRunAiExtract] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Semantic Search
  const [semQuery, setSemQuery] = useState('pengaruh pelemahan mata uang terhadap inflasi dan biaya produksi perusahaan manufaktur');
  const [semCountry, setSemCountry] = useState('ALL');
  const [semVarQuery, setSemVarQuery] = useState('');
  const [semResults, setSemResults] = useState<any>(null);

  // Comparison
  const [compareIds, setCompareIds] = useState<string[]>(['DOC-BI-FX-2025', 'DOC-BIS-RATE-2024', 'DOC-LPEM-MFG-2025']);
  const [comparisonResult, setComparisonResult] = useState<any>(null);

  // Literature Review
  const [reviews, setReviews] = useState<any[]>([]);
  const [newRevTitle, setNewRevTitle] = useState('');
  const [newRevTopic, setNewRevTopic] = useState('');

  // Citations
  const [citationStyle, setCitationStyle] = useState<'APA7' | 'HARVARD' | 'CHICAGO' | 'MLA' | 'IEEE' | 'VANCOUVER'>('APA7');
  const [citationsData, setCitationsData] = useState<any>(null);

  // Notebook
  const [notebooks, setNotebooks] = useState<any[]>([]);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>('NB-DEMO-01');
  const [expEngine, setExpEngine] = useState<'CORRELATION_MATRIX' | 'OLS_REGRESSION' | 'HOLT_FORECAST' | 'TRANSMISSION_MAP'>('CORRELATION_MATRIX');
  const [expName, setExpName] = useState('Uji Korelasi USD/IDR & CPI Indonesia');
  const [newHypoText, setNewHypoText] = useState('');
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');

  // Knowledge Claims
  const [knowledgeClaims, setKnowledgeClaims] = useState<any[]>([]);

  // Publications
  const [publications, setPublications] = useState<any[]>([]);
  const [newPubTitle, setNewPubTitle] = useState('');
  const [newPubType, setNewPubType] = useState('POLICY_BRIEF');
  const [newPubStyle, setNewPubStyle] = useState('APA7');
  const [newPubBody, setNewPubBody] = useState('');

  // Copilot
  const [copilotQuestion, setCopilotQuestion] = useState('Bagaimana bukti empiris menghubungkan depresiasi USD/IDR, utang floating, dan biaya logistik terhadap marjin EBITDA manufaktur EIOS?');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotResult, setCopilotResult] = useState<any>(null);

  const notify = (type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner((cur) => (cur?.text === text ? null : cur)), 6500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, docsRes, instRes, colRes, revRes, citRes, nbRes, clmRes, pubRes] = await Promise.all([
        apiRequest<any>('/knowledge/overview', { role }),
        apiRequest<any>(`/knowledge/documents?track=${libFilterTrack}&country=${libFilterCountry}&q=${encodeURIComponent(libSearch)}`, { role }),
        apiRequest<any>('/knowledge/institutions', { role }),
        apiRequest<any>('/knowledge/collections', { role }),
        apiRequest<any>('/knowledge/literature-reviews', { role }),
        apiRequest<any>(`/knowledge/citations?style=${citationStyle}`, { role }),
        apiRequest<any>('/knowledge/notebooks', { role }),
        apiRequest<any>('/knowledge/knowledge-claims', { role }),
        apiRequest<any>('/knowledge/publications', { role }),
      ]);
      setOverview(ov);
      setDocuments(docsRes.documents || []);
      setInstitutions(instRes.institutions || []);
      setCollections(colRes.collections || []);
      setReviews(revRes.reviews || []);
      setCitationsData(citRes);
      setNotebooks(nbRes.notebooks || []);
      setKnowledgeClaims(clmRes.claims || []);
      setPublications(pubRes.publications || []);

      if (!selectedDocId && docsRes.documents?.length > 0) {
        setSelectedDocId(docsRes.documents[0].id);
      }
      if (!selectedNotebookId && nbRes.notebooks?.length > 0) {
        setSelectedNotebookId(nbRes.notebooks[0].id);
      }
    } catch (err: any) {
      notify('err', err?.message || 'Gagal memuat Economic Research & Knowledge Center.');
    } finally {
      setLoading(false);
    }
  }, [role, libFilterTrack, libFilterCountry, libSearch, citationStyle, selectedDocId, selectedNotebookId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadDocDetail = useCallback(async (docId: string) => {
    if (!docId) return;
    try {
      const detail = await apiRequest<any>(`/knowledge/documents/${docId}`, { role });
      setDocDetail(detail);
    } catch (err: any) {
      notify('err', err?.message || 'Tidak memiliki izin atau dokumen gagal dimuat.');
    }
  }, [role]);

  useEffect(() => {
    if (selectedDocId) loadDocDetail(selectedDocId);
  }, [selectedDocId, loadDocDetail]);

  const handleFileSelect = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      setUploadFileMeta({ fileName: file.name, mimeType: file.type || 'application/octet-stream', base64Content: base64 });
      if (!uploadTitle) setUploadTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
      notify('ok', `Berkas "${file.name}" (${(file.size / 1024).toFixed(1)} KB) siap diproses.`);
    };
    reader.readAsDataURL(file);
  };

  const handleDoiLookup = async () => {
    if (!uploadDoi.trim()) return;
    try {
      const meta = await apiRequest<any>('/knowledge/documents/lookup-doi', {
        method: 'POST',
        role,
        body: JSON.stringify({ doi: uploadDoi }),
      });
      setUploadTitle(meta.title || uploadTitle);
      setUploadAuthors((meta.authors || []).join(', '));
      setUploadInstitution(meta.institutionName || '');
      setUploadYear(String(meta.publicationYear || new Date().getFullYear()));
      setUploadUrl(meta.sourceUrl || '');
      if (meta.abstract && !uploadText) setUploadText(meta.abstract);
      notify('ok', `Metadata DOI ${meta.doi} terverifikasi dari Crossref.`);
    } catch (err: any) {
      notify('err', err?.message || 'DOI gagal diverifikasi.');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploading(true);
    try {
      const res = await apiRequest<any>('/knowledge/documents/upload', {
        method: 'POST',
        role,
        body: JSON.stringify({
          title: uploadTitle,
          authors: uploadAuthors.split(',').map((s) => s.trim()).filter(Boolean),
          institutionName: uploadInstitution || 'Uploaded Source',
          publicationYear: Number(uploadYear || new Date().getFullYear()),
          publicationType: uploadPubType,
          doi: uploadDoi || null,
          sourceUrl: uploadUrl || null,
          researchDomain: uploadDomain,
          countryIso3: uploadCountry,
          accessClassification: uploadClassification,
          textContent: uploadText,
          fileName: uploadFileMeta?.fileName,
          mimeType: uploadFileMeta?.mimeType,
          base64Content: uploadFileMeta?.base64Content,
          runAiExtraction: runAiExtract,
          entityId,
        }),
      });
      if (res.duplicateDetected) {
        notify('err', res.message);
      } else {
        notify('ok', `Dokumen ${res.docCode} berhasil diekstraksi (${res.counts.sections} bagian, ${res.counts.variables} variabel, ${res.counts.findings} temuan).`);
        setShowUploadPanel(false);
        setUploadTitle('');
        setUploadText('');
        setUploadFileMeta(null);
        setSelectedDocId(res.documentId);
        await loadAll();
      }
    } catch (err: any) {
      notify('err', err?.message || 'Gagal mengunggah dokumen.');
    } finally {
      setUploading(false);
    }
  };

  const handleImportUrl = async () => {
    if (!uploadUrl.trim()) return;
    setUploading(true);
    try {
      const res = await apiRequest<any>('/knowledge/documents/import-url', {
        method: 'POST',
        role,
        body: JSON.stringify({ url: uploadUrl, title: uploadTitle || undefined, runAiExtraction: runAiExtract }),
      });
      notify('ok', res.duplicateDetected ? res.message : `Dokumen dari URL terimpor sebagai ${res.docCode}.`);
      setSelectedDocId(res.documentId || selectedDocId);
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Impor URL gagal.');
    } finally {
      setUploading(false);
    }
  };

  const handleRunSemanticSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      const res = await apiRequest<any>('/knowledge/search', {
        method: 'POST',
        role,
        body: JSON.stringify({ query: semQuery, countryIso3: semCountry, variableQuery: semVarQuery, limit: 12 }),
      });
      setSemResults(res);
    } catch (err: any) {
      notify('err', err?.message || 'Pencarian semantik gagal.');
    }
  };

  const handleRunComparison = async () => {
    try {
      const res = await apiRequest<any>('/knowledge/compare', {
        method: 'POST',
        role,
        body: JSON.stringify({ documentIds: compareIds, title: `Perbandingan ${compareIds.length} Studi Terpilih` }),
      });
      setComparisonResult(res);
      notify('ok', `Matriks perbandingan ${res.matrix.length} studi selesai.`);
    } catch (err: any) {
      notify('err', err?.message || 'Gagal membandingkan studi.');
    }
  };

  const handleVerifyGap = async (gapId: string, decision: 'RESEARCHER_VERIFIED' | 'REJECTED') => {
    try {
      await apiRequest(`/knowledge/literature-reviews/gaps/${gapId}`, {
        method: 'PATCH',
        role,
        body: JSON.stringify({ decision }),
      });
      notify('ok', `Status kandidat gap diperbarui menjadi ${decision}.`);
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Gagal memverifikasi research gap.');
    }
  };

  const handleSyncOntology = async (docId: string) => {
    try {
      const res = await apiRequest<any>(`/knowledge/documents/${docId}/sync-ontology`, {
        method: 'POST',
        role,
        body: JSON.stringify({}),
      });
      notify('ok', `Pengetahuan dokumen tersinkron ke Ontology Graph (${res.ontologyNodeId}, ${res.linksCreated} relasi baru).`);
    } catch (err: any) {
      notify('err', err?.message || 'Gagal sinkronisasi ke Ontology Graph.');
    }
  };

  const handleRunExperiment = async () => {
    try {
      const res = await apiRequest<any>(`/knowledge/notebooks/${selectedNotebookId}/experiments`, {
        method: 'POST',
        role,
        body: JSON.stringify({ experimentName: expName, engineUsed: expEngine }),
      });
      notify('ok', `Eksperimen ${res.engineUsed} selesai (Hash: ${res.reproducibilityHash}).`);
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Eksperimen gagal.');
    }
  };

  const handleExportPublication = async (pubId: string, format: 'markdown' | 'html' | 'pdf' | 'docx') => {
    try {
      const res = await apiRequest<any>(`/knowledge/publications/${pubId}/export`, {
        method: 'POST',
        role,
        body: JSON.stringify({ format }),
      });
      triggerDownload(res.filename, res.content, res.mimeType);
      notify('ok', `Berkas ${res.filename} diunduh.`);
    } catch (err: any) {
      notify('err', err?.message || 'Ekspor gagal.');
    }
  };

  const handleAskCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    setCopilotLoading(true);
    try {
      const res = await apiRequest<any>('/knowledge/copilot/ask', {
        method: 'POST',
        role,
        body: JSON.stringify({ question: copilotQuestion }),
      });
      setCopilotResult(res);
    } catch (err: any) {
      notify('err', err?.message || 'AI Knowledge Copilot gagal merespons.');
    } finally {
      setCopilotLoading(false);
    }
  };

  const activeNotebook = useMemo(
    () => notebooks.find((n) => n.id === selectedNotebookId) || notebooks[0],
    [notebooks, selectedNotebookId]
  );

  const methodologyChartData = useMemo(
    () => (overview?.distributions?.methodologyDistribution || []).slice(0, 6).map((m: any) => ({ label: m.label.slice(0, 22), count: m.count })),
    [overview]
  );
  const timelineChartData = useMemo(
    () => (overview?.distributions?.timelineDistribution || []).map((t: any) => ({ label: t.year, count: t.count })),
    [overview]
  );

  return (
    <div className="space-y-4">
      {/* Compact Header & Cross-Module Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            EIOS Knowledge Intelligence · Peran aktif: {role}
          </div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Economic Research &amp; Knowledge Intelligence Center
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigate && (
            <>
              <button
                onClick={() => onNavigate('econ-ontology-graph')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Network className="w-3.5 h-3.5" />
                <span>Ontology Graph</span>
              </button>
              <button
                onClick={() => onNavigate('ai-analyst')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Research Pipeline</span>
              </button>
            </>
          )}
          <button
            onClick={() => { setActiveTab('library'); setShowUploadPanel(true); }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap shrink-0"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Upload Research</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div className={`px-3.5 py-2 rounded-md border text-xs flex items-center justify-between gap-2 ${
          banner.type === 'ok'
            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
            : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
        }`}>
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)} className="text-xs underline whitespace-nowrap shrink-0">Tutup</button>
        </div>
      )}

      {/* 13-Module Compact Workspace Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loading && !overview ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0D1322]">
          Memuat repositori riset dan indeks pengetahuan EIOS...
        </div>
      ) : (
        <>
          {/* 01. RESEARCH OVERVIEW */}
          {activeTab === 'overview' && overview && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                {[
                  { label: 'Total Dokumen', val: overview.kpis.totalDocuments, sub: `${overview.kpis.collectionsCount} koleksi` },
                  { label: 'Riset Akademik', val: overview.kpis.academicPapers, sub: 'Jurnal & Working Paper' },
                  { label: 'Laporan Institusi', val: overview.kpis.institutionalReports, sub: `${institutions.length} lembaga` },
                  { label: 'Pending Verifikasi', val: overview.kpis.pendingVerification, sub: 'Menunggu audit' },
                  { label: 'Kandidat Gap', val: overview.kpis.candidateGaps, sub: `${overview.kpis.verifiedGaps} terverifikasi` },
                  { label: 'Sitasi & Tautan', val: overview.kpis.totalCitations, sub: `${overview.kpis.citationEdges} relasi graf` },
                ].map((k) => (
                  <div key={k.label} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{k.label}</div>
                    <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-0.5">{k.val}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{k.sub}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                    Distribusi Metodologi Penelitian
                  </div>
                  <EnterpriseBarChart
                    data={methodologyChartData}
                    series={[{ key: 'count', label: 'Jumlah Studi' }]}
                    layout="vertical"
                    height={210}
                    showLegend={false}
                  />
                </div>
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                    Linimasa Publikasi Riset
                  </div>
                  <TrendLineChart
                    data={timelineChartData}
                    series={[{ key: 'count', label: 'Dokumen / Tahun' }]}
                    variant="area"
                    height={210}
                    showLegend={false}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Dokumen Riset Terbaru</div>
                    <button onClick={() => setActiveTab('library')} className="text-xs text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap">
                      Lihat Semua
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.recentDocuments.map((d: any) => (
                      <div key={d.id} className="py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <button
                            onClick={() => { setSelectedDocId(d.id); setActiveTab('doc-intel'); }}
                            className="text-xs font-medium text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 text-left truncate block w-full"
                          >
                            {d.title}
                          </button>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {d.docCode} · {d.institutionName} · {d.publicationYear} · {d.accessClassification}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {d.verificationStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Penemuan Research Gap &amp; Audit Akses</div>
                    <button onClick={() => setActiveTab('literature-review')} className="text-xs text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap">
                      Kelola Gap
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(overview.recentGaps || []).map((g: any) => (
                      <div key={g.id} className="py-2">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{g.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {g.gap_code} · {g.gap_category} · {g.verification_status}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 02. RESEARCH LIBRARY */}
          {activeTab === 'library' && (
            <div className="space-y-4">
              {showUploadPanel && (
                <form
                  onSubmit={handleUploadSubmit}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleFileSelect(file);
                  }}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Unggah Dokumen, Resolusi DOI Crossref, atau Impor URL Resmi
                    </div>
                    <button type="button" onClick={() => setShowUploadPanel(false)} className="text-xs text-slate-500 hover:underline">
                      Tutup
                    </button>
                  </div>

                  <div className={`p-4 rounded-md border border-dashed text-center transition-colors ${
                    dragOver ? 'border-sky-500 bg-sky-500/10' : 'border-slate-300 dark:border-slate-700'
                  }`}>
                    <input
                      type="file"
                      id="kb-file-upload"
                      accept=".pdf,.docx,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg"
                      onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                      className="hidden"
                    />
                    <label htmlFor="kb-file-upload" className="cursor-pointer text-xs text-slate-600 dark:text-slate-300 block">
                      {uploadFileMeta
                        ? `File terpilih: ${uploadFileMeta.fileName} (${uploadFileMeta.mimeType})`
                        : 'Seret file PDF, DOCX, XLSX, CSV, TXT, atau Gambar scan ke sini, atau klik untuk memilih file'}
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="flex gap-1.5">
                      <input
                        value={uploadDoi}
                        onChange={(e) => setUploadDoi(e.target.value)}
                        placeholder="DOI (mis. 10.2139/ssrn.4810294)"
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                      <button type="button" onClick={handleDoiLookup} className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
                        Lookup DOI
                      </button>
                    </div>
                    <div className="flex gap-1.5 md:col-span-2">
                      <input
                        value={uploadUrl}
                        onChange={(e) => setUploadUrl(e.target.value)}
                        placeholder="URL sumber resmi HTTPS (worldbank.org, imf.org, bi.go.id, oecd.org...)"
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                      <button type="button" onClick={handleImportUrl} disabled={uploading} className="px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
                        Impor URL
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <input
                      required
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      placeholder="Judul Dokumen Penelitian *"
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <input
                      value={uploadAuthors}
                      onChange={(e) => setUploadAuthors(e.target.value)}
                      placeholder="Penulis (pisahkan dengan koma)"
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <input
                      value={uploadInstitution}
                      onChange={(e) => setUploadInstitution(e.target.value)}
                      placeholder="Institusi / Jurnal"
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <input
                      type="number"
                      value={uploadYear}
                      onChange={(e) => setUploadYear(e.target.value)}
                      placeholder="Tahun"
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <select
                      value={uploadPubType}
                      onChange={(e) => setUploadPubType(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      <option value="ECONOMIC_PAPER">Economic Paper</option>
                      <option value="ECONOMIC_REPORT">Economic Report</option>
                      <option value="WORKING_PAPER">Working Paper</option>
                      <option value="POLICY_PAPER">Policy Paper</option>
                      <option value="ACADEMIC_JOURNAL">Academic Journal</option>
                      <option value="THESIS">Thesis / Dissertation</option>
                      <option value="INTERNAL_RESEARCH">Internal Research</option>
                    </select>
                    <select
                      value={uploadCountry}
                      onChange={(e) => setUploadCountry(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      <option value="IDN">IDN (Indonesia)</option>
                      <option value="ASEAN">ASEAN</option>
                      <option value="GLOBAL">GLOBAL</option>
                    </select>
                    <select
                      value={uploadClassification}
                      onChange={(e) => setUploadClassification(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      <option value="PUBLIC">PUBLIC</option>
                      <option value="INTERNAL">INTERNAL</option>
                      <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                      <option value="RESTRICTED">RESTRICTED</option>
                    </select>
                  </div>

                  <input
                    value={uploadDomain}
                    onChange={(e) => setUploadDomain(e.target.value)}
                    placeholder="Domain Riset (mis. Monetary Economics, Manufacturing Supply Chain)"
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />

                  <textarea
                    rows={3}
                    value={uploadText}
                    onChange={(e) => setUploadText(e.target.value)}
                    placeholder="Atau tempel teks lengkap / abstrak dokumen di sini apabila tidak mengunggah file..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <input type="checkbox" checked={runAiExtract} onChange={(e) => setRunAiExtract(e.target.checked)} />
                      <span>Aktifkan ekstraksi struktur AI lanjutan (memerlukan GEMINI_API_KEY di server)</span>
                    </label>
                    <button
                      type="submit"
                      disabled={uploading}
                      className="px-4 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      {uploading ? 'Memproses...' : 'Proses & Simpan ke Library'}
                    </button>
                  </div>
                </form>
              )}

              {/* Library Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <input
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    placeholder="Filter judul, metodologi, topik..."
                    className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 min-w-[200px]"
                  />
                  <select
                    value={libFilterTrack}
                    onChange={(e) => setLibFilterTrack(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="ALL">Semua Track</option>
                    <option value="ACADEMIC">Academic</option>
                    <option value="INSTITUTIONAL">Institutional</option>
                    <option value="INTERNAL">Internal</option>
                  </select>
                  <select
                    value={libFilterCountry}
                    onChange={(e) => setLibFilterCountry(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="ALL">Semua Negara/Kawasan</option>
                    <option value="IDN">IDN</option>
                    <option value="ASEAN">ASEAN</option>
                    <option value="GLOBAL">GLOBAL</option>
                  </select>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {documents.length} dokumen · {collections.length} koleksi
                </div>
              </div>

              {/* Documents Table */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 px-3 font-medium">Kode</th>
                      <th className="py-2 px-3 font-medium">Judul &amp; Institusi</th>
                      <th className="py-2 px-3 font-medium">Metodologi</th>
                      <th className="py-2 px-3 font-medium">Akses</th>
                      <th className="py-2 px-3 font-medium text-right">Var / Temuan</th>
                      <th className="py-2 px-3 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {documents.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">{d.doc_code}</td>
                        <td className="py-2 px-3 max-w-md">
                          <button
                            onClick={() => { setSelectedDocId(d.id); setActiveTab('doc-intel'); }}
                            className="font-medium text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 text-left"
                          >
                            {d.title}
                          </button>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {d.institution_name} · {d.publication_year} · {d.country_iso3} {d.doi ? `· DOI ${d.doi}` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-600 dark:text-slate-300 max-w-xs truncate">{d.methodology}</td>
                        <td className="py-2 px-3 text-[11px] font-mono whitespace-nowrap">{d.access_classification} · {d.verification_status}</td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">{d.variable_count} / {d.finding_count}</td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleSyncOntology(d.id)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px]"
                              title="Sinkronkan ke Ontology Graph"
                            >
                              Sync Graph
                            </button>
                            <button
                              onClick={async () => {
                                await apiRequest(`/knowledge/documents/${d.id}`, { method: 'DELETE', role });
                                notify('ok', `Dokumen ${d.doc_code} dipindahkan ke arsip.`);
                                loadAll();
                              }}
                              className="p-1 text-slate-400 hover:text-rose-500"
                              aria-label="Hapus dokumen"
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
            </div>
          )}

          {/* 03. ACADEMIC RESEARCH EXPLORER */}
          {activeTab === 'academic' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Studi Akademik &amp; Empiris</div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {documents.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setSelectedDocId(d.id)}
                      className={`w-full text-left py-2 px-2 rounded transition-colors ${
                        selectedDocId === d.id ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="text-xs font-medium truncate">{d.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {d.research_track} · {d.publication_year} · {d.methodology.slice(0, 32)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="lg:col-span-2 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-3">
                {docDetail ? (
                  <>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {docDetail.document.doc_code} · {docDetail.document.institution_name} · {docDetail.document.publication_year}
                      </div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50 mt-0.5">{docDetail.document.title}</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {[
                        ['Research Background', docDetail.document.academicStructure?.researchBackground],
                        ['Research Problem', docDetail.document.academicStructure?.researchProblem],
                        ['Research Questions', (docDetail.document.academicStructure?.researchQuestions || []).join(' | ')],
                        ['Theoretical Foundation', docDetail.document.academicStructure?.theoreticalFoundation],
                        ['Research Hypothesis', docDetail.document.academicStructure?.hypothesis],
                        ['Methodology & Estimation', docDetail.document.academicStructure?.methodologySummary],
                        ['Population, Sample & Data', docDetail.document.academicStructure?.sampleAndData],
                        ['Analytical Methods', docDetail.document.academicStructure?.analyticalMethods],
                        ['Research Limitations', docDetail.document.academicStructure?.limitations],
                        ['Future Research Directions', docDetail.document.academicStructure?.futureDirections],
                      ].map(([k, v]) => (
                        <div key={String(k)} className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{k}</div>
                          <div className="text-xs text-slate-800 dark:text-slate-200 mt-1">{v || 'Tidak dirinci pada dokumen sumber.'}</div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-500">Pilih studi untuk melihat struktur penelitian 18 elemen.</div>
                )}
              </div>
            </div>
          )}

          {/* 04. INSTITUTIONAL RESEARCH DIRECTORY */}
          {activeTab === 'institutional' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {institutions.map((inst) => (
                <div key={inst.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-50">{inst.name}</span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">{(inst.reliability_score * 100).toFixed(0)}% rel</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {inst.institution_type} · {inst.country_iso3} · {inst.api_access_status} · {inst.doc_count} dokumen
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">{inst.api_notes}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                    <span className="text-slate-500 truncate">{inst.licensing_notes}</span>
                    {inst.official_url.startsWith('https://') && (
                      <a
                        href={inst.official_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        <span>Portal</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 05. DOCUMENT INTELLIGENCE */}
          {activeTab === 'doc-intel' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                <select
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="flex-1 max-w-xl px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                >
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>{d.doc_code} — {d.title}</option>
                  ))}
                </select>
                {docDetail && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleSyncOntology(docDetail.document.id)}
                      className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Kirim ke Ontology Graph
                    </button>
                    {onNavigate && (
                      <button
                        onClick={() => onNavigate('econ-sensitivity-matrix')}
                        className="px-3 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap"
                      >
                        Uji Variabel di Sensitivity Matrix
                      </button>
                    )}
                  </div>
                )}
              </div>

              {docDetail && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Automatic Structured Abstract &amp; Pipeline Audit
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Parser: {docDetail.extractions?.[0]?.parser_engine || 'Structured'} · Versi v{docDetail.document.doc_version} · {docDetail.document.page_count} hal
                    </div>
                    <div className="space-y-1.5 text-xs">
                      {Object.entries(docDetail.document.structuredSummary || {}).map(([k, v]) => (
                        <div key={k} className="border-t border-slate-100 dark:border-slate-800 pt-1.5">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">{k}: </span>
                          <span className="text-slate-600 dark:text-slate-400">{Array.isArray(v) ? v.join('; ') : String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                        Variabel Terekstrak ({docDetail.variables.length})
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {docDetail.variables.map((v: any) => (
                          <div key={v.id} className="py-1.5 flex items-center justify-between gap-2">
                            <div>
                              <div className="font-medium text-slate-900 dark:text-slate-100">{v.variable_name}</div>
                              <div className="text-[11px] text-slate-500">{v.variable_role} · {v.unit} · {v.data_source} (Hal. {v.source_page})</div>
                            </div>
                            {v.linked_eios_indicator && (
                              <span className="font-mono text-[11px] text-sky-600 dark:text-sky-400 shrink-0">{v.linked_eios_indicator}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                        Temuan Empiris &amp; Tabel Terekstrak ({docDetail.findings.length} temuan · {docDetail.tables.length} tabel)
                      </div>
                      <div className="space-y-2 text-xs">
                        {docDetail.findings.map((f: any) => (
                          <div key={f.id} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{f.finding_statement}</div>
                            <div className="text-[11px] text-slate-500 mt-1">
                              {f.finding_code} · Arah: {f.effect_direction} · Signifikansi: {f.statistical_significance || 'Tidak dicantumkan di sumber'} · Hal. {f.source_page}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 06. SEMANTIC SEARCH */}
          {activeTab === 'semantic-search' && (
            <div className="space-y-4">
              <form onSubmit={handleRunSemanticSearch} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Pencarian Semantik Hibrida (Vektor + Leksikal + Konsep + Variabel + Sitasi)
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={semQuery}
                    onChange={(e) => setSemQuery(e.target.value)}
                    placeholder="Contoh: Penelitian yang menjelaskan pengaruh pelemahan mata uang terhadap inflasi dan biaya produksi manufaktur"
                    className="flex-1 px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                  <select
                    value={semCountry}
                    onChange={(e) => setSemCountry(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="ALL">Semua Negara</option>
                    <option value="IDN">IDN</option>
                    <option value="ASEAN">ASEAN</option>
                  </select>
                  <input
                    value={semVarQuery}
                    onChange={(e) => setSemVarQuery(e.target.value)}
                    placeholder="Filter variabel (opsional)"
                    className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                  <button type="submit" className="px-4 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap shrink-0">
                    Cari Semantik
                  </button>
                </div>
              </form>

              {semResults && (
                <div className="space-y-2.5">
                  <div className="text-xs text-slate-500 tabular-nums">{semResults.totalMatches} dokumen relevan ditemukan</div>
                  {semResults.results.map((r: any) => (
                    <div key={r.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          onClick={() => { setSelectedDocId(r.id); setActiveTab('doc-intel'); }}
                          className="text-sm font-semibold text-slate-900 dark:text-slate-50 hover:text-sky-600 dark:hover:text-sky-400 text-left"
                        >
                          {r.title}
                        </button>
                        <span className="font-mono text-xs font-bold tabular-nums text-sky-700 dark:text-sky-300 shrink-0">
                          {(r.scores.hybridScore * 100).toFixed(1)}% match
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {r.docCode} · {r.institutionName} · {r.publicationYear} · {r.methodology} · Semantic {(r.scores.semanticScore * 100).toFixed(0)}% / Lexical {(r.scores.lexicalScore * 100).toFixed(0)}%
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300">{r.abstract}</p>
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        Alasan relevansi: {r.relevanceReasons.join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 07. RESEARCH COMPARISON */}
          {activeTab === 'comparison' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Pilih 2–10 Studi untuk Matriks Perbandingan &amp; Audit Konsistensi Kontekstual
                  </div>
                  <button onClick={handleRunComparison} className="px-3.5 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap shrink-0">
                    Bandingkan ({compareIds.length})
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {documents.map((d) => {
                    const checked = compareIds.includes(d.id);
                    return (
                      <label key={d.id} className={`flex items-start gap-2 p-2 rounded border text-xs cursor-pointer ${
                        checked ? 'border-sky-600 bg-sky-500/5' : 'border-slate-200 dark:border-slate-800'
                      }`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCompareIds((prev) =>
                              prev.includes(d.id) ? prev.filter((x) => x !== d.id) : prev.length < 10 ? [...prev, d.id] : prev
                            )
                          }
                        />
                        <span className="truncate">{d.doc_code}: {d.title}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {comparisonResult && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Audit Konsistensi &amp; Deteksi Konteks Perbedaan</div>
                    {comparisonResult.consistencyAudit.consistentFindings.map((c: string, i: number) => (
                      <div key={i} className="text-emerald-700 dark:text-emerald-300">Konsisten: {c}</div>
                    ))}
                    {comparisonResult.consistencyAudit.apparentDivergences.map((d: any, i: number) => (
                      <div key={i} className="p-2 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30">
                        <div className="font-medium">{d.summary}</div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{d.contextualExplanation}</div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <tr>
                          <th className="py-2 px-3 font-medium">Studi</th>
                          <th className="py-2 px-3 font-medium">Periode &amp; Negara</th>
                          <th className="py-2 px-3 font-medium">Metodologi</th>
                          <th className="py-2 px-3 font-medium">Variabel</th>
                          <th className="py-2 px-3 font-medium">Temuan &amp; Keterbatasan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {comparisonResult.matrix.map((m: any) => (
                          <tr key={m.documentId}>
                            <td className="py-2 px-3 align-top max-w-xs">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">{m.docCode} ({m.year})</div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-300">{m.title}</div>
                            </td>
                            <td className="py-2 px-3 align-top text-[11px]">{m.researchPeriod} · {m.country}<br />{m.sample}</td>
                            <td className="py-2 px-3 align-top text-[11px] max-w-xs">{m.methodology}</td>
                            <td className="py-2 px-3 align-top text-[11px] max-w-xs">{m.variables.join('; ')}</td>
                            <td className="py-2 px-3 align-top text-[11px] max-w-sm">
                              {m.findings.map((f: any) => <div key={f.code} className="mb-1">{f.statement} ({f.direction})</div>)}
                              <div className="text-slate-500">Limitasi: {m.limitations}</div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 08. SYSTEMATIC LITERATURE REVIEW & RESEARCH GAP DETECTION */}
          {activeTab === 'literature-review' && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest('/knowledge/literature-reviews', {
                    method: 'POST',
                    role,
                    body: JSON.stringify({ title: newRevTitle, researchTopic: newRevTopic }),
                  });
                  setNewRevTitle('');
                  setNewRevTopic('');
                  notify('ok', 'Proyek Systematic Literature Review dibuat.');
                  loadAll();
                }}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] flex flex-wrap gap-2"
              >
                <input
                  required
                  value={newRevTitle}
                  onChange={(e) => setNewRevTitle(e.target.value)}
                  placeholder="Judul Systematic Literature Review baru..."
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
                <input
                  required
                  value={newRevTopic}
                  onChange={(e) => setNewRevTopic(e.target.value)}
                  placeholder="Topik & Strategi Pencarian..."
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
                <button type="submit" className="px-3.5 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap">
                  <Plus className="w-3.5 h-3.5 inline mr-1" />Buat SLR
                </button>
              </form>

              {reviews.map((rev) => (
                <div key={rev.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-500">{rev.review_code} · Tahap {rev.workflow_step}/14 · {rev.status}</div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">{rev.title}</h3>
                    </div>
                    <div className="text-[11px] text-slate-500">Kerangka Teori: {rev.theoretical_framework}</div>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300">{rev.synthesis_text || rev.research_topic}</p>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                      <div className="font-semibold mb-1.5">Screening Dokumen ({rev.items.length})</div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {rev.items.map((it: any) => (
                          <div key={it.id} className="py-1.5 flex items-center justify-between gap-2">
                            <span className="truncate">{it.doc_code}: {it.title}</span>
                            <span className="font-mono text-[11px] shrink-0">{it.screening_status}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                      <div className="font-semibold mb-1.5">Kandidat Research Gap (Verifikasi Peneliti Diperlukan)</div>
                      <div className="space-y-2">
                        {rev.gaps.map((g: any) => (
                          <div key={g.id} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{g.gap_code}: {g.title}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{g.description}</div>
                            <div className="flex items-center justify-between mt-1.5 text-[11px]">
                              <span className="font-mono">{g.verification_status}</span>
                              <div className="flex gap-1.5">
                                <button onClick={() => handleVerifyGap(g.id, 'RESEARCHER_VERIFIED')} className="px-2 py-0.5 rounded border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10">
                                  Verifikasi
                                </button>
                                <button onClick={() => handleVerifyGap(g.id, 'REJECTED')} className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                                  Tolak
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 09. CITATION MANAGER */}
          {activeTab === 'citations' && citationsData && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold">Format Sitasi:</span>
                  {(['APA7', 'HARVARD', 'CHICAGO', 'MLA', 'IEEE', 'VANCOUVER'] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setCitationStyle(st)}
                      className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                        citationStyle === st ? 'bg-sky-700 text-white' : 'border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => triggerDownload(`eios-bibliography-${citationStyle}.bib`, citationsData.bibtex, 'application/x-bibtex')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Ekspor BibTeX</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2">
                  <div className="text-xs font-semibold">
                    Pustaka Referensi Tervalidasi ({citationsData.summary.verifiedWithDoi} DOI terverifikasi · {citationsData.summary.missingDoi} internal/tanpa DOI)
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {citationsData.citations.map((c: any) => (
                      <div key={c.id} className="py-2 space-y-0.5">
                        <div className="text-slate-900 dark:text-slate-100">{c.formattedReference}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          In-text: {c.inTextCitation} · Status: {c.validation_status} · Key: {c.citation_key}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2">
                  <div className="text-xs font-semibold">Citation Network ({citationsData.citationNetwork.length} relasi)</div>
                  <div className="space-y-2 text-xs">
                    {citationsData.citationNetwork.map((e: any) => (
                      <div key={e.id} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                        <div className="font-mono text-[11px] text-sky-700 dark:text-sky-300">
                          {e.citing_code} → [{e.relationship_type}] → {e.cited_code}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{e.context_note}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 10. RESEARCH NOTEBOOK & REPRODUCIBLE EXPERIMENTS */}
          {activeTab === 'notebook' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2">
                <div className="text-xs font-semibold">Workspace Notebook Riset</div>
                {notebooks.map((nb) => (
                  <button
                    key={nb.id}
                    onClick={() => setSelectedNotebookId(nb.id)}
                    className={`w-full text-left p-2.5 rounded border text-xs ${
                      selectedNotebookId === nb.id ? 'border-sky-600 bg-sky-500/5' : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="font-semibold">{nb.notebook_code}: {nb.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">v{nb.version_no} · {nb.hypotheses.length} hipotesis · {nb.experiments.length} eksperimen</div>
                  </button>
                ))}
              </div>

              {activeNotebook && (
                <div className="lg:col-span-2 space-y-4">
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-3">
                    <div className="text-xs font-semibold">Jalankan Eksperimen Reprodusibel (Terhubung ke EIOS Econometric &amp; Transmission Engine)</div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={expName}
                        onChange={(e) => setExpName(e.target.value)}
                        className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                      <select
                        value={expEngine}
                        onChange={(e) => setExpEngine(e.target.value as any)}
                        className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      >
                        <option value="CORRELATION_MATRIX">Pearson Correlation Matrix</option>
                        <option value="OLS_REGRESSION">OLS Regression (CPI vs FX)</option>
                        <option value="HOLT_FORECAST">Holt Trend Forecast (GDP)</option>
                        <option value="TRANSMISSION_MAP">Macro Transmission Map Run</option>
                      </select>
                      <button onClick={handleRunExperiment} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap">
                        <FlaskConical className="w-3.5 h-3.5" />
                        <span>Jalankan</span>
                      </button>
                    </div>
                    <div className="space-y-2 text-xs">
                      {activeNotebook.experiments.map((ex: any) => (
                        <div key={ex.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                          <div className="flex justify-between font-medium">
                            <span>{ex.experiment_name} ({ex.engine_used})</span>
                            <span className="font-mono text-[11px] text-slate-500">Hash: {ex.reproducibility_hash}</span>
                          </div>
                          <pre className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-1 overflow-x-auto">{JSON.stringify(ex.results).slice(0, 340)}</pre>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2">
                      <div className="text-xs font-semibold">Hipotesis Penelitian ({activeNotebook.hypotheses.length})</div>
                      {activeNotebook.hypotheses.map((h: any) => (
                        <div key={h.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 text-xs">
                          <div className="font-medium">{h.hypothesis_code}: {h.statement}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">Status: {h.test_status} · {h.evidence_note}</div>
                        </div>
                      ))}
                      <div className="flex gap-1.5">
                        <input value={newHypoText} onChange={(e) => setNewHypoText(e.target.value)} placeholder="Tambah hipotesis..." className="flex-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                        <button
                          onClick={async () => {
                            if (!newHypoText.trim()) return;
                            await apiRequest(`/knowledge/notebooks/${activeNotebook.id}/hypotheses`, { method: 'POST', role, body: JSON.stringify({ statement: newHypoText }) });
                            setNewHypoText('');
                            loadAll();
                          }}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2">
                      <div className="text-xs font-semibold">Catatan Riset ({activeNotebook.notes.length})</div>
                      {activeNotebook.notes.map((n: any) => (
                        <div key={n.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 text-xs">
                          <div className="font-medium">{n.title}</div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{n.content}</div>
                        </div>
                      ))}
                      <input value={newNoteTitle} onChange={(e) => setNewNoteTitle(e.target.value)} placeholder="Judul catatan..." className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                      <div className="flex gap-1.5">
                        <input value={newNoteContent} onChange={(e) => setNewNoteContent(e.target.value)} placeholder="Isi catatan analitis..." className="flex-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                        <button
                          onClick={async () => {
                            if (!newNoteTitle.trim() || !newNoteContent.trim()) return;
                            await apiRequest(`/knowledge/notebooks/${activeNotebook.id}/notes`, { method: 'POST', role, body: JSON.stringify({ title: newNoteTitle, content: newNoteContent }) });
                            setNewNoteTitle('');
                            setNewNoteContent('');
                            loadAll();
                          }}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 11. KNOWLEDGE GRAPH & EVIDENCE-TO-CLAIM MAPPING */}
          {activeTab === 'knowledge-graph' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Pemetaan Evidence-to-Claim &amp; Sinkronisasi Economic Ontology Graph
                  </div>
                  <div className="text-[11px] text-slate-500">Setiap klaim tertaut ke dokumen sumber, halaman, konteks, dan simpul graf pengetahuan EIOS.</div>
                </div>
                <div className="flex gap-2">
                  {selectedDocId && (
                    <button onClick={() => handleSyncOntology(selectedDocId)} className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap">
                      Sinkron Dokumen Terpilih
                    </button>
                  )}
                  {onNavigate && (
                    <button onClick={() => onNavigate('econ-ontology-graph')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap">
                      <span>Buka Graph Explorer</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 px-3 font-medium">Klaim Penelitian</th>
                      <th className="py-2 px-3 font-medium">Tipe Bukti</th>
                      <th className="py-2 px-3 font-medium">Dokumen &amp; Lokasi</th>
                      <th className="py-2 px-3 font-medium">Simpul Ontologi</th>
                      <th className="py-2 px-3 font-medium text-right">Keyakinan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {knowledgeClaims.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2 px-3 max-w-md">{c.claim_text}</td>
                        <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">{c.evidence_type} · {c.verification_status}</td>
                        <td className="py-2 px-3 text-[11px]">{c.doc_code || 'Internal'} · {c.page_or_section}</td>
                        <td className="py-2 px-3 font-mono text-[11px] text-sky-600 dark:text-sky-400">{c.linked_ontology_entity_id || 'Belum disinkron'}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{(Number(c.confidence_assessment || 0) * 100).toFixed(0)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 12. RESEARCH PUBLICATION BUILDER */}
          {activeTab === 'publication' && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest('/knowledge/publications', {
                    method: 'POST',
                    role,
                    body: JSON.stringify({
                      title: newPubTitle,
                      publicationType: newPubType,
                      citationStyle: newPubStyle,
                      summaryContent: newPubBody,
                      referencedDocumentIds: documents.slice(0, 3).map((d) => d.id),
                    }),
                  });
                  setNewPubTitle('');
                  setNewPubBody('');
                  notify('ok', 'Draf publikasi riset baru dibuat.');
                  loadAll();
                }}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2.5"
              >
                <div className="text-xs font-semibold">Susun Publikasi Riset Baru</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input required value={newPubTitle} onChange={(e) => setNewPubTitle(e.target.value)} placeholder="Judul Laporan / Paper / Policy Brief..." className="sm:col-span-1 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                  <select value={newPubType} onChange={(e) => setNewPubType(e.target.value)} className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                    <option value="ECONOMIC_RESEARCH_REPORT">Economic Research Report</option>
                    <option value="ACADEMIC_PAPER">Academic Research Paper</option>
                    <option value="WORKING_PAPER">Working Paper</option>
                    <option value="POLICY_BRIEF">Policy Brief</option>
                    <option value="LITERATURE_REVIEW">Literature Review</option>
                    <option value="EXECUTIVE_BRIEFING">Executive Research Briefing</option>
                  </select>
                  <select value={newPubStyle} onChange={(e) => setNewPubStyle(e.target.value)} className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                    <option value="APA7">APA 7th</option>
                    <option value="HARVARD">Harvard</option>
                    <option value="CHICAGO">Chicago</option>
                    <option value="IEEE">IEEE</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input required value={newPubBody} onChange={(e) => setNewPubBody(e.target.value)} placeholder="Ringkasan eksekutif & argumen utama..." className="flex-1 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                  <button type="submit" className="px-4 py-1.5 rounded bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap">
                    Buat Draf Publikasi
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                {publications.map((p) => (
                  <div key={p.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-slate-500">{p.pub_code} · {p.publication_type} · Style {p.citation_style} · v{p.version_no}.0 · {p.status}</div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">{p.title}</h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {p.status !== 'PUBLISHED' && (
                          <button
                            onClick={async () => {
                              await apiRequest(`/knowledge/publications/${p.id}/approve`, { method: 'POST', role, body: JSON.stringify({ decision: 'APPROVED' }) });
                              notify('ok', `Publikasi ${p.pub_code} disetujui & diterbitkan.`);
                              loadAll();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500 text-emerald-700 dark:text-emerald-300 text-xs hover:bg-emerald-500/10 whitespace-nowrap"
                          >
                            <Check className="w-3 h-3" />Approve
                          </button>
                        )}
                        {(['markdown', 'html', 'pdf', 'docx'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            onClick={() => handleExportPublication(p.id, fmt)}
                            className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs uppercase hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            {fmt === 'pdf' ? 'PDF HTML' : fmt}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                      {p.sections.slice(0, 2).map((s: any, i: number) => (
                        <div key={i}><strong>{s.heading}:</strong> {s.content}</div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 13. AI RESEARCH COPILOT (GROUNDED IN KNOWLEDGE CENTER) */}
          {activeTab === 'copilot' && (
            <div className="space-y-4">
              <form onSubmit={handleAskCopilot} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    AI Knowledge Research Copilot (Terikat Langsung pada Dokumen Library &amp; Bukti)
                  </div>
                  {onNavigate && (
                    <button type="button" onClick={() => onNavigate('ai-analyst')} className="text-xs text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap">
                      Buka Full 11-Agent Copilot Terminal
                    </button>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={copilotQuestion}
                  onChange={(e) => setCopilotQuestion(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
                <div className="flex justify-end">
                  <button type="submit" disabled={copilotLoading} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap">
                    {copilotLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>{copilotLoading ? 'Menganalisis Dokumen...' : 'Jalankan Riset Berbasis Bukti'}</span>
                  </button>
                </div>
              </form>

              {copilotResult && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="lg:col-span-2 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">Sintesis Eksekutif</div>
                      <p className="text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">{copilotResult.answer.executiveSynthesis}</p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">Metodologi &amp; Variabel Teridentifikasi</div>
                      <p className="text-slate-700 dark:text-slate-300 mt-1">{copilotResult.answer.methodologyAndVariablesUsed}</p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">Audit Klaim &amp; Sitasi Sumber</div>
                      <div className="space-y-1.5 mt-1">
                        {(copilotResult.answer.claimsWithCitations || []).map((c: any, idx: number) => (
                          <div key={idx} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                            <div>{c.claim}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                              {c.docCode} · {c.pageOrSection} · {c.evidenceStatus}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="font-semibold text-amber-700 dark:text-amber-300">Keterbatasan &amp; Celah Bukti</div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">{copilotResult.answer.evidenceLimitationsAndGaps}</p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] space-y-2 text-xs">
                    <div className="font-semibold">Dokumen Sumber Terambil ({copilotResult.retrievedDocuments.length})</div>
                    {copilotResult.retrievedDocuments.map((d: any) => (
                      <div key={d.id} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                        <div className="font-medium">{d.docCode}: {d.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{d.institutionName} · {d.year} · Skor {(d.score * 100).toFixed(0)}%</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
