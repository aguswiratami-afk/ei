import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, ShieldAlert, Plus } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatCurrency, PersonaRole } from '../../types/eios';
import { FeedbackBanner, KpiCard, LoadingState, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';
import { RoseOrDonutEChart } from '../ui/ModernECharts';
import { RECHARTS_PALETTE, RechartsBarComparisonChart } from '../ui/EnterpriseRecharts';

interface Props {
  entityId: string;
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
}

export function TaxComplianceCenter({ entityId, role, currency, usdRate }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/tax/overview?entityId=${encodeURIComponent(entityId)}`, { role });
      setData(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [entityId, role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function updateFilingStatus(id: string, status: string) {
    try {
      await apiRequest(`/tax/filings/${id}/status`, {
        method: 'PATCH',
        role,
        body: { status },
      });
      setFeedback({ type: 'success', message: `Status pelaporan pajak diperbarui ke ${status}.` });
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Memuat Tax Rule Versioning & Rekonsiliasi Fiskal..." />;

  const filings: any[] = data?.taxFilings || [];
  const totalTax = filings.reduce((s, f) => s + f.tax_amount_idr, 0);
  const totalDiff = filings.reduce((s, f) => s + Math.abs(f.reconciliation_diff), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 08 · Tax Compliance (Indonesia)"
        title="Tax Rules, PPN / PPh & Fiscal Bridge"
        subtitle="Aturan pajak berversi (effective-dated), rekonsiliasi GL vs e-Faktur/SPT, dan koreksi fiskal."
      />
      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Kewajiban SPT Masa" value={formatCurrency(totalTax, currency, usdRate, true)} meta={`${filings.length} SPT Dipantau`} />
        <KpiCard label="Selisih Rekonsiliasi" value={formatCurrency(totalDiff, currency, usdRate, true)} meta={totalDiff === 0 ? '100% Terekonciliasi' : 'Perlu Cek e-Faktur'} tone={totalDiff === 0 ? 'positive' : 'warning'} />
        <KpiCard label="Aturan Aktif" value={`${(data?.taxRules || []).filter((r: any) => r.status === 'ACTIVE').length} Regulasi`} meta="PMK 131/2024 · HPP" />
        <KpiCard label="Rekonsiliasi Fiskal" value={`${(data?.fiscalReconciliations || []).length} Entitas`} meta="PPh Badan 22%" />
      </div>

      {(filings.length > 0 || (data?.fiscalReconciliations || []).length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filings.length > 0 && (
            <Panel title="DPP (Tax Base) vs Pajak Terutang per SPT" subtitle="Perbandingan dasar pengenaan pajak dan kewajiban SPT Masa">
              <RechartsBarComparisonChart
                height={220}
                valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                bars={[
                  { key: 'taxBase', name: 'DPP (Tax Base)', color: RECHARTS_PALETTE.sky },
                  { key: 'taxAmount', name: 'Pajak Terutang', color: RECHARTS_PALETTE.amber },
                ]}
                data={filings.slice(0, 8).map((f) => ({
                  label: f.filing_code,
                  taxBase: f.tax_base_idr,
                  taxAmount: f.tax_amount_idr,
                }))}
              />
            </Panel>
          )}
          {(data?.fiscalReconciliations || []).length > 0 && (
            <Panel title="Jembatan Laba Komersial vs Laba Fiskal" subtitle="Perbandingan laba akuntansi, penghasilan kena pajak & PPh Kini (22%)">
              <RechartsBarComparisonChart
                height={220}
                showZeroLine
                valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                bars={[
                  { key: 'accountingProfit', name: 'Laba Komersial', color: RECHARTS_PALETTE.indigo },
                  { key: 'taxableIncome', name: 'Laba Kena Pajak', color: RECHARTS_PALETTE.emerald },
                  { key: 'currentTax', name: 'PPh Kini (22%)', color: RECHARTS_PALETTE.rose },
                ]}
                data={(data?.fiscalReconciliations || []).slice(0, 6).map((fr: any) => ({
                  label: fr.entity_name.length > 14 ? `${fr.entity_name.slice(0, 12)}..` : fr.entity_name,
                  accountingProfit: fr.accounting_profit,
                  taxableIncome: fr.computed.taxableIncome,
                  currentTax: fr.computed.currentTax,
                }))}
              />
            </Panel>
          )}
        </div>
      )}

      <Panel title="SPT Filings & General Ledger Reconciliation" subtitle="SPT tidak diklaim terkirim ke DJP sebelum melewati validasi & pencatatan bukti setor resmi">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 px-2 text-left">Kode SPT & Entitas</th>
                <th className="py-2 px-2 text-left">Jenis Pajak</th>
                <th className="py-2 px-2 text-left">Periode / Jatuh Tempo</th>
                <th className="py-2 px-2 text-right">DPP (Tax Base)</th>
                <th className="py-2 px-2 text-right">Pajak Terutang</th>
                <th className="py-2 px-2 text-right">Selisih GL</th>
                <th className="py-2 px-2 text-left">Status</th>
                <th className="py-2 px-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filings.map((f) => (
                <tr key={f.id}>
                  <td className="py-1.5 px-2">
                    <div className="font-mono font-semibold">{f.filing_code}</div>
                    <div className="text-[11px] text-slate-500">{f.entity_name} · NPWP {f.npwp}</div>
                  </td>
                  <td className="py-1.5 px-2 font-mono">{f.tax_type} ({f.rule_version})</td>
                  <td className="py-1.5 px-2 font-mono">{f.period_code} · Due {f.due_date}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(f.tax_base_idr, currency, usdRate, true)}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">{formatCurrency(f.tax_amount_idr, currency, usdRate, true)}</td>
                  <td className={`py-1.5 px-2 text-right font-mono tabular-nums font-semibold ${f.reconciliation_diff !== 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {formatCurrency(f.reconciliation_diff, currency, usdRate, true)}
                  </td>
                  <td className="py-1.5 px-2"><StatusLabel status={f.status} /></td>
                  <td className="py-1.5 px-2 text-right">
                    {f.status === 'PREPARED' && (
                      <button onClick={() => updateFilingStatus(f.id, 'VALIDATED')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
                        Validasi
                      </button>
                    )}
                    {f.status === 'VALIDATED' && (
                      <button onClick={() => updateFilingStatus(f.id, 'APPROVED')} className="px-2.5 py-1 rounded bg-sky-700 text-white whitespace-nowrap">
                        Setujui SPT
                      </button>
                    )}
                    {f.status === 'APPROVED' && (
                      <button onClick={() => updateFilingStatus(f.id, 'SUBMITTED_RECORDED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3" />
                        Catat Lapor Resmi
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Fiscal Reconciliation Bridge (PPh Badan 22%)" subtitle="Laba Akuntansi + Beda Tetap + Beda Temporer = Penghasilan Kena Pajak">
          <div className="space-y-3">
            {(data?.fiscalReconciliations || []).map((fr: any) => (
              <div key={fr.id} className="p-3.5 rounded border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                <div className="flex justify-between font-semibold">
                  <span>{fr.entity_name} ({fr.period_code})</span>
                  <span className="font-mono text-sky-700 dark:text-sky-400">ETR: {fr.computed.effectiveTaxRatePct}%</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-slate-400">
                  <div>Laba Komersial: <span className="font-mono">{formatCurrency(fr.accounting_profit, currency, usdRate, true)}</span></div>
                  <div>Beda Tetap: <span className="font-mono">{formatCurrency(fr.permanent_differences, currency, usdRate, true)}</span></div>
                  <div>Beda Temporer: <span className="font-mono">{formatCurrency(fr.temporary_differences, currency, usdRate, true)}</span></div>
                  <div>Laba Kena Pajak: <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(fr.computed.taxableIncome, currency, usdRate, true)}</span></div>
                </div>
                <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex justify-between font-mono">
                  <span>PPh Kini (22%): {formatCurrency(fr.computed.currentTax, currency, usdRate, true)}</span>
                  <span>Pajak Tangguhan: {formatCurrency(fr.computed.deferredTaxImpact, currency, usdRate, true)}</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Effective-Dated Tax Regulation Registry" subtitle="Tarif pajak tidak di-hardcode dan menyimpan sumber regulasi resmi">
          <div className="space-y-2.5">
            {(data?.taxRules || []).map((r: any) => (
              <div key={r.id} className="p-3 rounded border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold">{r.rule_code} · {r.rate_pct}% ({r.version})</span>
                  <StatusLabel status={r.status} />
                </div>
                <div className="text-slate-800 dark:text-slate-200">{r.description}</div>
                <div className="text-[11px] text-slate-500">
                  Dasar Hukum: {r.regulation_ref} · Berlaku: {r.effective_date} {r.expiry_date ? `s/d ${r.expiry_date}` : '(Aktif)'}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function EnterpriseRiskCenter({ entityId, role }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Operational Risk');
  const [likelihood, setLikelihood] = useState('3');
  const [impact, setImpact] = useState('4');
  const [mitigation, setMitigation] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/risk/overview?entityId=${encodeURIComponent(entityId)}`, { role });
      setData(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [entityId, role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function addRisk(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<any>('/risk/register', {
        method: 'POST',
        role,
        body: { title, category, entityId, likelihood: Number(likelihood), impact: Number(impact), mitigationPlan: mitigation },
      });
      setFeedback({ type: 'success', message: `Risiko ${res.risk_code} berhasil didaftarkan ke Risk Register.` });
      setTitle('');
      setMitigation('');
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function toggleControlTest(ctrl: any) {
    const next = ctrl.test_result === 'EFFECTIVE' ? 'DEFICIENT' : 'EFFECTIVE';
    try {
      await apiRequest(`/risk/controls/${ctrl.id}/test`, {
        method: 'PATCH',
        role,
        body: { testResult: next },
      });
      setFeedback({ type: 'success', message: `Hasil uji kontrol ${ctrl.control_code} diperbarui menjadi ${next}.` });
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Memuat Enterprise Risk Register & Control Matrix..." />;

  const risks: any[] = data?.risks || [];
  const controls: any[] = data?.controls || [];
  const effectiveCtrls = controls.filter((c) => c.test_result === 'EFFECTIVE').length;
  const ctrlEffectiveness = controls.length ? Math.round((effectiveCtrls / controls.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 09 · Enterprise Risk & Control"
        title="Risk Register, 5×5 Heatmap & KRI"
        subtitle="Pemetaan risiko operasional, pemasok, keuangan & pajak dengan efektivitas kontrol internal."
      />
      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total Risiko" value={`${risks.length} Risiko`} meta="Objek Enterprise" />
        <KpiCard label="Risiko Tinggi" value={`${risks.filter((r) => r.inherent_score >= 12).length} Risiko`} meta="Skor >= 12/25" tone="danger" />
        <KpiCard label="Efektivitas Kontrol" value={`${ctrlEffectiveness}%`} meta={`${effectiveCtrls}/${controls.length} Efektif`} tone={ctrlEffectiveness >= 75 ? 'positive' : 'warning'} />
        <KpiCard label="Kontrol Defisien" value={`${controls.length - effectiveCtrls} Kontrol`} meta="Perlu Remediasi" tone={controls.length - effectiveCtrls > 0 ? 'danger' : 'positive'} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* 5x5 Heatmap + Register */}
        <Panel className="xl:col-span-8" title="5×5 Inherent Risk Heatmap, Distribusi Kategori & Risk Register" subtitle="Likelihood (Y) × Impact (X)">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center mb-4">
            <div className="grid grid-cols-5 gap-1.5 max-w-md w-full">
              {[5, 4, 3, 2, 1].map((l) =>
                [1, 2, 3, 4, 5].map((i) => {
                  const score = l * i;
                  const count = risks.filter((r) => r.likelihood === l && r.impact === i).length;
                  const bg =
                    score >= 15
                      ? 'bg-rose-600/20 border-rose-500/40 text-rose-700 dark:text-rose-300'
                      : score >= 10
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-800 dark:text-amber-300'
                      : score >= 6
                      ? 'bg-sky-500/15 border-sky-500/30 text-sky-800 dark:text-sky-300'
                      : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-300';
                  return (
                    <div key={`${l}-${i}`} className={`h-11 rounded border flex flex-col items-center justify-center text-[11px] font-mono ${bg}`}>
                      <span>{score}</span>
                      {count > 0 && <span className="font-bold text-[10px]">({count} Rsk)</span>}
                    </div>
                  );
                })
              )}
            </div>
            {risks.length > 0 && (
              <RoseOrDonutEChart
                variant="rose"
                height={220}
                valueFormatter={(v) => `Skor ${v.toFixed(1)}`}
                items={Object.entries(
                  risks.reduce((acc: Record<string, number>, r) => {
                    acc[r.category] = (acc[r.category] || 0) + r.inherent_score;
                    return acc;
                  }, {})
                ).map(([cat, total]) => ({ name: cat, value: total }))}
              />
            )}
          </div>

          <div className="space-y-2.5">
            {risks.map((r) => (
              <div key={r.id} className="p-3.5 rounded border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {r.risk_code} · {r.category} · {r.entity_name}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono">Inheren {r.inherent_score}/25 · Residual {r.residual_score}</span>
                    <StatusLabel status={r.severity} />
                  </div>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{r.title}</div>
                <div className="text-slate-600 dark:text-slate-400">
                  KRI: <span className="font-mono font-medium">{r.kri_name} = {r.kri_value}</span> (Batas: {r.kri_threshold})
                </div>
                <div className="text-slate-500">Mitigasi: {r.mitigation_plan}</div>
              </div>
            ))}
          </div>
        </Panel>

        <div className="xl:col-span-4 space-y-4">
          <Panel title="Daftarkan Risiko Baru" subtitle="Catat ke Enterprise Risk Register">
            <form onSubmit={addRisk} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Judul Risiko</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Misal: Keterlambatan Pasokan Gas Turbin" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" required />
              </div>
              <div>
                <label className="block font-medium mb-1">Kategori</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                  <option>Operational Risk</option>
                  <option>Financial Risk</option>
                  <option>Procurement & Supply Risk</option>
                  <option>Tax Compliance Risk</option>
                  <option>Cybersecurity Risk</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Likelihood (1-5)</label>
                  <input type="number" min={1} max={5} value={likelihood} onChange={(e) => setLikelihood(e.target.value)} className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Impact (1-5)</label>
                  <input type="number" min={1} max={5} value={impact} onChange={(e) => setImpact(e.target.value)} className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Rencana Mitigasi</label>
                <textarea rows={2} value={mitigation} onChange={(e) => setMitigation(e.target.value)} placeholder="Tindakan pengendalian..." className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
              </div>
              <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded bg-sky-700 hover:bg-sky-800 text-white font-semibold">
                <Plus className="w-3.5 h-3.5" />
                Simpan ke Risk Register
              </button>
            </form>
          </Panel>

          <Panel title="Internal Control Testing" subtitle="Uji efektivitas kontrol internal">
            <div className="space-y-2.5">
              {controls.map((c) => (
                <div key={c.id} className="p-3 rounded border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold">{c.control_code} · {c.control_type}</span>
                    <StatusLabel status={c.test_result} />
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">{c.objective}</div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-500">Uji terakhir: {c.last_tested_date}</span>
                    <button
                      onClick={() => toggleControlTest(c)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <ShieldAlert className="w-3 h-3" />
                      Ubah Hasil Uji
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
