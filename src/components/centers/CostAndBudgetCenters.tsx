import React, { useEffect, useState, useCallback } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatCurrency, PersonaRole } from '../../types/eios';
import { FeedbackBanner, KpiCard, LoadingState, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';
import { AllocationTreemapEChart, StackedHorizontalEChart } from '../ui/ModernECharts';

interface Props {
  entityId: string;
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
}

export function CostIntelligenceCenter({ entityId, role, currency, usdRate }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest(`/cost/overview?entityId=${encodeURIComponent(entityId)}`, { role })
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [entityId, role]);

  if (loading && !data) return <LoadingState label="Menghitung ABC Rates & Unit Costing..." />;

  const products: any[] = data?.products || [];
  const totalRevenue = products.reduce((s, p) => s + p.metrics.totalRevenue, 0);
  const totalCost = products.reduce((s, p) => s + p.metrics.totalCost, 0);
  const totalCM = products.reduce((s, p) => s + p.metrics.contributionMargin, 0);
  const totalVariance = products.reduce((s, p) => s + p.metrics.totalVariance, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 02 · Cost Intelligence"
        title="ABC Costing, Unit Cost & Profitabilitas"
        subtitle="Analisis perilaku biaya, tarif aktivitas ABC, BEP, dan varians harga vs standar."
      />
      {error && <FeedbackBanner type="error" message={error} onClose={() => setError(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Pendapatan Produk" value={formatCurrency(totalRevenue, currency, usdRate, true)} meta={`${products.length} Lini Produk`} />
        <KpiCard label="Biaya Produksi" value={formatCurrency(totalCost, currency, usdRate, true)} meta="Material + Labor + Overhead" />
        <KpiCard label="Contribution Margin" value={formatCurrency(totalCM, currency, usdRate, true)} meta={`Rasio: ${totalRevenue > 0 ? ((totalCM / totalRevenue) * 100).toFixed(1) : 0}%`} tone="positive" />
        <KpiCard label="Varians Biaya" value={formatCurrency(totalVariance, currency, usdRate, true)} meta={totalVariance > 0 ? 'UNFAVORABLE' : 'FAVORABLE'} tone={totalVariance > 0 ? 'danger' : 'positive'} />
      </div>

      {(products.length > 0 || (data?.abcActivities || []).length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Treemap Komposisi Biaya Produk" subtitle="Proporsi biaya produksi per lini produk/layanan">
            <AllocationTreemapEChart
              height={210}
              valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
              items={products.slice(0, 10).map((p) => ({
                name: p.product_name,
                value: p.metrics.totalCost,
              }))}
            />
          </Panel>
          <Panel title="Treemap Pool Aktivitas ABC" subtitle="Alokasi biaya aktivitas per pusat biaya">
            <AllocationTreemapEChart
              height={210}
              valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
              items={(data?.abcActivities || []).slice(0, 10).map((a: any) => ({
                name: a.activity_name,
                value: a.total_pool_cost_idr,
              }))}
            />
          </Panel>
        </div>
      )}

      <Panel title="Product & Service Costing, Contribution Margin & Break-Even Analysis" subtitle="Perhitungan deterministik BEP Units, Unit Cost Aktual vs Standar, dan Varians">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 px-2 text-left">Produk / Layanan</th>
                <th className="py-2 px-2 text-right">Volume</th>
                <th className="py-2 px-2 text-right">Unit Cost Aktual</th>
                <th className="py-2 px-2 text-right">Unit Cost Standar</th>
                <th className="py-2 px-2 text-right">CM Ratio</th>
                <th className="py-2 px-2 text-right">BEP (Unit)</th>
                <th className="py-2 px-2 text-right">Total Varians</th>
                <th className="py-2 px-2 text-left">Status Varians</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-1.5 px-2">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{p.product_name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{p.product_code} · {p.entity_name}</div>
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{p.units_produced.toLocaleString('id-ID')}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(p.metrics.actualUnitCost, currency, usdRate, true)}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(p.standard_unit_cost, currency, usdRate, true)}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">{p.metrics.cmRatioPct}%</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{p.metrics.bepUnits.toLocaleString('id-ID')}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(p.metrics.totalVariance, currency, usdRate, true)}</td>
                  <td className="py-1.5 px-2"><StatusLabel status={p.metrics.varianceType} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Activity-Based Costing (ABC) Pool & Driver Rates" subtitle="Tarif aktivitas = Total Pool Cost / Total Activity Driver Volume">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 px-2 text-left">Aktivitas</th>
                <th className="py-2 px-2 text-left">Cost Center</th>
                <th className="py-2 px-2 text-left">Cost Driver</th>
                <th className="py-2 px-2 text-right">Total Pool Cost</th>
                <th className="py-2 px-2 text-right">Volume Driver</th>
                <th className="py-2 px-2 text-right">Activity Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {(data?.abcActivities || []).map((a: any) => (
                <tr key={a.id}>
                  <td className="py-1.5 px-2">
                    <div className="font-medium">{a.activity_name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{a.activity_code}</div>
                  </td>
                  <td className="py-1.5 px-2">{a.cost_center_code} — {a.cost_center_name}</td>
                  <td className="py-1.5 px-2">{a.driver_name}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(a.total_pool_cost_idr, currency, usdRate, true)}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{a.total_driver_volume.toLocaleString('id-ID')} {a.unit_label}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-400">
                    {formatCurrency(a.activity_rate_idr, currency, usdRate, false)} / {a.unit_label}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

export function BudgetManagementCenter({ entityId, role, currency, usdRate }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/budget/overview?entityId=${encodeURIComponent(entityId)}`, { role });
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

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/budget/transfer', {
        method: 'POST',
        role,
        body: { fromBudgetId: fromId, toBudgetId: toId, amount: Number(amount), reason },
      });
      setFeedback({ type: 'success', message: `Transfer anggaran senilai ${formatCurrency(Number(amount), currency, usdRate, true)} berhasil dicatat.` });
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Memuat Budget Control & Commitments..." />;

  const budgets: any[] = data?.budgets || [];
  const totalApproved = budgets.reduce((s, b) => s + b.approved_amount, 0);
  const totalCommitted = budgets.reduce((s, b) => s + b.committed_amount, 0);
  const totalActual = budgets.reduce((s, b) => s + b.actual_amount, 0);
  const totalAvailable = budgets.reduce((s, b) => s + b.metrics.availableBudget, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 03 · Budget Management"
        title="Budget Planning & Commitment Control"
        subtitle="Pemisahan Pagu Disetujui, Komitmen PO/PR, Realisasi Aktual, dan Forecast EAC."
      />
      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Anggaran Disetujui" value={formatCurrency(totalApproved, currency, usdRate, true)} meta={`${budgets.length} Pos Aktif`} />
        <KpiCard label="Realisasi Aktual" value={formatCurrency(totalActual, currency, usdRate, true)} meta={`Serapan: ${totalApproved > 0 ? ((totalActual / totalApproved) * 100).toFixed(1) : 0}%`} />
        <KpiCard label="Komitmen (PO)" value={formatCurrency(totalCommitted, currency, usdRate, true)} meta="Terikat Procurement" tone="warning" />
        <KpiCard label="Sisa Tersedia" value={formatCurrency(totalAvailable, currency, usdRate, true)} meta="Approved - Actual - Commit" tone={totalAvailable >= 0 ? 'positive' : 'danger'} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <Panel className="xl:col-span-8" title="Budget vs Actual & Commitment Utilization" subtitle="Formula: Available = Approved - Actual - Committed - Obligation">
          {budgets.length > 0 && (
            <StackedHorizontalEChart
              height={Math.min(300, Math.max(170, budgets.slice(0, 8).length * 32 + 45))}
              labels={budgets.slice(0, 8).map((b) => b.budget_code.replace('BUD-2026-', 'CC-'))}
              valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
              segments={[
                {
                  name: 'Aktual',
                  data: budgets.slice(0, 8).map((b) => Math.max(0, b.actual_amount)),
                  color: '#0ea5e9',
                },
                {
                  name: 'Komitmen PO',
                  data: budgets.slice(0, 8).map((b) => Math.max(0, b.committed_amount)),
                  color: '#f59e0b',
                },
                {
                  name: 'Tersedia',
                  data: budgets.slice(0, 8).map((b) => Math.max(0, b.metrics.availableBudget)),
                  color: '#10b981',
                },
              ]}
            />
          )}
          <div className="overflow-x-auto mt-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2 text-left">Anggaran</th>
                  <th className="py-2 px-2 text-left">Kategori</th>
                  <th className="py-2 px-2 text-right">Disetujui</th>
                  <th className="py-2 px-2 text-right">Aktual</th>
                  <th className="py-2 px-2 text-right">Komitmen</th>
                  <th className="py-2 px-2 text-right">Tersedia</th>
                  <th className="py-2 px-2 text-right">Utilisasi</th>
                  <th className="py-2 px-2 text-right">EAC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {budgets.map((b) => (
                  <tr key={b.id}>
                    <td className="py-1.5 px-2">
                      <div className="font-medium">{b.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{b.budget_code} · {b.version} · {b.owner_role}</div>
                    </td>
                    <td className="py-1.5 px-2 font-mono">{b.category}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(b.approved_amount, currency, usdRate, true)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(b.actual_amount, currency, usdRate, true)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(b.committed_amount, currency, usdRate, true)}</td>
                    <td className={`py-1.5 px-2 text-right font-mono tabular-nums font-semibold ${b.metrics.availableBudget < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {formatCurrency(b.metrics.availableBudget, currency, usdRate, true)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{b.metrics.utilizationPct}%</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(b.forecast_eac, currency, usdRate, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel className="xl:col-span-4" title="Budget Transfer / Realokasi" subtitle="Memindahkan pagu tersedia antar Cost Center secara teraudit">
          <form onSubmit={handleTransfer} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Dari Anggaran Sumber</label>
              <select value={fromId} onChange={(e) => setFromId(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="">-- Pilih Anggaran Sumber --</option>
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>{b.budget_code} — Sisa {formatCurrency(b.metrics.availableBudget, currency, usdRate, true)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Ke Anggaran Tujuan</label>
              <select value={toId} onChange={(e) => setToId(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="">-- Pilih Anggaran Tujuan --</option>
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>{b.budget_code} — {b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Nominal Transfer (IDR)</label>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Justifikasi Bisnis</label>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan realokasi anggaran..." required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
            </div>
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded bg-sky-700 hover:bg-sky-800 text-white font-semibold">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Eksekusi Transfer Anggaran
            </button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
