import React, { useEffect, useState } from 'react';
import {
  Building2,
  BookOpen,
  Wallet,
  ShoppingCart,
  Landmark,
  ShieldAlert,
  Upload,
  Plus,
  Trash2,
  Sliders,
  Eye,
  EyeOff,
  RotateCcw,
  ArrowRight,
  FileSpreadsheet,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { CenterId, formatCurrency, GlobalContextData, PersonaRole } from '../../types/eios';
import { DrillDownDrawer, FeedbackBanner, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';

interface Props {
  contextData: GlobalContextData;
  selectedEntityId: string;
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
  onRefreshContext: () => Promise<void> | void;
  onNavigate: (center: CenterId) => void;
}

type InputTab =
  | 'master'
  | 'financial'
  | 'cost-budget'
  | 'proc-asset'
  | 'lease-treasury'
  | 'tax-risk-exec'
  | 'batch-import';

const BATCH_SCHEMAS: Record<string, string[]> = {
  legal_entities: ['code', 'name', 'entity_type', 'currency', 'npwp'],
  suppliers: ['supplier_code', 'name', 'category', 'npwp', 'risk_rating', 'on_time_delivery_pct', 'contract_value_idr', 'total_spend_ytd_idr'],
  budgets: ['budget_code', 'name', 'entity_id', 'cost_center_id', 'category', 'fiscal_year', 'approved_amount', 'actual_amount', 'forecast_eac'],
  fixed_assets: ['asset_tag', 'name', 'category', 'entity_id', 'cost_center_id', 'acquisition_date', 'acquisition_cost', 'residual_value', 'useful_life_years', 'tax_useful_life_years', 'depreciation_method', 'condition_status'],
  bank_accounts: ['account_code', 'bank_name', 'account_number_masked', 'entity_id', 'currency', 'balance', 'restricted_balance', 'account_type'],
  enterprise_risks: ['risk_code', 'title', 'category', 'entity_id', 'likelihood', 'impact', 'control_effectiveness_pct', 'kri_name', 'kri_value', 'kri_threshold', 'mitigation_plan'],
};

function parseCsvToObjects(csvText: string): any[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  return lines.slice(1).map((line) => {
    const vals = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
    const obj: Record<string, any> = {};
    headers.forEach((h, i) => {
      const raw = vals[i] ?? '';
      if (raw !== '' && !Number.isNaN(Number(raw)) && !/^0\d+/.test(raw)) {
        obj[h] = Number(raw);
      } else {
        obj[h] = raw;
      }
    });
    return obj;
  });
}

export function DataInputCenter({
  contextData,
  selectedEntityId,
  role,
  currency,
  usdRate,
  onRefreshContext,
  onNavigate,
}: Props) {
  const [tab, setTab] = useState<InputTab>('master');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Reference lists loaded on demand for dropdowns (budgets, suppliers)
  const [budgets, setBudgets] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);

  // Workspace drawer (kept hidden unless user explicitly opens)
  const [workspaceDrawerOpen, setWorkspaceDrawerOpen] = useState(false);

  // Master: Legal Entity
  const [entCode, setEntCode] = useState('');
  const [entName, setEntName] = useState('');
  const [entType, setEntType] = useState<'HOLDING' | 'SUBSIDIARY'>('HOLDING');
  const [entCurrency, setEntCurrency] = useState('IDR');
  const [entNpwp, setEntNpwp] = useState('');

  // Master: Cost Center
  const [ccEntityId, setCcEntityId] = useState('');
  const [ccDeptName, setCcDeptName] = useState('');
  const [ccDeptCode, setCcDeptCode] = useState('');
  const [ccCode, setCcCode] = useState('');
  const [ccName, setCcName] = useState('');
  const [ccBehavior, setCcBehavior] = useState<'FIXED' | 'VARIABLE' | 'SEMI_VARIABLE'>('VARIABLE');

  // Master: Accounting Period
  const [perCode, setPerCode] = useState('');
  const [perYear, setPerYear] = useState('');
  const [perStart, setPerStart] = useState('');
  const [perEnd, setPerEnd] = useState('');

  // Financial: Multi-line Journal
  const [jEntityId, setJEntityId] = useState('');
  const [jPeriod, setJPeriod] = useState('');
  const [jDate, setJDate] = useState('');
  const [jType, setJType] = useState('MANUAL_ADJUSTMENT');
  const [jDesc, setJDesc] = useState('');
  const [jLines, setJLines] = useState<Array<{ accountId: string; costCenterId: string; debit: string; credit: string; memo: string }>>([
    { accountId: '', costCenterId: '', debit: '', credit: '', memo: '' },
    { accountId: '', costCenterId: '', debit: '', credit: '', memo: '' },
  ]);

  // Financial: AP/AR Invoice
  const [invNo, setInvNo] = useState('');
  const [invType, setInvType] = useState<'AP' | 'AR'>('AR');
  const [invEntityId, setInvEntityId] = useState('');
  const [invCounterparty, setInvCounterparty] = useState('');
  const [invDate, setInvDate] = useState('');
  const [invDueDate, setInvDueDate] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invPaid, setInvPaid] = useState('');

  // Budget
  const [budCode, setBudCode] = useState('');
  const [budName, setBudName] = useState('');
  const [budEntityId, setBudEntityId] = useState('');
  const [budCcId, setBudCcId] = useState('');
  const [budCategory, setBudCategory] = useState<'OPEX' | 'CAPEX' | 'COGS' | 'REVENUE'>('OPEX');
  const [budYear, setBudYear] = useState('');
  const [budApproved, setBudApproved] = useState('');
  const [budActual, setBudActual] = useState('');
  const [budEac, setBudEac] = useState('');

  // Product Costing & ABC
  const [prdCode, setPrdCode] = useState('');
  const [prdName, setPrdName] = useState('');
  const [prdEntityId, setPrdEntityId] = useState('');
  const [prdUnits, setPrdUnits] = useState('');
  const [prdPrice, setPrdPrice] = useState('');
  const [prdMat, setPrdMat] = useState('');
  const [prdLab, setPrdLab] = useState('');
  const [prdVarOh, setPrdVarOh] = useState('');
  const [prdFixOh, setPrdFixOh] = useState('');
  const [prdStdUnit, setPrdStdUnit] = useState('');

  const [abcCode, setAbcCode] = useState('');
  const [abcName, setAbcName] = useState('');
  const [abcEntityId, setAbcEntityId] = useState('');
  const [abcCcId, setAbcCcId] = useState('');
  const [abcDriver, setAbcDriver] = useState('');
  const [abcPoolCost, setAbcPoolCost] = useState('');
  const [abcVolume, setAbcVolume] = useState('');
  const [abcUnitLabel, setAbcUnitLabel] = useState('');

  // Procurement: Supplier & PO
  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');
  const [supCategory, setSupCategory] = useState('');
  const [supNpwp, setSupNpwp] = useState('');
  const [supRisk, setSupRisk] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('LOW');
  const [supOtd, setSupOtd] = useState('');
  const [supContract, setSupContract] = useState('');

  const [poSupId, setPoSupId] = useState('');
  const [poBudId, setPoBudId] = useState('');
  const [poDesc, setPoDesc] = useState('');
  const [poStdPrice, setPoStdPrice] = useState('');
  const [poActPrice, setPoActPrice] = useState('');
  const [poQty, setPoQty] = useState('');
  const [poDate, setPoDate] = useState('');

  // Fixed Asset
  const [astTag, setAstTag] = useState('');
  const [astName, setAstName] = useState('');
  const [astCat, setAstCat] = useState('');
  const [astEntityId, setAstEntityId] = useState('');
  const [astCcId, setAstCcId] = useState('');
  const [astAcqDate, setAstAcqDate] = useState('');
  const [astCost, setAstCost] = useState('');
  const [astResid, setAstResid] = useState('');
  const [astLife, setAstLife] = useState('');
  const [astTaxLife, setAstTaxLife] = useState('');
  const [astMethod, setAstMethod] = useState<'STRAIGHT_LINE' | 'DOUBLE_DECLINING' | 'UNITS_OF_PRODUCTION'>('STRAIGHT_LINE');
  const [astCond, setAstCond] = useState<'GOOD' | 'FAIR' | 'DEGRADED' | 'CRITICAL'>('GOOD');

  // Lease PSAK 116
  const [lseEntityId, setLseEntityId] = useState('');
  const [lseLessor, setLseLessor] = useState('');
  const [lseDesc, setLseDesc] = useState('');
  const [lseCat, setLseCat] = useState('');
  const [lseMonths, setLseMonths] = useState('');
  const [lseFreq, setLseFreq] = useState<'ANNUAL' | 'QUARTERLY' | 'MONTHLY'>('ANNUAL');
  const [lsePay, setLsePay] = useState('');
  const [lseIbr, setLseIbr] = useState('');
  const [lseIdc, setLseIdc] = useState('');

  // Treasury: Bank & Debt
  const [bnkCode, setBnkCode] = useState('');
  const [bnkName, setBnkName] = useState('');
  const [bnkNum, setBnkNum] = useState('');
  const [bnkEntityId, setBnkEntityId] = useState('');
  const [bnkCurrency, setBnkCurrency] = useState('IDR');
  const [bnkBalance, setBnkBalance] = useState('');
  const [bnkRestricted, setBnkRestricted] = useState('');
  const [bnkType, setBnkType] = useState('OPERATING');

  const [dbtCode, setDbtCode] = useState('');
  const [dbtLender, setDbtLender] = useState('');
  const [dbtEntityId, setDbtEntityId] = useState('');
  const [dbtPrincipal, setDbtPrincipal] = useState('');
  const [dbtRate, setDbtRate] = useState('');
  const [dbtMaturity, setDbtMaturity] = useState('');
  const [dbtDscrMin, setDbtDscrMin] = useState('');
  const [dbtDscrCur, setDbtDscrCur] = useState('');

  // Tax, Risk, Insight
  const [taxEntityId, setTaxEntityId] = useState('');
  const [taxType, setTaxType] = useState('PPN');
  const [taxPeriod, setTaxPeriod] = useState('');
  const [taxBase, setTaxBase] = useState('');
  const [taxAmt, setTaxAmt] = useState('');
  const [taxGlAmt, setTaxGlAmt] = useState('');
  const [taxDue, setTaxDue] = useState('');

  const [rskEntityId, setRskEntityId] = useState('');
  const [rskTitle, setRskTitle] = useState('');
  const [rskCat, setRskCat] = useState('Operational Risk');
  const [rskLike, setRskLike] = useState('3');
  const [rskImp, setRskImp] = useState('3');
  const [rskKriName, setRskKriName] = useState('');
  const [rskKriVal, setRskKriVal] = useState('');
  const [rskMitigation, setRskMitigation] = useState('');

  const [insEntityId, setInsEntityId] = useState('');
  const [insTitle, setInsTitle] = useState('');
  const [insSeverity, setInsSeverity] = useState<'CRITICAL' | 'HIGH' | 'MEDIUM' | 'OPPORTUNITY'>('HIGH');
  const [insImpactIdr, setInsImpactIdr] = useState('');
  const [insSummary, setInsSummary] = useState('');
  const [insRec, setInsRec] = useState('');

  // Batch Import (no template shown directly)
  const [batchTarget, setBatchTarget] = useState<string>('legal_entities');
  const [batchFormat, setBatchFormat] = useState<'JSON' | 'CSV'>('CSV');
  const [batchText, setBatchText] = useState('');
  const [batchIdemp, setBatchIdemp] = useState('');
  const [showSchemaGuide, setShowSchemaGuide] = useState(false);

  async function loadDropdownReferences() {
    try {
      const [bRes, pRes] = await Promise.all([
        apiRequest<any>('/budget/overview?entityId=ALL', { role }),
        apiRequest<any>('/procurement/overview?entityId=ALL', { role }),
      ]);
      setBudgets(bRes.budgets || []);
      setSuppliers(pRes.suppliers || []);
    } catch {
      // Ignore transient load error
    }
  }

  useEffect(() => {
    loadDropdownReferences();
  }, [role, contextData.entities.length]);

  useEffect(() => {
    if (selectedEntityId !== 'ALL') {
      setCcEntityId((v) => v || selectedEntityId);
      setJEntityId((v) => v || selectedEntityId);
      setInvEntityId((v) => v || selectedEntityId);
      setBudEntityId((v) => v || selectedEntityId);
      setPrdEntityId((v) => v || selectedEntityId);
      setAbcEntityId((v) => v || selectedEntityId);
      setAstEntityId((v) => v || selectedEntityId);
      setLseEntityId((v) => v || selectedEntityId);
      setBnkEntityId((v) => v || selectedEntityId);
      setDbtEntityId((v) => v || selectedEntityId);
      setTaxEntityId((v) => v || selectedEntityId);
      setRskEntityId((v) => v || selectedEntityId);
      setInsEntityId((v) => v || selectedEntityId);
    }
  }, [selectedEntityId]);

  const entities = contextData.entities || [];
  const costCenters = contextData.costCenters || [];
  const periods = contextData.periods || [];
  const coaAccounts = contextData.coaAccounts || [];

  async function submitAction(fn: () => Promise<string>) {
    setSubmitting(true);
    setFeedback(null);
    try {
      const msg = await fn();
      setFeedback({ type: 'success', message: msg });
      await onRefreshContext();
      await loadDropdownReferences();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  // Journal calculations
  const totalDebit = jLines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCredit = jLines.reduce((s, l) => s + Number(l.credit || 0), 0);
  const journalBalanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.01;

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBatchText(text);
    if (file.name.toLowerCase().endsWith('.json')) {
      setBatchFormat('JSON');
    } else {
      setBatchFormat('CSV');
    }
  }

  async function handleBatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!batchText.trim()) {
      setFeedback({ type: 'error', message: 'Isi atau unggah data JSON/CSV terlebih dahulu.' });
      return;
    }
    await submitAction(async () => {
      let records: any[] = [];
      if (batchFormat === 'JSON') {
        const parsed = JSON.parse(batchText);
        records = Array.isArray(parsed) ? parsed : [parsed];
      } else {
        records = parseCsvToObjects(batchText);
      }
      if (!records.length) throw new Error('Data kosong atau format header/baris tidak valid.');
      const res = await apiRequest<any>('/input/import-batch', {
        method: 'POST',
        role,
        body: {
          targetType: batchTarget,
          records,
          idempotencyKey: batchIdemp.trim() || undefined,
        },
      });
      setBatchText('');
      setBatchIdemp('');
      return `Berhasil mengimpor ${res.records_processed} record ke ${res.target_type} (Batch ${res.id}).`;
    });
  }

  const tabs: Array<{ id: InputTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'master', label: 'Organisasi & Master', icon: Building2 },
    { id: 'financial', label: 'Keuangan & Jurnal', icon: BookOpen },
    { id: 'cost-budget', label: 'Biaya & Anggaran', icon: Wallet },
    { id: 'proc-asset', label: 'Pengadaan & Aset', icon: ShoppingCart },
    { id: 'lease-treasury', label: 'Sewa & Kas/Utang', icon: Landmark },
    { id: 'tax-risk-exec', label: 'Pajak, Risiko & Insight', icon: ShieldAlert },
    { id: 'batch-import', label: 'Impor Batch (CSV/JSON)', icon: Upload },
  ];

  const inputCls =
    'w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500';
  const labelCls = 'block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-0.5';
  const btnPrimaryCls =
    'inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap';

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Unified Data Entry · Master & Transaksi"
        title="Modul Input Data Enterprise"
        subtitle="Entri tervalidasi untuk entitas, jurnal, anggaran, pengadaan, aset, sewa, kas, pajak & risiko."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWorkspaceDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Sliders className="w-3.5 h-3.5" />
              Workspace
            </button>
            <button
              type="button"
              onClick={() => onNavigate('executive')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-sky-700 hover:bg-sky-800 text-white whitespace-nowrap"
            >
              Dashboard
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        }
      />

      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

      {/* Domain Navigation Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MASTER DATA */}
      {tab === 'master' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <Panel title="1. Input Entitas Hukum (Perusahaan)" subtitle="Langkah awal sebelum mencatat transaksi atau anggaran">
              <form
                onSubmit={(e) =>
                  (e.preventDefault(), false) ||
                  submitAction(async () => {
                    const res = await apiRequest<any>('/master/entities', {
                      method: 'POST',
                      role,
                      body: { code: entCode, name: entName, entityType: entType, currency: entCurrency, npwp: entNpwp },
                    });
                    setEntCode('');
                    setEntName('');
                    setEntNpwp('');
                    return `Entitas ${res.code} — ${res.name} berhasil ditambahkan.`;
                  })
                }
                className="space-y-3"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Kode Entitas</label>
                    <input value={entCode} onChange={(e) => setEntCode(e.target.value)} placeholder="Contoh: ENT-01" className={inputCls} required />
                  </div>
                  <div>
                    <label className={labelCls}>Tipe Entitas</label>
                    <select value={entType} onChange={(e) => setEntType(e.target.value as any)} className={inputCls}>
                      <option value="HOLDING">HOLDING (Induk)</option>
                      <option value="SUBSIDIARY">SUBSIDIARY (Anak)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Nama Perusahaan</label>
                  <input value={entName} onChange={(e) => setEntName(e.target.value)} placeholder="Masukkan nama legal entitas" className={inputCls} required />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Mata Uang Dasar</label>
                    <select value={entCurrency} onChange={(e) => setEntCurrency(e.target.value)} className={inputCls}>
                      <option value="IDR">IDR</option>
                      <option value="USD">USD</option>
                      <option value="SGD">SGD</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>NPWP</label>
                    <input value={entNpwp} onChange={(e) => setEntNpwp(e.target.value)} placeholder="00.000.000.0-000.000" className={inputCls} />
                  </div>
                </div>
                <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                  <Plus className="w-3.5 h-3.5" />
                  Simpan Entitas Hukum
                </button>
              </form>
            </Panel>

            <Panel title="2. Input Departemen & Cost Center" subtitle="Unit pertanggungjawaban biaya, aset, dan anggaran">
              <form
                onSubmit={(e) =>
                  (e.preventDefault(), false) ||
                  submitAction(async () => {
                    const res = await apiRequest<any>('/master/cost-centers', {
                      method: 'POST',
                      role,
                      body: {
                        entityId: ccEntityId,
                        departmentName: ccDeptName,
                        departmentCode: ccDeptCode,
                        code: ccCode,
                        name: ccName,
                        costBehavior: ccBehavior,
                      },
                    });
                    setCcDeptName('');
                    setCcDeptCode('');
                    setCcCode('');
                    setCcName('');
                    return `Cost Center ${res.code} berhasil disimpan.`;
                  })
                }
                className="space-y-3"
              >
                <div>
                  <label className={labelCls}>Pilih Entitas Hukum</label>
                  <select value={ccEntityId} onChange={(e) => setCcEntityId(e.target.value)} className={inputCls} required>
                    <option value="">-- Pilih Entitas --</option>
                    {entities.map((ent) => (
                      <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Kode Departemen</label>
                    <input value={ccDeptCode} onChange={(e) => setCcDeptCode(e.target.value)} placeholder="DEP-OPS" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Nama Departemen</label>
                    <input value={ccDeptName} onChange={(e) => setCcDeptName(e.target.value)} placeholder="Operasional / Keuangan" className={inputCls} required />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Kode Cost Center</label>
                    <input value={ccCode} onChange={(e) => setCcCode(e.target.value)} placeholder="CC-100" className={inputCls} required />
                  </div>
                  <div>
                    <label className={labelCls}>Perilaku Biaya</label>
                    <select value={ccBehavior} onChange={(e) => setCcBehavior(e.target.value as any)} className={inputCls}>
                      <option value="FIXED">FIXED</option>
                      <option value="VARIABLE">VARIABLE</option>
                      <option value="SEMI_VARIABLE">SEMI_VARIABLE</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Nama Cost Center</label>
                  <input value={ccName} onChange={(e) => setCcName(e.target.value)} placeholder="Nama pusat biaya" className={inputCls} required />
                </div>
                <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                  <Plus className="w-3.5 h-3.5" />
                  Simpan Cost Center
                </button>
              </form>
            </Panel>

            <Panel title="3. Tambah Periode Akuntansi" subtitle="Buka periode buku baru untuk pencatatan jurnal & pajak">
              <form
                onSubmit={(e) =>
                  (e.preventDefault(), false) ||
                  submitAction(async () => {
                    const res = await apiRequest<any>('/master/periods', {
                      method: 'POST',
                      role,
                      body: { periodCode: perCode, fiscalYear: perYear, startDate: perStart, endDate: perEnd },
                    });
                    setPerCode('');
                    setPerYear('');
                    setPerStart('');
                    setPerEnd('');
                    return `Periode akuntansi ${res.period_code} berhasil dibuka.`;
                  })
                }
                className="space-y-3"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Kode Periode (YYYY-MM)</label>
                    <input value={perCode} onChange={(e) => setPerCode(e.target.value)} placeholder="2027-01" className={inputCls} required />
                  </div>
                  <div>
                    <label className={labelCls}>Tahun Fiskal</label>
                    <input type="number" value={perYear} onChange={(e) => setPerYear(e.target.value)} placeholder="2027" className={inputCls} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Tanggal Mulai</label>
                    <input type="date" value={perStart} onChange={(e) => setPerStart(e.target.value)} className={inputCls} required />
                  </div>
                  <div>
                    <label className={labelCls}>Tanggal Akhir</label>
                    <input type="date" value={perEnd} onChange={(e) => setPerEnd(e.target.value)} className={inputCls} required />
                  </div>
                </div>
                <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                  <Plus className="w-3.5 h-3.5" />
                  Buka Periode Baru
                </button>
              </form>
            </Panel>
          </div>

          <Panel title="Data Master Terdaftar" subtitle={`${entities.length} Entitas Hukum · ${costCenters.length} Cost Center · ${periods.length} Periode`}>
            {entities.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada entitas perusahaan terdaftar. Gunakan formulir di atas untuk menambahkan entitas pertama Anda.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">Entitas Hukum</div>
                  {entities.map((ent) => (
                    <div key={ent.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="font-medium">{ent.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{ent.code} · {ent.currency} · NPWP {ent.npwp}</div>
                      </div>
                      <StatusLabel status={ent.entity_type} tone="info" />
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">Cost Centers</div>
                  {costCenters.length === 0 ? (
                    <div className="text-slate-500">Belum ada Cost Center terdaftar.</div>
                  ) : (
                    costCenters.map((cc) => (
                      <div key={cc.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <div>
                          <div className="font-medium">{cc.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{cc.code} · {cc.cost_behavior}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 2: FINANCIAL CONTROL */}
      {tab === 'financial' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <Panel
            className="xl:col-span-8"
            title="Input Jurnal Double-Entry Multi-Baris"
            subtitle="Validasi server: Total Debit harus sama dengan Total Kredit dan periode belum dikunci"
          >
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/financial/journals', {
                    method: 'POST',
                    role,
                    body: {
                      entityId: jEntityId,
                      periodCode: jPeriod,
                      entryDate: jDate || new Date().toISOString().slice(0, 10),
                      journalType: jType,
                      description: jDesc,
                      lines: jLines.map((l) => ({
                        accountId: l.accountId,
                        costCenterId: l.costCenterId || null,
                        debit: Number(l.debit || 0),
                        credit: Number(l.credit || 0),
                        memo: l.memo,
                      })),
                    },
                  });
                  setJDesc('');
                  setJLines([
                    { accountId: '', costCenterId: '', debit: '', credit: '', memo: '' },
                    { accountId: '', costCenterId: '', debit: '', credit: '', memo: '' },
                  ]);
                  return `Jurnal ${res.journal_no} berhasil diposting ke General Ledger.`;
                })
              }
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelCls}>Entitas Hukum</label>
                  <select value={jEntityId} onChange={(e) => setJEntityId(e.target.value)} className={inputCls} required>
                    <option value="">-- Pilih Entitas --</option>
                    {entities.map((ent) => (
                      <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Periode</label>
                  <select value={jPeriod} onChange={(e) => setJPeriod(e.target.value)} className={inputCls} required>
                    <option value="">-- Pilih Periode --</option>
                    {periods.map((p) => (
                      <option key={p.id} value={p.period_code}>
                        {p.period_code} {p.is_locked ? '(Terkunci)' : '(Terbuka)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Tanggal Transaksi</label>
                  <input type="date" value={jDate} onChange={(e) => setJDate(e.target.value)} className={inputCls} required />
                </div>
                <div>
                  <label className={labelCls}>Tipe Jurnal</label>
                  <select value={jType} onChange={(e) => setJType(e.target.value)} className={inputCls}>
                    <option value="MANUAL_ADJUSTMENT">MANUAL_ADJUSTMENT</option>
                    <option value="AUTO_REVENUE">AUTO_REVENUE</option>
                    <option value="ACCRUAL">ACCRUAL</option>
                    <option value="OPENING_BALANCE">OPENING_BALANCE</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={labelCls}>Deskripsi Jurnal</label>
                <input value={jDesc} onChange={(e) => setJDesc(e.target.value)} placeholder="Keterangan transaksi akuntansi" className={inputCls} required />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Baris Akun (Chart of Accounts)</span>
                  <button
                    type="button"
                    onClick={() => setJLines([...jLines, { accountId: '', costCenterId: '', debit: '', credit: '', memo: '' }])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    Tambah Baris
                  </button>
                </div>
                {jLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                    <div className="sm:col-span-4">
                      <select
                        value={line.accountId}
                        onChange={(e) => {
                          const next = [...jLines];
                          next[idx].accountId = e.target.value;
                          setJLines(next);
                        }}
                        className={inputCls}
                        required
                      >
                        <option value="">-- Akun COA --</option>
                        {coaAccounts.map((a) => (
                          <option key={a.id} value={a.id}>{a.account_code} — {a.account_name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <select
                        value={line.costCenterId}
                        onChange={(e) => {
                          const next = [...jLines];
                          next[idx].costCenterId = e.target.value;
                          setJLines(next);
                        }}
                        className={inputCls}
                      >
                        <option value="">Cost Center (Opsional)</option>
                        {costCenters
                          .filter((cc) => !jEntityId || cc.entity_id === jEntityId)
                          .map((cc) => (
                            <option key={cc.id} value={cc.id}>{cc.code}</option>
                          ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        placeholder="Debit (IDR)"
                        value={line.debit}
                        onChange={(e) => {
                          const next = [...jLines];
                          next[idx].debit = e.target.value;
                          setJLines(next);
                        }}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        placeholder="Kredit (IDR)"
                        value={line.credit}
                        onChange={(e) => {
                          const next = [...jLines];
                          next[idx].credit = e.target.value;
                          setJLines(next);
                        }}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-center gap-1">
                      <input
                        placeholder="Memo"
                        value={line.memo}
                        onChange={(e) => {
                          const next = [...jLines];
                          next[idx].memo = e.target.value;
                          setJLines(next);
                        }}
                        className={inputCls}
                      />
                      {jLines.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setJLines(jLines.filter((_, i) => i !== idx))}
                          className="p-1.5 text-rose-600 hover:bg-rose-500/10 rounded"
                          aria-label="Hapus baris"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex items-center gap-4 font-mono tabular-nums">
                  <span>Total Debit: <strong>{formatCurrency(totalDebit, currency, usdRate, false)}</strong></span>
                  <span>Total Kredit: <strong>{formatCurrency(totalCredit, currency, usdRate, false)}</strong></span>
                  <span className={journalBalanced ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                    {journalBalanced ? 'SEIMBANG' : 'BELUM SEIMBANG'}
                  </span>
                </div>
                <button type="submit" disabled={submitting} className={btnPrimaryCls}>
                  Posting Jurnal ke Ledger
                </button>
              </div>
            </form>
          </Panel>

          <Panel className="xl:col-span-4" title="Input Faktur AP / AR" subtitle="Catat tagihan pemasok (AP) atau piutang pelanggan (AR)">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/financial/invoices', {
                    method: 'POST',
                    role,
                    body: {
                      invoiceNo: invNo,
                      invoiceType: invType,
                      entityId: invEntityId,
                      counterpartyName: invCounterparty,
                      invoiceDate: invDate,
                      dueDate: invDueDate,
                      amountIdr: Number(invAmount),
                      paidIdr: Number(invPaid || 0),
                    },
                  });
                  setInvNo('');
                  setInvCounterparty('');
                  setInvAmount('');
                  setInvPaid('');
                  return `Faktur ${res.invoice_no} berhasil dicatat.`;
                })
              }
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Tipe Faktur</label>
                  <select value={invType} onChange={(e) => setInvType(e.target.value as any)} className={inputCls}>
                    <option value="AR">AR (Piutang)</option>
                    <option value="AP">AP (Utang)</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>No. Faktur</label>
                  <input value={invNo} onChange={(e) => setInvNo(e.target.value)} placeholder="Otomatis jika kosong" className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Entitas Hukum</label>
                <select value={invEntityId} onChange={(e) => setInvEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Nama Pelanggan / Vendor</label>
                <input value={invCounterparty} onChange={(e) => setInvCounterparty(e.target.value)} placeholder="Nama pihak lawan" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Tanggal Faktur</label>
                  <input type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} className={inputCls} required />
                </div>
                <div>
                  <label className={labelCls}>Jatuh Tempo</label>
                  <input type="date" value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} className={inputCls} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Nominal (IDR)</label>
                  <input type="number" value={invAmount} onChange={(e) => setInvAmount(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Terbayar (IDR)</label>
                  <input type="number" value={invPaid} onChange={(e) => setInvPaid(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Faktur
              </button>
            </form>
          </Panel>
        </div>
      )}

      {/* TAB 3: COST & BUDGET */}
      {tab === 'cost-budget' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <Panel title="1. Input Pagu Anggaran (Budget)" subtitle="Mengatur kontrol komitmen dan BvA per Cost Center">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/budget/create', {
                    method: 'POST',
                    role,
                    body: {
                      budgetCode: budCode,
                      name: budName,
                      entityId: budEntityId,
                      costCenterId: budCcId,
                      category: budCategory,
                      fiscalYear: Number(budYear || 2026),
                      approvedAmount: Number(budApproved),
                      actualAmount: Number(budActual || 0),
                      forecastEac: Number(budEac || budApproved),
                    },
                  });
                  setBudCode('');
                  setBudName('');
                  setBudApproved('');
                  setBudActual('');
                  setBudEac('');
                  return `Anggaran ${res.budget_code} berhasil dibuat.`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Hukum</label>
                <select value={budEntityId} onChange={(e) => setBudEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Cost Center</label>
                <select value={budCcId} onChange={(e) => setBudCcId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Cost Center --</option>
                  {costCenters
                    .filter((cc) => !budEntityId || cc.entity_id === budEntityId)
                    .map((cc) => (
                      <option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Kode Anggaran</label>
                  <input value={budCode} onChange={(e) => setBudCode(e.target.value)} placeholder="Otomatis jika kosong" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Kategori</label>
                  <select value={budCategory} onChange={(e) => setBudCategory(e.target.value as any)} className={inputCls}>
                    <option value="OPEX">OPEX</option>
                    <option value="CAPEX">CAPEX</option>
                    <option value="COGS">COGS</option>
                    <option value="REVENUE">REVENUE</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={labelCls}>Nama Pos Anggaran</label>
                <input value={budName} onChange={(e) => setBudName(e.target.value)} placeholder="Nama pos anggaran" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Tahun Fiskal</label>
                  <input type="number" value={budYear} onChange={(e) => setBudYear(e.target.value)} placeholder="2026" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Pagu Disetujui (IDR)</label>
                  <input type="number" value={budApproved} onChange={(e) => setBudApproved(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Realisasi Aktual (IDR)</label>
                  <input type="number" value={budActual} onChange={(e) => setBudActual(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Forecast EAC (IDR)</label>
                  <input type="number" value={budEac} onChange={(e) => setBudEac(e.target.value)} placeholder="Opsional" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Anggaran
              </button>
            </form>
          </Panel>

          <Panel title="2. Input Struktur Biaya Produk" subtitle="Untuk kalkulasi Unit Cost, Margin, dan Break-Even Point">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/cost/products', {
                    method: 'POST',
                    role,
                    body: {
                      productCode: prdCode,
                      productName: prdName,
                      entityId: prdEntityId,
                      unitsProduced: Number(prdUnits),
                      sellingPricePerUnit: Number(prdPrice),
                      directMaterialTotal: Number(prdMat || 0),
                      directLaborTotal: Number(prdLab || 0),
                      variableOverheadTotal: Number(prdVarOh || 0),
                      fixedOverheadTotal: Number(prdFixOh || 0),
                      standardUnitCost: Number(prdStdUnit || 0),
                    },
                  });
                  setPrdCode('');
                  setPrdName('');
                  setPrdUnits('');
                  setPrdPrice('');
                  setPrdMat('');
                  setPrdLab('');
                  setPrdVarOh('');
                  setPrdFixOh('');
                  setPrdStdUnit('');
                  return `Struktur biaya produk ${res.product_code} berhasil disimpan.`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Hukum</label>
                <select value={prdEntityId} onChange={(e) => setPrdEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Kode Produk</label>
                  <input value={prdCode} onChange={(e) => setPrdCode(e.target.value)} placeholder="Otomatis jika kosong" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Volume (Unit)</label>
                  <input type="number" value={prdUnits} onChange={(e) => setPrdUnits(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
              </div>
              <div>
                <label className={labelCls}>Nama Produk / Layanan</label>
                <input value={prdName} onChange={(e) => setPrdName(e.target.value)} placeholder="Nama produk" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Harga Jual/Unit (IDR)</label>
                  <input type="number" value={prdPrice} onChange={(e) => setPrdPrice(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Standar Cost/Unit</label>
                  <input type="number" value={prdStdUnit} onChange={(e) => setPrdStdUnit(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Total Material Langsung</label>
                  <input type="number" value={prdMat} onChange={(e) => setPrdMat(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Total Tenaga Kerja</label>
                  <input type="number" value={prdLab} onChange={(e) => setPrdLab(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Overhead Variabel</label>
                  <input type="number" value={prdVarOh} onChange={(e) => setPrdVarOh(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Overhead Tetap</label>
                  <input type="number" value={prdFixOh} onChange={(e) => setPrdFixOh(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Product Costing
              </button>
            </form>
          </Panel>

          <Panel title="3. Input Pool Activity-Based Costing" subtitle="Menghitung tarif aktivitas per pemicu biaya (Cost Driver)">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/cost/abc-drivers', {
                    method: 'POST',
                    role,
                    body: {
                      activityCode: abcCode,
                      activityName: abcName,
                      entityId: abcEntityId,
                      costCenterId: abcCcId,
                      driverName: abcDriver,
                      totalPoolCostIdr: Number(abcPoolCost),
                      totalDriverVolume: Number(abcVolume),
                      unitLabel: abcUnitLabel || 'Unit',
                    },
                  });
                  setAbcCode('');
                  setAbcName('');
                  setAbcDriver('');
                  setAbcPoolCost('');
                  setAbcVolume('');
                  setAbcUnitLabel('');
                  return `Aktivitas ABC ${res.activity_code} berhasil disimpan.`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Hukum</label>
                <select value={abcEntityId} onChange={(e) => setAbcEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Cost Center</label>
                <select value={abcCcId} onChange={(e) => setAbcCcId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Cost Center --</option>
                  {costCenters
                    .filter((cc) => !abcEntityId || cc.entity_id === abcEntityId)
                    .map((cc) => (
                      <option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Kode Aktivitas</label>
                  <input value={abcCode} onChange={(e) => setAbcCode(e.target.value)} placeholder="Otomatis jika kosong" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Satuan Driver</label>
                  <input value={abcUnitLabel} onChange={(e) => setAbcUnitLabel(e.target.value)} placeholder="Jam / Km / PO" className={inputCls} required />
                </div>
              </div>
              <div>
                <label className={labelCls}>Nama Aktivitas</label>
                <input value={abcName} onChange={(e) => setAbcName(e.target.value)} placeholder="Nama pool aktivitas" className={inputCls} required />
              </div>
              <div>
                <label className={labelCls}>Nama Cost Driver</label>
                <input value={abcDriver} onChange={(e) => setAbcDriver(e.target.value)} placeholder="Pemicu biaya" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Total Pool Cost (IDR)</label>
                  <input type="number" value={abcPoolCost} onChange={(e) => setAbcPoolCost(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Volume Driver</label>
                  <input type="number" value={abcVolume} onChange={(e) => setAbcVolume(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Pool ABC
              </button>
            </form>
          </Panel>
        </div>
      )}

      {/* TAB 4: PROCUREMENT & FIXED ASSETS */}
      {tab === 'proc-asset' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <Panel title="1. Input Pemasok (Supplier)" subtitle="Master vendor untuk pelacakan konsentrasi belanja & OTD">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/procurement/suppliers', {
                    method: 'POST',
                    role,
                    body: {
                      supplierCode: supCode,
                      name: supName,
                      category: supCategory,
                      npwp: supNpwp,
                      riskRating: supRisk,
                      onTimeDeliveryPct: Number(supOtd || 95),
                      contractValueIdr: Number(supContract || 0),
                    },
                  });
                  setSupCode('');
                  setSupName('');
                  setSupCategory('');
                  setSupNpwp('');
                  setSupOtd('');
                  setSupContract('');
                  return `Pemasok ${res.supplier_code} berhasil didaftarkan.`;
                })
              }
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Kode Pemasok</label>
                  <input value={supCode} onChange={(e) => setSupCode(e.target.value)} placeholder="Otomatis jika kosong" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Rating Risiko</label>
                  <select value={supRisk} onChange={(e) => setSupRisk(e.target.value as any)} className={inputCls}>
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={labelCls}>Nama Pemasok</label>
                <input value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Nama perusahaan pemasok" className={inputCls} required />
              </div>
              <div>
                <label className={labelCls}>Kategori Barang/Jasa</label>
                <input value={supCategory} onChange={(e) => setSupCategory(e.target.value)} placeholder="Bahan baku / Mesin / Jasa" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>NPWP</label>
                  <input value={supNpwp} onChange={(e) => setSupNpwp(e.target.value)} placeholder="00.000.000.0-000.000" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>OTD (%)</label>
                  <input type="number" step="0.1" value={supOtd} onChange={(e) => setSupOtd(e.target.value)} placeholder="95" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Nilai Kontrak (IDR)</label>
                <input type="number" value={supContract} onChange={(e) => setSupContract(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Pemasok
              </button>
            </form>
          </Panel>

          <Panel title="2. Input Purchase Order (PO)" subtitle="Otomatis mengikat komitmen anggaran & cek toleransi harga 5%">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/procurement/orders', {
                    method: 'POST',
                    role,
                    body: {
                      supplierId: poSupId,
                      budgetId: poBudId,
                      description: poDesc,
                      standardUnitPrice: Number(poStdPrice || poActPrice),
                      actualUnitPrice: Number(poActPrice),
                      quantity: Number(poQty),
                      poDate: poDate,
                    },
                  });
                  setPoDesc('');
                  setPoStdPrice('');
                  setPoActPrice('');
                  setPoQty('');
                  return `PO ${res.po_number} berhasil diterbitkan (Status: ${res.match_status}).`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Pemasok</label>
                <select value={poSupId} onChange={(e) => setPoSupId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Pemasok --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.supplier_code} — {s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Pos Anggaran Terkait</label>
                <select value={poBudId} onChange={(e) => setPoBudId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Anggaran --</option>
                  {budgets.map((b) => (
                    <option key={b.id} value={b.id}>{b.budget_code} — {b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Deskripsi Barang / Jasa</label>
                <input value={poDesc} onChange={(e) => setPoDesc(e.target.value)} placeholder="Uraian pembelian" className={inputCls} required />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={labelCls}>Qty</label>
                  <input type="number" value={poQty} onChange={(e) => setPoQty(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Harga Standar</label>
                  <input type="number" value={poStdPrice} onChange={(e) => setPoStdPrice(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Harga Aktual</label>
                  <input type="number" value={poActPrice} onChange={(e) => setPoActPrice(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
              </div>
              <div>
                <label className={labelCls}>Tanggal PO</label>
                <input type="date" value={poDate} onChange={(e) => setPoDate(e.target.value)} className={inputCls} />
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Terbitkan Purchase Order
              </button>
            </form>
          </Panel>

          <Panel title="3. Input Aset Tetap (Multi-Book)" subtitle="Kapitalisasi mesin, kendaraan, atau bangunan dengan buku fiskal">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/fixed-assets/create', {
                    method: 'POST',
                    role,
                    body: {
                      assetTag: astTag,
                      name: astName,
                      category: astCat,
                      entityId: astEntityId,
                      costCenterId: astCcId,
                      acquisitionDate: astAcqDate,
                      acquisitionCost: Number(astCost),
                      residualValue: Number(astResid || 0),
                      usefulLifeYears: Number(astLife || 8),
                      taxUsefulLifeYears: Number(astTaxLife || 8),
                      depreciationMethod: astMethod,
                      conditionStatus: astCond,
                    },
                  });
                  setAstTag('');
                  setAstName('');
                  setAstCat('');
                  setAstCost('');
                  setAstResid('');
                  setAstLife('');
                  setAstTaxLife('');
                  return `Aset tetap ${res.asset_tag} berhasil dikapitalisasi.`;
                })
              }
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Entitas</label>
                  <select value={astEntityId} onChange={(e) => setAstEntityId(e.target.value)} className={inputCls} required>
                    <option value="">-- Entitas --</option>
                    {entities.map((ent) => (
                      <option key={ent.id} value={ent.id}>{ent.code}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Cost Center</label>
                  <select value={astCcId} onChange={(e) => setAstCcId(e.target.value)} className={inputCls} required>
                    <option value="">-- Cost Center --</option>
                    {costCenters
                      .filter((cc) => !astEntityId || cc.entity_id === astEntityId)
                      .map((cc) => (
                        <option key={cc.id} value={cc.id}>{cc.code}</option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Tag Aset</label>
                  <input value={astTag} onChange={(e) => setAstTag(e.target.value)} placeholder="Otomatis jika kosong" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Kategori</label>
                  <input value={astCat} onChange={(e) => setAstCat(e.target.value)} placeholder="Mesin / Kendaraan" className={inputCls} required />
                </div>
              </div>
              <div>
                <label className={labelCls}>Nama Aset Tetap</label>
                <input value={astName} onChange={(e) => setAstName(e.target.value)} placeholder="Nama dan spesifikasi aset" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Biaya Perolehan (IDR)</label>
                  <input type="number" value={astCost} onChange={(e) => setAstCost(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Nilai Residu (IDR)</label>
                  <input type="number" value={astResid} onChange={(e) => setAstResid(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={labelCls}>Umur Akuntansi</label>
                  <input type="number" value={astLife} onChange={(e) => setAstLife(e.target.value)} placeholder="Thn" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Umur Fiskal</label>
                  <input type="number" value={astTaxLife} onChange={(e) => setAstTaxLife(e.target.value)} placeholder="Thn" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Tgl Perolehan</label>
                  <input type="date" value={astAcqDate} onChange={(e) => setAstAcqDate(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Metode Depresiasi</label>
                  <select value={astMethod} onChange={(e) => setAstMethod(e.target.value as any)} className={inputCls}>
                    <option value="STRAIGHT_LINE">Straight-Line</option>
                    <option value="DOUBLE_DECLINING">Double Declining</option>
                    <option value="UNITS_OF_PRODUCTION">Units of Production</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Kondisi Awal</label>
                  <select value={astCond} onChange={(e) => setAstCond(e.target.value as any)} className={inputCls}>
                    <option value="GOOD">GOOD</option>
                    <option value="FAIR">FAIR</option>
                    <option value="DEGRADED">DEGRADED</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Aset Tetap
              </button>
            </form>
          </Panel>
        </div>
      )}

      {/* TAB 5: LEASES & TREASURY */}
      {tab === 'lease-treasury' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <Panel title="1. Input Kontrak Sewa (PSAK 116)" subtitle="Kalkulasi otomatis PV Lease Liability & ROU Asset">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/leases', {
                    method: 'POST',
                    role,
                    body: {
                      entityId: lseEntityId,
                      lessorName: lseLessor,
                      assetDescription: lseDesc,
                      leaseCategory: lseCat || 'Properti & Fasilitas',
                      leaseTermMonths: Number(lseMonths),
                      paymentFrequency: lseFreq,
                      periodicPayment: Number(lsePay),
                      annualIbrPct: Number(lseIbr),
                      initialDirectCost: Number(lseIdc || 0),
                    },
                  });
                  setLseLessor('');
                  setLseDesc('');
                  setLseCat('');
                  setLseMonths('');
                  setLsePay('');
                  setLseIbr('');
                  setLseIdc('');
                  return `Kontrak sewa ${res.contract_code} diakui (PV Liabilitas: ${formatCurrency(res.initialLeaseLiability, currency, usdRate, true)}).`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Penyewa (Lessee)</label>
                <select value={lseEntityId} onChange={(e) => setLseEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Nama Lessor (Pemilik Aset)</label>
                <input value={lseLessor} onChange={(e) => setLseLessor(e.target.value)} placeholder="Nama perusahaan lessor" className={inputCls} required />
              </div>
              <div>
                <label className={labelCls}>Deskripsi Aset Sewa</label>
                <input value={lseDesc} onChange={(e) => setLseDesc(e.target.value)} placeholder="Gudang / Gedung / Armada" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Tenor (Bulan)</label>
                  <input type="number" value={lseMonths} onChange={(e) => setLseMonths(e.target.value)} placeholder="36" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Frekuensi Bayar</label>
                  <select value={lseFreq} onChange={(e) => setLseFreq(e.target.value as any)} className={inputCls}>
                    <option value="ANNUAL">ANNUAL (Tahunan)</option>
                    <option value="QUARTERLY">QUARTERLY (Kuartal)</option>
                    <option value="MONTHLY">MONTHLY (Bulanan)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Pembayaran/Periode (IDR)</label>
                  <input type="number" value={lsePay} onChange={(e) => setLsePay(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>IBR Tahunan (%)</label>
                  <input type="number" step="0.1" value={lseIbr} onChange={(e) => setLseIbr(e.target.value)} placeholder="7.5" className={`${inputCls} font-mono`} required />
                </div>
              </div>
              <div>
                <label className={labelCls}>Biaya Langsung Awal (Opsional)</label>
                <input type="number" value={lseIdc} onChange={(e) => setLseIdc(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Hitung & Simpan Kontrak Sewa
              </button>
            </form>
          </Panel>

          <Panel title="2. Input Rekening Bank" subtitle="Posisi saldo kas multi-bank & multi-mata uang">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/treasury/bank-accounts', {
                    method: 'POST',
                    role,
                    body: {
                      accountCode: bnkCode,
                      bankName: bnkName,
                      accountNumberMasked: bnkNum,
                      entityId: bnkEntityId,
                      currency: bnkCurrency,
                      balance: Number(bnkBalance),
                      restrictedBalance: Number(bnkRestricted || 0),
                      accountType: bnkType,
                    },
                  });
                  setBnkCode('');
                  setBnkName('');
                  setBnkNum('');
                  setBnkBalance('');
                  setBnkRestricted('');
                  return `Rekening bank ${res.account_code} berhasil ditambahkan.`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Pemilik Rekening</label>
                <select value={bnkEntityId} onChange={(e) => setBnkEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Kode Akun Bank</label>
                  <input value={bnkCode} onChange={(e) => setBnkCode(e.target.value)} placeholder="Otomatis jika kosong" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Mata Uang</label>
                  <select value={bnkCurrency} onChange={(e) => setBnkCurrency(e.target.value)} className={inputCls}>
                    <option value="IDR">IDR</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={labelCls}>Nama Bank</label>
                <input value={bnkName} onChange={(e) => setBnkName(e.target.value)} placeholder="Nama bank" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Nomor Rekening (Masked)</label>
                  <input value={bnkNum} onChange={(e) => setBnkNum(e.target.value)} placeholder="122-00-XXXX-0001" className={inputCls} required />
                </div>
                <div>
                  <label className={labelCls}>Tipe Rekening</label>
                  <select value={bnkType} onChange={(e) => setBnkType(e.target.value)} className={inputCls}>
                    <option value="OPERATING">OPERATING</option>
                    <option value="CASH_POOL_MASTER">CASH_POOL_MASTER</option>
                    <option value="ESCROW_PROJECT">ESCROW_PROJECT</option>
                    <option value="FX_SETTLEMENT">FX_SETTLEMENT</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Saldo Total</label>
                  <input type="number" step="0.01" value={bnkBalance} onChange={(e) => setBnkBalance(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Saldo Dibatasi (Restricted)</label>
                  <input type="number" step="0.01" value={bnkRestricted} onChange={(e) => setBnkRestricted(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Rekening Bank
              </button>
            </form>
          </Panel>

          <Panel title="3. Input Fasilitas Kredit" subtitle="Pemantauan pokok pinjaman, bunga, dan covenant DSCR">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/treasury/debt-facilities', {
                    method: 'POST',
                    role,
                    body: {
                      facilityCode: dbtCode,
                      lender: dbtLender,
                      entityId: dbtEntityId,
                      principalIdr: Number(dbtPrincipal),
                      interestRatePct: Number(dbtRate),
                      maturityDate: dbtMaturity,
                      covenantDscrMin: Number(dbtDscrMin || 1.25),
                      currentDscr: Number(dbtDscrCur || 1.5),
                    },
                  });
                  setDbtCode('');
                  setDbtLender('');
                  setDbtPrincipal('');
                  setDbtRate('');
                  setDbtDscrMin('');
                  setDbtDscrCur('');
                  return `Fasilitas kredit ${res.facility_code} berhasil disimpan.`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Peminjam</label>
                <select value={dbtEntityId} onChange={(e) => setDbtEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Kode Fasilitas</label>
                  <input value={dbtCode} onChange={(e) => setDbtCode(e.target.value)} placeholder="Otomatis jika kosong" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Jatuh Tempo</label>
                  <input type="date" value={dbtMaturity} onChange={(e) => setDbtMaturity(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Kreditur / Bank</label>
                <input value={dbtLender} onChange={(e) => setDbtLender(e.target.value)} placeholder="Nama institusi kreditur" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Pokok Pinjaman (IDR)</label>
                  <input type="number" value={dbtPrincipal} onChange={(e) => setDbtPrincipal(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Bunga p.a. (%)</label>
                  <input type="number" step="0.1" value={dbtRate} onChange={(e) => setDbtRate(e.target.value)} placeholder="8.0" className={`${inputCls} font-mono`} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Min Covenant DSCR</label>
                  <input type="number" step="0.05" value={dbtDscrMin} onChange={(e) => setDbtDscrMin(e.target.value)} placeholder="1.25" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>DSCR Berjalan</label>
                  <input type="number" step="0.05" value={dbtDscrCur} onChange={(e) => setDbtDscrCur(e.target.value)} placeholder="1.50" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Fasilitas Kredit
              </button>
            </form>
          </Panel>
        </div>
      )}

      {/* TAB 6: TAX, RISK & EXECUTIVE INSIGHT */}
      {tab === 'tax-risk-exec' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <Panel title="1. Input SPT Masa Pajak (Indonesia)" subtitle="Rekonsiliasi DPP, pajak terutang, dan saldo GL">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/tax/filings', {
                    method: 'POST',
                    role,
                    body: {
                      entityId: taxEntityId,
                      taxType,
                      periodCode: taxPeriod,
                      taxBaseIdr: Number(taxBase),
                      taxAmountIdr: Number(taxAmt),
                      glReconciledIdr: Number(taxGlAmt || taxAmt),
                      dueDate: taxDue,
                    },
                  });
                  setTaxPeriod('');
                  setTaxBase('');
                  setTaxAmt('');
                  setTaxGlAmt('');
                  return `SPT ${res.filing_code} berhasil dicatat.`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Wajib Pajak</label>
                <select value={taxEntityId} onChange={(e) => setTaxEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Jenis Pajak</label>
                  <select value={taxType} onChange={(e) => setTaxType(e.target.value)} className={inputCls}>
                    <option value="PPN">PPN</option>
                    <option value="PPH_23">PPh Pasal 23</option>
                    <option value="PPH_4_2">PPh Final 4(2)</option>
                    <option value="PPH_21">PPh Pasal 21</option>
                    <option value="PPH_BADAN">PPh Badan</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Masa Pajak (YYYY-MM)</label>
                  <input value={taxPeriod} onChange={(e) => setTaxPeriod(e.target.value)} placeholder="2026-12" className={inputCls} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>DPP / Tax Base (IDR)</label>
                  <input type="number" value={taxBase} onChange={(e) => setTaxBase(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
                <div>
                  <label className={labelCls}>Pajak Terutang (IDR)</label>
                  <input type="number" value={taxAmt} onChange={(e) => setTaxAmt(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Saldo GL (IDR)</label>
                  <input type="number" value={taxGlAmt} onChange={(e) => setTaxGlAmt(e.target.value)} placeholder="Sama jika sesuai" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Batas Lapor</label>
                  <input type="date" value={taxDue} onChange={(e) => setTaxDue(e.target.value)} className={inputCls} />
                </div>
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan SPT Pajak
              </button>
            </form>
          </Panel>

          <Panel title="2. Input Risiko Enterprise" subtitle="Registrasi risiko beserta skor L×I, KRI, dan mitigasi">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/risk/register', {
                    method: 'POST',
                    role,
                    body: {
                      entityId: rskEntityId,
                      title: rskTitle,
                      category: rskCat,
                      likelihood: Number(rskLike),
                      impact: Number(rskImp),
                      kriName: rskKriName,
                      kriValue: rskKriVal,
                      mitigationPlan: rskMitigation,
                    },
                  });
                  setRskTitle('');
                  setRskKriName('');
                  setRskKriVal('');
                  setRskMitigation('');
                  return `Risiko ${res.risk_code} berhasil didaftarkan.`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Terdampak</label>
                <select value={rskEntityId} onChange={(e) => setRskEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Judul Risiko</label>
                <input value={rskTitle} onChange={(e) => setRskTitle(e.target.value)} placeholder="Deskripsi peristiwa risiko" className={inputCls} required />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-1">
                  <label className={labelCls}>Likelihood</label>
                  <input type="number" min={1} max={5} value={rskLike} onChange={(e) => setRskLike(e.target.value)} className={`${inputCls} font-mono`} />
                </div>
                <div className="col-span-1">
                  <label className={labelCls}>Impact</label>
                  <input type="number" min={1} max={5} value={rskImp} onChange={(e) => setRskImp(e.target.value)} className={`${inputCls} font-mono`} />
                </div>
                <div className="col-span-1">
                  <label className={labelCls}>Kategori</label>
                  <select value={rskCat} onChange={(e) => setRskCat(e.target.value)} className={inputCls}>
                    <option>Operational Risk</option>
                    <option>Financial Risk</option>
                    <option>Supply Risk</option>
                    <option>Tax Compliance Risk</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Nama KRI</label>
                  <input value={rskKriName} onChange={(e) => setRskKriName(e.target.value)} placeholder="Indikator kunci" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Nilai KRI</label>
                  <input value={rskKriVal} onChange={(e) => setRskKriVal(e.target.value)} placeholder="Nilai terukur" className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Rencana Mitigasi</label>
                <textarea rows={2} value={rskMitigation} onChange={(e) => setRskMitigation(e.target.value)} placeholder="Langkah pengendalian risiko" className={inputCls} />
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Risiko Enterprise
              </button>
            </form>
          </Panel>

          <Panel title="3. Input Executive Insight" subtitle="Catat temuan strategis untuk dikonversi ke Decision Register">
            <form
              onSubmit={(e) =>
                (e.preventDefault(), false) ||
                submitAction(async () => {
                  const res = await apiRequest<any>('/executive/insights', {
                    method: 'POST',
                    role,
                    body: {
                      entityId: insEntityId,
                      title: insTitle,
                      severity: insSeverity,
                      financialImpactIdr: Number(insImpactIdr || 0),
                      summary: insSummary,
                      recommendation: insRec,
                    },
                  });
                  setInsTitle('');
                  setInsImpactIdr('');
                  setInsSummary('');
                  setInsRec('');
                  return `Insight ${res.insight_code} berhasil ditambahkan ke Executive Center.`;
                })
              }
              className="space-y-3"
            >
              <div>
                <label className={labelCls}>Entitas Terkait</label>
                <select value={insEntityId} onChange={(e) => setInsEntityId(e.target.value)} className={inputCls} required>
                  <option value="">-- Pilih Entitas --</option>
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>{ent.code} — {ent.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Judul Temuan / Inisiatif</label>
                <input value={insTitle} onChange={(e) => setInsTitle(e.target.value)} placeholder="Judul ringkas isu strategis" className={inputCls} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Tingkat Kepentingan</label>
                  <select value={insSeverity} onChange={(e) => setInsSeverity(e.target.value as any)} className={inputCls}>
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="OPPORTUNITY">OPPORTUNITY</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Estimasi Dampak (IDR)</label>
                  <input type="number" value={insImpactIdr} onChange={(e) => setInsImpactIdr(e.target.value)} placeholder="0" className={`${inputCls} font-mono`} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Ringkasan Kondisi</label>
                <textarea rows={2} value={insSummary} onChange={(e) => setInsSummary(e.target.value)} placeholder="Penjelasan kondisi lintas domain" className={inputCls} required />
              </div>
              <div>
                <label className={labelCls}>Rekomendasi Tindakan</label>
                <textarea rows={2} value={insRec} onChange={(e) => setInsRec(e.target.value)} placeholder="Rekomendasi keputusan manajemen" className={inputCls} required />
              </div>
              <button type="submit" disabled={submitting} className={`w-full ${btnPrimaryCls}`}>
                <Plus className="w-3.5 h-3.5" />
                Simpan Executive Insight
              </button>
            </form>
          </Panel>
        </div>
      )}

      {/* TAB 7: BATCH IMPORT (NO PRE-FILLED TEMPLATE SHOWN DIRECTLY) */}
      {tab === 'batch-import' && (
        <Panel
          title="Impor Data Massal (CSV / JSON)"
          subtitle="Unggah file atau tempel data terstruktur Anda secara langsung — bebas template bawaan"
          rightSlot={
            <button
              type="button"
              onClick={() => setShowSchemaGuide((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {showSchemaGuide ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showSchemaGuide ? 'Sembunyikan Daftar Kolom' : 'Lihat Daftar Kolom'}
            </button>
          }
        >
          <form onSubmit={handleBatchSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className={labelCls}>Tabel / Objek Tujuan</label>
                <select value={batchTarget} onChange={(e) => setBatchTarget(e.target.value)} className={inputCls}>
                  <option value="legal_entities">Entitas Hukum (legal_entities)</option>
                  <option value="suppliers">Pemasok (suppliers)</option>
                  <option value="budgets">Anggaran (budgets)</option>
                  <option value="fixed_assets">Aset Tetap (fixed_assets)</option>
                  <option value="bank_accounts">Rekening Bank (bank_accounts)</option>
                  <option value="enterprise_risks">Risiko Enterprise (enterprise_risks)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Format Masukan</label>
                <select value={batchFormat} onChange={(e) => setBatchFormat(e.target.value as any)} className={inputCls}>
                  <option value="CSV">CSV (Comma-Separated)</option>
                  <option value="JSON">JSON Array</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Idempotency Key (Opsional)</label>
                <input value={batchIdemp} onChange={(e) => setBatchIdemp(e.target.value)} placeholder="Otomatis jika dikosongkan" className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>Unggah File (.csv / .json)</label>
                <input
                  type="file"
                  accept=".csv,.json,.txt"
                  onChange={handleFileUpload}
                  className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-medium file:bg-slate-200 dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-100"
                />
              </div>
            </div>

            {showSchemaGuide && (
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  Daftar Nama Kolom untuk <span className="font-mono">{batchTarget}</span>:
                </div>
                <div className="font-mono text-[11px] text-sky-700 dark:text-sky-400">
                  {(BATCH_SCHEMAS[batchTarget] || []).join(', ')}
                </div>
              </div>
            )}

            <div>
              <label className={labelCls}>Isi Data {batchFormat}</label>
              <textarea
                rows={8}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder={
                  batchFormat === 'CSV'
                    ? 'Tempel baris CSV (baris pertama harus nama kolom) atau unggah file CSV di atas...'
                    : 'Tempel array objek JSON ([{...}]) atau unggah file JSON di atas...'
                }
                className={`${inputCls} font-mono`}
              />
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={submitting} className={btnPrimaryCls}>
                <Upload className="w-3.5 h-3.5" />
                Proses & Simpan Batch Data
              </button>
            </div>
          </form>
        </Panel>
      )}

      {/* Hidden-by-default Workspace Options Drawer */}
      <DrillDownDrawer
        open={workspaceDrawerOpen}
        title="Pengaturan Mode Workspace & Data"
        subtitle={`Mode aktif saat ini: ${contextData.workspaceMode === 'template' ? 'Dataset Contoh Aktif' : 'Workspace Bersih (Input Mandiri)'}`}
        onClose={() => setWorkspaceDrawerOpen(false)}
      >
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">Kosongkan Data Operasional</div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Menghapus seluruh entitas perusahaan, jurnal, anggaran, aset, dan transaksi operasional untuk memulai dari nol. Definisi akun COA, aturan pajak, dan mesin kalkulasi tetap dipertahankan.
            </p>
            <button
              type="button"
              onClick={async () => {
                await submitAction(async () => {
                  await apiRequest('/workspace/reset', { method: 'POST', role });
                  setWorkspaceDrawerOpen(false);
                  return 'Workspace berhasil dikosongkan dan siap menerima input data baru.';
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-500/40 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 font-medium whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Kosongkan Workspace
            </button>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">Dataset Simulasi (Opsional)</div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Secara default aplikasi tidak menampilkan data template agar Anda dapat langsung menginput data asli. Jika Anda ingin melihat contoh skenario multi-perusahaan, Anda dapat memuatnya secara manual di sini.
            </p>
            <button
              type="button"
              onClick={async () => {
                await submitAction(async () => {
                  await apiRequest('/workspace/load-template', { method: 'POST', role });
                  setWorkspaceDrawerOpen(false);
                  return 'Dataset contoh berhasil dimuat ke dalam workspace.';
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white font-medium whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Muat Dataset Contoh ke Workspace
            </button>
          </div>
        </div>
      </DrillDownDrawer>
    </div>
  );
}
