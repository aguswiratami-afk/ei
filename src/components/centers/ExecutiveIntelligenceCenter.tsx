import React, { useEffect, useState, useCallback } from 'react';
import { SlidersHorizontal, ArrowRight, CheckSquare, FilePlus2, GitBranch, Sparkles, Play, Workflow } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { CenterId, formatCurrency, PersonaRole } from '../../types/eios';
import {
  DrillDownDrawer,
  FeedbackBanner,
  KpiCard,
  LoadingState,
  PageHeader,
  Panel,
  StatusLabel,
} from '../ui/SharedPrimitives';
import { RadialGaugeEChart } from '../ui/ModernECharts';
import {
  ENTERPRISE_PALETTE,
  EnterpriseBarChart,
  FinancialWaterfall,
  TrendLineChart,
} from '../charts';

interface Props {
  entityId: string;
  onSelectEntity: (id: string) => void;
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
  onNavigate: (center: CenterId) => void;
}

export function ExecutiveIntelligenceCenter({
  entityId,
  onSelectEntity,
  role,
  currency,
  usdRate,
  onNavigate,
}: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [selectedInsight, setSelectedInsight] = useState<any>(null);

  // Scenario Simulator state
  const [simParams, setSimParams] = useState({
    revenueDeltaPct: 0,
    materialCostDeltaPct: 0,
    ibrDeltaBps: 0,
    fxDeltaPct: 0,
    replaceCncMachine: false,
  });
  const [simResult, setSimResult] = useState<any>(null);
  const [simRunning, setSimRunning] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/executive/overview?entityId=${encodeURIComponent(entityId)}`, { role });
      setData(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [entityId, role]);

  const runSimulation = useCallback(async (params = simParams) => {
    setSimRunning(true);
    try {
      const res = await apiRequest('/executive/simulate', {
        method: 'POST',
        role,
        body: { entityId, ...params },
      });
      setSimResult(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSimRunning(false);
    }
  }, [entityId, role, simParams]);

  useEffect(() => {
    loadData();
    runSimulation();
  }, [loadData]);

  async function convertInsightToDecision(insight: any) {
    try {
      const res = await apiRequest<any>('/executive/decisions', {
        method: 'POST',
        role,
        body: {
          insightId: insight.id,
          title: `Keputusan: ${insight.title}`,
          problemStatement: insight.summary,
          affectedDomains: insight.domain,
          entityId: insight.entity_id,
          chosenOption: insight.recommendation,
          financialImpactIdr: insight.financial_impact_idr,
          expectedOutcome: insight.operational_impact,
          actionTitle: `Eksekusi ${insight.insight_code}`,
          actionOwnerRole: 'COO',
        },
      });
      setFeedback({
        type: 'success',
        message: `Keputusan ${res.decision_code} dan Action Plan berhasil dicatat dan diaudit.`,
      });
      setSelectedInsight(null);
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function advanceAction(action: any) {
    const nextProgress = action.progress_pct >= 100 ? 100 : Math.min(100, action.progress_pct + 30);
    try {
      await apiRequest(`/executive/actions/${action.id}`, {
        method: 'PATCH',
        role,
        body: {
          progressPct: nextProgress,
          evidenceNote: `Progres diperbarui menjadi ${nextProgress}% oleh ${role} pada ${new Date().toLocaleDateString('id-ID')}.`,
        },
      });
      setFeedback({ type: 'success', message: `Progres ${action.action_code} diperbarui menjadi ${nextProgress}%.` });
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Menghubungkan 10 pusat data enterprise..." />;

  const kpis = data?.kpis || {};

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 10 · Executive Decision Intelligence"
        title="Executive Intelligence Center"
        subtitle="Sintesis lintas 9 pusat operasional: keuangan, biaya, anggaran, pengadaan, aset, sewa, kas, pajak & risiko."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => onNavigate('data-input')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-700 hover:bg-emerald-800 text-white whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Input Data
            </button>
            <button
              onClick={() => onNavigate('blueprint')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Workflow className="w-3.5 h-3.5" />
              Blueprint
            </button>
            <button
              onClick={() => onNavigate('graph')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <GitBranch className="w-3.5 h-3.5" />
              Graph
            </button>
            <button
              onClick={() => onNavigate('ai-analyst')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-sky-700 hover:bg-sky-800 text-white whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ask AI
            </button>
          </div>
        }
      />

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />
      )}

      {(data?.entityScorecard || []).length === 0 && (data?.insights || []).length === 0 && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Workspace Bersih — Belum Ada Data Transaksi
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Tambahkan entitas, jurnal, anggaran, aset, atau batch CSV/JSON lewat Modul Input Data.
            </p>
          </div>
          <button
            onClick={() => onNavigate('data-input')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-sky-700 hover:bg-sky-800 text-white shrink-0 whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Input Data
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard
          label="Pendapatan"
          value={formatCurrency(kpis.revenue || 0, currency, usdRate, true)}
          meta={`Laba Kotor: ${formatCurrency(kpis.grossProfit || 0, currency, usdRate, true)}`}
          onClick={() => onNavigate('financial')}
        />
        <KpiCard
          label="Laba Bersih"
          value={formatCurrency(kpis.netProfit || 0, currency, usdRate, true)}
          meta={`Margin: ${kpis.netMarginPct ?? 0}%`}
          tone={(kpis.netProfit || 0) > 0 ? 'positive' : 'danger'}
          onClick={() => onNavigate('financial')}
        />
        <KpiCard
          label="Kas Bebas"
          value={formatCurrency(kpis.availableCashIdr || 0, currency, usdRate, true)}
          meta={`Curr. Ratio: ${kpis.currentRatio ?? 0}x`}
          tone="positive"
          onClick={() => onNavigate('treasury')}
        />
        <KpiCard
          label="Utilisasi Budget"
          value={`${kpis.budgetUtilizationPct ?? 0}%`}
          meta={`Sisa: ${formatCurrency(kpis.availableBudgetIdr || 0, currency, usdRate, true)}`}
          tone={(kpis.budgetUtilizationPct || 0) > 95 ? 'warning' : 'neutral'}
          onClick={() => onNavigate('budget')}
        />
        <KpiCard
          label="Risiko Tinggi"
          value={`${kpis.highRiskCount ?? 0} Risiko`}
          meta="Skor >= 12/25"
          tone={(kpis.highRiskCount || 0) > 0 ? 'danger' : 'positive'}
          onClick={() => onNavigate('risk')}
        />
        <KpiCard
          label="Otorisasi"
          value={`${kpis.pendingApprovals ?? 0} Tiket`}
          meta="Antrian SoD"
          tone={(kpis.pendingApprovals || 0) > 0 ? 'warning' : 'neutral'}
          onClick={() => onNavigate('workflows')}
        />
      </div>

      {/* Visual Intelligence Grid */}
      {(data?.entityScorecard || []).length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Panel
            className="lg:col-span-4"
            title="Rasio Kinerja & Likuiditas"
            subtitle="Indikator kesehatan berbasis SQL"
          >
            <div className="grid grid-cols-3 gap-2">
              <RadialGaugeEChart
                title="Net Margin"
                value={Number(kpis.netMarginPct ?? 0)}
                max={50}
                unit="%"
                colorStart="#0ea5e9"
                colorEnd="#10b981"
                height={155}
              />
              <RadialGaugeEChart
                title="Util. Budget"
                value={Number(kpis.budgetUtilizationPct ?? 0)}
                max={100}
                unit="%"
                colorStart="#6366f1"
                colorEnd="#0ea5e9"
                segmented
                height={155}
              />
              <RadialGaugeEChart
                title="Curr. Ratio"
                value={Number(kpis.currentRatio ?? 0)}
                max={4}
                unit="x"
                colorStart="#10b981"
                colorEnd="#06b6d4"
                segmented
                height={155}
              />
            </div>
          </Panel>

          <Panel
            className="lg:col-span-4"
            title="Jembatan Profitabilitas (P&L Waterfall)"
            subtitle="Pendapatan → HPP → Laba Kotor → Beban & Pajak → Laba Bersih"
          >
            <FinancialWaterfall
              height={195}
              valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
              data={
                simResult?.baseline
                  ? [
                      {
                        label: 'Pendapatan',
                        value: simResult.baseline.revenue || 0,
                        stepType: 'start',
                        description: 'Total pendapatan usaha konsolidasi',
                      },
                      {
                        label: 'COGS',
                        value: -(simResult.baseline.cogs || 0),
                        stepType: 'delta',
                        description: 'Beban pokok penjualan langsung',
                      },
                      {
                        label: 'Laba Kotor',
                        value: simResult.baseline.grossProfit || 0,
                        stepType: 'total',
                        description: 'Margin kontribusi sebelum OpEx',
                      },
                      {
                        label: 'Beban Ops',
                        value: -(simResult.baseline.operatingExpenses || 0),
                        stepType: 'delta',
                        description: 'Biaya operasional & penyusutan',
                      },
                      {
                        label: 'Pajak',
                        value: -(simResult.baseline.taxExpense || 0),
                        stepType: 'delta',
                        description: 'Beban pajak penghasilan',
                      },
                      {
                        label: 'Laba Bersih',
                        value: simResult.baseline.netProfit || 0,
                        stepType: 'total',
                        description: 'Bottom-line net profit konsolidasi',
                      },
                    ]
                  : [
                      { label: 'Pendapatan', value: kpis.revenue || 0, stepType: 'start' },
                      { label: 'COGS', value: -((kpis.revenue || 0) - (kpis.grossProfit || 0)), stepType: 'delta' },
                      { label: 'Laba Kotor', value: kpis.grossProfit || 0, stepType: 'total' },
                      { label: 'OpEx & Pajak', value: -((kpis.grossProfit || 0) - (kpis.netProfit || 0)), stepType: 'delta' },
                      { label: 'Laba Bersih', value: kpis.netProfit || 0, stepType: 'total' },
                    ]
              }
            />
          </Panel>

          <Panel
            className="lg:col-span-4"
            title="Performa & Margin Lintas Entitas"
            subtitle="Pendapatan, Laba Bersih & Garis Net Margin %"
          >
            <TrendLineChart
              height={215}
              variant="area"
              valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
              secondaryValueFormatter={(v) => `${v}%`}
              series={[
                { key: 'revenue', label: 'Pendapatan', color: ENTERPRISE_PALETTE.primary },
                { key: 'netProfit', label: 'Laba Bersih', color: ENTERPRISE_PALETTE.positive },
              ]}
              secondarySeries={{
                key: 'netMarginPct',
                label: 'Margin %',
                color: ENTERPRISE_PALETTE.warning,
                unitSuffix: '%',
              }}
              data={(data?.entityScorecard || []).slice(0, 8).map((e: any) => ({
                label: e.code,
                revenue: e.revenue || 0,
                netProfit: e.netProfit || 0,
                netMarginPct: e.netMarginPct || 0,
              }))}
            />
          </Panel>
        </div>
      )}

      {/* Main 2-column grid: Insights + Scenario Simulator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Cross-Domain Insights */}
        <div className="xl:col-span-7 space-y-4">
          <Panel
            title="Cross-Domain Insights"
            subtitle="Temuan berbasis bukti dari 9 pusat operasional"
          >
            <div className="space-y-3">
              {(data?.insights || []).map((ins: any) => (
                <div
                  key={ins.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-300">{ins.insight_code}</span>
                        <span>·</span>
                        <span>{ins.period_code}</span>
                        <span>·</span>
                        <span>Keyakinan {ins.confidence_pct}%</span>
                      </div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {ins.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusLabel status={ins.severity} />
                      <StatusLabel status={ins.status} />
                    </div>
                  </div>

                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {ins.summary}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                    {(ins.supporting_evidence || []).map((ev: any, i: number) => (
                      <div
                        key={i}
                        className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
                      >
                        <div className="font-mono text-[10px] text-sky-700 dark:text-sky-400">
                          {ev.objectType} · {ev.objectId}
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 truncate">{ev.fact}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      Dampak:{' '}
                      <span className={ins.financial_impact_idr >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-700 dark:text-rose-400 font-semibold'}>
                        {ins.financial_impact_idr >= 0 ? '+' : ''}
                        {formatCurrency(ins.financial_impact_idr, currency, usdRate, true)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setSelectedInsight(ins)}
                        className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Investigasi
                      </button>
                      {ins.status !== 'CONVERTED_TO_DECISION' && (
                        <button
                          onClick={() => convertInsightToDecision(ins)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-sky-700 hover:bg-sky-800 text-white whitespace-nowrap"
                        >
                          Keputusan
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          {/* Entity Performance Scorecard */}
          <Panel
            title="Skor Kinerja Per Entitas"
            subtitle="Klik baris entitas untuk memfilter platform"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px]">
                    <th className="py-1.5 px-2 text-left font-medium">Entitas</th>
                    <th className="py-1.5 px-2 text-left font-medium">Tipe</th>
                    <th className="py-1.5 px-2 text-right font-medium">Pendapatan</th>
                    <th className="py-1.5 px-2 text-right font-medium">Laba Bersih</th>
                    <th className="py-1.5 px-2 text-right font-medium">Margin</th>
                    <th className="py-1.5 px-2 text-right font-medium">CR</th>
                    <th className="py-1.5 px-2 text-right font-medium">Risiko</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {(data?.entityScorecard || []).map((ent: any) => (
                    <tr
                      key={ent.id}
                      onClick={() => onSelectEntity(ent.id)}
                      className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                        entityId === ent.id ? 'bg-sky-50/70 dark:bg-sky-950/30' : ''
                      }`}
                    >
                      <td className="py-1.5 px-2 font-medium text-slate-900 dark:text-slate-100">
                        <div className="truncate max-w-[180px]">{ent.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{ent.code}</div>
                      </td>
                      <td className="py-1.5 px-2 text-[11px] text-slate-600 dark:text-slate-400">{ent.entity_type}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                        {formatCurrency(ent.revenue, currency, usdRate, true)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                        {formatCurrency(ent.netProfit, currency, usdRate, true)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">{ent.netMarginPct}%</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">{ent.currentRatio}x</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                        <span className={ent.maxRiskScore >= 15 ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}>
                          {ent.maxRiskScore}/25
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        {/* Scenario Simulator */}
        <div className="xl:col-span-5 space-y-4">
          <Panel
            title="Scenario Simulator"
            subtitle="Simulasi sensitivitas lintas domain"
            rightSlot={
              <button
                onClick={() => runSimulation(simParams)}
                disabled={simRunning}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-sky-700 hover:bg-sky-800 text-white disabled:opacity-60 whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                {simRunning ? 'Menghitung...' : 'Simulasikan'}
              </button>
            }
          >
            <div className="space-y-3">
              <div className="space-y-2 text-xs">
                <div>
                  <div className="flex justify-between mb-0.5">
                    <span className="text-slate-600 dark:text-slate-300">Pendapatan (%)</span>
                    <span className="font-mono font-semibold">{simParams.revenueDeltaPct >= 0 ? '+' : ''}{simParams.revenueDeltaPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={-20}
                    max={25}
                    step={1}
                    value={simParams.revenueDeltaPct}
                    onChange={(e) => setSimParams({ ...simParams, revenueDeltaPct: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-0.5">
                    <span className="text-slate-600 dark:text-slate-300">Material / COGS (%)</span>
                    <span className="font-mono font-semibold">{simParams.materialCostDeltaPct >= 0 ? '+' : ''}{simParams.materialCostDeltaPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={25}
                    step={1}
                    value={simParams.materialCostDeltaPct}
                    onChange={(e) => setSimParams({ ...simParams, materialCostDeltaPct: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-0.5">
                    <span className="text-slate-600 dark:text-slate-300">Suku Bunga / IBR (bps)</span>
                    <span className="font-mono font-semibold">{simParams.ibrDeltaBps >= 0 ? '+' : ''}{simParams.ibrDeltaBps} bps</span>
                  </div>
                  <input
                    type="range"
                    min={-150}
                    max={250}
                    step={25}
                    value={simParams.ibrDeltaBps}
                    onChange={(e) => setSimParams({ ...simParams, ibrDeltaBps: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-0.5">
                    <span className="text-slate-600 dark:text-slate-300">Kurs USD/IDR (%)</span>
                    <span className="font-mono font-semibold">{simParams.fxDeltaPct >= 0 ? '+' : ''}{simParams.fxDeltaPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={15}
                    step={1}
                    value={simParams.fxDeltaPct}
                    onChange={(e) => setSimParams({ ...simParams, fxDeltaPct: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </div>

                <label className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-800 cursor-pointer text-[11px]">
                  <span className="text-slate-700 dark:text-slate-200 font-medium">
                    Peremajaan CAPEX (+Rp 4,8 M)
                  </span>
                  <input
                    type="checkbox"
                    checked={simParams.replaceCncMachine}
                    onChange={(e) => setSimParams({ ...simParams, replaceCncMachine: e.target.checked })}
                    className="w-3.5 h-3.5 accent-sky-600 rounded"
                  />
                </label>
              </div>

              {simResult && (
                <div className="space-y-3 pt-2.5 border-t border-slate-200 dark:border-slate-800">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Laba Bersih Simulasi</div>
                      <div className="text-xs font-mono font-semibold tabular-nums mt-0.5">
                        {formatCurrency(simResult.simulated.netProfit, currency, usdRate, true)}
                      </div>
                      <div className={`text-[10px] font-mono mt-0.5 ${simResult.simulated.netProfitDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {simResult.simulated.netProfitDelta >= 0 ? '+' : ''}
                        {formatCurrency(simResult.simulated.netProfitDelta, currency, usdRate, true)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Kas Bebas Proyeksi</div>
                      <div className="text-xs font-mono font-semibold tabular-nums mt-0.5">
                        {formatCurrency(simResult.simulated.availableCash, currency, usdRate, true)}
                      </div>
                      <div className={`text-[10px] font-mono mt-0.5 ${simResult.simulated.cashDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {simResult.simulated.cashDelta >= 0 ? '+' : ''}
                        {formatCurrency(simResult.simulated.cashDelta, currency, usdRate, true)}
                      </div>
                    </div>
                  </div>

                  <EnterpriseBarChart
                    height={190}
                    showZeroLine
                    valueFormatter={(v) => formatCurrency(v, currency, usdRate, true)}
                    series={[
                      { key: 'baseline', label: 'Baseline', color: ENTERPRISE_PALETTE.neutral },
                      { key: 'simulated', label: 'Simulasi', color: ENTERPRISE_PALETTE.primary },
                    ]}
                    data={[
                      { label: 'Pendapatan', baseline: simResult.baseline.revenue, simulated: simResult.simulated.revenue },
                      { label: 'COGS', baseline: simResult.baseline.cogs, simulated: simResult.simulated.cogs },
                      { label: 'Laba Bersih', baseline: simResult.baseline.netProfit, simulated: simResult.simulated.netProfit },
                      { label: 'Kas Bebas', baseline: simResult.baseline.availableCash, simulated: simResult.simulated.availableCash },
                    ]}
                  />

                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Dampak Lintas Domain
                    </div>
                    {simResult.domainImpacts.map((d: any, i: number) => (
                      <div key={i} className="flex items-start gap-1.5 text-[11px]">
                        <SlidersHorizontal className="w-3 h-3 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
                        <div>
                          <span className="font-medium text-slate-800 dark:text-slate-200">{d.domain}:</span>{' '}
                          <span className="text-slate-600 dark:text-slate-400">{d.impact}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>

      {/* Decision Register & Action Plans */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Decision Register" subtitle="Keputusan strategis teraudit">
          <div className="space-y-2.5">
            {(data?.decisions || []).map((d: any) => (
              <div key={d.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-sky-700 dark:text-sky-400">{d.decision_code} · {d.owner_role}</span>
                  <StatusLabel status={d.status} />
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{d.title}</div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">{d.chosen_option}</div>
                <div className="text-[10px] text-slate-500">
                  Target: {d.expected_outcome}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Action Plan & Progres" subtitle="Eksekusi rencana & bukti implementasi">
          <div className="space-y-2.5">
            {(data?.actionPlans || []).map((a: any) => (
              <div key={a.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {a.action_code} · {a.owner_role} · Jatuh Tempo {a.due_date}
                  </span>
                  <StatusLabel status={a.status} />
                </div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{a.title}</div>
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-2 rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-600 dark:bg-sky-500 transition-all"
                      style={{ width: `${a.progress_pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono tabular-nums w-10 text-right">{a.progress_pct}%</span>
                  {a.progress_pct < 100 && (
                    <button
                      onClick={() => advanceAction(a)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <CheckSquare className="w-3 h-3" />
                      Update +30%
                    </button>
                  )}
                </div>
                {a.evidence_note && (
                  <div className="text-xs text-slate-500 dark:text-slate-400">Bukti: {a.evidence_note}</div>
                )}
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Insight Investigation Drawer */}
      <DrillDownDrawer
        open={Boolean(selectedInsight)}
        title={selectedInsight?.title || ''}
        subtitle={selectedInsight ? `${selectedInsight.insight_code} · ${selectedInsight.domain}` : ''}
        onClose={() => setSelectedInsight(null)}
      >
        {selectedInsight && (
          <div className="space-y-4 text-sm">
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Ringkasan Kondisi</div>
              <p className="mt-1 text-slate-700 dark:text-slate-300">{selectedInsight.summary}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Hipotesis Akar Masalah (Root Cause)</div>
              <p className="mt-1 text-slate-700 dark:text-slate-300">{selectedInsight.root_cause_hypothesis}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">Dampak Operasional</div>
                <div className="text-xs font-medium mt-1">{selectedInsight.operational_impact}</div>
              </div>
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">Dampak Risiko</div>
                <div className="text-xs font-medium mt-1">{selectedInsight.risk_impact}</div>
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Rekomendasi Keputusan</div>
              <p className="mt-1 p-3 rounded border border-sky-500/30 bg-sky-500/5 text-slate-800 dark:text-slate-200">
                {selectedInsight.recommendation}
              </p>
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => setSelectedInsight(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Tutup
              </button>
              {selectedInsight.status !== 'CONVERTED_TO_DECISION' && (
                <button
                  onClick={() => convertInsightToDecision(selectedInsight)}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-700 hover:bg-sky-800 text-white"
                >
                  Konversi ke Keputusan & Action Plan
                </button>
              )}
            </div>
          </div>
        )}
      </DrillDownDrawer>
    </div>
  );
}
