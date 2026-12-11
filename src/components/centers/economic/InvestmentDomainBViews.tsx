import React, { useMemo, useState } from 'react';
import {
  DataTable,
  FeedbackBanner,
  KpiCard,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';
import {
  downloadPrintableHtml,
  fmtAmt,
  InvestmentTabId,
  InvestmentWorkspacePayload,
} from './investmentShared';

interface DomainBProps {
  tab: InvestmentTabId;
  data: InvestmentWorkspacePayload;
  entityId: string;
  role: string;
  currency: 'IDR' | 'USD';
  usdRate: number;
  busy: boolean;
  onSelectTab: (tab: InvestmentTabId) => void;
  onGenerateBriefing: (cadence: string) => Promise<void>;
  onGenerateReport: (payload: { reportType: string; title?: string; customSections?: any[] }) => Promise<void>;
  onRunSchedule: (scheduleId: string) => Promise<void>;
  onCreateMemo: (payload: any) => Promise<void>;
  onApproveMemo: (memoId: string, decision: 'APPROVED' | 'REJECTED', note: string) => Promise<void>;
  onCreatePresentation: (payload: any) => Promise<void>;
  onUpdateRecommendation: (id: string, payload: any) => Promise<void>;
  onCreateRecommendation: (payload: any) => Promise<void>;
  onLogOutcome: (payload: any) => Promise<void>;
  onAskCopilot: (question: string, agent?: string) => Promise<any>;
  onExportTarget: (target: string, format: string, id?: string) => Promise<void>;
}

const inputCls =
  'w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500';
const btnPrimary =
  'px-3 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap transition-colors';
const btnSecondary =
  'px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap transition-colors';

const REPORT_TAB_TO_TYPE: Record<string, { type: string; title: string; subtitle: string }> = {
  'economic-outlook': {
    type: 'ECONOMIC_OUTLOOK',
    title: 'Economic Outlook Report',
    subtitle: 'Kondisi Global & Nasional, PDB, Inflasi, Kebijakan Moneter, Fiskal, Kurs & Implikasi Bisnis',
  },
  'industry-outlook': {
    type: 'INDUSTRY_OUTLOOK',
    title: 'Industry Outlook Report',
    subtitle: 'Struktur Industri, Permintaan, Biaya, Profitabilitas & Lanskap Kompetitif',
  },
  'country-risk': {
    type: 'COUNTRY_RISK',
    title: 'Country Risk Report',
    subtitle: 'Risiko Makro, Sovereign, Politik, Kurs, Regulasi, Eksternal, Fiskal & Metodologi Sumber',
  },
  'business-impact': {
    type: 'BUSINESS_IMPACT',
    title: 'Business Impact Report',
    subtitle: 'Transmisi Perubahan Ekonomi ke Pendapatan, COGS, OPEX, Kas, Modal Kerja & CAPEX EIOS',
  },
  'scenario-report': {
    type: 'SCENARIO_REPORT',
    title: 'Scenario Report',
    subtitle: 'Perbandingan Base / Optimistic / Pessimistic / Stress dengan Provenance Model',
  },
};

export function InvestmentDomainBViews({
  tab,
  data,
  entityId,
  role,
  currency,
  usdRate,
  busy,
  onSelectTab,
  onGenerateBriefing,
  onGenerateReport,
  onRunSchedule,
  onCreateMemo,
  onApproveMemo,
  onCreatePresentation,
  onUpdateRecommendation,
  onCreateRecommendation,
  onLogOutcome,
  onAskCopilot,
  onExportTarget,
}: DomainBProps) {
  // Briefing state
  const [cadence, setCadence] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('WEEKLY');
  const [selectedBriefingId, setSelectedBriefingId] = useState<string>(data.briefings[0]?.id || '');

  // Modular Research Report Builder state
  const [customTitle, setCustomTitle] = useState('Laporan Khusus Ekspansi Investasi & Daya Beli Regional');
  const [sections, setSections] = useState<Array<{ heading: string; content: string; sourceDataset: string }>>([
    { heading: '1. Konteks Ekonomi & Pasar Modal Teraktual', content: 'Ringkasan PDB, inflasi IHK, SBN 10Y, dan spread kredit korporasi.', sourceDataset: 'economic_observations + market_outlook_observations' },
    { heading: '2. Evaluasi Kelayakan & Pagu Alokasi Modal', content: 'Perbandingan NPV, MIRR, dan alokasi optimal 0/1 Knapsack di bawah pagu modal.', sourceDataset: 'investment_appraisals + capital_allocations' },
    { heading: '3. Risiko Utama & Rencana Mitigasi', content: 'Pemetaan 11 kategori risiko investasi beserta rencana pengendalian residu.', sourceDataset: 'investment_risks' },
  ]);
  const [newSecHeading, setNewSecHeading] = useState('');
  const [newSecBody, setNewSecBody] = useState('');

  // Decision Memo state
  const [selectedMemoId, setSelectedMemoId] = useState<string>(data.decisionMemos[0]?.id || '');
  const [approvalNote, setApprovalNote] = useState('Disetujui sesuai batas pagu modal dan pengawasan mitigasi risiko.');
  const [newMemoTitle, setNewMemoTitle] = useState('');
  const [newMemoReqCapM, setNewMemoReqCapM] = useState('25');
  const [newMemoRecOpt, setNewMemoRecOpt] = useState('Opsi A: Eksekusi proyek bertahap sesuai kriteria NPV > 0');
  const [newMemoProblem, setNewMemoProblem] = useState('');

  // Board Presentation state
  const [selectedDeckId, setSelectedDeckId] = useState<string>(data.boardPresentations[0]?.id || '');
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [newDeckTitle, setNewDeckTitle] = useState('');

  // Intelligence Dashboard configurable filters
  const [dashIndustry, setDashIndustry] = useState('ALL');
  const [dashRiskCat, setDashRiskCat] = useState('ALL');

  // Recommendation Tracker state
  const [recTitle, setRecTitle] = useState('');
  const [recOwner, setRecOwner] = useState('COO');
  const [recDeadline, setRecDeadline] = useState('2027-03-31');
  const [recEvidenceInput, setRecEvidenceInput] = useState<Record<string, string>>({});

  // Outcome Monitoring state
  const [outTitle, setOutTitle] = useState('');
  const [outExpM, setOutExpM] = useState('4.5');
  const [outActM, setOutActM] = useState('4.8');
  const [outLessons, setOutLessons] = useState('');
  const [outAssumpRev, setOutAssumpRev] = useState('');

  // AI Investment Copilot state
  const [copilotAgent, setCopilotAgent] = useState<string>(data.copilotAgents[0]?.name || 'Investment Orchestrator');
  const [copilotPrompt, setCopilotPrompt] = useState(
    'Evaluasi proyek mana yang paling optimal didanai di bawah pagu Rp 110 M berdasarkan NPV, risiko, dan kondisi suku bunga SBN 10Y.'
  );
  const [copilotResponse, setCopilotResponse] = useState<any>(null);

  const activeBriefing = useMemo(
    () => data.briefings.find((b) => b.id === selectedBriefingId) || data.briefings[0] || null,
    [data.briefings, selectedBriefingId]
  );
  const activeMemo = useMemo(
    () => data.decisionMemos.find((m) => m.id === selectedMemoId) || data.decisionMemos[0] || null,
    [data.decisionMemos, selectedMemoId]
  );
  const activeDeck = useMemo(
    () => data.boardPresentations.find((d) => d.id === selectedDeckId) || data.boardPresentations[0] || null,
    [data.boardPresentations, selectedDeckId]
  );

  // 13. Executive Briefing
  if (tab === 'executive-briefing') {
    const secs = activeBriefing?.sections || {};
    const orderedKeys: Array<[string, string]> = [
      ['1. Executive Summary', secs.executiveSummary],
      ['2. Current Situation', secs.currentSituation],
      ['3. Key Economic Indicators', Array.isArray(secs.keyEconomicIndicators) ? secs.keyEconomicIndicators.join('\n') : secs.keyEconomicIndicators],
      ['4. Key Changes', secs.keyChanges],
      ['5. Key Risks', Array.isArray(secs.keyRisks) ? secs.keyRisks.join('\n') : secs.keyRisks],
      ['6. Key Opportunities', Array.isArray(secs.keyOpportunities) ? secs.keyOpportunities.join('\n') : secs.keyOpportunities],
      ['7. Business Implications', secs.businessImplications],
      ['8. Strategic Alternatives', secs.strategicAlternatives],
      ['9. Recommended Actions', secs.recommendedActions],
      ['10. Required Decisions', Array.isArray(secs.requiredDecisions) ? secs.requiredDecisions.join('\n') : secs.requiredDecisions],
    ];

    return (
      <div className="space-y-4">
        <Panel
          title="Executive Briefing Generator (10-Part Executive Structure)"
          subtitle="Menyajikan sintesis ringkas tanpa menghilangkan substansi kuantitatif dan provenance"
          rightSlot={
            activeBriefing && (
              <button
                onClick={() =>
                  downloadPrintableHtml(
                    activeBriefing.title,
                    `${activeBriefing.briefing_code} · Cadence: ${activeBriefing.cadence} · Owner: ${activeBriefing.owner_role}`,
                    orderedKeys.map(([heading, body]) => ({ heading, body: String(body || '-') }))
                  )
                }
                className={btnSecondary}
              >
                Unduh Printable (.html)
              </button>
            )
          }
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <select value={cadence} onChange={(e) => setCadence(e.target.value as any)} className={`${inputCls} max-w-[160px]`}>
              <option value="DAILY">DAILY Briefing</option>
              <option value="WEEKLY">WEEKLY Briefing</option>
              <option value="MONTHLY">MONTHLY Briefing</option>
              <option value="QUARTERLY">QUARTERLY Briefing</option>
              <option value="ANNUAL">ANNUAL Briefing</option>
            </select>
            <button disabled={busy} onClick={() => onGenerateBriefing(cadence)} className={btnPrimary}>
              Susun Briefing Baru
            </button>
            <select value={activeBriefing?.id || ''} onChange={(e) => setSelectedBriefingId(e.target.value)} className={`${inputCls} max-w-sm ml-auto`}>
              {data.briefings.map((b) => (
                <option key={b.id} value={b.id}>{b.briefing_code} · {b.cadence} ({b.period_label})</option>
              ))}
            </select>
          </div>
        </Panel>

        {activeBriefing && (
          <Panel
            title={`${activeBriefing.briefing_code}: ${activeBriefing.title}`}
            subtitle={`Model: ${activeBriefing.model_version} · Owner: ${activeBriefing.owner_role} · Status: ${activeBriefing.approval_status}`}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {orderedKeys.map(([heading, body]) => (
                <div key={heading} className="pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="text-xs font-semibold text-sky-700 dark:text-sky-400 mb-1">{heading}</div>
                  <div className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                    {body || 'Tidak ada item tertunda.'}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    );
  }

  // 14–18. Typed Intelligence Reports
  if (REPORT_TAB_TO_TYPE[tab]) {
    const meta = REPORT_TAB_TO_TYPE[tab];
    const matched = data.reports.filter((r) => r.report_type === meta.type);
    const activeReport = matched[0] || data.reports[0];

    return (
      <div className="space-y-4">
        <Panel
          title={meta.title}
          subtitle={`${meta.subtitle} — memisahkan tegas Actual Data, Forecasts, Assumptions, dan Analyst Interpretations`}
          rightSlot={
            <div className="flex flex-wrap gap-1.5">
              <button disabled={busy} onClick={() => onGenerateReport({ reportType: meta.type })} className={btnPrimary}>
                Buat Laporan Baru
              </button>
              {activeReport && (
                <>
                  <button onClick={() => onExportTarget('INTELLIGENCE_REPORT', 'DOCX', activeReport.id)} className={btnSecondary}>
                    Ekspor Word (.docx)
                  </button>
                  <button onClick={() => onExportTarget('INTELLIGENCE_REPORT', 'XLSX', activeReport.id)} className={btnSecondary}>
                    Ekspor Excel (.xlsx)
                  </button>
                  <button
                    onClick={() =>
                      downloadPrintableHtml(
                        activeReport.title,
                        `ID: ${activeReport.report_code} · Owner: ${activeReport.owner_role} · Source: ${activeReport.source_dataset}`,
                        (activeReport.sections || []).map((s: any) => ({
                          heading: s.heading,
                          body: typeof s.content === 'string' ? s.content : JSON.stringify(s.content, null, 2),
                        }))
                      )
                    }
                    className={btnSecondary}
                  >
                    Printable (.html)
                  </button>
                </>
              )}
            </div>
          }
        >
          {activeReport ? (
            <div className="space-y-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Report ID: <span className="font-mono text-slate-900 dark:text-slate-100">{activeReport.report_code}</span> ·
                Versi {activeReport.version_no} · Model {activeReport.model_version} · Pemilik: {activeReport.owner_role} ·
                Sumber: {activeReport.source_dataset}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">A. Data Aktual Terverifikasi (Actual Data)</div>
                  <pre className="text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap overflow-x-auto">
                    {JSON.stringify(activeReport.actualData, null, 2)}
                  </pre>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="text-xs font-semibold text-sky-700 dark:text-sky-400 mb-1.5">B. Proyeksi Kuantitatif (Forecasts)</div>
                  <pre className="text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap overflow-x-auto">
                    {JSON.stringify(activeReport.forecasts, null, 2)}
                  </pre>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1.5">C. Asumsi Pemodelan (Assumptions)</div>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {(activeReport.assumptions || []).map((a: string, i: number) => <li key={i}>{a}</li>)}
                  </ul>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1.5">D. Interpretasi Analis (Analyst Interpretations)</div>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {(activeReport.analystInterpretations || []).map((a: string, i: number) => <li key={i}>{a}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 py-6 text-center">Belum ada laporan bertipe {meta.title}. Klik Buat Laporan Baru.</div>
          )}
        </Panel>
      </div>
    );
  }

  // 19. Research Report Builder (Modular drag/reorder sections linked to datasets)
  if (tab === 'report-builder') {
    const moveSection = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= sections.length) return;
      const copy = [...sections];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      setSections(copy);
    };
    const customReports = data.reports.filter((r) => r.report_type === 'RESEARCH_CUSTOM');

    return (
      <div className="space-y-4">
        <Panel
          title="Modular Research Report Builder"
          subtitle="Susun, atur ulang urutan bagian, tautkan dataset sumber, dan terbitkan sebagai dokumen terkontrol versi"
          rightSlot={
            <button
              disabled={busy || sections.length === 0}
              onClick={() => onGenerateReport({ reportType: 'RESEARCH_CUSTOM', title: customTitle, customSections: sections })}
              className={btnPrimary}
            >
              Terbitkan Laporan Kustom
            </button>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Judul Laporan</label>
              <input value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} className={inputCls} />
            </div>

            <div className="space-y-2">
              {sections.map((sec, idx) => (
                <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 flex-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{sec.heading}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">{sec.content}</div>
                    <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400">Dataset Sumber: {sec.sourceDataset}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => moveSection(idx, -1)} className={btnSecondary} disabled={idx === 0}>Naik</button>
                    <button onClick={() => moveSection(idx, 1)} className={btnSecondary} disabled={idx === sections.length - 1}>Turun</button>
                    <button onClick={() => setSections(sections.filter((_, i) => i !== idx))} className={btnSecondary}>Hapus</button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 items-end">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Judul Bagian Baru</label>
                <input value={newSecHeading} onChange={(e) => setNewSecHeading(e.target.value)} placeholder="Contoh: 4. Sensitivitas Valuasi" className={inputCls} />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Isi Narasi / Ringkasan Data</label>
                <input value={newSecBody} onChange={(e) => setNewSecBody(e.target.value)} placeholder="Uraian analisis & referensi metrik" className={inputCls} />
              </div>
              <button
                onClick={() => {
                  if (!newSecHeading.trim()) return;
                  setSections([...sections, { heading: newSecHeading.trim(), content: newSecBody.trim() || 'Terhubung ke model EIOS.', sourceDataset: 'valuation_models + investment_scenarios' }]);
                  setNewSecHeading('');
                  setNewSecBody('');
                }}
                className={btnSecondary}
              >
                Tambah Bagian
              </button>
            </div>
          </div>
        </Panel>

        <Panel title="Arsip Laporan Kustom Terbit">
          <DataTable
            columns={[
              { key: 'report_code', label: 'Kode', render: (r) => <span className="font-mono font-semibold">{r.report_code}</span> },
              { key: 'title', label: 'Judul' },
              { key: 'owner_role', label: 'Owner' },
              { key: 'approval_status', label: 'Status', render: (r) => <StatusLabel status={r.approval_status} /> },
              {
                key: 'export',
                label: 'Ekspor',
                render: (r) => (
                  <button onClick={() => onExportTarget('INTELLIGENCE_REPORT', 'DOCX', r.id)} className={btnSecondary}>
                    Unduh .docx
                  </button>
                ),
              },
            ]}
            rows={customReports.length > 0 ? customReports : data.reports.slice(0, 5)}
          />
        </Panel>
      </div>
    );
  }

  // 20. Automated Reporting
  if (tab === 'automated-reporting') {
    return (
      <div className="space-y-4">
        <FeedbackBanner
          type="info"
          message="Tata Kelola Otomatisasi: Jadwal laporan otomatis menghasilkan draf awal berstatus DRAFT untuk distribusi informasi dan TIDAK PERNAH menyetujui keputusan manajemen secara otomatis."
        />
        <Panel title="Jadwal Automated Reporting (Daily / Weekly / Monthly / Quarterly)">
          <DataTable
            columns={[
              { key: 'schedule_code', label: 'Kode Jadwal', render: (r) => <span className="font-mono font-semibold">{r.schedule_code}</span> },
              { key: 'title', label: 'Nama Laporan' },
              { key: 'frequency', label: 'Frekuensi' },
              { key: 'cron_or_rule', label: 'Aturan Jadwal', render: (r) => <span className="font-mono text-[11px]">{r.cron_or_rule}</span> },
              { key: 'last_run_at', label: 'Eksekusi Terakhir', render: (r) => <span className="font-mono text-[11px]">{r.last_run_at ? r.last_run_at.slice(0, 16) : '-'}</span> },
              { key: 'status', label: 'Status', render: (r) => <StatusLabel status={r.status} /> },
              {
                key: 'run',
                label: 'Aksi',
                render: (r) => (
                  <button disabled={busy} onClick={() => onRunSchedule(r.id)} className={btnPrimary}>
                    Jalankan Sekarang
                  </button>
                ),
              },
            ]}
            rows={data.automatedSchedules}
          />
        </Panel>
      </div>
    );
  }

  // 21. Decision Memo (17-field + Human-Only SoD Approval)
  if (tab === 'decision-memo') {
    const canSodApprove = activeMemo && activeMemo.created_by_role !== role.toUpperCase().replace(/\s+/g, '_');
    return (
      <div className="space-y-4">
        <FeedbackBanner
          type="info"
          message="Pengendalian Tata Kelola (Segregation of Duties): Hanya peran manusia berwenang (CEO/CFO/COO/Chief Economist) yang berbeda dari pembuat memo yang dapat menyetujui atau menolak Decision Memo. AI dilarang melakukan persetujuan otomatis."
        />

        <Panel title="Buat 17-Field Decision Memo Baru" subtitle="Terhubung otomatis ke Decision Register & Workflow Approval EIOS">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Judul Keputusan</label>
              <input value={newMemoTitle} onChange={(e) => setNewMemoTitle(e.target.value)} placeholder="Contoh: Persetujuan CAPEX Cogeneration Tahap 1" className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Kebutuhan Modal (Rp M)</label>
              <input type="number" value={newMemoReqCapM} onChange={(e) => setNewMemoReqCapM(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Rekomendasi Utama</label>
              <input value={newMemoRecOpt} onChange={(e) => setNewMemoRecOpt(e.target.value)} className={inputCls} />
            </div>
            <div>
              <button
                disabled={busy || !newMemoTitle.trim()}
                onClick={async () => {
                  await onCreateMemo({
                    entityId: entityId !== 'ALL' ? entityId : 'ENT-HOLD',
                    title: newMemoTitle.trim(),
                    requiredResourcesIdr: Number(newMemoReqCapM) * 1e9,
                    recommendedAlternative: newMemoRecOpt,
                    problemStatement: newMemoProblem || 'Optimalisasi nilai portofolio dan kapasitas operasional.',
                  });
                  setNewMemoTitle('');
                  setNewMemoProblem('');
                }}
                className={`${btnPrimary} w-full`}
              >
                Ajukan Memo
              </button>
            </div>
          </div>
          <div className="mt-2">
            <input value={newMemoProblem} onChange={(e) => setNewMemoProblem(e.target.value)} placeholder="Pernyataan Masalah (Problem Statement)" className={inputCls} />
          </div>
        </Panel>

        <Panel
          title={activeMemo ? `${activeMemo.memo_code}: ${activeMemo.title}` : 'Pilih Decision Memo'}
          subtitle={activeMemo ? `Pembuat: ${activeMemo.created_by_role} · Status: ${activeMemo.approval_status} · Otoritas: ${activeMemo.approval_authority}` : ''}
          rightSlot={
            <div className="flex flex-wrap items-center gap-1.5">
              <select value={activeMemo?.id || ''} onChange={(e) => setSelectedMemoId(e.target.value)} className={`${inputCls} max-w-xs`}>
                {data.decisionMemos.map((m) => (
                  <option key={m.id} value={m.id}>{m.memo_code} · {m.approval_status}</option>
                ))}
              </select>
              {activeMemo && (
                <button onClick={() => onExportTarget('DECISION_MEMO', 'DOCX', activeMemo.id)} className={btnSecondary}>
                  Ekspor .docx
                </button>
              )}
            </div>
          }
        >
          {activeMemo && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {[
                  ['1. Decision ID & Owner', `${activeMemo.memo_code} · Owner: ${activeMemo.decision_owner}`],
                  ['2. Decision Context', activeMemo.decision_context],
                  ['3. Problem Statement', activeMemo.problem_statement],
                  ['4. Strategic Objective', activeMemo.strategic_objective],
                  ['5. Supporting Evidence', (activeMemo.supportingEvidence || []).join(' · ')],
                  ['6. Evaluated Alternatives', (activeMemo.alternatives || []).map((a: any) => `${a.option} (${fmtAmt(a.capexIdr || 0, currency, usdRate)})`).join(' | ')],
                  ['7. Financial Implications', activeMemo.financial_implications],
                  ['8. Economic Implications', activeMemo.economic_implications],
                  ['9. Risk Assessment', activeMemo.risk_assessment],
                  ['10. Scenario Comparison', activeMemo.scenario_comparison],
                  ['11. Recommended Alternative', activeMemo.recommended_alternative],
                  ['12. Required Resources & Plan', `${fmtAmt(activeMemo.required_resources_idr, currency, usdRate)} — ${activeMemo.implementation_plan}`],
                  ['13. Approval & Review Schedule', `${activeMemo.approval_status} (${activeMemo.approved_by_role || 'Menunggu'}) · ${activeMemo.review_schedule}`],
                ].map(([label, val]) => (
                  <div key={label} className="pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mb-0.5">{label}</div>
                    <div className="text-slate-600 dark:text-slate-300">{val}</div>
                  </div>
                ))}
              </div>

              {activeMemo.approval_status !== 'APPROVED' && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-2">
                  <input value={approvalNote} onChange={(e) => setApprovalNote(e.target.value)} placeholder="Catatan otorisasi eksekutif manusia..." className={`${inputCls} flex-1`} />
                  <button
                    disabled={busy}
                    onClick={() => onApproveMemo(activeMemo.id, 'APPROVED', approvalNote)}
                    className="px-3.5 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium whitespace-nowrap"
                  >
                    Setujui Sebagai {role}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => onApproveMemo(activeMemo.id, 'REJECTED', approvalNote)}
                    className="px-3.5 py-1.5 rounded-md bg-rose-700 hover:bg-rose-600 text-white text-xs font-medium whitespace-nowrap"
                  >
                    Tolak Memo
                  </button>
                </div>
              )}
              {activeMemo.approval_status !== 'APPROVED' && !canSodApprove && (
                <div className="text-[11px] text-amber-700 dark:text-amber-400">
                  Catatan SoD: Peran Anda saat ini ({role}) sama dengan pembuat memo ({activeMemo.created_by_role}). Beralihlah ke peran direksi lain (mis. CEO/CFO) di bar atas untuk menyetujui.
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    );
  }

  // 22. Board Presentation (10 slides + real .pptx export)
  if (tab === 'board-presentation') {
    const slides = activeDeck?.slides || [];
    const currentSlide = slides[Math.min(selectedSlideIdx, Math.max(0, slides.length - 1))];
    return (
      <div className="space-y-4">
        <Panel
          title="Board Presentation Builder (10 Mandated Slide Categories)"
          subtitle={activeDeck ? `${activeDeck.deck_code} · ${activeDeck.title} · Template: ${activeDeck.template_name}` : ''}
          rightSlot={
            <div className="flex flex-wrap gap-1.5">
              <select value={activeDeck?.id || ''} onChange={(e) => { setSelectedDeckId(e.target.value); setSelectedSlideIdx(0); }} className={`${inputCls} max-w-xs`}>
                {data.boardPresentations.map((d) => <option key={d.id} value={d.id}>{d.deck_code} · {d.title}</option>)}
              </select>
              {activeDeck && (
                <button disabled={busy} onClick={() => onExportTarget('BOARD_DECK', 'PPTX', activeDeck.id)} className={btnPrimary}>
                  Unduh PowerPoint (.pptx)
                </button>
              )}
            </div>
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="space-y-1 max-h-80 overflow-y-auto pr-1">
              {slides.map((sl: any, i: number) => (
                <button
                  key={i}
                  onClick={() => setSelectedSlideIdx(i)}
                  className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                    i === selectedSlideIdx
                      ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="font-mono text-[10px] text-slate-500">Slide {i + 1} · {sl.category}</div>
                  <div className="font-medium truncate">{sl.title}</div>
                </button>
              ))}
            </div>

            {currentSlide && (
              <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between bg-slate-50/50 dark:bg-slate-900/40 min-h-[260px]">
                <div className="space-y-3">
                  <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400">
                    {currentSlide.category.toUpperCase()} · {activeDeck?.deck_code}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    {currentSlide.title}
                  </h3>
                  <ul className="list-disc pl-5 space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {(currentSlide.bullets || []).map((b: string, idx: number) => <li key={idx}>{b}</li>)}
                  </ul>
                </div>
                <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-500">
                  <span>{currentSlide.kpiNote}</span>
                  <span>Owner: {activeDeck?.owner_role} · Model: {activeDeck?.model_version}</span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 items-center">
            <input value={newDeckTitle} onChange={(e) => setNewDeckTitle(e.target.value)} placeholder="Buat Deck Direksi Baru (mis. Board Review Q1 2027)..." className={`${inputCls} max-w-md`} />
            <button
              disabled={busy || !newDeckTitle.trim()}
              onClick={async () => {
                await onCreatePresentation({ title: newDeckTitle.trim(), entityId, slides: activeDeck?.slides });
                setNewDeckTitle('');
              }}
              className={btnSecondary}
            >
              Simpan Deck Baru
            </button>
          </div>
        </Panel>
      </div>
    );
  }

  // 23. Intelligence Dashboard (Configurable Cross-Domain)
  if (tab === 'intelligence-dashboard') {
    const industries = Array.from(new Set(data.projects.map((p) => p.industry_name)));
    const riskCats = Array.from(new Set(data.investmentRisks.map((r) => r.risk_category)));
    const filteredProjects = data.projects.filter((p) => dashIndustry === 'ALL' || p.industry_name === dashIndustry);
    const filteredRisks = data.investmentRisks.filter((r) => dashRiskCat === 'ALL' || r.risk_category === dashRiskCat);

    return (
      <div className="space-y-4">
        <Panel title="Configurable Cross-Domain Intelligence Dashboard" subtitle="Filter lintas entitas, industri, kategori risiko & indikator ekonomi-keuangan EIOS">
          <div className="flex flex-wrap gap-2.5 items-center">
            <select value={dashIndustry} onChange={(e) => setDashIndustry(e.target.value)} className={`${inputCls} max-w-xs`}>
              <option value="ALL">Semua Sektor Industri</option>
              {industries.map((ind) => <option key={ind} value={ind}>{ind}</option>)}
            </select>
            <select value={dashRiskCat} onChange={(e) => setDashRiskCat(e.target.value)} className={`${inputCls} max-w-xs`}>
              <option value="ALL">Semua Kategori Risiko</option>
              {riskCats.map((rc) => <option key={rc} value={rc}>{rc}</option>)}
            </select>
            <span className="text-xs text-slate-500 ml-auto font-mono">
              Shared EIOS: {data.sharedStats.decisionsCount} Decisions · {data.sharedStats.pendingApprovalsCount} Approvals · {data.sharedStats.enterpriseRisksCount} Risks
            </span>
            <button onClick={() => onSelectTab('decision-memo')} className={btnSecondary}>Memo</button>
            <button onClick={() => onSelectTab('investment-scenario')} className={btnSecondary}>Skenario</button>
            <button onClick={() => onSelectTab('investment-risk')} className={btnSecondary}>Risiko</button>
          </div>
        </Panel>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <KpiCard label="Proyek Terfilter" value={`${filteredProjects.length} Proyek`} meta={`Total NPV ${fmtAmt(filteredProjects.reduce((s, p) => s + (p.latestAppraisal?.npv_idr || 0), 0), currency, usdRate)}`} tone="positive" />
          <KpiCard label="Risiko Terfilter" value={`${filteredRisks.length} Risiko`} meta={`Eksposur ${fmtAmt(filteredRisks.reduce((s, r) => s + (r.exposure_idr || 0), 0), currency, usdRate)}`} tone="warning" />
          <KpiCard label="Pendapatan Baseline GL" value={fmtAmt(data.enterpriseBaseline?.revenue || 0, currency, usdRate)} meta={`Kas Bebas ${fmtAmt(data.enterpriseBaseline?.totalCashIdr || 0, currency, usdRate)}`} tone="neutral" />
          <KpiCard label="SBN 10Y / WACC" value={`${data.waccModels[0]?.risk_free_rate_pct ?? 6.85}% / ${data.waccModels[0]?.wacc_pct ?? 11.45}%`} meta="Acuan Biaya Modal" tone="neutral" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Investment & Business Impact Panel">
            <DataTable
              columns={[
                { key: 'project_code', label: 'Kode' },
                { key: 'industry_name', label: 'Industri' },
                { key: 'npv', label: 'NPV', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.latestAppraisal?.npv_idr || 0, currency, usdRate)}</span> },
                { key: 'approval_status', label: 'Status', render: (r) => <StatusLabel status={r.approval_status} /> },
              ]}
              rows={filteredProjects}
            />
          </Panel>
          <Panel title="Risk & Scenario Exposure Panel">
            <DataTable
              columns={[
                { key: 'risk_code', label: 'Kode Risiko' },
                { key: 'risk_category', label: 'Kategori' },
                { key: 'residual_risk_score', label: 'Skor Residu', align: 'right' },
                { key: 'stress_loss_idr', label: 'Stress Loss', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.stress_loss_idr, currency, usdRate)}</span> },
              ]}
              rows={filteredRisks}
            />
          </Panel>
        </div>
      </div>
    );
  }

  // 24. Decision Register
  if (tab === 'decision-register') {
    return (
      <div className="space-y-4">
        <Panel
          title="Enterprise Investment Decision Register & Audit Trail"
          subtitle="Menyimpan riwayat keputusan berversi, otoritas manusia, dan jejak audit tidak terhapus"
          rightSlot={
            <div className="flex gap-1.5">
              <button onClick={() => onExportTarget('DECISION_REGISTER', 'XLSX')} className={btnSecondary}>Ekspor .xlsx</button>
              <button onClick={() => onExportTarget('DECISION_REGISTER', 'CSV')} className={btnSecondary}>Ekspor .csv</button>
            </div>
          }
        >
          <DataTable
            columns={[
              { key: 'memo_code', label: 'Decision ID', render: (r) => <span className="font-mono font-semibold">{r.memo_code}</span> },
              { key: 'title', label: 'Judul Keputusan' },
              { key: 'decision_category', label: 'Kategori' },
              { key: 'decision_owner', label: 'Owner' },
              { key: 'required_resources_idr', label: 'Modal', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.required_resources_idr, currency, usdRate)}</span> },
              { key: 'approved_by_role', label: 'Approver', render: (r) => r.approved_by_role || '-' },
              { key: 'approval_status', label: 'Status', render: (r) => <StatusLabel status={r.approval_status} /> },
              { key: 'review_schedule', label: 'Jadwal Review' },
            ]}
            rows={data.decisionMemos}
          />
        </Panel>

        <Panel title="Jejak Audit Modul Investasi & Keputusan (Audit Trail)">
          <DataTable
            columns={[
              { key: 'created_at', label: 'Waktu', render: (r) => <span className="font-mono text-[11px]">{String(r.created_at || '').slice(0, 19)}</span> },
              { key: 'actor_role', label: 'Peran' },
              { key: 'action', label: 'Aksi' },
              { key: 'object_type', label: 'Objek' },
              { key: 'reason', label: 'Alasan & Bukti' },
            ]}
            rows={data.auditLogs}
          />
        </Panel>
      </div>
    );
  }

  // 25. Recommendation Tracker
  if (tab === 'recommendation-tracker') {
    return (
      <div className="space-y-4">
        <Panel title="Tambah Tindak Lanjut Rekomendasi Baru" subtitle="Menghubungkan rekomendasi keputusan ke penanggung jawab, milestone, dan tenggat waktu">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Judul Rekomendasi</label>
              <input value={recTitle} onChange={(e) => setRecTitle(e.target.value)} placeholder="Contoh: Eksekusi Kontrak Fixed-Rate Kredit Investasi" className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Action Owner</label>
              <input value={recOwner} onChange={(e) => setRecOwner(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Tenggat (Deadline)</label>
              <input type="date" value={recDeadline} onChange={(e) => setRecDeadline(e.target.value)} className={inputCls} />
            </div>
            <button
              disabled={busy || !recTitle.trim()}
              onClick={async () => {
                await onCreateRecommendation({
                  title: recTitle.trim(),
                  actionOwner: recOwner,
                  deadline: recDeadline,
                  memoId: activeMemo?.id || null,
                  entityId,
                });
                setRecTitle('');
              }}
              className={btnPrimary}
            >
              Simpan Rekomendasi
            </button>
          </div>
        </Panel>

        <Panel title="Recommendation Tracker (Progres, Eskalasi & Bukti Penyelesaian)">
          <div className="space-y-3">
            {data.recommendations.map((rec) => (
              <div key={rec.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400 mr-2">{rec.rec_code}</span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{rec.title}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500">Owner: {rec.action_owner} · Target: {rec.deadline}</span>
                    <StatusLabel status={rec.status} />
                  </div>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">{rec.implementation_plan}</div>
                {rec.evidence_of_completion && (
                  <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">Bukti: {rec.evidence_of_completion}</div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    value={recEvidenceInput[rec.id] ?? ''}
                    onChange={(e) => setRecEvidenceInput({ ...recEvidenceInput, [rec.id]: e.target.value })}
                    placeholder="Masukkan bukti penyelesaian / catatan eskalasi..."
                    className={`${inputCls} flex-1 min-w-[200px]`}
                  />
                  <button
                    disabled={busy}
                    onClick={() =>
                      onUpdateRecommendation(rec.id, {
                        progressPct: Math.min(100, (rec.progress_pct || 0) + 25),
                        evidenceOfCompletion: recEvidenceInput[rec.id] || rec.evidence_of_completion,
                      })
                    }
                    className={btnSecondary}
                  >
                    +25% Progres ({rec.progress_pct}%)
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      onUpdateRecommendation(rec.id, {
                        progressPct: 100,
                        status: 'COMPLETED',
                        evidenceOfCompletion: recEvidenceInput[rec.id] || 'Diselesaikan & diverifikasi.',
                      })
                    }
                    className={btnPrimary}
                  >
                    Tandai Selesai
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    );
  }

  // 26. Outcome Monitoring
  if (tab === 'outcome-monitoring') {
    return (
      <div className="space-y-4">
        <Panel title="Catat Evaluasi Outcome Pasca-Keputusan (Expected vs Actual)" subtitle="Menghitung varians proyeksi vs realisasi serta merekam lessons learned dan peninjauan ulang asumsi">
          <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Judul Tinjauan Outcome</label>
              <input value={outTitle} onChange={(e) => setOutTitle(e.target.value)} placeholder="Contoh: Tinjauan Realisasi Q1 Efisiensi Energi" className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Ekspektasi (Rp M)</label>
              <input type="number" step="0.1" value={outExpM} onChange={(e) => setOutExpM(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Realisasi (Rp M)</label>
              <input type="number" step="0.1" value={outActM} onChange={(e) => setOutActM(e.target.value)} className={inputCls} />
            </div>
            <div className="md:col-span-2 flex gap-2">
              <button
                disabled={busy || !outTitle.trim()}
                onClick={async () => {
                  await onLogOutcome({
                    entityId: entityId !== 'ALL' ? entityId : 'ENT-HOLD',
                    projectId: data.projects[0]?.id || null,
                    memoId: data.decisionMemos[0]?.id || null,
                    title: outTitle.trim(),
                    expectedFinancialImpactIdr: Number(outExpM) * 1e9,
                    actualFinancialImpactIdr: Number(outActM) * 1e9,
                    lessonsLearned: outLessons || 'Pengawasan vendor dan hedging menjaga realisasi anggaran.',
                    assumptionReview: outAssumpRev || 'Asumsi WACC dan efisiensi biaya terkonfirmasi.',
                  });
                  setOutTitle('');
                  setOutLessons('');
                  setOutAssumpRev('');
                }}
                className={`${btnPrimary} w-full`}
              >
                Simpan Tinjauan Outcome
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-2">
            <input value={outLessons} onChange={(e) => setOutLessons(e.target.value)} placeholder="Lessons Learned..." className={inputCls} />
            <input value={outAssumpRev} onChange={(e) => setOutAssumpRev(e.target.value)} placeholder="Model Assumption Review..." className={inputCls} />
          </div>
        </Panel>

        <Panel title="Registri Outcome Monitoring & Lessons Learned">
          <DataTable
            columns={[
              { key: 'outcome_code', label: 'Kode', render: (r) => <span className="font-mono font-semibold">{r.outcome_code}</span> },
              { key: 'title', label: 'Evaluasi Keputusan' },
              { key: 'expected_financial_impact_idr', label: 'Ekspektasi', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.expected_financial_impact_idr, currency, usdRate)}</span> },
              { key: 'actual_financial_impact_idr', label: 'Realisasi', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold">{fmtAmt(r.actual_financial_impact_idr, currency, usdRate)}</span> },
              { key: 'forecast_variance_pct', label: 'Varians', align: 'right', render: (r) => <span className={`font-mono tabular-nums font-semibold ${r.forecast_variance_pct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{r.forecast_variance_pct >= 0 ? '+' : ''}{r.forecast_variance_pct}%</span> },
              { key: 'lessons_learned', label: 'Lessons Learned & Assumption Review', render: (r) => <span className="text-[11px]">{r.lessons_learned} ({r.assumption_review})</span> },
            ]}
            rows={data.outcomes}
          />
        </Panel>
      </div>
    );
  }

  // 28. AI Investment & Executive Decision Copilot (13 Specialist Agents)
  return (
    <div className="space-y-4">
      <FeedbackBanner
        type="info"
        message="Tata Kelola AI Copilot: Seluruh 13 agen spesialis hanya menganalisis data terverifikasi dari basis data EIOS dan tidak boleh mengarang angka atau menyetujui keputusan manajemen atas nama manusia."
      />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Panel title="13 Agen Spesialis Investasi & Keputusan" subtitle="Pilih agen spesialis untuk memandu analisis Anda">
          <div className="space-y-1 max-h-[420px] overflow-y-auto pr-1">
            {data.copilotAgents.map((agt) => (
              <button
                key={agt.id}
                onClick={() => setCopilotAgent(agt.name)}
                className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                  copilotAgent === agt.name
                    ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{agt.name}</span>
                  <span className="font-mono text-[10px] text-slate-500">{agt.domain}</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{agt.responsibility}</div>
              </button>
            ))}
          </div>
        </Panel>

        <Panel title={`Konsultasi Terverifikasi · ${copilotAgent}`} subtitle="Didukung Gemini Server-Side dengan Grounding Data SQLite" className="lg:col-span-2">
          <div className="space-y-3">
            <textarea
              rows={3}
              value={copilotPrompt}
              onChange={(e) => setCopilotPrompt(e.target.value)}
              className={inputCls}
              placeholder="Ajukan pertanyaan evaluasi proyek, WACC, valuasi, risiko, atau prioritas alokasi modal..."
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Bandingkan proyek dengan NPV dan PI tertinggi di bawah pagu Rp 110 M.',
                  'Bagaimana dampak kenaikan SBN 10Y +100 bps terhadap WACC dan valuasi DCF?',
                  'Identifikasi asumsi yang masih kurang sebelum menyetujui proyek energi 18 MW.',
                ].map((q) => (
                  <button key={q} onClick={() => setCopilotPrompt(q)} className="text-[11px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {q.slice(0, 44)}...
                  </button>
                ))}
              </div>
              <button
                disabled={busy || !copilotPrompt.trim()}
                onClick={async () => {
                  const res = await onAskCopilot(copilotPrompt, copilotAgent);
                  if (res) setCopilotResponse(res);
                }}
                className={btnPrimary}
              >
                Jalankan Riset & Validasi
              </button>
            </div>

            {copilotResponse && (
              <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="font-mono text-[11px] text-sky-700 dark:text-sky-400">
                  Agen Aktif: {copilotResponse.agent?.name} · Data Terverifikasi: {copilotResponse.groundedCounts?.projects} Proyek · {copilotResponse.groundedCounts?.waccModels} WACC · {copilotResponse.groundedCounts?.risks} Risiko
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 leading-relaxed text-slate-800 dark:text-slate-200">
                  {copilotResponse.analysis?.executiveAnswer}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Temuan Kuantitatif & Bukti</div>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {(copilotResponse.analysis?.quantitativeFindings || []).map((f: string, i: number) => <li key={i}>{f}</li>)}
                    </ul>
                  </div>
                  <div>
                    <div className="font-semibold text-amber-700 dark:text-amber-400 mb-1">Asumsi Tambahan yang Dibutuhkan</div>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {(copilotResponse.analysis?.missingAssumptions || []).map((m: string, i: number) => <li key={i}>{m}</li>)}
                    </ul>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tata Kelola: {copilotResponse.analysis?.humanGovernanceNote}
                </div>
              </div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
