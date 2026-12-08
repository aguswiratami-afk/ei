import React, { useEffect, useState, useCallback } from 'react';
import { Eye, Plus } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatCurrency, formatUsd, PersonaRole } from '../../types/eios';
import { DrillDownDrawer, FeedbackBanner, KpiCard, LoadingState, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';
import { ComboBarLineEChart } from '../ui/ModernECharts';
import {
  RECHARTS_PALETTE,
  RechartsBarComparisonChart,
  RechartsTrendAreaChart,
} from '../ui/EnterpriseRecharts';

interface Props {
  entityId: string;
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
}

export function LeaseAccountingCenter({ entityId, role, currency, usdRate }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [selectedLease, setSelectedLease] = useState<any>(null);
  const [lessorName, setLessorName] = useState('');
  const [assetDesc, setAssetDesc] = useState('');
  const [termMonths, setTermMonths] = useState('');
  const [freq, setFreq] = useState<'ANNUAL' | 'QUARTERLY' | 'MONTHLY'>('ANNUAL');
  const [payment, setPayment] = useState('');
  const [ibr, setIbr] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/leases/overview?entityId=${encodeURIComponent(entityId)}`, { role });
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

  async function createLease(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<any>('/leases', {
        method: 'POST',
        role,
        body: {
          entityId,
          lessorName,
          assetDescription: assetDesc,
          leaseTermMonths: Number(termMonths),
          paymentFrequency: freq,
          periodicPayment: Number(payment),
          annualIbrPct: Number(ibr),
        },
      });
      setFeedback({
        type: 'success',
        message: `Kontrak ${res.contract_code} diakui (PV Liabilitas Awal: ${formatCurrency(res.initialLeaseLiability, currency, usdRate, true)}).`,
      });
      setLessorName('');
      setAssetDesc('');
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Menghitung Jadwal PSAK 116 / IFRS 16..." />;

  const leases: any[] = data?.leases || [];
  const totalLiability = leases.reduce((s, l) => s + l.current_liability, 0);
  const totalRou = leases.reduce((s, l) => s + l.current_rou_nbv, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 06 · Lease Accounting (PSAK 116)"
        title="Lease Liability & ROU Asset"
        subtitle="Pengakuan awal berbasis Present Value (IBR) dan jadwal akresi bunga periodik."
      />
      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Liabilitas Sewa" value={formatCurrency(totalLiability, currency, usdRate, true)} meta={`${leases.length} Kontrak Aktif`} />
        <KpiCard label="Nilai Buku ROU" value={formatCurrency(totalRou, currency, usdRate, true)} meta="Right-of-Use Net" />
        <KpiCard label="Standar" value="PSAK 116" meta="Selaras IFRS 16" />
        <KpiCard label="Rata-Rata IBR" value={`${leases.length ? (leases.reduce((s, l) => s + l.annual_ibr_pct, 0) / leases.length).toFixed(2) : 0}%`} meta="Discount Rate p.a." />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <Panel className="xl:col-span-8" title="Daftar Kontrak Sewa Aktif" subtitle="Klik 'Jadwal PSAK 116' untuk memeriksa akresi bunga & amortisasi ROU per periode">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2 text-left">Kontrak & Aset Sewa</th>
                  <th className="py-2 px-2 text-left">Tenor / Frekuensi</th>
                  <th className="py-2 px-2 text-right">IBR %</th>
                  <th className="py-2 px-2 text-right">Liabilitas Berjalan</th>
                  <th className="py-2 px-2 text-right">ROU NBV</th>
                  <th className="py-2 px-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {leases.map((l) => (
                  <tr key={l.id}>
                    <td className="py-1.5 px-2">
                      <div className="font-medium">{l.asset_description}</div>
                      <div className="font-mono text-[11px] text-slate-500">{l.contract_code} · {l.lessor_name}</div>
                    </td>
                    <td className="py-1.5 px-2 font-mono">{l.lease_term_months} Bln · {l.payment_frequency}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{l.annual_ibr_pct}%</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">{formatCurrency(l.current_liability, currency, usdRate, true)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{formatCurrency(l.current_rou_nbv, currency, usdRate, true)}</td>
                    <td className="py-1.5 px-2 text-right">
                      <button
                        onClick={() => setSelectedLease(l)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Eye className="w-3 h-3" />
                        Jadwal PSAK 116
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel className="xl:col-span-4" title="Pengakuan Kontrak Sewa Baru" subtitle="Kalkulasi otomatis PV Lease Liability & ROU Asset">
          <form onSubmit={createLease} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Nama Lessor</label>
              <input value={lessorName} onChange={(e) => setLessorName(e.target.value)} placeholder="Nama perusahaan lessor" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" required />
            </div>
            <div>
              <label className="block font-medium mb-1">Deskripsi Aset Sewaan</label>
              <input value={assetDesc} onChange={(e) => setAssetDesc(e.target.value)} placeholder="Deskripsi aset sewaan" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" required />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Tenor (Bulan)</label>
                <input type="number" value={termMonths} onChange={(e) => setTermMonths(e.target.value)} placeholder="36" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Frekuensi Bayar</label>
                <select value={freq} onChange={(e) => setFreq(e.target.value as any)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                  <option value="ANNUAL">Tahunan</option>
                  <option value="QUARTERLY">Kuartalan</option>
                  <option value="MONTHLY">Bulanan</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Sewa per Periode (IDR)</label>
                <input type="number" value={payment} onChange={(e) => setPayment(e.target.value)} placeholder="0" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">IBR Tahunan (%)</label>
                <input type="number" step="0.1" value={ibr} onChange={(e) => setIbr(e.target.value)} placeholder="7.5" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
              </div>
            </div>
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded bg-sky-700 hover:bg-sky-800 text-white font-semibold">
              <Plus className="w-3.5 h-3.5" />
              Hitung & Akui Kontrak PSAK 116
            </button>
          </form>
        </Panel>
      </div>

      {leases.length > 0 && (
        <Panel title="Eksposur Liabilitas Sewa vs ROU Asset per Kontrak (PSAK 116)" subtitle="Perbandingan saldo liabilitas sewa berjalan dan nilai buku aset hak-guna (ROU)">
          <RechartsBarComparisonChart
            height={220}
            valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
            bars={[
              { key: 'liability', name: 'Liabilitas Berjalan', color: RECHARTS_PALETTE.indigo },
              { key: 'rouNbv', name: 'ROU Asset NBV', color: RECHARTS_PALETTE.emerald },
            ]}
            data={leases.slice(0, 8).map((l) => ({
              label: l.contract_code,
              liability: l.current_liability,
              rouNbv: l.current_rou_nbv,
            }))}
          />
        </Panel>
      )}

      <DrillDownDrawer
        open={Boolean(selectedLease)}
        title={selectedLease ? `Jadwal PSAK 116: ${selectedLease.contract_code}` : ''}
        subtitle={selectedLease ? `${selectedLease.asset_description} · IBR ${selectedLease.annual_ibr_pct}% p.a.` : ''}
        onClose={() => setSelectedLease(null)}
      >
        {selectedLease && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Initial Lease Liability (PV)</div>
                <div className="text-sm font-mono font-semibold mt-0.5">{formatCurrency(selectedLease.initial_lease_liability, currency, usdRate, true)}</div>
              </div>
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Initial ROU Asset</div>
                <div className="text-sm font-mono font-semibold mt-0.5">{formatCurrency(selectedLease.initial_rou_asset, currency, usdRate, true)}</div>
              </div>
            </div>
            {(selectedLease.schedule || []).length > 0 && (
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                <div className="font-semibold text-slate-900 dark:text-slate-100 mb-2">
                  Kurva Amortisasi Liabilitas & Beban Bunga Periodik
                </div>
                <RechartsTrendAreaChart
                  height={190}
                  valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                  series={[
                    { key: 'closingLiability', name: 'Saldo Akhir Liabilitas', color: RECHARTS_PALETTE.indigo },
                    { key: 'interestExpense', name: 'Beban Bunga', color: RECHARTS_PALETTE.rose },
                    { key: 'rouDepreciation', name: 'Depresiasi ROU', color: RECHARTS_PALETTE.emerald, dashed: true },
                  ]}
                  data={(selectedLease.schedule || []).map((row: any) => ({
                    label: `P-${row.period}`,
                    closingLiability: row.closingLiability,
                    interestExpense: row.interestExpense,
                    rouDepreciation: row.rouDepreciation,
                  }))}
                />
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-1.5 text-left">Prd</th>
                    <th className="py-1.5 text-right">Saldo Awal</th>
                    <th className="py-1.5 text-right">Bunga</th>
                    <th className="py-1.5 text-right">Pembayaran</th>
                    <th className="py-1.5 text-right">Saldo Akhir</th>
                    <th className="py-1.5 text-right">ROU Dep.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(selectedLease.schedule || []).map((row: any) => (
                    <tr key={row.period}>
                      <td className="py-1.5 font-mono">P-{row.period}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(row.openingLiability, currency, usdRate, true)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(row.interestExpense, currency, usdRate, true)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(row.leasePayment, currency, usdRate, true)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-semibold">{formatCurrency(row.closingLiability, currency, usdRate, true)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCurrency(row.rouDepreciation, currency, usdRate, true)}</td>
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

export function TreasuryLiquidityCenter({ entityId, role, currency, usdRate }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest(`/treasury/overview?entityId=${encodeURIComponent(entityId)}`, { role })
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [entityId, role]);

  if (loading && !data) return <LoadingState label="Memuat Posisi Kas & Liquidity Forecast..." />;

  const banks: any[] = data?.bankAccounts || [];
  const totalBalance = banks.reduce((s, b) => s + b.balance_idr, 0);
  const totalAvailable = banks.reduce((s, b) => s + b.available_idr, 0);
  const wc = data?.workingCapitalMetrics || {};

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 07 · Treasury & Liquidity"
        title="Cash Position, Forecast & Debt Covenants"
        subtitle="Saldo kas multi-bank & mata uang, proyeksi arus kas, CCC, dan kepatuhan rasio DSCR."
      />
      {error && <FeedbackBanner type="error" message={error} onClose={() => setError(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Saldo Kas Total" value={formatCurrency(totalBalance, currency, usdRate, true)} meta={`USD: Rp ${data?.fxUsd?.toLocaleString('id-ID')}`} />
        <KpiCard label="Kas Bebas" value={formatCurrency(totalAvailable, currency, usdRate, true)} meta={`Restricted: ${formatCurrency(totalBalance - totalAvailable, currency, usdRate, true)}`} tone="positive" />
        <KpiCard label="Cash Conversion" value={`${wc.ccc ?? 0} Hr`} meta={`DSO ${wc.dso} + DIO ${wc.dio} - DPO ${wc.dpo}`} />
        <KpiCard label="Fasilitas Kredit" value={`${(data?.debtFacilities || []).length} Aktif`} meta="DSCR > Covenant Min" tone="positive" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <Panel className="xl:col-span-7" title="Bank Accounts & Multi-Currency Cash Pool" subtitle="Terintegrasi melalui ISO 20022 Host-to-Host Banking Sync">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2 text-left">Bank & Rekening</th>
                  <th className="py-2 px-2 text-left">Tipe</th>
                  <th className="py-2 px-2 text-left">Mata Uang</th>
                  <th className="py-2 px-2 text-right">Saldo Asli</th>
                  <th className="py-2 px-2 text-right">Ekuivalen Tersedia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {banks.map((b) => (
                  <tr key={b.id}>
                    <td className="py-1.5 px-2">
                      <div className="font-medium">{b.bank_name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{b.account_number_masked} · {b.entity_name}</div>
                    </td>
                    <td className="py-1.5 px-2 font-mono text-[11px]">{b.account_type}</td>
                    <td className="py-1.5 px-2 font-mono">{b.currency}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                      {b.currency === 'USD' ? formatUsd(b.balance) : formatCurrency(b.balance, currency, usdRate, true)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">
                      {formatCurrency(b.available_idr, currency, usdRate, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel className="xl:col-span-5" title="4-Month Rolling Cash Forecast" subtitle="Proyeksi Inflow vs Outflow + Kurva Net Cash Flow">
          {(data?.cashForecasts || []).length > 0 && (
            <ComboBarLineEChart
              height={200}
              labels={(data?.cashForecasts || []).slice(0, 8).map((cf: any) => cf.period_label)}
              barFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
              lineFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
              bars={[
                {
                  name: 'Proyeksi Inflow',
                  data: (data?.cashForecasts || []).slice(0, 8).map((cf: any) => cf.projected_inflow),
                  colorTop: '#0ea5e9',
                  colorBottom: '#0ea5e933',
                },
                {
                  name: 'Total Outflow',
                  data: (data?.cashForecasts || []).slice(0, 8).map((cf: any) => cf.projected_outflow + cf.debt_service + cf.capex_outflow),
                  colorTop: '#f43f5e',
                  colorBottom: '#f43f5e33',
                },
              ]}
              line={{
                name: 'Net Cash',
                data: (data?.cashForecasts || []).slice(0, 8).map((cf: any) => cf.net_cash_flow),
                color: '#10b981',
              }}
            />
          )}
          <div className="mt-4 space-y-2 text-xs">
            {(data?.cashForecasts || []).map((cf: any) => (
              <div key={cf.id} className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="font-medium">{cf.period_label}</span>
                <span className={`font-mono font-semibold ${cf.net_cash_flow >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  Net: {cf.net_cash_flow >= 0 ? '+' : ''}{formatCurrency(cf.net_cash_flow, currency, usdRate, true)}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="Debt Facilities & Covenant Monitoring" subtitle="Pemantauan rasio Debt Service Coverage Ratio (DSCR)">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.debtFacilities || []).map((d: any) => (
            <div key={d.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 text-xs">
              <div>
                <div className="font-mono font-semibold text-sky-700 dark:text-sky-400">{d.facility_code} · {d.lender}</div>
                <div className="text-sm font-semibold mt-1">{formatCurrency(d.principal_idr, currency, usdRate, true)}</div>
                <div className="text-slate-500 mt-0.5">Bunga {d.interest_rate_pct}% · Jatuh Tempo {d.maturity_date}</div>
              </div>
              <div className="text-right space-y-1">
                <div className="font-mono">DSCR: <span className="font-semibold">{d.current_dscr}x</span> (Min {d.covenant_dscr_min}x)</div>
                <StatusLabel status={d.status} />
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
