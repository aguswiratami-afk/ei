import React, { useRef, useState } from 'react';
import { ArrowRight, Download, Layers, Workflow, ExternalLink, ShieldCheck } from 'lucide-react';
import { CenterId } from '../../types/eios';
import { PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';

interface Props {
  onNavigate: (center: CenterId) => void;
}

interface WorkflowStep {
  code: string;
  title: string;
  actor: string;
  ruleOrEngine?: string;
  detail: string;
  targetCenter: CenterId;
}

interface WorkflowDefinition {
  id: string;
  title: string;
  subtitle: string;
  prdRef: string;
  steps: WorkflowStep[];
}

const WORKFLOW_DEFINITIONS: WorkflowDefinition[] = [
  {
    id: 'exec-loop',
    title: '01. Executive Intelligence Decision Loop',
    subtitle: 'Alur end-to-end dari ingest data hingga evaluasi hasil keputusan strategis (16 Tahap)',
    prdRef: 'PRD Bagian VIII §18.3',
    steps: [
      { code: 'EIC-01', title: 'Data Ingestion', actor: 'Data Foundation', ruleOrEngine: 'Idempotency Key', detail: 'Menerima batch transaksi ERP, perbankan ISO 20022, e-Faktur DJP, dan telemetri IoT.', targetCenter: 'data-foundation' },
      { code: 'EIC-02', title: 'Data Validation', actor: 'Data Quality', ruleOrEngine: 'Schema & Null Guard', detail: 'Validasi skema, kelengkapan entitas hukum, dan deteksi duplikasi sebelum publikasi.', targetCenter: 'data-foundation' },
      { code: 'EIC-03', title: 'Ontology Mapping', actor: 'Ontology Engine', ruleOrEngine: 'Object Type v1.x', detail: 'Memetakan baris tabel teknis menjadi objek bisnis (Asset, PO, Budget, Risk, Lease).', targetCenter: 'graph' },
      { code: 'EIC-04', title: 'Relationship Resolution', actor: 'Graph Engine', ruleOrEngine: 'Multi-Hop Links', detail: 'Menghubungkan relasi hulu-hilir lintas domain dengan kardinalitas tervalidasi.', targetCenter: 'graph' },
      { code: 'EIC-05', title: 'Business Logic', actor: 'Rules Engine', ruleOrEngine: 'RULE-FIN/BUD/PROC', detail: 'Mengevaluasi aturan kontrol internal, toleransi harga, dan batas kewenangan.', targetCenter: 'calculations' },
      { code: 'EIC-06', title: 'Calculation Engine', actor: 'Calc Engine', ruleOrEngine: 'Deterministic Math', detail: 'Menghitung rasio keuangan, unit cost, PV PSAK 116, depresiasi, dan pajak.', targetCenter: 'calculations' },
      { code: 'EIC-07', title: 'Analytics & Detection', actor: 'Analytics Engine', ruleOrEngine: 'Variance & Anomaly', detail: 'Mendeteksi deviasi anggaran, lonjakan downtime aset, dan konsentrasi pemasok.', targetCenter: 'executive' },
      { code: 'EIC-08', title: 'Root Cause Investigation', actor: 'EIC / AI Analyst', ruleOrEngine: 'Evidence-Based', detail: 'Memisahkan fakta terobservasi, korelasi, dan hipotesis akar masalah.', targetCenter: 'ai-analyst' },
      { code: 'EIC-09', title: 'Impact Assessment', actor: 'Financial Mapping', ruleOrEngine: 'Cross-Domain', detail: 'Memetakan dampak kejadian terhadap P&L, kas bebas, pajak, dan risiko.', targetCenter: 'executive' },
      { code: 'EIC-10', title: 'Scenario Modeling', actor: 'Scenario Simulator', ruleOrEngine: 'What-If Stress Test', detail: 'Simulasi sensitivitas pendapatan, COGS, kurs USD/IDR, IBR, dan opsi CAPEX.', targetCenter: 'executive' },
      { code: 'EIC-11', title: 'AI Recommendation', actor: 'Orchestrator Agent', ruleOrEngine: 'Human-in-the-Loop', detail: 'Menyusun alternatif keputusan lengkap dengan sitasi objek dan batasan data.', targetCenter: 'ai-analyst' },
      { code: 'EIC-12', title: 'Management Review', actor: 'CEO / CFO / COO', ruleOrEngine: 'Governance Review', detail: 'Peninjauan opsi strategis dan keselarasan dengan risk appetite perusahaan.', targetCenter: 'executive' },
      { code: 'EIC-13', title: 'Decision Approval', actor: 'Decision Register', ruleOrEngine: 'RULE-SEC-001 SoD', detail: 'Otorisasi resmi keputusan strategis tercatat permanen pada Decision Register.', targetCenter: 'workflows' },
      { code: 'EIC-14', title: 'Action Execution', actor: 'Action Engine', ruleOrEngine: 'SLA & Owner', detail: 'Konversi keputusan menjadi Action Plan operasional dengan penanggung jawab dan tenggat.', targetCenter: 'executive' },
      { code: 'EIC-15', title: 'Outcome Monitoring', actor: 'Performance & Audit', ruleOrEngine: 'Evidence Tracking', detail: 'Pemantauan progres persentase eksekusi beserta dokumen bukti penyelesaian.', targetCenter: 'audit' },
      { code: 'EIC-16', title: 'Learning & Review', actor: 'Board & Audit', ruleOrEngine: 'Post-Decision Review', detail: 'Membandingkan Expected Outcome vs Actual Outcome untuk kalibrasi ke depan.', targetCenter: 'executive' },
    ],
  },
  {
    id: 'p2p',
    title: '02. Procure-to-Pay (P2P) Lintas Domain',
    subtitle: 'Integrasi pengadaan dari Purchase Requisition hingga GL Posting dan Executive Intelligence',
    prdRef: 'PRD Bagian VII §22.1',
    steps: [
      { code: 'P2P-01', title: 'Purchase Requisition', actor: 'Department Manager', ruleOrEngine: 'PR Intake', detail: 'Pengajuan kebutuhan barang/jasa beserta justifikasi dan alokasi Cost Center.', targetCenter: 'procurement' },
      { code: 'P2P-02', title: 'Budget Validation', actor: 'Budget Engine', ruleOrEngine: 'RULE-BUD-001', detail: 'Cek ketersediaan pagu: Approved - Actual - Committed - Obligation.', targetCenter: 'budget' },
      { code: 'P2P-03', title: 'Workflow Approval', actor: 'CFO / Approver', ruleOrEngine: 'RULE-SEC-001 SoD', detail: 'Persetujuan berjenjang dengan larangan self-approval oleh pengaju PR.', targetCenter: 'workflows' },
      { code: 'P2P-04', title: 'Supplier Selection', actor: 'Procurement Mgr', ruleOrEngine: 'Risk & Concentration', detail: 'Evaluasi RFQ, rating risiko pemasok, OTD %, dan batas konsentrasi belanja.', targetCenter: 'procurement' },
      { code: 'P2P-05', title: 'Purchase Order & Commit', actor: 'Procurement Control', ruleOrEngine: 'Budget Commitment', detail: 'Penerbitan PO resmi yang langsung mengikat komitmen pada pos anggaran terkait.', targetCenter: 'procurement' },
      { code: 'P2P-06', title: 'Goods / Service Receipt', actor: 'Warehouse / Ops', ruleOrEngine: 'GR Inspection', detail: 'Konfirmasi kuantitas dan kualitas penerimaan fisik barang atau jasa.', targetCenter: 'procurement' },
      { code: 'P2P-07', title: '3-Way Invoice Matching', actor: 'AP & Procurement', ruleOrEngine: 'RULE-PROC-001 (5%)', detail: 'Pencocokan PO vs GR vs Invoice; deviasi harga > 5% memicu PRICE_VARIANCE_FLAG.', targetCenter: 'procurement' },
      { code: 'P2P-08', title: 'AP & Tax Recognition', actor: 'Financial & Tax', ruleOrEngine: 'PPN & PPh 23', detail: 'Pengakuan Utang Usaha (AP), validasi Faktur Pajak Masukan, dan pemotongan PPh.', targetCenter: 'tax' },
      { code: 'P2P-09', title: 'Payment & Bank Recon', actor: 'Treasury Manager', ruleOrEngine: 'Payment Authority', detail: 'Eksekusi pembayaran via bank host-to-host dan rekonsiliasi mutasi kas.', targetCenter: 'treasury' },
      { code: 'P2P-10', title: 'GL Posting & Cost Update', actor: 'Financial & Cost', ruleOrEngine: 'RULE-FIN-001', detail: 'Posting jurnal double-entry seimbang serta pembaruan PPV dan Unit Cost.', targetCenter: 'financial' },
    ],
  },
  {
    id: 'r2r',
    title: '03. Record-to-Report (R2R) & Financial Closing',
    subtitle: 'Pengendalian siklus buku besar, rekonsiliasi, eliminasi intercompany, hingga laporan keuangan',
    prdRef: 'PRD Bagian VII §22.2',
    steps: [
      { code: 'R2R-01', title: 'Source Transactions', actor: 'All Subledgers', ruleOrEngine: 'AP / AR / Asset / Lease', detail: 'Transaksi operasional dari seluruh pusat dikumpulkan ke staging akuntansi.', targetCenter: 'data-foundation' },
      { code: 'R2R-02', title: 'Journal Generation', actor: 'Accounting Engine', ruleOrEngine: 'COA Mapping', detail: 'Pembentukan entri jurnal otomatis atau penyesuaian manual dengan entitas hukum.', targetCenter: 'financial' },
      { code: 'R2R-03', title: 'Double-Entry & Period Check', actor: 'Rules Engine', ruleOrEngine: 'RULE-FIN-001 & 002', detail: 'Memastikan Total Debit = Total Kredit dan periode belum dikunci (Period Lock).', targetCenter: 'financial' },
      { code: 'R2R-04', title: 'General Ledger Posting', actor: 'Controller', ruleOrEngine: 'Immutable Ledger', detail: 'Posting ke Buku Besar; koreksi hanya melalui jurnal pembalik atau penyesuaian.', targetCenter: 'financial' },
      { code: 'R2R-05', title: 'Cross-Module Reconciliation', actor: 'Finance & Tax', ruleOrEngine: 'Bank / Tax / Asset', detail: 'Rekonsiliasi saldo Bank, PPN e-Faktur, Depresiasi, dan Jadwal PSAK 116.', targetCenter: 'financial' },
      { code: 'R2R-06', title: 'Closing Checklist & Lock', actor: 'Controller / CFO', ruleOrEngine: 'Closing Gate', detail: 'Penyelesaian checklist penutupan buku dan penguncian periode akuntansi.', targetCenter: 'financial' },
      { code: 'R2R-07', title: 'Consolidation & Elimination', actor: 'Holding Finance', ruleOrEngine: 'Multi-Entity', detail: 'Translasi mata uang dan eliminasi transaksi antar entitas dalam grup holding.', targetCenter: 'financial' },
      { code: 'R2R-08', title: 'Financial Statements & EIC', actor: 'CFO & Board', ruleOrEngine: 'Traceable KPI', detail: 'Penerbitan Neraca, Laba Rugi, Rasio Likuiditas, dan umpan balik ke EIC.', targetCenter: 'executive' },
    ],
  },
  {
    id: 'budget',
    title: '04. Budget-to-Performance Control',
    subtitle: 'Siklus perencanaan anggaran, pengikatan komitmen, analisis BvA, dan pembaruan forecast EAC',
    prdRef: 'PRD Bagian VII §22.3',
    steps: [
      { code: 'BUD-01', title: 'Strategic & Assumption Setup', actor: 'CFO & FP&A', ruleOrEngine: 'Driver-Based', detail: 'Penetapan target pertumbuhan, asumsi kurs, inflasi material, dan batas CAPEX.', targetCenter: 'budget' },
      { code: 'BUD-02', title: 'Budget Development & Version', actor: 'Department Mgr', ruleOrEngine: 'Version Control', detail: 'Penyusunan pagu OPEX, COGS, dan CAPEX per Cost Center berversi.', targetCenter: 'budget' },
      { code: 'BUD-03', title: 'Review & Approval Lock', actor: 'Finance & Mgmt', ruleOrEngine: 'Approval Matrix', detail: 'Otorisasi anggaran resmi oleh manajemen sebelum dipublikasikan.', targetCenter: 'workflows' },
      { code: 'BUD-04', title: 'Commitment Control Gate', actor: 'Budget Engine', ruleOrEngine: 'Available Check', detail: 'Pemblokiran atau penandaan override saat PR/PO melebihi sisa pagu tersedia.', targetCenter: 'procurement' },
      { code: 'BUD-05', title: 'Actual & BvA Variance', actor: 'Cost & Budget', ruleOrEngine: 'BvA Engine', detail: 'Perbandingan Realisasi Aktual + Komitmen terhadap Approved Budget.', targetCenter: 'budget' },
      { code: 'BUD-06', title: 'EAC Forecast & Transfer', actor: 'CFO / Controller', ruleOrEngine: 'EAC & Reallocation', detail: 'Pembaruan Estimate at Completion dan realokasi pagu antar Cost Center.', targetCenter: 'budget' },
    ],
  },
  {
    id: 'asset',
    title: '05. Fixed Asset Lifecycle (Multi-Book)',
    subtitle: 'Dari perencanaan CAPEX, multi-book depresiasi akuntansi/fiskal, pemeliharaan IoT, hingga pelepasan',
    prdRef: 'PRD Bagian VII §22.4',
    steps: [
      { code: 'AST-01', title: 'Asset Planning & Budget', actor: 'Dept & Budget', ruleOrEngine: 'CAPEX Check', detail: 'Perencanaan kebutuhan mesin/aset dan verifikasi ketersediaan anggaran CAPEX.', targetCenter: 'budget' },
      { code: 'AST-02', title: 'Acquisition & Capitalization', actor: 'Procurement & Asset', ruleOrEngine: 'Threshold & CIP', detail: 'Pengadaan, inspeksi penerimaan, dan kapitalisasi biaya perolehan aset.', targetCenter: 'fixed-assets' },
      { code: 'AST-03', title: 'Multi-Book Registration', actor: 'Asset Manager', ruleOrEngine: 'QR & Multi-Book', detail: 'Pencatatan Financial Book (PSAK) terpisah dari Tax Book (Fiskal Residu 0).', targetCenter: 'fixed-assets' },
      { code: 'AST-04', title: 'Depreciation Calculation', actor: 'Calc Engine', ruleOrEngine: 'SL / DDB / UOP', detail: 'Kalkulasi jadwal penyusutan deterministik per buku akuntansi dan pajak.', targetCenter: 'fixed-assets' },
      { code: 'AST-05', title: 'Maintenance & IoT Downtime', actor: 'Plant Ops', ruleOrEngine: 'SCADA Telemetry', detail: 'Pencatatan Work Order preventif/korektif, biaya perbaikan, dan jam downtime.', targetCenter: 'fixed-assets' },
      { code: 'AST-06', title: 'Impairment / Disposal', actor: 'Asset & Finance', ruleOrEngine: 'Gain/Loss Calc', detail: 'Evaluasi penggantian aset kritis, penghapusan buku, dan jurnal laba/rugi pelepasan.', targetCenter: 'executive' },
    ],
  },
  {
    id: 'lease',
    title: '06. Lease Accounting Lifecycle (PSAK 116)',
    subtitle: 'Identifikasi kontrak sewa, penentuan IBR, nilai kini Liabilitas & ROU Asset, hingga pengungkapan',
    prdRef: 'PRD Bagian VII §22.5',
    steps: [
      { code: 'LSE-01', title: 'Contract Intake & Parsing', actor: 'Legal / Procurement', ruleOrEngine: 'Contract Registry', detail: 'Pencatatan kontrak properti, gudang, atau armada kendaraan beserta klausul opsi.', targetCenter: 'leases' },
      { code: 'LSE-02', title: 'Lease Identification & Term', actor: 'Lease Accountant', ruleOrEngine: 'PSAK 116 Test', detail: 'Penilaian aset identifikasian, hak kendali, dan jangka waktu sewa non-cancellable.', targetCenter: 'leases' },
      { code: 'LSE-03', title: 'IBR Discount Rate', actor: 'Treasury & Lease', ruleOrEngine: 'IBR Curve', detail: 'Pemilihan Incremental Borrowing Rate sesuai tenor, mata uang, dan entitas.', targetCenter: 'leases' },
      { code: 'LSE-04', title: 'Initial Measurement (PV)', actor: 'Calc Engine', ruleOrEngine: 'CALC-LEASE-001', detail: 'Kalkulasi Nilai Kini Liabilitas Sewa dan Aset Hak Guna (ROU Asset) awal.', targetCenter: 'leases' },
      { code: 'LSE-05', title: 'Amortization & ROU Dep.', actor: 'Calc Engine', ruleOrEngine: 'Effective Interest', detail: 'Jadwal akresi bunga periodik, reduksi pokok liabilitas, dan depresiasi ROU.', targetCenter: 'leases' },
      { code: 'LSE-06', title: 'Modification & Disclosure', actor: 'Controller', ruleOrEngine: 'Maturity Analysis', detail: 'Remeasurement modifikasi kontrak serta rekonsiliasi jurnal dan catatan kaki.', targetCenter: 'financial' },
    ],
  },
  {
    id: 'tax',
    title: '07. Tax Compliance & Fiscal Bridge (Indonesia)',
    subtitle: 'Perhitungan berbasis aturan berversi, rekonsiliasi fiskal PPh Badan, PPN e-Faktur, dan pelaporan',
    prdRef: 'PRD Bagian VII §22.6',
    steps: [
      { code: 'TAX-01', title: 'Transaction Tax Mapping', actor: 'Tax Engine', ruleOrEngine: 'PPN / PPh 21/23/4(2)', detail: 'Klasifikasi transaksi AP/AR/Payroll/Sewa terhadap kode objek pajak.', targetCenter: 'tax' },
      { code: 'TAX-02', title: 'Effective-Dated Rule Lookup', actor: 'Tax Governance', ruleOrEngine: 'PMK 131/2024 · HPP', detail: 'Mengambil tarif pajak resmi berversi sesuai tanggal transaksi (tanpa hardcode).', targetCenter: 'tax' },
      { code: 'TAX-03', title: 'Fiscal Reconciliation Bridge', actor: 'Tax Manager', ruleOrEngine: 'CALC-TAX-001', detail: 'Menghitung Laba Fiskal = Laba Komersial + Beda Tetap + Beda Temporer.', targetCenter: 'tax' },
      { code: 'TAX-04', title: 'GL vs e-Faktur Reconciliation', actor: 'Tax & Controller', ruleOrEngine: 'IC-TAX-REC', detail: 'Memastikan pajak terutang pada SPT Masa cocok 100% dengan saldo GL.', targetCenter: 'tax' },
      { code: 'TAX-05', title: 'Approval & Official Record', actor: 'Controller / CFO', ruleOrEngine: 'Audit Evidence', detail: 'Persetujuan SPT dan pencatatan bukti pelaporan resmi beserta arsip audit.', targetCenter: 'tax' },
    ],
  },
  {
    id: 'risk-ai',
    title: '08. Enterprise Risk-to-Action & AI Orchestration',
    subtitle: 'Pemantauan KRI lintas objek, pengujian kontrol internal, serta tata kelola AI Multi-Agent',
    prdRef: 'PRD Bagian VII §22.7 & IX §24.3',
    steps: [
      { code: 'RSK-01', title: 'Risk & KRI Detection', actor: 'Risk Engine', ruleOrEngine: 'KRI Threshold', detail: 'Deteksi risiko operasional, konsentrasi pemasok, pajak, atau likuiditas.', targetCenter: 'risk' },
      { code: 'RSK-02', title: 'Inherent & Residual Scoring', actor: 'Risk Manager', ruleOrEngine: 'L × I & Control %', detail: 'Penilaian skor inheren (1-25) dan reduksi oleh efektivitas kontrol internal.', targetCenter: 'risk' },
      { code: 'RSK-03', title: 'Internal Control Testing', actor: 'Internal Auditor', ruleOrEngine: 'Preventive/Detective', detail: 'Pengujian kepatuhan kontrol berkala dan identifikasi kontrol defisien.', targetCenter: 'risk' },
      { code: 'AI-01', title: 'AI Intent & Auth Check', actor: 'Orchestrator Agent', ruleOrEngine: 'RBAC Context', detail: 'Klasifikasi kueri pengguna dan verifikasi cakupan entitas/peran aktif.', targetCenter: 'ai-analyst' },
      { code: 'AI-02', title: 'Grounded Data & Calc Synthesis', actor: 'Domain Agents', ruleOrEngine: 'Gemini 4 Hydrogen', detail: 'Mengambil fakta terotorisasi dari SQLite dan hasil Calculation Engine.', targetCenter: 'ai-analyst' },
      { code: 'AI-03', title: 'Evidence Citation & Human Gate', actor: 'Management', ruleOrEngine: 'Human-in-the-Loop', detail: 'Menyajikan fakta, asumsi, dan rekomendasi yang wajib disetujui manusia.', targetCenter: 'workflows' },
    ],
  },
];

const ARCHITECTURE_LAYERS = [
  {
    layer: 'Lapisan 7 · Decision Intelligence Layer',
    name: 'Executive Intelligence Center (EIC)',
    color: 'sky',
    modules: [
      { label: 'Executive Overview & Health', target: 'executive' as CenterId },
      { label: 'Cross-Domain Root Cause', target: 'executive' as CenterId },
      { label: 'What-If Scenario Simulator', target: 'executive' as CenterId },
      { label: 'Decision & Action Register', target: 'executive' as CenterId },
      { label: 'AI Executive Analyst', target: 'ai-analyst' as CenterId },
    ],
  },
  {
    layer: 'Lapisan 6 · 9 Enterprise Domain Centers (Operations & Control)',
    name: 'Sembilan Pusat Operasional Terpadu pada Satu Fondasi Data',
    color: 'indigo',
    modules: [
      { label: '01. Financial Control', target: 'financial' as CenterId },
      { label: '02. Cost Intelligence', target: 'cost' as CenterId },
      { label: '03. Budget Management', target: 'budget' as CenterId },
      { label: '04. Procurement Control', target: 'procurement' as CenterId },
      { label: '05. Fixed Assets', target: 'fixed-assets' as CenterId },
      { label: '06. Lease PSAK 116', target: 'leases' as CenterId },
      { label: '07. Treasury & Liquidity', target: 'treasury' as CenterId },
      { label: '08. Tax Compliance (ID)', target: 'tax' as CenterId },
      { label: '09. Enterprise Risk', target: 'risk' as CenterId },
    ],
  },
  {
    layer: 'Lapisan 5 · Semantic & Structural Model',
    name: 'Enterprise Ontology Engine & Relationship Graph',
    color: 'cyan',
    modules: [
      { label: 'Object Type Registry', target: 'graph' as CenterId },
      { label: 'Multi-Hop Relationship Graph', target: 'graph' as CenterId },
      { label: 'Data Lineage & Provenance', target: 'data-foundation' as CenterId },
      { label: 'Multi-Company Master Data', target: 'financial' as CenterId },
    ],
  },
  {
    layer: 'Lapisan 4 · Deterministic Execution Core',
    name: 'Business Logic, Calculation Engine & Workflow Governance',
    color: 'emerald',
    modules: [
      { label: 'Deterministic Formula Engine', target: 'calculations' as CenterId },
      { label: 'Business Rules Guard', target: 'calculations' as CenterId },
      { label: 'Approval Matrix & SoD', target: 'workflows' as CenterId },
      { label: 'Append-Only Audit Trail', target: 'audit' as CenterId },
    ],
  },
  {
    layer: 'Lapisan 3 · Data Integration & Source Systems',
    name: 'Enterprise Data Foundation & External Connectors',
    color: 'slate',
    modules: [
      { label: 'SAP S/4HANA ERP', target: 'data-foundation' as CenterId },
      { label: 'Core Banking ISO 20022', target: 'treasury' as CenterId },
      { label: 'DJP e-Faktur & e-Bupot', target: 'tax' as CenterId },
      { label: 'Plant SCADA IoT Telemetry', target: 'fixed-assets' as CenterId },
      { label: 'Idempotent Staging Pipeline', target: 'data-foundation' as CenterId },
    ],
  },
];

function downloadSvgElement(svgEl: SVGSVGElement | null, filename: string) {
  if (!svgEl) return;
  const serializer = new XMLSerializer();
  const source = serializer.serializeToString(svgEl);
  const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function FrameworkAndWorkflowsView({ onNavigate }: Props) {
  const [activeTab, setActiveTab] = useState<'framework' | 'workflows'>('framework');
  const [selectedWfId, setSelectedWfId] = useState<string>('exec-loop');
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(0);

  const frameworkSvgRef = useRef<SVGSVGElement | null>(null);
  const workflowSvgRef = useRef<SVGSVGElement | null>(null);

  const activeWorkflow = WORKFLOW_DEFINITIONS.find((w) => w.id === selectedWfId) || WORKFLOW_DEFINITIONS[0];
  const activeStep = activeWorkflow.steps[selectedStepIdx] || activeWorkflow.steps[0];

  // Layout coordinates for Workflow SVG Flowchart (4 columns per row, serpentine flow)
  const wfCols = 4;
  const wfRows = Math.ceil(activeWorkflow.steps.length / wfCols);
  const svgW = 980;
  const svgH = Math.max(240, wfRows * 124 + 44);

  const stepCoords = activeWorkflow.steps.map((_, idx) => {
    const row = Math.floor(idx / wfCols);
    const colInRow = idx % wfCols;
    // Serpentine (left-to-right on even rows, right-to-left on odd rows) for clear continuous process flow
    const col = row % 2 === 0 ? colInRow : wfCols - 1 - colInRow;
    const x = 34 + col * 238;
    const y = 28 + row * 122;
    return { x, y, w: 204, h: 78 };
  });

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="System Blueprint · Architecture & Workflows"
        title="Enterprise Framework & Workflows"
        subtitle="Arsitektur berlapis Ontology-First EIOS dan diagram alur proses end-to-end."
        actions={
          <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800">
            <button
              onClick={() => setActiveTab('framework')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === 'framework'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Arsitektur
            </button>
            <button
              onClick={() => setActiveTab('workflows')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === 'workflows'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Workflow className="w-3.5 h-3.5" />
              8 Workflows
            </button>
          </div>
        }
      />

      {/* Visual Reference Renders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-900 overflow-hidden">
          <div className="relative aspect-video bg-gradient-to-br from-slate-900 via-sky-950 to-slate-950">
            <img
              src="/src/assets/images/eios_architecture_blueprint_1796563609014.jpg"
              alt="Ilustrasi Isometrik Arsitektur Enterprise Intelligence OS"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent flex flex-col justify-end p-4">
              <div className="text-[11px] font-mono text-sky-300">EIOS Architectural Model</div>
              <div className="text-sm font-semibold text-white">
                One Enterprise — One Data Foundation — One Ontology
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-1">
                ERP, perbankan, pajak, dan IoT dalam satu ontologi & kecerdasan keputusan.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-900 overflow-hidden">
          <div className="relative aspect-video bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950">
            <img
              src="/src/assets/images/eios_workflow_orchestration_1796563609438.jpg"
              alt="Ilustrasi Orkestrasi Workflow Lintas Domain EIOS"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent flex flex-col justify-end p-4">
              <div className="text-[11px] font-mono text-sky-300">Cross-Domain Orchestration</div>
              <div className="text-sm font-semibold text-white">
                Governed Workflows · Deterministic Calculations · Human-in-the-Loop
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-1">
                Validasi aturan bisnis, kontrol anggaran, pemisahan tugas (SoD), dan audit trail.
              </p>
            </div>
          </div>
        </div>
      </div>

      {activeTab === 'framework' && (
        <div className="space-y-4">
          {/* Interactive SVG Master Framework Blueprint */}
          <Panel
            title="Diagram Arsitektur Konseptual (Ontology-First EIOS)"
            subtitle="Blueprint 5 lapisan utama — klik Download SVG untuk menyimpan"
            rightSlot={
              <button
                onClick={() => downloadSvgElement(frameworkSvgRef.current, 'EIOS-Master-Architecture-Framework.svg')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download SVG
              </button>
            }
          >
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-[#0B1120] p-3">
              <svg
                ref={frameworkSvgRef}
                viewBox="0 0 1080 760"
                className="w-full min-w-[840px] h-auto"
                xmlns="http://www.w3.org/2000/svg"
              >
                <defs>
                  <marker id="fw-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
                  </marker>
                </defs>
                <rect width="1080" height="760" fill="#0B1120" rx="8" />

                {/* Layer 1: Executive Intelligence Center */}
                <rect x="30" y="24" width="1020" height="106" rx="8" fill="#0c2544" stroke="#0284c7" strokeWidth="1.5" />
                <text x="50" y="48" fill="#38bdf8" fontSize="12" fontFamily="monospace" fontWeight="700">
                  LAYER 3 · EXECUTIVE DECISION INTELLIGENCE (EXECUTIVE INTELLIGENCE CENTER)
                </text>
                {[
                  'Executive Overview',
                  'Root Cause Intelligence',
                  'Financial Impact Mapping',
                  'Scenario Simulator',
                  'Decision & Action Register',
                  'AI Executive Analyst',
                ].map((item, i) => (
                  <g key={item} transform={`translate(${50 + i * 164}, 62)`}>
                    <rect width="152" height="48" rx="5" fill="#111827" stroke="#0369a1" strokeWidth="1" />
                    <text x="76" y="28" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="600">
                      {item}
                    </text>
                  </g>
                ))}

                {/* Connector Arrows */}
                {[180, 360, 540, 720, 900].map((cx) => (
                  <line key={cx} x1={cx} y1="156" x2={cx} y2="134" stroke="#38bdf8" strokeWidth="1.5" markerEnd="url(#fw-arrow)" />
                ))}

                {/* Layer 2: 9 Enterprise Domain Centers */}
                <rect x="30" y="160" width="1020" height="148" rx="8" fill="#111a2e" stroke="#4f46e5" strokeWidth="1.5" />
                <text x="50" y="184" fill="#a5b4fc" fontSize="12" fontFamily="monospace" fontWeight="700">
                  LAYER 1 · 9 ENTERPRISE DOMAIN CENTERS (OPERATIONAL &amp; FINANCIAL CONTROL)
                </text>
                {[
                  { code: '01', name: 'Financial Control', sub: 'GL · AP/AR · Closing' },
                  { code: '02', name: 'Cost Intelligence', sub: 'ABC · BEP · Variance' },
                  { code: '03', name: 'Budget Mgmt', sub: 'Commitment · BvA · EAC' },
                  { code: '04', name: 'Procurement', sub: 'PR · PO · 3-Way Match' },
                  { code: '05', name: 'Fixed Assets', sub: 'Multi-Book · Maint/IoT' },
                  { code: '06', name: 'Lease PSAK 116', sub: 'PV Liability · ROU' },
                  { code: '07', name: 'Treasury & Cash', sub: 'Cash Pool · CCC · Debt' },
                  { code: '08', name: 'Tax Compliance', sub: 'PPN/PPh · Fiscal Bridge' },
                  { code: '09', name: 'Enterprise Risk', sub: 'Heatmap · KRI · Controls' },
                ].map((d, i) => {
                  const col = i % 5;
                  const row = Math.floor(i / 5);
                  const bx = 50 + col * 198;
                  const by = 198 + row * 52;
                  return (
                    <g key={d.code} transform={`translate(${bx}, ${by})`}>
                      <rect width="186" height="44" rx="5" fill="#0f172a" stroke="#6366f1" strokeWidth="1" />
                      <text x="10" y="18" fill="#c7d2fe" fontSize="11" fontWeight="700">
                        {d.code}. {d.name}
                      </text>
                      <text x="10" y="34" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                        {d.sub}
                      </text>
                    </g>
                  );
                })}

                {/* Connector Arrows */}
                {[180, 360, 540, 720, 900].map((cx) => (
                  <line key={cx} x1={cx} y1="334" x2={cx} y2="312" stroke="#38bdf8" strokeWidth="1.5" markerEnd="url(#fw-arrow)" />
                ))}

                {/* Layer 3: Ontology & Relationship Graph */}
                <rect x="30" y="338" width="1020" height="96" rx="8" fill="#0d2329" stroke="#0891b2" strokeWidth="1.5" />
                <text x="50" y="362" fill="#22d3ee" fontSize="12" fontFamily="monospace" fontWeight="700">
                  LAYER 2A · ENTERPRISE ONTOLOGY ENGINE &amp; RELATIONSHIP GRAPH
                </text>
                {[
                  'Object Types (18 Entities)',
                  'Properties & Schema Version',
                  'Multi-Hop Relationship Graph',
                  'Upstream/Downstream Lineage',
                  'Cross-Domain Traceability',
                ].map((item, i) => (
                  <g key={item} transform={`translate(${50 + i * 198}, 376)`}>
                    <rect width="186" height="42" rx="5" fill="#0f172a" stroke="#06b6d4" strokeWidth="1" />
                    <text x="93" y="25" textAnchor="middle" fill="#cffafe" fontSize="11" fontWeight="600">
                      {item}
                    </text>
                  </g>
                ))}

                {/* Connector Arrows */}
                {[220, 540, 860].map((cx) => (
                  <line key={cx} x1={cx} y1="460" x2={cx} y2="438" stroke="#38bdf8" strokeWidth="1.5" markerEnd="url(#fw-arrow)" />
                ))}

                {/* Layer 4: Deterministic Logic, Calculation, Workflow & Governance */}
                <rect x="30" y="464" width="1020" height="122" rx="8" fill="#0c231c" stroke="#10b981" strokeWidth="1.5" />
                <text x="50" y="488" fill="#34d399" fontSize="12" fontFamily="monospace" fontWeight="700">
                  LAYER 2B · BUSINESS LOGIC, DETERMINISTIC CALCULATION, WORKFLOW &amp; GOVERNANCE
                </text>
                {[
                  { t: 'Calculation Engine', s: 'Double-Entry · PSAK 116 · Tax' },
                  { t: 'Business Rules Engine', s: 'Period Lock · Budget · 3-Way' },
                  { t: 'Workflow & Action Engine', s: 'Approvals · SLA · Escalation' },
                  { t: 'Security & Governance', s: 'SoD Guard · RBAC · Audit Log' },
                ].map((item, i) => (
                  <g key={item.t} transform={`translate(${50 + i * 248}, 504)`}>
                    <rect width="234" height="62" rx="5" fill="#0f172a" stroke="#10b981" strokeWidth="1" />
                    <text x="117" y="26" textAnchor="middle" fill="#d1fae5" fontSize="12" fontWeight="700">
                      {item.t}
                    </text>
                    <text x="117" y="45" textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                      {item.s}
                    </text>
                  </g>
                ))}

                {/* Connector Arrows */}
                {[220, 540, 860].map((cx) => (
                  <line key={cx} x1={cx} y1="612" x2={cx} y2="590" stroke="#38bdf8" strokeWidth="1.5" markerEnd="url(#fw-arrow)" />
                ))}

                {/* Layer 5: Enterprise Data Foundation & Source Systems */}
                <rect x="30" y="616" width="1020" height="120" rx="8" fill="#182032" stroke="#64748b" strokeWidth="1.5" />
                <text x="50" y="640" fill="#cbd5e1" fontSize="12" fontFamily="monospace" fontWeight="700">
                  LAYER 0 · ENTERPRISE DATA FOUNDATION &amp; EXTERNAL SOURCE CONNECTORS
                </text>
                {[
                  { t: 'SAP S/4HANA ERP', s: 'GL · AP · AR · PO' },
                  { t: 'Core Banking API', s: 'ISO 20022 · Cash Pool' },
                  { t: 'DJP e-Faktur Gateway', s: 'PPN · PPh · NPWP' },
                  { t: 'Plant SCADA & IoT', s: 'Asset Downtime Stream' },
                  { t: 'Relational SQLite Core', s: 'ACID · FK · Audit WAL' },
                ].map((item, i) => (
                  <g key={item.t} transform={`translate(${50 + i * 198}, 656)`}>
                    <rect width="186" height="60" rx="5" fill="#0f172a" stroke="#475569" strokeWidth="1" />
                    <text x="93" y="26" textAnchor="middle" fill="#f1f5f9" fontSize="11" fontWeight="700">
                      {item.t}
                    </text>
                    <text x="93" y="44" textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                      {item.s}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </Panel>

          {/* Interactive Clickable Layer Directory */}
          <Panel
            title="Navigasi Interaktif Framework EIOS"
            subtitle="Klik modul untuk membuka implementasi langsung"
          >
            <div className="space-y-3">
              {ARCHITECTURE_LAYERS.map((layer) => (
                <div
                  key={layer.layer}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono font-semibold text-sky-700 dark:text-sky-400">
                        {layer.layer}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {layer.name}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {layer.modules.map((m) => (
                      <button
                        key={m.label}
                        onClick={() => onNavigate(m.target)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:border-sky-500 text-slate-800 dark:text-slate-200 transition-colors"
                      >
                        <span>{m.label}</span>
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {activeTab === 'workflows' && (
        <div className="space-y-4">
          {/* Workflow Selector */}
          <div className="flex flex-wrap gap-1.5">
            {WORKFLOW_DEFINITIONS.map((wf) => (
              <button
                key={wf.id}
                onClick={() => {
                  setSelectedWfId(wf.id);
                  setSelectedStepIdx(0);
                }}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  selectedWfId === wf.id
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-sky-500/60'
                }`}
              >
                {wf.title}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Interactive Serpentine SVG Workflow Flowchart */}
            <Panel
              className="xl:col-span-8"
              title={activeWorkflow.title}
              subtitle={`${activeWorkflow.subtitle} · Referensi: ${activeWorkflow.prdRef}`}
              rightSlot={
                <button
                  onClick={() => downloadSvgElement(workflowSvgRef.current, `EIOS-Workflow-${activeWorkflow.id}.svg`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download SVG
                </button>
              }
            >
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-[#0B1120] p-3">
                <svg
                  ref={workflowSvgRef}
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full min-w-[760px] h-auto"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <marker id="wf-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
                    </marker>
                  </defs>
                  <rect width={svgW} height={svgH} fill="#0B1120" rx="8" />

                  {/* Arrows connecting step i to step i+1 */}
                  {activeWorkflow.steps.map((_, idx) => {
                    if (idx === activeWorkflow.steps.length - 1) return null;
                    const a = stepCoords[idx];
                    const b = stepCoords[idx + 1];
                    const rowA = Math.floor(idx / wfCols);
                    const rowB = Math.floor((idx + 1) / wfCols);

                    if (rowA === rowB) {
                      const goingRight = b.x > a.x;
                      const x1 = goingRight ? a.x + a.w : a.x;
                      const x2 = goingRight ? b.x - 4 : b.x + b.w + 4;
                      const y = a.y + a.h / 2;
                      return (
                        <line
                          key={`edge-${idx}`}
                          x1={x1}
                          y1={y}
                          x2={x2}
                          y2={y}
                          stroke="#38bdf8"
                          strokeWidth="1.8"
                          markerEnd="url(#wf-arrow)"
                        />
                      );
                    } else {
                      // Vertical drop between serpentine rows
                      const x = a.x + a.w / 2;
                      return (
                        <line
                          key={`edge-${idx}`}
                          x1={x}
                          y1={a.y + a.h}
                          x2={x}
                          y2={b.y - 4}
                          stroke="#38bdf8"
                          strokeWidth="1.8"
                          markerEnd="url(#wf-arrow)"
                        />
                      );
                    }
                  })}

                  {/* Step Boxes */}
                  {activeWorkflow.steps.map((step, idx) => {
                    const c = stepCoords[idx];
                    const isSelected = idx === selectedStepIdx;
                    return (
                      <g
                        key={step.code}
                        transform={`translate(${c.x}, ${c.y})`}
                        onClick={() => setSelectedStepIdx(idx)}
                        className="cursor-pointer"
                      >
                        <rect
                          width={c.w}
                          height={c.h}
                          rx="6"
                          fill={isSelected ? '#0c2d48' : '#111827'}
                          stroke={isSelected ? '#38bdf8' : '#334155'}
                          strokeWidth={isSelected ? '2.2' : '1.2'}
                        />
                        <text x="12" y="20" fill="#38bdf8" fontSize="10" fontFamily="monospace" fontWeight="700">
                          {step.code} · {step.actor}
                        </text>
                        <text x="12" y="40" fill="#f1f5f9" fontSize="12" fontWeight="700">
                          {step.title.length > 25 ? `${step.title.slice(0, 23)}…` : step.title}
                        </text>
                        <text x="12" y="60" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                          {step.ruleOrEngine || 'Standard Step'}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Klik kotak tahapan mana pun pada diagram di atas untuk melihat detail aturan bisnis dan membuka modul terkait.
              </div>
            </Panel>

            {/* Step Inspector Panel */}
            <Panel
              className="xl:col-span-4"
              title={`Detail Tahapan: ${activeStep.code}`}
              subtitle={activeStep.title}
              rightSlot={<StatusLabel status={activeStep.actor} tone="info" />}
            >
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                    {activeStep.title}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeStep.detail}
                  </p>
                </div>

                <div className="p-3 rounded border border-slate-200 dark:border-slate-800 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      Kontrol & Engine Penegak
                    </div>
                    <div className="font-mono text-sky-700 dark:text-sky-400 mt-0.5">
                      {activeStep.ruleOrEngine || 'Verified Process Gate'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
                  <button
                    onClick={() => setSelectedStepIdx((prev) => Math.max(0, prev - 1))}
                    disabled={selectedStepIdx === 0}
                    className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>
                  <button
                    onClick={() => onNavigate(activeStep.targetCenter)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-sky-700 hover:bg-sky-800 text-white font-medium"
                  >
                    Buka Modul Terkait
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      setSelectedStepIdx((prev) => Math.min(activeWorkflow.steps.length - 1, prev + 1))
                    }
                    disabled={selectedStepIdx === activeWorkflow.steps.length - 1}
                    className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
