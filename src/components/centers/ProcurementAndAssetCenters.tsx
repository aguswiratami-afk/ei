import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Wrench, Eye } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatCurrency, PersonaRole } from '../../types/eios';
import { DrillDownDrawer, FeedbackBanner, KpiCard, LoadingState, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';
import {
  RECHARTS_PALETTE,
  RechartsBarComparisonChart,
  RechartsComboChart,
  RechartsTrendAreaChart,
} from '../ui/EnterpriseRecharts';

interface Props {
  entityId: string;
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
}

export function ProcurementControlCenter({ entityId, role, currency, usdRate }: Props) {
  const [data, setData] = useState<any>(null);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [budgetId, setBudgetId] = useState('');
  const [desc, setDesc] = useState('');
  const [estAmount, setEstAmount] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [procRes, budRes] = await Promise.all([
        apiRequest(`/procurement/overview?entityId=${encodeURIComponent(entityId)}`, { role }),
        apiRequest<any>(`/budget/overview?entityId=${encodeURIComponent(entityId)}`, { role }),
      ]);
      setData(procRes);
      setBudgets(budRes.budgets || []);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [entityId, role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function submitPR(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/procurement/requisitions', {
        method: 'POST',
        role,
        body: { entityId, budgetId, description: desc || 'Pengadaan Operasional', estimatedAmount: Number(estAmount) },
      });
      setFeedback({
        type: 'success',
        message: `${res.pr_number} diajukan (Budget Check: ${res.budget_check_passed ? 'LOLOS' : 'BUTUH OVERRIDE'}) · Tiket ${res.workflow_code} dibuat.`,
      });
      setDesc('');
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Memuat Procure-to-Pay & Spend Intelligence..." />;

  const suppliers: any[] = data?.suppliers || [];
  const totalSpend = suppliers.reduce((s, x) => s + x.total_spend_ytd_idr, 0);
  const topSupplier = suppliers[0];

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 04 · Procurement Control"
        title="Procure-to-Pay & 3-Way Matching"
        subtitle="Kontrol Purchase Requisition terhadap anggaran, PO, dan kecocokan faktur pemasok."
      />
      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Spend YTD" value={formatCurrency(totalSpend, currency, usdRate, true)} meta={`${suppliers.length} Pemasok Aktif`} />
        <KpiCard label="Konsentrasi #1" value={`${topSupplier?.spend_concentration_pct ?? 0}%`} meta={topSupplier?.name || '-'} tone={(topSupplier?.spend_concentration_pct || 0) > 40 ? 'danger' : 'neutral'} />
        <KpiCard label="PR Menunggu" value={`${(data?.requisitions || []).filter((r: any) => r.status === 'PENDING_APPROVAL').length} PR`} meta="Antrian Workflow" tone="warning" />
        <KpiCard label="Exception Match" value={`${(data?.orders || []).filter((o: any) => o.match_status === 'PRICE_VARIANCE_FLAG').length} PO`} meta="Toleransi > 5%" tone="danger" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <Panel className="xl:col-span-8" title="Purchase Orders & Purchase Price Variance (PPV)" subtitle="PPV = (Actual Price - Standard Price) × Quantity">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2 text-left">No. PO & Deskripsi</th>
                  <th className="py-2 px-2 text-left">Supplier</th>
                  <th className="py-2 px-2 text-right">Nilai Total</th>
                  <th className="py-2 px-2 text-right">PPV (Varians)</th>
                  <th className="py-2 px-2 text-left">3-Way Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(data?.orders || []).map((po: any) => (
                  <tr key={po.id}>
                    <td className="py-1.5 px-2">
                      <div className="font-mono font-semibold">{po.po_number}</div>
                      <div className="text-slate-600 dark:text-slate-400">{po.description}</div>
                    </td>
                    <td className="py-1.5 px-2">{po.supplier_name}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(po.total_amount, currency, usdRate, true)}</td>
                    <td className={`py-1.5 px-2 text-right font-mono tabular-nums font-semibold ${po.ppv_idr > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {po.ppv_idr > 0 ? '+' : ''}{formatCurrency(po.ppv_idr, currency, usdRate, true)}
                    </td>
                    <td className="py-1.5 px-2"><StatusLabel status={po.match_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel className="xl:col-span-4" title="Ajukan Purchase Requisition (PR)" subtitle="Otomatis memeriksa sisa anggaran (RULE-BUD-001)">
          <form onSubmit={submitPR} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Pos Anggaran</label>
              <select value={budgetId} onChange={(e) => setBudgetId(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="">-- Pilih Pos Anggaran --</option>
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>{b.budget_code} — Sisa {formatCurrency(b.metrics.availableBudget, currency, usdRate, true)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Deskripsi Kebutuhan Pengadaan</label>
              <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Deskripsi item pengadaan..." className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" required />
            </div>
            <div>
              <label className="block font-medium mb-1">Estimasi Nilai (IDR)</label>
              <input type="number" value={estAmount} onChange={(e) => setEstAmount(e.target.value)} placeholder="0" className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" required />
            </div>
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded bg-sky-700 hover:bg-sky-800 text-white font-semibold">
              <Plus className="w-3.5 h-3.5" />
              Ajukan PR & Cek Anggaran
            </button>
          </form>
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Supplier Spend Concentration & Risk Rating" subtitle="Kinerja pengiriman tepat waktu (OTD) & pangsa belanja">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2 text-left">Supplier</th>
                  <th className="py-2 px-2 text-right">Spend YTD</th>
                  <th className="py-2 px-2 text-right">Konsentrasi</th>
                  <th className="py-2 px-2 text-right">OTD %</th>
                  <th className="py-2 px-2 text-left">Risiko</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 px-2 font-medium">{s.name}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{formatCurrency(s.total_spend_ytd_idr, currency, usdRate, true)}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">{s.spend_concentration_pct}%</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{s.on_time_delivery_pct}%</td>
                    <td className="py-2 px-2"><StatusLabel status={s.risk_rating} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Daftar Purchase Requisition (PR)" subtitle="Hasil validasi anggaran & status persetujuan">
          <div className="space-y-2.5">
            {(data?.requisitions || []).map((pr: any) => (
              <div key={pr.id} className="flex items-center justify-between gap-3 p-3 rounded border border-slate-200 dark:border-slate-800 text-xs">
                <div className="min-w-0">
                  <div className="font-mono font-semibold">{pr.pr_number} · {pr.budget_code}</div>
                  <div className="text-slate-700 dark:text-slate-300 truncate">{pr.description}</div>
                  <div className="text-[11px] text-slate-500">Pengaju: {pr.requester_role} · Budget Check: {pr.budget_check_passed ? 'LOLOS' : 'EXCEEDED'}</div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <div className="font-mono font-semibold">{formatCurrency(pr.estimated_amount, currency, usdRate, true)}</div>
                  <StatusLabel status={pr.status} />
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {suppliers.length > 0 && (
        <Panel title="Visualisasi Spend YTD vs On-Time Delivery (OTD %)" subtitle="Deteksi risiko konsentrasi pemasok terhadap performa ketepatan pengiriman">
          <RechartsComboChart
            height={230}
            barFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
            lineFormatter={(v) => `${v}%`}
            bar={{ key: 'spend', name: 'Spend YTD', color: RECHARTS_PALETTE.sky }}
            line={{ key: 'otd', name: 'OTD %', color: RECHARTS_PALETTE.emerald, unitSuffix: '%' }}
            data={suppliers.slice(0, 10).map((s) => ({
              label: s.name.length > 16 ? `${s.name.slice(0, 14)}..` : s.name,
              spend: s.total_spend_ytd_idr,
              otd: s.on_time_delivery_pct,
            }))}
          />
        </Panel>
      )}
    </div>
  );
}

export function FixedAssetCenter({ entityId, role, currency, usdRate }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [scheduleData, setScheduleData] = useState<any>(null);
  const [maintAssetId, setMaintAssetId] = useState('');
  const [maintDesc, setMaintDesc] = useState('');
  const [maintCost, setMaintCost] = useState('');
  const [maintDowntime, setMaintDowntime] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/fixed-assets/overview?entityId=${encodeURIComponent(entityId)}`, { role });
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

  async function openSchedule(assetId: string) {
    try {
      const res = await apiRequest(`/fixed-assets/${assetId}/schedule`, { role });
      setScheduleData(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function createMaintenance(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<any>('/fixed-assets/maintenance', {
        method: 'POST',
        role,
        body: {
          assetId: maintAssetId,
          maintenanceType: 'CORRECTIVE',
          description: maintDesc || 'Perbaikan terjadwal',
          costIdr: Number(maintCost),
          downtimeHours: Number(maintDowntime),
        },
      });
      setFeedback({ type: 'success', message: `Work Order ${res.order_code} tercatat dan memperbarui metrik aset.` });
      setMaintDesc('');
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Memuat Asset Register & Multi-Book Depreciation..." />;

  const assets: any[] = data?.assets || [];
  const totalNbv = assets.reduce((s, a) => s + a.financial_nbv, 0);
  const totalMaint = assets.reduce((s, a) => s + a.maintenance_cost_ytd, 0);
  const totalDowntime = assets.reduce((s, a) => s + a.downtime_hours_ytd, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 05 · Fixed Asset Management"
        title="Asset Lifecycle & Multi-Book Depreciation"
        subtitle="Pemisahan buku depresiasi Akuntansi (PSAK) vs Fiskal serta pelacakan maintenance & downtime."
      />
      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total NBV Akuntansi" value={formatCurrency(totalNbv, currency, usdRate, true)} meta={`${assets.length} Aset Aktif`} />
        <KpiCard label="Maint. YTD" value={formatCurrency(totalMaint, currency, usdRate, true)} meta="Preventive + Corrective" tone="warning" />
        <KpiCard label="Downtime YTD" value={`${totalDowntime} Jam`} meta="SCADA IoT Telemetry" tone={totalDowntime > 200 ? 'danger' : 'neutral'} />
        <KpiCard label="Kondisi Kritis" value={`${assets.filter((a) => a.condition_status === 'CRITICAL').length} Unit`} meta="Prioritas CAPEX" tone="danger" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <Panel className="xl:col-span-8" title="Fixed Asset Register (Multi-Book)" subtitle="Klik 'Jadwal Multi-Book' untuk membandingkan depresiasi Financial Book vs Tax Book">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2 text-left">Tag & Nama Aset</th>
                  <th className="py-2 px-2 text-left">Metode</th>
                  <th className="py-2 px-2 text-right">NBV Akuntansi</th>
                  <th className="py-2 px-2 text-right">NBV Fiskal</th>
                  <th className="py-2 px-2 text-right">Maint. YTD</th>
                  <th className="py-2 px-2 text-left">Kondisi</th>
                  <th className="py-2 px-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {assets.map((a) => (
                  <tr key={a.id}>
                    <td className="py-1.5 px-2">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{a.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{a.asset_tag} · {a.qr_code}</div>
                    </td>
                    <td className="py-1.5 px-2 font-mono text-[11px]">{a.depreciation_method} ({a.useful_life_years}th / Fiskal {a.tax_useful_life_years}th)</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">{formatCurrency(a.financial_nbv, currency, usdRate, true)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(a.tax_nbv, currency, usdRate, true)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(a.maintenance_cost_ytd, currency, usdRate, true)} ({a.downtime_hours_ytd}j)</td>
                    <td className="py-1.5 px-2"><StatusLabel status={a.condition_status} /></td>
                    <td className="py-1.5 px-2 text-right">
                      <button
                        onClick={() => openSchedule(a.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Eye className="w-3 h-3" />
                        Jadwal Multi-Book
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel className="xl:col-span-4" title="Catat Maintenance Work Order" subtitle="Pemeliharaan langsung memperbarui TCO & downtime aset">
          <form onSubmit={createMaintenance} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Pilih Aset Tetap</label>
              <select value={maintAssetId} onChange={(e) => setMaintAssetId(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="">-- Pilih Aset Tetap --</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>{a.asset_tag} — {a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Deskripsi Pekerjaan</label>
              <input value={maintDesc} onChange={(e) => setMaintDesc(e.target.value)} placeholder="Deskripsi pekerjaan maintenance..." className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" required />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Biaya (IDR)</label>
                <input type="number" value={maintCost} onChange={(e) => setMaintCost(e.target.value)} placeholder="0" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Downtime (Jam)</label>
                <input type="number" value={maintDowntime} onChange={(e) => setMaintDowntime(e.target.value)} placeholder="0" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
              </div>
            </div>
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded bg-sky-700 hover:bg-sky-800 text-white font-semibold">
              <Wrench className="w-3.5 h-3.5" />
              Simpan Work Order
            </button>
          </form>
        </Panel>
      </div>

      {assets.length > 0 && (
        <Panel title="Perbandingan NBV Akuntansi vs NBV Fiskal & Biaya Pemeliharaan" subtitle="8 aset utama berdasarkan nilai buku akuntansi (PSAK 16) vs fiskal (UU PPh)">
          <RechartsBarComparisonChart
            height={230}
            valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
            bars={[
              { key: 'financialNbv', name: 'NBV Akuntansi', color: RECHARTS_PALETTE.sky },
              { key: 'taxNbv', name: 'NBV Fiskal', color: RECHARTS_PALETTE.amber },
              { key: 'maintCost', name: 'Biaya Maint. YTD', color: RECHARTS_PALETTE.rose },
            ]}
            data={assets.slice(0, 8).map((a) => ({
              label: a.asset_tag,
              financialNbv: a.financial_nbv,
              taxNbv: a.tax_nbv,
              maintCost: a.maintenance_cost_ytd,
            }))}
          />
        </Panel>
      )}

      <DrillDownDrawer
        open={Boolean(scheduleData)}
        title={scheduleData ? `Jadwal Depresiasi Multi-Book: ${scheduleData.asset.name}` : ''}
        subtitle={scheduleData ? `${scheduleData.asset.asset_tag} · Perolehan ${formatCurrency(scheduleData.asset.acquisition_cost, currency, usdRate, true)}` : ''}
        onClose={() => setScheduleData(null)}
      >
        {scheduleData && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Kurva Penurunan Nilai Buku (Financial Book vs Tax Book)
              </div>
              <RechartsTrendAreaChart
                height={200}
                valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                series={[
                  { key: 'financialClosing', name: 'NBV Akuntansi', color: RECHARTS_PALETTE.sky },
                  { key: 'taxClosing', name: 'NBV Fiskal', color: RECHARTS_PALETTE.amber, dashed: true },
                ]}
                data={Array.from(
                  { length: Math.max(scheduleData.financialBook.length, scheduleData.taxBook.length) },
                  (_, idx) => ({
                    label: `Thn ${idx + 1}`,
                    financialClosing: scheduleData.financialBook[idx]?.closingNbv ?? 0,
                    taxClosing: scheduleData.taxBook[idx]?.closingNbv ?? 0,
                  })
                )}
              />
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-2">Financial Book ({scheduleData.asset.depreciation_method}, {scheduleData.asset.useful_life_years} Tahun)</h4>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-1.5 text-left">Thn</th>
                    <th className="py-1.5 text-right">NBV Awal</th>
                    <th className="py-1.5 text-right">Depresiasi</th>
                    <th className="py-1.5 text-right">NBV Akhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {scheduleData.financialBook.map((r: any) => (
                    <tr key={r.year}>
                      <td className="py-1.5 font-mono">Tahun {r.year}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(r.openingNbv, currency, usdRate, true)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(r.depreciation, currency, usdRate, true)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-semibold">{formatCurrency(r.closingNbv, currency, usdRate, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-2">Tax / Fiscal Book (Garis Lurus Fiskal, {scheduleData.asset.tax_useful_life_years} Tahun, Residu Rp 0)</h4>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-1.5 text-left">Thn</th>
                    <th className="py-1.5 text-right">NBV Fiskal Awal</th>
                    <th className="py-1.5 text-right">Depresiasi Fiskal</th>
                    <th className="py-1.5 text-right">NBV Fiskal Akhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {scheduleData.taxBook.map((r: any) => (
                    <tr key={r.year}>
                      <td className="py-1.5 font-mono">Tahun {r.year}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(r.openingNbv, currency, usdRate, true)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(r.depreciation, currency, usdRate, true)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-semibold">{formatCurrency(r.closingNbv, currency, usdRate, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DrillDownDrawer>
    </div>
  );
}
