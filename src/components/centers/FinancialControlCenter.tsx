import React, { useEffect, useState, useCallback } from 'react';
import { Lock, Unlock, Plus, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatCurrency, LegalEntity, PersonaRole } from '../../types/eios';
import { FeedbackBanner, KpiCard, LoadingState, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';
import { RECHARTS_PALETTE, RechartsBarComparisonChart } from '../ui/EnterpriseRecharts';

interface Props {
  entityId: string;
  entities: LegalEntity[];
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
}

export function FinancialControlCenter({ entityId, entities, role, currency, usdRate }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'statements' | 'journals' | 'apar' | 'closing'>('statements');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

  // Double-entry Journal Form
  const [showForm, setShowForm] = useState(false);
  const [jEntity, setJEntity] = useState(entityId !== 'ALL' ? entityId : '');
  const [jPeriod, setJPeriod] = useState('');
  const [jDesc, setJDesc] = useState('');
  const [debitAccount, setDebitAccount] = useState('');
  const [creditAccount, setCreditAccount] = useState('');
  const [debitAmt, setDebitAmt] = useState('');
  const [creditAmt, setCreditAmt] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/financial/overview?entityId=${encodeURIComponent(entityId)}`, { role });
      setData(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [entityId, role]);

  useEffect(() => {
    loadData();
    if (entityId !== 'ALL') setJEntity(entityId);
  }, [loadData, entityId]);

  async function handlePostJournal(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/financial/journals', {
        method: 'POST',
        role,
        body: {
          entityId: jEntity,
          periodCode: jPeriod,
          description: jDesc || 'Jurnal Penyesuaian Operasional',
          lines: [
            { accountId: debitAccount, debit: Number(debitAmt), credit: 0 },
            { accountId: creditAccount, debit: 0, credit: Number(creditAmt) },
          ],
        },
      });
      setFeedback({ type: 'success', message: `Jurnal ${res.journal_no} berhasil diposting (Debit = Kredit).` });
      setShowForm(false);
      setJDesc('');
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function togglePeriodLock(code: string, currentLocked: number) {
    try {
      await apiRequest(`/financial/periods/${code}/lock`, {
        method: 'PATCH',
        role,
        body: { isLocked: !currentLocked },
      });
      setFeedback({ type: 'success', message: `Periode ${code} sekarang ${!currentLocked ? 'DIKUNCI' : 'TERBUKA'}.` });
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function completeClosingTask(id: string) {
    try {
      await apiRequest(`/financial/closing/${id}`, {
        method: 'PATCH',
        role,
        body: { status: 'COMPLETED' },
      });
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Memuat General Ledger & Laporan Keuangan..." />;

  const s = data?.summary || {};
  const accounts = data?.trialBalance || [];

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 01 · Financial Control"
        title="General Ledger & Financial Reporting"
        subtitle="Kontrol akuntansi double-entry, period lock, subledger AP/AR, dan laporan konsolidasi."
        actions={
          <button
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-sky-700 hover:bg-sky-800 text-white whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {showForm ? 'Tutup Form' : 'Jurnal Baru'}
          </button>
        }
      />

      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiCard label="Total Aset" value={formatCurrency(s.totalAssets || 0, currency, usdRate, true)} meta={`Lancar: ${formatCurrency(s.currentAssets || 0, currency, usdRate, true)}`} />
        <KpiCard label="Working Capital" value={formatCurrency(s.workingCapital || 0, currency, usdRate, true)} meta={`CR: ${s.currentRatio ?? 0}x`} tone="positive" />
        <KpiCard label="Pendapatan" value={formatCurrency(s.revenue || 0, currency, usdRate, true)} meta={`Gross: ${s.grossMarginPct ?? 0}%`} />
        <KpiCard label="Laba Bersih" value={formatCurrency(s.netProfit || 0, currency, usdRate, true)} meta={`Net: ${s.netMarginPct ?? 0}%`} tone={(s.netProfit || 0) >= 0 ? 'positive' : 'danger'} />
        <KpiCard label="DSO / DPO" value={`${s.dso ?? 0} / ${s.dpo ?? 0} Hr`} meta="Siklus Piutang / Utang" />
      </div>

      {showForm && (
        <Panel title="Input Jurnal Double-Entry Tervalidasi" subtitle="Divalidasi oleh RULE-FIN-001 (Debit = Kredit) & RULE-FIN-002 (Period Lock)">
          <form onSubmit={handlePostJournal} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium mb-1">Entitas Hukum</label>
              <select value={jEntity} onChange={(e) => setJEntity(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="">-- Pilih Entitas --</option>
                {entities.map((ent) => (
                  <option key={ent.id} value={ent.id}>{ent.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Periode Akuntansi</label>
              <select value={jPeriod} onChange={(e) => setJPeriod(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="">-- Pilih Periode --</option>
                {(data?.periods || []).map((p: any) => (
                  <option key={p.period_code} value={p.period_code}>
                    {p.period_code} {p.is_locked ? '(TERKUNCI)' : '(TERBUKA)'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Deskripsi Transaksi</label>
              <input value={jDesc} onChange={(e) => setJDesc(e.target.value)} placeholder="Deskripsi jurnal..." required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Akun Debit</label>
              <select value={debitAccount} onChange={(e) => setDebitAccount(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="">-- Pilih Akun Debit --</option>
                {accounts.map((a: any) => (
                  <option key={a.id} value={a.id}>{a.account_code} — {a.account_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Nominal Debit (IDR)</label>
              <input type="number" value={debitAmt} onChange={(e) => setDebitAmt(e.target.value)} placeholder="0" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
            </div>
            <div className="hidden md:block" />
            <div>
              <label className="block font-medium mb-1">Akun Kredit</label>
              <select value={creditAccount} onChange={(e) => setCreditAccount(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="">-- Pilih Akun Kredit --</option>
                {accounts.map((a: any) => (
                  <option key={a.id} value={a.id}>{a.account_code} — {a.account_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Nominal Kredit (IDR)</label>
              <input type="number" value={creditAmt} onChange={(e) => setCreditAmt(e.target.value)} placeholder="0" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
            </div>
            <div className="flex items-end">
              <button type="submit" className="w-full py-2 px-4 rounded bg-sky-700 hover:bg-sky-800 text-white font-semibold">
                Validasi & Posting Jurnal
              </button>
            </div>
          </form>
        </Panel>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 w-fit">
        {[
          { id: 'statements', label: 'Neraca Saldo & Laporan' },
          { id: 'journals', label: 'Jurnal Umum (GL)' },
          { id: 'apar', label: 'Subledger AP / AR' },
          { id: 'closing', label: 'Closing & Period Lock' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'statements' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <Panel className="xl:col-span-8" title="Trial Balance (Neraca Saldo)" subtitle="Akumulasi jurnal berstatus POSTED">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px]">
                    <th className="py-1.5 px-2 text-left font-medium">Kode</th>
                    <th className="py-1.5 px-2 text-left font-medium">Akun</th>
                    <th className="py-1.5 px-2 text-left font-medium">Tipe</th>
                    <th className="py-1.5 px-2 text-right font-medium">Debit</th>
                    <th className="py-1.5 px-2 text-right font-medium">Kredit</th>
                    <th className="py-1.5 px-2 text-right font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {accounts.map((a: any) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-1.5 px-2 font-mono">{a.account_code}</td>
                      <td className="py-1.5 px-2 font-medium text-slate-900 dark:text-slate-100">{a.account_name}</td>
                      <td className="py-1.5 px-2 text-[11px] text-slate-500">{a.account_type}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(a.total_debit, currency, usdRate, true)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(a.total_credit, currency, usdRate, true)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">{formatCurrency(a.net_balance, currency, usdRate, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel className="xl:col-span-4" title="Ringkasan Laba Rugi & Neraca" subtitle="Integrasi deterministik dari Trial Balance">
            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Pendapatan Usaha</span>
                <span className="font-mono font-semibold">{formatCurrency(s.revenue || 0, currency, usdRate, true)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Beban Pokok Penjualan (COGS)</span>
                <span className="font-mono text-rose-600 dark:text-rose-400">({formatCurrency(s.cogs || 0, currency, usdRate, true)})</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-700 font-semibold">
                <span>Laba Kotor (Gross Profit)</span>
                <span className="font-mono">{formatCurrency(s.grossProfit || 0, currency, usdRate, true)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Beban Operasional & Penyusutan</span>
                <span className="font-mono text-rose-600 dark:text-rose-400">({formatCurrency(s.operatingExpenses || 0, currency, usdRate, true)})</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Beban Pajak Penghasilan</span>
                <span className="font-mono text-rose-600 dark:text-rose-400">({formatCurrency(s.taxExpense || 0, currency, usdRate, true)})</span>
              </div>
              <div className="flex justify-between py-2 rounded bg-sky-500/10 px-3 font-semibold text-sky-800 dark:text-sky-300">
                <span>Laba Bersih (Net Profit)</span>
                <span className="font-mono">{formatCurrency(s.netProfit || 0, currency, usdRate, true)}</span>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Aset</span>
                  <span className="font-mono font-semibold">{formatCurrency(s.totalAssets || 0, currency, usdRate, true)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Liabilitas</span>
                  <span className="font-mono">{formatCurrency(s.totalLiabilities || 0, currency, usdRate, true)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Ekuitas + Laba Berjalan</span>
                  <span className="font-mono">{formatCurrency((s.equity || 0) + (s.netProfit || 0), currency, usdRate, true)}</span>
                </div>
              </div>
            </div>
          </Panel>

          {(s.revenue || s.cogs || s.operatingExpenses || s.totalAssets || s.totalLiabilities) !== 0 && (
            <>
              <Panel className="xl:col-span-6" title="Struktur Profitabilitas (Laba Rugi)" subtitle="Perbandingan Pendapatan, HPP, Beban Operasional & Laba Bersih">
                <RechartsBarComparisonChart
                  height={220}
                  showZeroLine
                  valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                  bars={[{ key: 'amount', name: 'Nilai IDR', color: RECHARTS_PALETTE.sky }]}
                  perPointColors={[
                    RECHARTS_PALETTE.sky,
                    RECHARTS_PALETTE.rose,
                    RECHARTS_PALETTE.emerald,
                    RECHARTS_PALETTE.amber,
                    RECHARTS_PALETTE.indigo,
                  ]}
                  data={[
                    { label: 'Pendapatan', amount: s.revenue || 0 },
                    { label: 'COGS', amount: s.cogs || 0 },
                    { label: 'Laba Kotor', amount: s.grossProfit || 0 },
                    { label: 'Beban Ops', amount: s.operatingExpenses || 0 },
                    { label: 'Laba Bersih', amount: s.netProfit || 0 },
                  ]}
                />
              </Panel>

              <Panel className="xl:col-span-6" title="Komposisi Neraca & Likuiditas" subtitle="Perbandingan Total Aset, Aset Lancar, Liabilitas & Ekuitas">
                <RechartsBarComparisonChart
                  height={220}
                  showZeroLine
                  valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                  bars={[{ key: 'amount', name: 'Saldo Neraca', color: RECHARTS_PALETTE.indigo }]}
                  perPointColors={[
                    RECHARTS_PALETTE.sky,
                    RECHARTS_PALETTE.cyan,
                    RECHARTS_PALETTE.amber,
                    RECHARTS_PALETTE.indigo,
                    RECHARTS_PALETTE.emerald,
                  ]}
                  data={[
                    { label: 'Total Aset', amount: s.totalAssets || 0 },
                    { label: 'Aset Lancar', amount: s.currentAssets || 0 },
                    { label: 'Liabilitas', amount: s.totalLiabilities || 0 },
                    { label: 'Ekuitas + Laba', amount: (s.equity || 0) + (s.netProfit || 0) },
                    { label: 'Working Cap', amount: s.workingCapital || 0 },
                  ]}
                />
              </Panel>
            </>
          )}
        </div>
      )}

      {tab === 'journals' && (
        <Panel title="General Ledger Journal Entries" subtitle="Riwayat jurnal dengan jejak modul sumber dan validasi keseimbangan">
          <div className="space-y-3">
            {(data?.journals || []).map((j: any) => (
              <div key={j.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs">
                    <span className="font-mono font-semibold text-sky-700 dark:text-sky-400">{j.journal_no}</span>
                    <span className="text-slate-500"> · {j.entity_name} · Periode {j.period_code} · Sumber: {j.source_module}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono tabular-nums">
                      D/K: {formatCurrency(j.total_debit, currency, usdRate, true)}
                    </span>
                    <StatusLabel status={j.status} />
                  </div>
                </div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{j.description}</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                  {(j.lines || []).map((l: any) => (
                    <div key={l.id} className="flex justify-between text-xs px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-900/60">
                      <span className="truncate">{l.account_code} {l.account_name}</span>
                      <span className="font-mono tabular-nums shrink-0 ml-2">
                        {l.debit > 0 ? `D ${formatCurrency(l.debit, currency, usdRate, true)}` : `K ${formatCurrency(l.credit, currency, usdRate, true)}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === 'apar' && (
        <Panel title="Accounts Payable & Accounts Receivable Subledger" subtitle="Faktur pemasok & pelanggan beserta status 3-Way Matching">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2 text-left">No. Faktur</th>
                  <th className="py-2 px-2 text-left">Tipe</th>
                  <th className="py-2 px-2 text-left">Mitra / Counterparty</th>
                  <th className="py-2 px-2 text-left">Jatuh Tempo</th>
                  <th className="py-2 px-2 text-right">Nilai Faktur</th>
                  <th className="py-2 px-2 text-right">Terbayar</th>
                  <th className="py-2 px-2 text-left">Matching</th>
                  <th className="py-2 px-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(data?.invoices || []).map((inv: any) => (
                  <tr key={inv.id}>
                    <td className="py-1.5 px-2 font-mono font-medium">{inv.invoice_no}</td>
                    <td className="py-1.5 px-2 font-mono">{inv.invoice_type}</td>
                    <td className="py-1.5 px-2">{inv.counterparty_name}</td>
                    <td className="py-1.5 px-2 font-mono">{inv.due_date}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(inv.amount_idr, currency, usdRate, true)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(inv.paid_idr, currency, usdRate, true)}</td>
                    <td className="py-1.5 px-2"><StatusLabel status={inv.match_status} /></td>
                    <td className="py-1.5 px-2"><StatusLabel status={inv.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === 'closing' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Kontrol Periode Akuntansi (Period Lock)" subtitle="Periode terkunci menolak entri jurnal biasa (RULE-FIN-002)">
            <div className="space-y-2.5">
              {(data?.periods || []).map((p: any) => (
                <div key={p.id} className="flex items-center justify-between p-3 rounded border border-slate-200 dark:border-slate-800 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-sm">{p.period_code}</div>
                    <div className="text-slate-500">{p.start_date} s/d {p.end_date}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusLabel status={p.is_locked ? 'LOCKED' : 'OPEN'} tone={p.is_locked ? 'danger' : 'success'} />
                    <button
                      onClick={() => togglePeriodLock(p.period_code, p.is_locked)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {p.is_locked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                      {p.is_locked ? 'Buka' : 'Kunci'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Financial Closing Checklist (2026-12)" subtitle="Rekonsiliasi silang sebelum sertifikasi tutup buku">
            <div className="space-y-2.5">
              {(data?.closingChecklist || []).map((c: any) => (
                <div key={c.id} className="flex items-center justify-between gap-3 p-3 rounded border border-slate-200 dark:border-slate-800 text-xs">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{c.task_name}</div>
                    <div className="text-slate-500">{c.module_area} · {c.owner_role}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusLabel status={c.status} />
                    {c.status !== 'COMPLETED' && (
                      <button
                        onClick={() => completeClosingTask(c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Selesaikan
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
