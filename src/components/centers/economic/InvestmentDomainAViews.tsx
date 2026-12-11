import React, { useMemo, useState } from 'react';
import {
  DataTable,
  FeedbackBanner,
  KpiCard,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';
import {
  ENTERPRISE_PALETTE,
  EnterpriseBarChart,
  FinancialWaterfall,
  TrendLineChart,
} from '../../charts';
import {
  fmtAmt,
  InvestmentTabId,
  InvestmentWorkspacePayload,
} from './investmentShared';

interface DomainAProps {
  tab: InvestmentTabId;
  data: InvestmentWorkspacePayload;
  entityId: string;
  currency: 'IDR' | 'USD';
  usdRate: number;
  busy: boolean;
  onSelectTab: (tab: InvestmentTabId) => void;
  onCreateProject: (payload: any) => Promise<void>;
  onReappraiseProject: (projectId: string, payload: any) => Promise<void>;
  onRunScenario: (projectId: string, payload: any) => Promise<void>;
  onOptimizeAllocation: (payload: { capitalCeilingIdr: number; objectiveMode: string }) => Promise<void>;
  onCalculateWacc: (payload: any) => Promise<void>;
  onCalculateValuation: (payload: any) => Promise<void>;
  onCreateRisk: (payload: any) => Promise<void>;
  onExportTarget: (target: string, format: string, id?: string) => Promise<void>;
}

const inputCls =
  'w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500';
const btnPrimary =
  'px-3 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap transition-colors';
const btnSecondary =
  'px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap transition-colors';

export function InvestmentDomainAViews({
  tab,
  data,
  entityId,
  currency,
  usdRate,
  busy,
  onSelectTab,
  onCreateProject,
  onReappraiseProject,
  onRunScenario,
  onOptimizeAllocation,
  onCalculateWacc,
  onCalculateValuation,
  onCreateRisk,
  onExportTarget,
}: DomainAProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(data.projects[0]?.id || '');
  const activeProject = useMemo(
    () => data.projects.find((p) => p.id === selectedProjectId) || data.projects[0] || null,
    [data.projects, selectedProjectId]
  );

  // Project Creation State
  const [newProjName, setNewProjName] = useState('');
  const [newProjCapexM, setNewProjCapexM] = useState('25');
  const [newProjRevM, setNewProjRevM] = useState('16');
  const [newProjOpexPct, setNewProjOpexPct] = useState('54');
  const [newProjYears, setNewProjYears] = useState('5');
  const [newProjIndustry, setNewProjIndustry] = useState('Manufaktur & Peralatan Industri');

  // Feasibility Appraisal State
  const [cashflowBasis, setCashflowBasis] = useState<'NOMINAL' | 'REAL'>('NOMINAL');
  const [taxBasis, setTaxBasis] = useState<'AFTER_TAX' | 'PRE_TAX'>('AFTER_TAX');
  const [leverageBasis, setLeverageBasis] = useState<'UNLEVERED' | 'LEVERED'>('UNLEVERED');
  const [discRate, setDiscRate] = useState('11.45');
  const [finRate, setFinRate] = useState('8.75');
  const [reinvRate, setReinvRate] = useState('10.50');
  const [revShift, setRevShift] = useState('0');

  // Capital Allocation State
  const [allocCeilingM, setAllocCeilingM] = useState(
    String(Math.round((data.capitalBudget?.total_ceiling_idr || 110_000_000_000) / 1e9))
  );
  const [allocMode, setAllocMode] = useState('MAX_NPV_OPTIMIZATION');

  // WACC Calculator State
  const [eqMethod, setEqMethod] = useState<'CAPM' | 'BUILD_UP' | 'DIVIDEND_GROWTH'>('CAPM');
  const [waccBasis, setWaccBasis] = useState<'NOMINAL' | 'REAL'>('NOMINAL');
  const [rfPct, setRfPct] = useState('6.85');
  const [erpPct, setErpPct] = useState('5.50');
  const [betaVal, setBetaVal] = useState('1.10');
  const [crpPct, setCrpPct] = useState('1.50');
  const [alphaPct, setAlphaPct] = useState('1.00');
  const [kdPrePct, setKdPrePct] = useState('9.00');
  const [debtWtPct, setDebtWtPct] = useState('40');

  // Valuation Calculator State
  const [valTargetName, setValTargetName] = useState('Target Akuisisi Ekspansi Industri EIOS');
  const [valWaccPct, setValWaccPct] = useState('11.45');
  const [valTermG, setValTermG] = useState('3.50');
  const [valDebtM, setValDebtM] = useState('58');
  const [valCashM, setValCashM] = useState('22');

  // Scenario Simulator State
  const [scenType, setScenType] = useState('MACRO_SHOCK');
  const [scenName, setScenName] = useState('Simulasi Kenaikan Suku Bunga +125 bps');
  const [scenRateBps, setScenRateBps] = useState('125');
  const [scenFxPct, setScenFxPct] = useState('6');
  const [scenRevPct, setScenRevPct] = useState('-6');
  const [scenOpxPct, setScenOpxPct] = useState('5');
  const [scenIter, setScenIter] = useState('600');

  // Risk Form State
  const [riskCategory, setRiskCategory] = useState('CURRENCY');
  const [riskTitle, setRiskTitle] = useState('');
  const [riskLikelihood, setRiskLikelihood] = useState('3');
  const [riskImpact, setRiskImpact] = useState('4');
  const [riskProbPct, setRiskProbPct] = useState('35');
  const [riskExposureM, setRiskExposureM] = useState('15');
  const [riskControlPct, setRiskControlPct] = useState('40');
  const [riskMitigation, setRiskMitigation] = useState('');

  // Derived Totals
  const totalCapexReq = data.projects.reduce((s, p) => s + (p.initial_investment_idr || 0), 0);
  const totalNpv = data.projects.reduce((s, p) => s + (p.latestAppraisal?.npv_idr || 0), 0);
  const avgIrr = data.projects.length
    ? data.projects.reduce((s, p) => s + (p.latestAppraisal?.irr_pct || 0), 0) / data.projects.length
    : 0;
  const activeWacc = data.waccModels[0];
  const latestAlloc = data.capitalAllocations[0];
  const latestVal = data.valuationModels[0];

  if (tab === 'overview') {
    const chartProjects = data.projects.map((p) => ({
      label: p.project_code,
      capexM: Math.round((p.initial_investment_idr || 0) / 1e9),
      npvM: Math.round((p.latestAppraisal?.npv_idr || 0) / 1e9),
    }));
    const pendingMemos = data.decisionMemos.filter((m) => m.approval_status === 'SUBMITTED' || m.approval_status === 'DRAFT');
    const approvedMemos = data.decisionMemos.filter((m) => m.approval_status === 'APPROVED');

    return (
      <div className="space-y-4">
        {/* Investment Overview KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <KpiCard
            label="Pipeline & Peluang"
            value={`${data.opportunities.length} Peluang`}
            meta={`${data.projects.length} Proyek Model Aktif`}
            tone="neutral"
            onClick={() => onSelectTab('project-economics')}
          />
          <KpiCard
            label="Kebutuhan CAPEX Total"
            value={fmtAmt(totalCapexReq, currency, usdRate)}
            meta={`Pagu Modal: ${fmtAmt(data.capitalBudget?.total_ceiling_idr || 0, currency, usdRate)}`}
            tone="neutral"
            onClick={() => onSelectTab('capital-allocation')}
          />
          <KpiCard
            label="Total Portofolio NPV"
            value={fmtAmt(totalNpv, currency, usdRate)}
            meta={`Rata-rata IRR ${avgIrr.toFixed(1)}%`}
            tone={totalNpv >= 0 ? 'positive' : 'danger'}
            onClick={() => onSelectTab('investment-feasibility')}
          />
          <KpiCard
            label="WACC Nominal Acuan"
            value={`${activeWacc?.wacc_pct ?? 11.45}%`}
            meta={`${activeWacc?.equity_method ?? 'CAPM'} · Ke ${activeWacc?.cost_of_equity_pct ?? 14.4}%`}
            tone="neutral"
            onClick={() => onSelectTab('wacc-cost-capital')}
          />
          <KpiCard
            label="Risiko Investasi Kritis"
            value={`${data.investmentRisks.filter((r) => r.residual_risk_score >= 9).length} Risiko`}
            meta={`Total Register: ${data.investmentRisks.length} Item`}
            tone="warning"
            onClick={() => onSelectTab('investment-risk')}
          />
          <KpiCard
            label="Antrean Keputusan"
            value={`${pendingMemos.length} Pending`}
            meta={`${approvedMemos.length} Disetujui · ${data.recommendations.length} Aksi`}
            tone={pendingMemos.length > 0 ? 'warning' : 'positive'}
            onClick={() => onSelectTab('decision-memo')}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Panel
            title="Perbandingan Kebutuhan CAPEX vs Nilai Kini Bersih (NPV)"
            subtitle="Skala Miliar IDR · Proyek dengan ketergantungan dan pagu modal"
            className="lg:col-span-2"
            rightSlot={
              <button onClick={() => onSelectTab('capital-allocation')} className={btnSecondary}>
                Buka Optimasi Modal
              </button>
            }
          >
            <EnterpriseBarChart
              data={chartProjects}
              series={[
                { key: 'capexM', label: 'CAPEX Awal (Rp M)', color: ENTERPRISE_PALETTE.secondary },
                { key: 'npvM', label: 'NPV Terproyeksi (Rp M)', color: ENTERPRISE_PALETTE.positive },
              ]}
              valueFormatter={(v) => `Rp ${v} M`}
              height={230}
            />
          </Panel>

          <Panel
            title="Executive Decision & Implementation Summary"
            subtitle="Status persetujuan manusia, tindak lanjut & realisasi hasil"
            rightSlot={
              <button onClick={() => onSelectTab('decision-memo')} className={btnPrimary}>
                Tinjau Memo
              </button>
            }
          >
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Alokasi Optimal Terakhir</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {latestAlloc ? `${latestAlloc.selectedProjectIds?.length || 0} Proyek · NPV ${fmtAmt(latestAlloc.total_portfolio_npv_idr, currency, usdRate)}` : '-'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Valuasi EV / Equity Value</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {latestVal ? `${fmtAmt(latestVal.enterprise_value_idr, currency, usdRate)} / ${fmtAmt(latestVal.equity_value_idr, currency, usdRate)}` : '-'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Progres Rekomendasi Aktif</span>
                <span className="font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-400">
                  {data.recommendations.length > 0
                    ? `${Math.round(data.recommendations.reduce((s, r) => s + r.progress_pct, 0) / data.recommendations.length)}% Rata-rata`
                    : '0%'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Outcome Variance Terukur</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {data.outcomes[0] ? `${data.outcomes[0].forecast_variance_pct >= 0 ? '+' : ''}${data.outcomes[0].forecast_variance_pct}% vs Target` : '-'}
                </span>
              </div>
              <div className="pt-1 flex flex-wrap gap-1.5">
                <button onClick={() => onSelectTab('executive-briefing')} className={btnSecondary}>Briefing</button>
                <button onClick={() => onSelectTab('board-presentation')} className={btnSecondary}>Board Deck (.pptx)</button>
                <button onClick={() => onSelectTab('ai-copilot')} className={btnSecondary}>13-Agent Copilot</button>
              </div>
            </div>
          </Panel>
        </div>

        <Panel
          title="Ringkasan Proyek Investasi & Keputusan Tata Kelola"
          subtitle="Setiap baris terhubung langsung ke jadwal arus kas, model WACC, dan status persetujuan"
        >
          <DataTable
            columns={[
              { key: 'project_code', label: 'Kode Proyek', render: (r) => <span className="font-mono font-semibold">{r.project_code}</span> },
              { key: 'name', label: 'Nama Inisiatif Investasi' },
              { key: 'entity_id', label: 'Entitas' },
              { key: 'initial_investment_idr', label: 'CAPEX Awal', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.initial_investment_idr, currency, usdRate)}</span> },
              { key: 'npv', label: 'NPV (Base)', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">{fmtAmt(r.latestAppraisal?.npv_idr || 0, currency, usdRate)}</span> },
              { key: 'irr', label: 'IRR / MIRR', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.latestAppraisal?.irr_pct ?? '-'}% / {r.latestAppraisal?.mirr_pct ?? '-'}%</span> },
              { key: 'pi', label: 'PI', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.latestAppraisal?.profitability_index ?? '-'}x</span> },
              { key: 'approval_status', label: 'Status', render: (r) => <StatusLabel status={r.approval_status} /> },
            ]}
            rows={data.projects}
          />
        </Panel>
      </div>
    );
  }

  if (tab === 'capital-market') {
    const sbnYields = data.marketOutlook
      .filter((m) => m.instrument_code.startsWith('ID_SBN_'))
      .map((m) => ({ label: m.tenor_label || m.instrument_code, yieldPct: m.value }));
    const ihsgSeries = data.marketOutlook
      .filter((m) => m.instrument_code === 'IDX_IHSG')
      .map((m) => ({ label: `${m.period_code} (${m.data_classification})`, indexVal: m.value }));

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Kurva Imbal Hasil SBN Indonesia (2Y–20Y)" subtitle="Jangkar Risk-Free Rate dalam pemodelan WACC dan valuasi DCF">
            <TrendLineChart
              data={sbnYields}
              series={[{ key: 'yieldPct', label: 'Yield SBN (%)', color: ENTERPRISE_PALETTE.primary }]}
              valueFormatter={(v) => `${v}%`}
              height={220}
            />
          </Panel>
          <Panel title="Prospek Indeks Ekuitas (IHSG Actual vs Forecast)" subtitle="Memisahkan observasi historis, aktual, dan proyeksi model">
            <TrendLineChart
              data={ihsgSeries}
              series={[{ key: 'indexVal', label: 'IHSG Level', color: ENTERPRISE_PALETTE.positive }]}
              valueFormatter={(v) => v.toLocaleString('id-ID')}
              height={220}
            />
          </Panel>
        </div>

        <Panel title="Registri Observasi Pasar Modal & Kondisi Pendanaan" subtitle="Memisahkan data ACTUAL, DELAYED, HISTORICAL, dan FORECAST">
          <DataTable
            columns={[
              { key: 'market_type', label: 'Kelas Pasar' },
              { key: 'instrument_name', label: 'Instrumen' },
              { key: 'period_code', label: 'Periode' },
              { key: 'value', label: 'Nilai', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold">{r.value} {r.unit}</span> },
              { key: 'spread_bps', label: 'Spread (bps) / P/E', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.spread_bps ? `+${r.spread_bps} bps` : r.pe_ratio ? `${r.pe_ratio}x P/E` : '-'}</span> },
              { key: 'data_classification', label: 'Klasifikasi Data', render: (r) => <StatusLabel status={r.data_classification} /> },
              { key: 'source_name', label: 'Sumber' },
            ]}
            rows={data.marketOutlook}
          />
        </Panel>
      </div>
    );
  }

  if (tab === 'investment-climate') {
    const climateChart = data.climateScores.map((c) => ({
      label: c.jurisdiction_name,
      composite: c.composite_score,
      regulatory: c.regulatory_score,
      infra: c.infrastructure_score,
    }));
    return (
      <div className="space-y-4">
        <Panel title="Perbandingan Pilar Iklim Investasi Regional (Skor 0–100)" subtitle="Metodologi bobot eksplisit: Regulasi 18%, Stabilitas Makro 20%, Lingkungan Usaha 14%, Pasar 15%, Infrastruktur 15%, Tenaga Kerja 10%, Insentif 8%">
          <EnterpriseBarChart
            data={climateChart}
            series={[
              { key: 'composite', label: 'Skor Komposit', color: ENTERPRISE_PALETTE.primary },
              { key: 'regulatory', label: 'Regulasi & Kepastian', color: ENTERPRISE_PALETTE.secondary },
              { key: 'infra', label: 'Infrastruktur', color: ENTERPRISE_PALETTE.positive },
            ]}
            valueFormatter={(v) => `${v}/100`}
            height={240}
          />
        </Panel>
        <Panel title="Scorecard Iklim Investasi Nasional & Sub-Nasional">
          <DataTable
            columns={[
              { key: 'jurisdiction_name', label: 'Yurisdiksi / Koridor' },
              { key: 'composite_score', label: 'Komposit', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-400">{r.composite_score}</span> },
              { key: 'regulatory_score', label: 'Regulasi', align: 'right' },
              { key: 'economic_stability_score', label: 'Stabilitas Makro', align: 'right' },
              { key: 'business_env_score', label: 'Kemudahan Usaha', align: 'right' },
              { key: 'infrastructure_score', label: 'Infrastruktur', align: 'right' },
              { key: 'incentives_score', label: 'Insentif', align: 'right' },
              { key: 'source_name', label: 'Sumber & Metodologi' },
            ]}
            rows={data.climateScores}
          />
        </Panel>
      </div>
    );
  }

  if (tab === 'fdi-intelligence') {
    const stages = ['ANNOUNCED', 'COMMITTED', 'REALIZED'].map((st) => {
      const total = data.fdiObservations
        .filter((f) => f.stage === st && f.flow_direction === 'INFLOW')
        .reduce((s, f) => s + f.amount_usd_million, 0);
      return { label: st, amountUsdM: total };
    });

    return (
      <div className="space-y-4">
        <FeedbackBanner
          type="info"
          message="Pemisahan Ketat Tahap FDI: Data ANNOUNCED (pengumuman awal/MoU) dan COMMITTED dipisahkan tegas dari REALIZED (belanja modal PMA terverifikasi LKPM)."
        />
        <Panel title="FDI Inflow per Tahap Realisasi (USD Juta)" subtitle="Mencegah penggelembungan ekspektasi arus modal dari pengumuman proyek yang belum terealisasi">
          <EnterpriseBarChart
            data={stages}
            series={[{ key: 'amountUsdM', label: 'FDI Inflow (USD Jt)', color: ENTERPRISE_PALETTE.primary }]}
            valueFormatter={(v) => `$${v.toLocaleString('en-US')}M`}
            height={210}
          />
        </Panel>
        <Panel title="Observasi FDI (Inflow/Outflow, Mode Masuk & Sektor)">
          <DataTable
            columns={[
              { key: 'flow_direction', label: 'Arah' },
              { key: 'stage', label: 'Tahap Realisasi', render: (r) => <StatusLabel status={r.stage} /> },
              { key: 'entry_mode', label: 'Mode Masuk' },
              { key: 'origin_country', label: 'Asal -> Tujuan', render: (r) => <span className="font-mono">{r.origin_country} → {r.destination_country}</span> },
              { key: 'region_name', label: 'Wilayah' },
              { key: 'industry_name', label: 'Sektor Industri' },
              { key: 'amount_usd_million', label: 'Nilai (USD Jt)', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold">${r.amount_usd_million.toLocaleString('en-US')}M</span> },
              { key: 'notes', label: 'Catatan Metodologi' },
            ]}
            rows={data.fdiObservations}
          />
        </Panel>
      </div>
    );
  }

  if (tab === 'domestic-investment') {
    const pmdnChart = data.domesticInvestments.map((d) => ({
      label: `${d.province_name} (${d.stage})`,
      amountT: Number((d.amount_billion_idr / 1000).toFixed(2)),
    }));
    return (
      <div className="space-y-4">
        <Panel title="Investasi Domestik (PMDN) Menurut Provinsi (Rp Triliun)" subtitle="Memisahkan Realisasi BKPM dan Pipeline Rencana Investasi">
          <EnterpriseBarChart
            data={pmdnChart}
            series={[{ key: 'amountT', label: 'Nilai PMDN (Rp Triliun)', color: ENTERPRISE_PALETTE.positive }]}
            valueFormatter={(v) => `Rp ${v} T`}
            height={220}
          />
        </Panel>
        <Panel title="Tabel Realisasi & Pipeline PMDN Regional">
          <DataTable
            columns={[
              { key: 'stage', label: 'Tahap', render: (r) => <StatusLabel status={r.stage} /> },
              { key: 'province_name', label: 'Provinsi' },
              { key: 'industry_name', label: 'Sektor Industri' },
              { key: 'period_year', label: 'Tahun', align: 'right' },
              { key: 'amount_billion_idr', label: 'Nilai (Rp M)', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold">Rp {r.amount_billion_idr.toLocaleString('id-ID')} M</span> },
              { key: 'yoy_growth_pct', label: 'Pertumbuhan YoY', align: 'right', render: (r) => <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">+{r.yoy_growth_pct}%</span> },
              { key: 'projects_count', label: 'Jumlah Proyek', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.projects_count.toLocaleString('id-ID')}</span> },
            ]}
            rows={data.domesticInvestments}
          />
        </Panel>
      </div>
    );
  }

  if (tab === 'capital-formation') {
    const nationalRows = data.capitalFormation.filter((c) => c.scope === 'NATIONAL_GFCF');
    const corpRows = data.capitalFormation.filter((c) => c.scope === 'CORPORATE_CAPEX');
    return (
      <div className="space-y-4">
        <FeedbackBanner
          type="info"
          message="Pemisahan Lingkup: Pembentukan Modal Tetap Bruto Nasional (National GFCF / PMTB BPS) disajikan terpisah dari Belanja Modal Perusahaan (Corporate CAPEX) agar tidak mencampur statistik makro dengan neraca korporasi."
        />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="A. National Gross Fixed Capital Formation (GFCF)" subtitle="Statistik Makroekonomi Nasional (Rp Miliar)">
            <DataTable
              columns={[
                { key: 'sector_owner', label: 'Pemilik Modal' },
                { key: 'asset_class', label: 'Kelas Aset' },
                { key: 'amount_billion_idr', label: 'Nilai (Rp M)', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold">Rp {r.amount_billion_idr.toLocaleString('id-ID')} M</span> },
                { key: 'share_of_gdp_or_rev_pct', label: '% PDB', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.share_of_gdp_or_rev_pct}%</span> },
                { key: 'yoy_growth_pct', label: 'YoY', align: 'right', render: (r) => <span className="font-mono tabular-nums">+{r.yoy_growth_pct}%</span> },
              ]}
              rows={nationalRows}
            />
          </Panel>
          <Panel title="B. Corporate CAPEX (Belanja Modal Entitas EIOS)" subtitle="Integrasi Fixed Assets & Capital Budget per Entitas">
            <DataTable
              columns={[
                { key: 'entity_id', label: 'Entitas' },
                { key: 'asset_class', label: 'Aset Modal' },
                { key: 'amount_billion_idr', label: 'CAPEX (Rp M)', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold">Rp {r.amount_billion_idr} M</span> },
                { key: 'share_of_gdp_or_rev_pct', label: 'CAPEX Intensity (% Rev)', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.share_of_gdp_or_rev_pct}%</span> },
                { key: 'yoy_growth_pct', label: 'YoY', align: 'right', render: (r) => <span className="font-mono tabular-nums">+{r.yoy_growth_pct}%</span> },
              ]}
              rows={corpRows}
            />
          </Panel>
        </div>
      </div>
    );
  }

  if (tab === 'project-economics') {
    const schedule = activeProject?.schedule || [];
    return (
      <div className="space-y-4">
        <Panel title="Buat Model Ekonomi Proyek Baru" subtitle="Menghasilkan jadwal arus kas multi-tahun, depresiasi, pajak, working capital & evaluasi kelayakan awal">
          <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Proyek</label>
              <input value={newProjName} onChange={(e) => setNewProjName(e.target.value)} placeholder="Contoh: Ekspansi Pabrik Kemasan Karawang" className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">CAPEX Awal (Rp M)</label>
              <input type="number" value={newProjCapexM} onChange={(e) => setNewProjCapexM(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Pendapatan Thn-1 (Rp M)</label>
              <input type="number" value={newProjRevM} onChange={(e) => setNewProjRevM(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">OPEX % & Tenor (Thn)</label>
              <div className="flex gap-1.5">
                <input type="number" value={newProjOpexPct} onChange={(e) => setNewProjOpexPct(e.target.value)} className={inputCls} title="Rasio OPEX %" />
                <input type="number" value={newProjYears} onChange={(e) => setNewProjYears(e.target.value)} className={inputCls} title="Tenor tahun" />
              </div>
            </div>
            <div>
              <button
                disabled={busy || newProjName.trim().length < 3}
                onClick={async () => {
                  await onCreateProject({
                    name: newProjName.trim(),
                    entityId: entityId !== 'ALL' ? entityId : 'ENT-MFG',
                    industryName: newProjIndustry,
                    initialInvestmentIdr: Number(newProjCapexM) * 1e9,
                    annualBaseRevenueIdr: Number(newProjRevM) * 1e9,
                    opexRatioPct: Number(newProjOpexPct),
                    lifecycleYears: Number(newProjYears),
                    discountRatePct: activeWacc?.wacc_pct ?? 11.45,
                  });
                  setNewProjName('');
                }}
                className={`${btnPrimary} w-full`}
              >
                Simpan & Hitung Proyek
              </button>
            </div>
          </div>
          <div className="mt-2">
            <label className="inline-flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Sektor Industri:</span>
              <input value={newProjIndustry} onChange={(e) => setNewProjIndustry(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-0.5 text-xs" />
            </label>
          </div>
        </Panel>

        <Panel
          title="Jadwal Arus Kas Proyek (Project Cash Flow Schedule)"
          subtitle={activeProject ? `${activeProject.project_code} · ${activeProject.name} (${activeProject.model_version})` : 'Pilih proyek'}
          rightSlot={
            <select
              value={activeProject?.id || ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-xs"
            >
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>
              ))}
            </select>
          }
        >
          <DataTable
            columns={[
              { key: 'period_year', label: 'Tahun', render: (r) => <span className="font-mono font-semibold">Thn {r.period_year}</span> },
              { key: 'capex_idr', label: 'CAPEX', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.capex_idr, currency, usdRate)}</span> },
              { key: 'revenue_idr', label: 'Pendapatan', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.revenue_idr, currency, usdRate)}</span> },
              { key: 'opex_idr', label: 'OPEX', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.opex_idr, currency, usdRate)}</span> },
              { key: 'depreciation_idr', label: 'Depresiasi', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.depreciation_idr, currency, usdRate)}</span> },
              { key: 'tax_idr', label: 'Pajak', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.tax_idr, currency, usdRate)}</span> },
              { key: 'working_capital_delta_idr', label: 'Delta WC', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.working_capital_delta_idr, currency, usdRate)}</span> },
              { key: 'free_cash_flow_idr', label: 'Free Cash Flow', align: 'right', render: (r) => <span className={`font-mono tabular-nums font-semibold ${r.free_cash_flow_idr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{fmtAmt(r.free_cash_flow_idr, currency, usdRate)}</span> },
            ]}
            rows={schedule}
          />
        </Panel>
      </div>
    );
  }

  if (tab === 'investment-feasibility') {
    const apr = activeProject?.latestAppraisal;
    const rateSensitivity = [-2, -1, 0, 1, 2].map((d) => {
      const r = Math.max(2, Number(discRate) + d);
      const cf = (activeProject?.schedule || []).map((s: any) => s.free_cash_flow_idr);
      let npv = 0;
      cf.forEach((v: number, idx: number) => {
        npv += v / Math.pow(1 + r / 100, idx);
      });
      return { label: `${r.toFixed(1)}%`, npvM: Math.round(npv / 1e9) };
    });

    return (
      <div className="space-y-4">
        <Panel title="Parameter Evaluasi Kelayakan Proyek (Versioned)" subtitle="Mendukung pembedaan Nominal/Real, Pre/After-Tax, Levered/Unlevered serta deteksi multi-sign IRR">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end">
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Proyek</label>
              <select value={activeProject?.id || ''} onChange={(e) => setSelectedProjectId(e.target.value)} className={inputCls}>
                {data.projects.map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Basis Arus Kas</label>
              <select value={cashflowBasis} onChange={(e) => setCashflowBasis(e.target.value as any)} className={inputCls}>
                <option value="NOMINAL">NOMINAL</option>
                <option value="REAL">REAL</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Basis Pajak</label>
              <select value={taxBasis} onChange={(e) => setTaxBasis(e.target.value as any)} className={inputCls}>
                <option value="AFTER_TAX">AFTER_TAX</option>
                <option value="PRE_TAX">PRE_TAX</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Leverage</label>
              <select value={leverageBasis} onChange={(e) => setLeverageBasis(e.target.value as any)} className={inputCls}>
                <option value="UNLEVERED">UNLEVERED</option>
                <option value="LEVERED">LEVERED</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Diskonto (%)</label>
              <input type="number" step="0.1" value={discRate} onChange={(e) => setDiscRate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">MIRR Fin/Reinv (%)</label>
              <div className="flex gap-1">
                <input type="number" step="0.1" value={finRate} onChange={(e) => setFinRate(e.target.value)} className={inputCls} />
                <input type="number" step="0.1" value={reinvRate} onChange={(e) => setReinvRate(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div>
              <button
                disabled={busy || !activeProject}
                onClick={() =>
                  activeProject &&
                  onReappraiseProject(activeProject.id, {
                    cashflowBasis,
                    taxBasis,
                    leverageBasis,
                    discountRatePct: Number(discRate),
                    financeRatePct: Number(finRate),
                    reinvestRatePct: Number(reinvRate),
                    revenueShiftPct: Number(revShift),
                  })
                }
                className={`${btnPrimary} w-full`}
              >
                Hitung Versi Baru
              </button>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
            <label className="inline-flex items-center gap-1.5">
              <span>Simulasi Pergeseran Pendapatan (%):</span>
              <input type="number" value={revShift} onChange={(e) => setRevShift(e.target.value)} className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-0.5 text-xs font-mono" />
            </label>
            {apr && <span>Versi Aktif: {apr.assumption_version} · Formula: {apr.formula_version} · {apr.cashflow_basis} / {apr.tax_basis} / {apr.leverage_basis}</span>}
          </div>
        </Panel>

        {apr && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <KpiCard label="Net Present Value (NPV)" value={fmtAmt(apr.npv_idr, currency, usdRate)} meta={`Diskonto ${apr.discount_rate_pct}%`} tone={apr.npv_idr > 0 ? 'positive' : 'danger'} />
              <KpiCard label="Internal Rate of Return" value={apr.irr_pct !== null ? `${apr.irr_pct}%` : 'N/A'} meta={apr.irr_status} tone={apr.irr_status === 'UNIQUE' ? 'positive' : 'warning'} />
              <KpiCard label="Modified IRR (MIRR)" value={apr.mirr_pct !== null ? `${apr.mirr_pct}%` : 'N/A'} meta={`Fin ${finRate}% / Reinv ${reinvRate}%`} tone="positive" />
              <KpiCard label="Payback / Discounted" value={`${apr.payback_years ?? '-'} / ${apr.discounted_payback_years ?? '-'} Thn`} meta="Pemulihan Modal" tone="neutral" />
              <KpiCard label="Profitability Index" value={`${apr.profitability_index}x`} meta={apr.profitability_index >= 1.2 ? 'Di atas Hurdle 1.2x' : 'Perlu Review'} tone={apr.profitability_index >= 1 ? 'positive' : 'danger'} />
              <KpiCard label="Break-Even Revenue" value={fmtAmt(apr.break_even_revenue_idr, currency, usdRate)} meta={`${Math.round(apr.break_even_units).toLocaleString('id-ID')} Unit/Thn`} tone="neutral" />
            </div>

            <FeedbackBanner
              type={apr.irr_status === 'UNIQUE' ? 'info' : 'error'}
              message={`Diagnostik IRR (${apr.irr_status}): ${apr.irr_note}`}
            />
          </>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Sensitivitas NPV terhadap Tingkat Diskonto" subtitle="Mengukur ketahanan kelayakan terhadap kenaikan WACC">
            <EnterpriseBarChart
              data={rateSensitivity}
              series={[{ key: 'npvM', label: 'NPV (Rp M)', color: ENTERPRISE_PALETTE.primary }]}
              valueFormatter={(v) => `Rp ${v} M`}
              showZeroLine
              height={210}
            />
          </Panel>
          <Panel title="Formula Verification & Audit Suite" subtitle="Pengujian otomatis deterministik atas rumus finansial EIOS">
            <DataTable
              columns={[
                { key: 'formulaId', label: 'Formula ID', render: (r) => <span className="font-mono font-semibold">{r.formulaId}</span> },
                { key: 'name', label: 'Rumus' },
                { key: 'result', label: 'Output Uji', align: 'right', render: (r) => <span className="font-mono tabular-nums">{String(r.result)}</span> },
                { key: 'passed', label: 'Validasi', render: (r) => <StatusLabel status={r.passed ? 'PASSED' : 'FAILED'} /> },
              ]}
              rows={data.formulaVerification}
            />
          </Panel>
        </div>
      </div>
    );
  }

  if (tab === 'capital-allocation') {
    const stratData = (latestAlloc?.strategyComparison || []).map((s: any) => ({
      label: s.strategy.split(' ')[0],
      totalNpvM: Math.round((s.totalNpv || 0) / 1e9),
      usedCapexM: Math.round((s.usedCapex || 0) / 1e9),
    }));
    const selectedSet = new Set(latestAlloc?.selectedProjectIds || []);

    return (
      <div className="space-y-4">
        <Panel
          title="Constrained Capital Allocation Optimizer"
          subtitle="Menguji 0/1 Knapsack Integer Optimization vs PI Ranking vs MCDA Balanced vs IRR Benchmark di bawah batas pagu anggaran"
          rightSlot={
            <button onClick={() => onExportTarget('CAPITAL_ALLOCATION', 'XLSX')} className={btnSecondary}>
              Ekspor Analisis (.xlsx)
            </button>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Pagu Anggaran Modal (Rp Miliar)</label>
              <input type="number" min="10" max="500" value={allocCeilingM} onChange={(e) => setAllocCeilingM(e.target.value)} className={inputCls} />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Metode Prioritisasi & Optimasi</label>
              <select value={allocMode} onChange={(e) => setAllocMode(e.target.value)} className={inputCls}>
                <option value="MAX_NPV_OPTIMIZATION">MAX_NPV_OPTIMIZATION (0/1 Knapsack + Ketergantungan Proyek)</option>
                <option value="PI_RANKING">PI_RANKING (Profitability Index Capital Rationing)</option>
                <option value="MCDA_BALANCED">MCDA_BALANCED (NPV 35% + PI 25% + Strategic Fit 25% + Low Risk 15%)</option>
                <option value="IRR_BENCHMARK">IRR_BENCHMARK (Pemeringkatan IRR Murni — Pembanding)</option>
              </select>
            </div>
            <div>
              <button
                disabled={busy}
                onClick={() => onOptimizeAllocation({ capitalCeilingIdr: Number(allocCeilingM) * 1e9, objectiveMode: allocMode })}
                className={`${btnPrimary} w-full`}
              >
                Jalankan Optimasi Portofolio
              </button>
            </div>
          </div>
          {latestAlloc && <div className="mt-3 text-xs text-slate-600 dark:text-slate-300">{latestAlloc.rationale_summary}</div>}
        </Panel>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Perbandingan Strategi Alokasi Modal (Total NPV vs CAPEX Terpakai)" subtitle="Menunjukkan mengapa pemilihan berbasis IRR semata dapat mengurangi total nilai perusahaan">
            <EnterpriseBarChart
              data={stratData}
              series={[
                { key: 'totalNpvM', label: 'Total Portfolio NPV (Rp M)', color: ENTERPRISE_PALETTE.positive },
                { key: 'usedCapexM', label: 'CAPEX Dialokasikan (Rp M)', color: ENTERPRISE_PALETTE.primary },
              ]}
              valueFormatter={(v) => `Rp ${v} M`}
              height={220}
            />
          </Panel>
          <Panel title="Keputusan Seleksi Proyek di Bawah Pagu Modal">
            <DataTable
              columns={[
                { key: 'project_code', label: 'Proyek', render: (r) => <span className="font-mono font-semibold">{r.project_code}</span> },
                { key: 'name', label: 'Judul' },
                { key: 'initial_investment_idr', label: 'CAPEX', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.initial_investment_idr, currency, usdRate)}</span> },
                { key: 'npv', label: 'NPV', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.latestAppraisal?.npv_idr || 0, currency, usdRate)}</span> },
                { key: 'strategic_fit_score', label: 'Fit / Risk', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.strategic_fit_score} / {r.risk_score}</span> },
                { key: 'decision', label: 'Keputusan Portofolio', render: (r) => <StatusLabel status={selectedSet.has(r.id) ? 'ACTIVE' : 'REJECTED'} /> },
              ]}
              rows={data.projects}
            />
          </Panel>
        </div>
      </div>
    );
  }

  if (tab === 'wacc-cost-capital') {
    const matrixRows = activeWacc?.sensitivityMatrix || [];
    return (
      <div className="space-y-4">
        <Panel
          title="WACC & Cost of Capital Engine (CAPM / Build-Up / DDM)"
          subtitle="Menjaga konsistensi Nominal vs Real (Persamaan Fisher) dan menyimpan setiap perhitungan sebagai versi baru"
          rightSlot={
            <button onClick={() => onExportTarget('WACC_MODEL', 'XLSX')} className={btnSecondary}>
              Ekspor WACC (.xlsx)
            </button>
          }
        >
          <div className="grid grid-cols-2 md:grid-cols-5 lg:grid-cols-9 gap-2 items-end">
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Metode Cost of Equity</label>
              <select value={eqMethod} onChange={(e) => setEqMethod(e.target.value as any)} className={inputCls}>
                <option value="CAPM">CAPM (Rf + Beta×ERP + CRP)</option>
                <option value="BUILD_UP">BUILD_UP (+Alpha Risiko Spesifik)</option>
                <option value="DIVIDEND_GROWTH">DIVIDEND_GROWTH (D1/P0 + g)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Basis</label>
              <select value={waccBasis} onChange={(e) => setWaccBasis(e.target.value as any)} className={inputCls}>
                <option value="NOMINAL">NOMINAL</option>
                <option value="REAL">REAL</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Rf (%)</label>
              <input type="number" step="0.05" value={rfPct} onChange={(e) => setRfPct(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Beta & ERP (%)</label>
              <div className="flex gap-1">
                <input type="number" step="0.05" value={betaVal} onChange={(e) => setBetaVal(e.target.value)} className={inputCls} />
                <input type="number" step="0.1" value={erpPct} onChange={(e) => setErpPct(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">CRP & Alpha (%)</label>
              <div className="flex gap-1">
                <input type="number" step="0.1" value={crpPct} onChange={(e) => setCrpPct(e.target.value)} className={inputCls} />
                <input type="number" step="0.1" value={alphaPct} onChange={(e) => setAlphaPct(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Kd Pre (%)</label>
              <input type="number" step="0.1" value={kdPrePct} onChange={(e) => setKdPrePct(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Bobot Utang (%)</label>
              <input type="number" step="5" value={debtWtPct} onChange={(e) => setDebtWtPct(e.target.value)} className={inputCls} />
            </div>
            <div>
              <button
                disabled={busy}
                onClick={() =>
                  onCalculateWacc({
                    entityId: entityId !== 'ALL' ? entityId : 'ENT-HOLD',
                    equityMethod: eqMethod,
                    cashflowBasis: waccBasis,
                    riskFreeRatePct: Number(rfPct),
                    equityRiskPremiumPct: Number(erpPct),
                    beta: Number(betaVal),
                    countryRiskPremiumPct: Number(crpPct),
                    altEquityPremiumPct: Number(alphaPct),
                    dividendYieldPct: 4.1,
                    dividendGrowthPct: 9.2,
                    pretaxCostOfDebtPct: Number(kdPrePct),
                    taxRatePct: 22,
                    debtWeightPct: Number(debtWtPct),
                    inflationRatePct: 2.82,
                  })
                }
                className={`${btnPrimary} w-full`}
              >
                Hitung WACC
              </button>
            </div>
          </div>
        </Panel>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Matriks Sensitivitas WACC 5×5 (Bobot Utang vs Pergeseran Suku Bunga)" subtitle={activeWacc ? `${activeWacc.model_code} (${activeWacc.version_tag}) · WACC Efektif ${activeWacc.wacc_pct}%` : ''}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-2 px-2 text-left">Debt Weight</th>
                    <th className="py-2 px-2 text-right">-100 bps</th>
                    <th className="py-2 px-2 text-right">-50 bps</th>
                    <th className="py-2 px-2 text-right">Base (0)</th>
                    <th className="py-2 px-2 text-right">+50 bps</th>
                    <th className="py-2 px-2 text-right">+100 bps</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {matrixRows.map((row: any) => (
                    <tr key={row.debtWeightPct}>
                      <td className="py-2 px-2 font-mono font-semibold">{row.debtWeightPct}% Debt</td>
                      {row.cells.map((c: any) => (
                        <td key={c.rateShiftBps} className={`py-2 px-2 text-right font-mono tabular-nums ${c.rateShiftBps === 0 ? 'font-semibold text-sky-700 dark:text-sky-400' : ''}`}>
                          {c.waccPct}%
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Riwayat Versi Model WACC">
            <DataTable
              columns={[
                { key: 'model_code', label: 'Kode Model', render: (r) => <span className="font-mono font-semibold">{r.model_code}</span> },
                { key: 'version_tag', label: 'Versi' },
                { key: 'equity_method', label: 'Metode' },
                { key: 'cashflow_basis', label: 'Basis' },
                { key: 'cost_of_equity_pct', label: 'Ke (%)', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.cost_of_equity_pct}%</span> },
                { key: 'aftertax_cost_of_debt_pct', label: 'Kd Post (%)', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.aftertax_cost_of_debt_pct}%</span> },
                { key: 'wacc_pct', label: 'WACC (%)', align: 'right', render: (r) => <span className="font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-400">{r.wacc_pct}%</span> },
              ]}
              rows={data.waccModels}
            />
          </Panel>
        </div>
      </div>
    );
  }

  if (tab === 'valuation-env') {
    const waterfallSteps = latestVal
      ? [
          { label: 'PV of FCF (5Y)', value: latestVal.dcf_pv_fcf_idr, stepType: 'start' as const },
          { label: 'PV Terminal Value', value: latestVal.dcf_pv_terminal_idr, stepType: 'delta' as const },
          { label: 'Enterprise Value', value: latestVal.enterprise_value_idr, stepType: 'total' as const },
          { label: 'Total Debt (-)', value: -latestVal.total_debt_idr, stepType: 'delta' as const },
          { label: 'Cash (+)', value: latestVal.cash_and_equivalents_idr, stepType: 'delta' as const },
          { label: 'Equity Value', value: latestVal.equity_value_idr, stepType: 'total' as const },
        ]
      : [];

    return (
      <div className="space-y-4">
        <Panel title="DCF Valuation & EV-to-Equity Bridge Calculator" subtitle="Menghindari pencampuran kelipatan Enterprise Value (EV/EBITDA) dengan metrik Equity Value (P/E, P/B)">
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 items-end">
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Objek Valuasi</label>
              <input value={valTargetName} onChange={(e) => setValTargetName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">WACC (%)</label>
              <input type="number" step="0.1" value={valWaccPct} onChange={(e) => setValWaccPct(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Term Growth (%)</label>
              <input type="number" step="0.1" value={valTermG} onChange={(e) => setValTermG(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Utang / Kas (Rp M)</label>
              <div className="flex gap-1">
                <input type="number" value={valDebtM} onChange={(e) => setValDebtM(e.target.value)} className={inputCls} />
                <input type="number" value={valCashM} onChange={(e) => setValCashM(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div>
              <button
                disabled={busy}
                onClick={() =>
                  onCalculateValuation({
                    entityId: entityId !== 'ALL' ? entityId : 'ENT-HOLD',
                    targetName: valTargetName,
                    waccPct: Number(valWaccPct),
                    terminalGrowthPct: Number(valTermG),
                    totalDebtIdr: Number(valDebtM) * 1e9,
                    cashAndEquivalentsIdr: Number(valCashM) * 1e9,
                  })
                }
                className={`${btnPrimary} w-full`}
              >
                Hitung Valuasi
              </button>
            </div>
          </div>
          {latestVal && (
            <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {latestVal.consistency_note}
            </div>
          )}
        </Panel>

        {latestVal && (
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
            <KpiCard label="Enterprise Value (EV)" value={fmtAmt(latestVal.enterprise_value_idr, currency, usdRate)} meta={`WACC ${latestVal.wacc_pct}% · g ${latestVal.terminal_growth_pct}%`} tone="positive" />
            <KpiCard label="Net Debt" value={fmtAmt(latestVal.net_debt_idr, currency, usdRate)} meta={`Debt ${fmtAmt(latestVal.total_debt_idr, currency, usdRate)}`} tone="neutral" />
            <KpiCard label="Equity Value" value={fmtAmt(latestVal.equity_value_idr, currency, usdRate)} meta="EV - Net Debt" tone="positive" />
            <KpiCard label="EV / EBITDA" value={`${latestVal.ev_ebitda_multiple}x`} meta="Kelipatan EV" tone="neutral" />
            <KpiCard label="EV / Revenue" value={`${latestVal.ev_revenue_multiple}x`} meta="Kelipatan EV" tone="neutral" />
            <KpiCard label="P/E · P/BV Ratio" value={`${latestVal.pe_ratio}x · ${latestVal.pb_ratio}x`} meta="Kelipatan Ekuitas" tone="neutral" />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Jembatan Nilai: DCF PV -> Enterprise Value -> Equity Value" subtitle={latestVal?.target_name}>
            <FinancialWaterfall data={waterfallSteps} valueFormatter={(v) => fmtAmt(v, currency, usdRate)} height={240} />
          </Panel>
          <Panel title="Comparable Companies & Precedent Transactions">
            <DataTable
              columns={[
                { key: 'peer', label: 'Perusahaan Pembanding' },
                { key: 'country', label: 'Pasar' },
                { key: 'evEbitda', label: 'EV/EBITDA', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.evEbitda}x</span> },
                { key: 'evRev', label: 'EV/Rev', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.evRev}x</span> },
                { key: 'pe', label: 'P/E', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.pe}x</span> },
              ]}
              rows={latestVal?.comps || []}
            />
          </Panel>
        </div>
      </div>
    );
  }

  if (tab === 'investment-scenario') {
    const scens = activeProject?.scenarios || [];
    const latestScen = scens[scens.length - 1];
    const mcHist = (latestScen?.histogram || []).map((h: any) => ({
      label: h.label,
      count: h.count,
    }));

    return (
      <div className="space-y-4">
        <Panel title="Investment Scenario & Deterministic Monte Carlo Simulator" subtitle="Menjalankan skenario makro/industri/finansial dan distribusi probabilistik NPV (P5 / P50 / P95)">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2 items-end">
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Proyek</label>
              <select value={activeProject?.id || ''} onChange={(e) => setSelectedProjectId(e.target.value)} className={inputCls}>
                {data.projects.map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Tipe</label>
              <select value={scenType} onChange={(e) => setScenType(e.target.value)} className={inputCls}>
                <option value="MACRO_SHOCK">MACRO_SHOCK</option>
                <option value="INDUSTRY_SHOCK">INDUSTRY_SHOCK</option>
                <option value="FINANCIAL_SHOCK">FINANCIAL_SHOCK</option>
                <option value="STRESS">STRESS</option>
                <option value="OPTIMISTIC">OPTIMISTIC</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Suku Bunga (bps)</label>
              <input type="number" value={scenRateBps} onChange={(e) => setScenRateBps(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Kurs FX (%)</label>
              <input type="number" value={scenFxPct} onChange={(e) => setScenFxPct(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Rev / OPEX (%)</label>
              <div className="flex gap-1">
                <input type="number" value={scenRevPct} onChange={(e) => setScenRevPct(e.target.value)} className={inputCls} />
                <input type="number" value={scenOpxPct} onChange={(e) => setScenOpxPct(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Iterasi MC</label>
              <input type="number" value={scenIter} onChange={(e) => setScenIter(e.target.value)} className={inputCls} />
            </div>
            <div>
              <button
                disabled={busy || !activeProject}
                onClick={() =>
                  activeProject &&
                  onRunScenario(activeProject.id, {
                    scenarioType: scenType,
                    name: scenName,
                    rateDeltaBps: Number(scenRateBps),
                    fxDeltaPct: Number(scenFxPct),
                    revenueShockPct: Number(scenRevPct),
                    opexShockPct: Number(scenOpxPct),
                    iterations: Number(scenIter),
                  })
                }
                className={`${btnPrimary} w-full`}
              >
                Simulasikan
              </button>
            </div>
          </div>
          <div className="mt-2">
            <input value={scenName} onChange={(e) => setScenName(e.target.value)} placeholder="Nama Skenario" className={inputCls} />
          </div>
        </Panel>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel
            title="Distribusi Monte Carlo NPV"
            subtitle={latestScen ? `${latestScen.name} (${latestScen.mc_iterations} iterasi) · Prob(NPV < 0): ${latestScen.mc_negative_npv_prob_pct}%` : ''}
          >
            <EnterpriseBarChart
              data={mcHist}
              series={[{ key: 'count', label: 'Frekuensi Simulasi', color: ENTERPRISE_PALETTE.secondary }]}
              valueFormatter={(v) => `${v} iterasi`}
              height={210}
            />
          </Panel>
          <Panel title="Perbandingan Skenario Investasi (Base / Optimistic / Pessimistic / Stress)">
            <DataTable
              columns={[
                { key: 'scenario_type', label: 'Tipe', render: (r) => <StatusLabel status={r.scenario_type} /> },
                { key: 'name', label: 'Skenario' },
                { key: 'effective_wacc_pct', label: 'WACC', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.effective_wacc_pct}%</span> },
                { key: 'npv_idr', label: 'NPV', align: 'right', render: (r) => <span className={`font-mono tabular-nums font-semibold ${r.npv_idr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{fmtAmt(r.npv_idr, currency, usdRate)}</span> },
                { key: 'mc_p50_npv_idr', label: 'MC P50 NPV', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.mc_p50_npv_idr || 0, currency, usdRate)}</span> },
                { key: 'mc_negative_npv_prob_pct', label: 'Prob NPV<0', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.mc_negative_npv_prob_pct ?? 0}%</span> },
              ]}
              rows={scens}
            />
          </Panel>
        </div>
      </div>
    );
  }

  // tab === 'investment-risk'
  return (
    <div className="space-y-4">
      <Panel title="Registrasi Risiko Investasi (11 Kategori & Metodologi Skor Terdokumentasi)" subtitle="Skor Inheren = Likelihood × Impact (5×5); Skor Residu = Inheren × (1 - Efektivitas Kontrol %); tersinkron ke Enterprise Risk Register">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2 items-end">
          <div className="col-span-2">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Kategori Risiko</label>
            <select value={riskCategory} onChange={(e) => setRiskCategory(e.target.value)} className={inputCls}>
              {['MARKET', 'CREDIT', 'LIQUIDITY', 'OPERATIONAL', 'REGULATORY', 'COUNTRY', 'CURRENCY', 'INTEREST_RATE', 'PROJECT', 'COUNTERPARTY', 'EXECUTION'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Judul Risiko</label>
            <input value={riskTitle} onChange={(e) => setRiskTitle(e.target.value)} placeholder="Contoh: Risiko Kenaikan Biaya EPC" className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">L (1-5) & I (1-5)</label>
            <div className="flex gap-1">
              <input type="number" min="1" max="5" value={riskLikelihood} onChange={(e) => setRiskLikelihood(e.target.value)} className={inputCls} />
              <input type="number" min="1" max="5" value={riskImpact} onChange={(e) => setRiskImpact(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Eksposur (Rp M)</label>
            <input type="number" value={riskExposureM} onChange={(e) => setRiskExposureM(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Kontrol (%) / Prob</label>
            <div className="flex gap-1">
              <input type="number" min="0" max="95" value={riskControlPct} onChange={(e) => setRiskControlPct(e.target.value)} className={inputCls} />
              <input type="number" min="1" max="100" value={riskProbPct} onChange={(e) => setRiskProbPct(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <button
              disabled={busy || riskTitle.trim().length < 3}
              onClick={async () => {
                await onCreateRisk({
                  entityId: entityId !== 'ALL' ? entityId : 'ENT-HOLD',
                  projectId: activeProject?.id || null,
                  riskCategory,
                  title: riskTitle.trim(),
                  likelihoodScore: Number(riskLikelihood),
                  impactScore: Number(riskImpact),
                  probabilityPct: Number(riskProbPct),
                  exposureIdr: Number(riskExposureM) * 1e9,
                  controlEffectivenessPct: Number(riskControlPct),
                  mitigationPlan: riskMitigation || 'Mitigasi terstruktur dengan pemantauan bulanan.',
                });
                setRiskTitle('');
                setRiskMitigation('');
              }}
              className={`${btnPrimary} w-full`}
            >
              Simpan Risiko
            </button>
          </div>
        </div>
        <div className="mt-2">
          <input value={riskMitigation} onChange={(e) => setRiskMitigation(e.target.value)} placeholder="Rencana Mitigasi & Kontinjensi" className={inputCls} />
        </div>
      </Panel>

      <Panel title="Investment Risk Register & Skor Residu">
        <DataTable
          columns={[
            { key: 'risk_code', label: 'Kode', render: (r) => <span className="font-mono font-semibold">{r.risk_code}</span> },
            { key: 'risk_category', label: 'Kategori' },
            { key: 'title', label: 'Deskripsi Risiko' },
            { key: 'inherent_risk_score', label: 'Inheren (5×5)', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.inherent_risk_score}/25</span> },
            { key: 'residual_risk_score', label: 'Residu', align: 'right', render: (r) => <span className={`font-mono tabular-nums font-semibold ${r.residual_risk_score >= 9 ? 'text-rose-700 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}`}>{r.residual_risk_score}/25</span> },
            { key: 'exposure_idr', label: 'Eksposur', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.exposure_idr, currency, usdRate)}</span> },
            { key: 'stress_loss_idr', label: 'Stress Loss', align: 'right', render: (r) => <span className="font-mono tabular-nums">{fmtAmt(r.stress_loss_idr, currency, usdRate)}</span> },
            { key: 'status', label: 'Status', render: (r) => <StatusLabel status={r.status} /> },
          ]}
          rows={data.investmentRisks}
        />
      </Panel>
    </div>
  );
}
