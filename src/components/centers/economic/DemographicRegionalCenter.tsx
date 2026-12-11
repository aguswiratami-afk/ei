import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRightLeft,
  Bot,
  Building2,
  Compass,
  DollarSign,
  Factory,
  Flame,
  Globe2,
  HelpCircle,
  Landmark,
  Layers,
  LineChart,
  Link2,
  MapPin,
  Network,
  Plus,
  RefreshCw,
  Route,
  Scale,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { PersonaRole, formatIdr } from '../../../types/eios';
import {
  ActionMessage,
  DataTable,
  DrillDownDrawer,
  KpiCard,
  LoadingBlock,
  PageHeader,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';
import {
  ENTERPRISE_PALETTE,
  EnterpriseBarChart,
  EnterpriseScatterChart,
  TrendLineChart,
} from '../../charts';

type SubmoduleId =
  | 'overview'
  | 'population'
  | 'income'
  | 'purchasing-power'
  | 'consumption'
  | 'confidence'
  | 'poverty'
  | 'labor'
  | 'behavior'
  | 'migration'
  | 'market-potential'
  | 'demand'
  | 'regional-gdp'
  | 'regional-industry'
  | 'regional-inflation'
  | 'regional-investment'
  | 'infrastructure'
  | 'spatial-econometrics'
  | 'regional-trade'
  | 'regional-inequality'
  | 'location-intelligence'
  | 'forecasting'
  | 'scenarios'
  | 'copilot';

interface SubmoduleItem {
  id: SubmoduleId;
  num: string;
  label: string;
  domain: 'A' | 'B';
  icon: React.ComponentType<{ className?: string }>;
}

const SUBMODULES: SubmoduleItem[] = [
  { id: 'overview', num: '01', label: 'Demographic Overview', domain: 'A', icon: Globe2 },
  { id: 'population', num: '02', label: 'Population Intelligence', domain: 'A', icon: Users },
  { id: 'income', num: '03', label: 'Household Income', domain: 'A', icon: Wallet },
  { id: 'purchasing-power', num: '04', label: 'Purchasing Power', domain: 'A', icon: DollarSign },
  { id: 'consumption', num: '05', label: 'Consumption Pattern', domain: 'A', icon: ShoppingBag },
  { id: 'confidence', num: '06', label: 'Consumer Confidence', domain: 'A', icon: Activity },
  { id: 'poverty', num: '07', label: 'Poverty & Inequality', domain: 'A', icon: Scale },
  { id: 'labor', num: '08', label: 'Labor Market', domain: 'A', icon: Building2 },
  { id: 'behavior', num: '09', label: 'Consumer Behavior', domain: 'A', icon: Layers },
  { id: 'migration', num: '10', label: 'Migration & Urban', domain: 'A', icon: Compass },
  { id: 'market-potential', num: '11', label: 'Market Potential', domain: 'A', icon: TrendingUp },
  { id: 'demand', num: '12', label: 'Demand Intelligence', domain: 'A', icon: Link2 },
  { id: 'regional-gdp', num: '13', label: 'Regional GDP', domain: 'B', icon: Landmark },
  { id: 'regional-industry', num: '14', label: 'Regional Industry', domain: 'B', icon: Factory },
  { id: 'regional-inflation', num: '15', label: 'Regional Inflation', domain: 'B', icon: Flame },
  { id: 'regional-investment', num: '16', label: 'Regional Investment', domain: 'B', icon: Sparkles },
  { id: 'infrastructure', num: '17', label: 'Infrastructure & Logistics', domain: 'B', icon: Route },
  { id: 'spatial-econometrics', num: '18', label: 'Spatial Econometrics', domain: 'B', icon: Network },
  { id: 'regional-trade', num: '19', label: 'Regional Trade', domain: 'B', icon: ArrowRightLeft },
  { id: 'regional-inequality', num: '20', label: 'Regional Inequality', domain: 'B', icon: Scale },
  { id: 'location-intelligence', num: '21', label: 'Location Intelligence', domain: 'B', icon: MapPin },
  { id: 'forecasting', num: '22', label: 'Regional Forecasting', domain: 'B', icon: LineChart },
  { id: 'scenarios', num: '23', label: 'Scenario Comparison', domain: 'B', icon: ShieldCheck },
  { id: 'copilot', num: '24', label: 'AI Regional Copilot', domain: 'B', icon: Bot },
];

export function DemographicRegionalCenter({
  role,
  onNavigate,
}: {
  role: PersonaRole;
  onNavigate?: (center: any) => void;
}) {
  const [geoId, setGeoId] = useState<string>('GEO-KS-BJB');
  const [activeTab, setActiveTab] = useState<SubmoduleId>('overview');
  const [workspace, setWorkspace] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success' | 'info' | 'warning'; message: string } | null>(null);

  // Sub-feature states
  const [kalselOpen, setKalselOpen] = useState(false);
  const [kalselDiag, setKalselDiag] = useState<any>(null);

  const [spatialMetric, setSpatialMetric] = useState<'PDRB_PER_CAPITA' | 'PURCHASING_POWER' | 'GROWTH' | 'POVERTY'>('PDRB_PER_CAPITA');
  const [spatialWeight, setSpatialWeight] = useState<'INVERSE_DISTANCE' | 'KNN_3'>('INVERSE_DISTANCE');
  const [spatialData, setSpatialData] = useState<any>(null);

  const [locWeights, setLocWeights] = useState({
    wMarket: 0.25,
    wPurchasingPower: 0.25,
    wInfra: 0.2,
    wLabor: 0.15,
    wGrowth: 0.15,
    targetLat: '-3.4423',
    targetLon: '114.7625',
  });
  const [locResult, setLocResult] = useState<any>(null);

  const [fcIndicator, setFcIndicator] = useState<'POPULATION' | 'INCOME' | 'PURCHASING_POWER' | 'CONSUMPTION' | 'PDRB' | 'PDRB_GROWTH'>('PDRB');
  const [fcHorizon, setFcHorizon] = useState<number>(4);
  const [fcResult, setFcResult] = useState<any>(null);

  const [tradeScopeFilter, setTradeScopeFilter] = useState<'ALL' | 'INTERREGIONAL_DOMESTIC' | 'INTERNATIONAL_EXPORT'>('ALL');
  const [mapMetric, setMapMetric] = useState<'pdrb_per_capita_million_idr' | 'purchasing_power_index' | 'poverty_rate_p0_pct'>('purchasing_power_index');

  const [scenForm, setScenForm] = useState({
    name: 'Simulasi Kalsel Hilirisasi & Kargo Udara',
    commodityShockPct: -10,
    inflationShockPct: 0.5,
    infraCapexBoostPct: 12,
  });

  const [obsForm, setObsForm] = useState({
    periodYear: 2025,
    totalPopulation: 292500,
    householdsCount: 86500,
    urbanPopulationPct: 93.8,
    netMigrationRatePer1k: 10.2,
    sourceName: 'BPS Disdukcapil Kota Banjarbaru Verified Update',
    containsIndividualPii: false,
  });

  const [copilotQ, setCopilotQ] = useState(
    'Analisis struktur ekonomi Kalimantan Selatan, daya beli Kota Banjarbaru, spesialisasi sektor LQ, dan proyeksi permintaan 4 tahun ke depan.'
  );
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotResp, setCopilotResp] = useState<any>(null);

  const loadWorkspace = useCallback(
    async (targetGeo = geoId, tab = activeTab) => {
      setLoading(true);
      try {
        const res = await apiRequest<any>(
          `/demographic-regional/workspace?geoId=${encodeURIComponent(targetGeo)}&tab=${encodeURIComponent(tab)}`,
          { role }
        );
        setWorkspace(res);
      } catch (err: any) {
        setFeedback({ tone: 'error', message: err.message });
      } finally {
        setLoading(false);
      }
    },
    [geoId, activeTab, role]
  );

  useEffect(() => {
    loadWorkspace(geoId, activeTab);
  }, [geoId, role]);

  const runSpatial = useCallback(
    async (persist = false) => {
      try {
        const res = await apiRequest<any>('/demographic-regional/spatial', {
          method: 'POST',
          role,
          body: { metric: spatialMetric, weightMethod: spatialWeight, persist },
        });
        setSpatialData(res);
        if (persist) {
          setFeedback({
            tone: 'success',
            message: `Matriks bobot spasial ${spatialWeight} (${spatialMetric}) & Moran's I = ${res.moranI} tersimpan.`,
          });
        }
      } catch (err: any) {
        setFeedback({ tone: 'error', message: err.message });
      }
    },
    [spatialMetric, spatialWeight, role]
  );

  const runLocationScoring = useCallback(async () => {
    try {
      const res = await apiRequest<any>('/demographic-regional/location-score', {
        method: 'POST',
        role,
        body: {
          wMarket: locWeights.wMarket,
          wPurchasingPower: locWeights.wPurchasingPower,
          wInfra: locWeights.wInfra,
          wLabor: locWeights.wLabor,
          wGrowth: locWeights.wGrowth,
          targetLat: locWeights.targetLat ? Number(locWeights.targetLat) : undefined,
          targetLon: locWeights.targetLon ? Number(locWeights.targetLon) : undefined,
        },
      });
      setLocResult(res);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  }, [locWeights, role]);

  const runForecast = useCallback(
    async (persist = false) => {
      try {
        const res = await apiRequest<any>('/demographic-regional/forecast', {
          method: 'POST',
          role,
          body: { geoId, indicatorKey: fcIndicator, horizonYears: fcHorizon, persist },
        });
        setFcResult(res);
        if (persist) {
          setFeedback({
            tone: 'success',
            message: `Proyeksi ${res.label} (${fcHorizon} thn) tersimpan ke regional_forecasts (MAPE ${res.accuracy.mapePct}%).`,
          });
        }
      } catch (err: any) {
        setFeedback({ tone: 'error', message: err.message });
      }
    },
    [geoId, fcIndicator, fcHorizon, role]
  );

  useEffect(() => {
    if (activeTab === 'spatial-econometrics' && !spatialData) runSpatial(false);
    if (activeTab === 'location-intelligence' && !locResult) runLocationScoring();
    if (activeTab === 'forecasting') runForecast(false);
  }, [activeTab, geoId]);

  async function openKalselDiagnostics() {
    setKalselOpen(true);
    if (!kalselDiag) {
      try {
        const res = await apiRequest<any>('/demographic-regional/kalsel-diagnostics', { role });
        setKalselDiag(res);
      } catch (err: any) {
        setFeedback({ tone: 'error', message: err.message });
      }
    }
  }

  async function handleRunScenario(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<any>('/demographic-regional/scenarios', {
        method: 'POST',
        role,
        body: { geoId, ...scenForm },
      });
      setFeedback({
        tone: 'success',
        message: `Skenario "${scenForm.name}" tersimpan (${res.scenarioCode}): PDRB ${res.projectedPdrbGrowthPct}%, Daya Beli ${res.projectedPurchasingPowerDeltaPct}%, Permintaan ${res.projectedDemandDeltaPct}%.`,
      });
      loadWorkspace(geoId, activeTab);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  }

  async function handleSubmitObservation(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<any>('/demographic-regional/observations', {
        method: 'POST',
        role,
        body: { geoId, ...obsForm },
      });
      setFeedback({
        tone: 'success',
        message: `Observasi terverifikasi ${res.geoName} (${res.periodYear}) tersimpan (${res.householdsCount.toLocaleString('id-ID')} RT, SDC Passed).`,
      });
      loadWorkspace(geoId, activeTab);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  }

  async function handleSyncEios(targetModule: 'ONTOLOGY_GRAPH' | 'BUSINESS_IMPACT_INSIGHT' | 'INDUSTRY_DEMAND') {
    try {
      const res = await apiRequest<any>('/demographic-regional/sync-eios', {
        method: 'POST',
        role,
        body: { geoId, targetModule },
      });
      setFeedback({ tone: 'success', message: res.message });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  }

  async function handleAskCopilot(e: React.FormEvent) {
    e.preventDefault();
    setCopilotLoading(true);
    try {
      const res = await apiRequest<any>('/demographic-regional/copilot/ask', {
        method: 'POST',
        role,
        body: { question: copilotQ, geoId },
      });
      setCopilotResp(res);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setCopilotLoading(false);
    }
  }

  const activeGeo = workspace?.activeGeo;
  const kpis = workspace?.kpis;
  const series = workspace?.series;
  const isMicroLevel = activeGeo?.admin_level === 'DISTRICT' || activeGeo?.admin_level === 'VILLAGE';

  const popTrendData = useMemo(
    () =>
      (series?.population || []).map((r: any) => ({
        label: String(r.period_year),
        population: Number(r.total_population),
        urbanPct: Number(r.urban_population_pct),
      })),
    [series]
  );

  const incomeTrendData = useMemo(
    () =>
      (series?.income || []).map((r: any) => ({
        label: String(r.period_year),
        nominal: Number(r.mean_nominal_monthly_idr),
        real: Math.round((Number(r.mean_nominal_monthly_idr) / Math.max(1, Number(r.price_index_base100))) * 100),
        disposable: Math.round(Number(r.mean_nominal_monthly_idr) * (1 - Number(r.direct_tax_rate_pct) / 100)),
      })),
    [series]
  );

  const ppTrendData = useMemo(
    () =>
      (series?.purchasingPower || []).map((r: any) => ({
        label: String(r.period_year),
        ppi: Number(r.purchasing_power_index),
        wageGrowth: Number(r.nominal_wage_growth_pct),
        inflation: Number(r.regional_inflation_pct),
      })),
    [series]
  );

  const expenditureTrendData = useMemo(
    () =>
      (series?.expenditure || []).map((r: any) => ({
        label: String(r.period_year),
        food: Number(r.food_beverage_pct),
        housing: Number(r.housing_utilities_pct),
        transport: Number(r.transportation_pct),
        healthEdu: Number((r.healthcare_pct + r.education_pct).toFixed(1)),
        digitalDisc: Number((r.communication_pct + r.recreation_discretionary_pct + r.other_nonfood_pct).toFixed(1)),
      })),
    [series]
  );

  const pdrbTrendData = useMemo(
    () =>
      (series?.gdp || []).map((r: any) => ({
        label: String(r.period_year),
        nominalPdrb: Number(r.nominal_pdrb_billion_idr),
        realGrowth: Number(r.real_growth_yoy_pct),
      })),
    [series]
  );

  const filteredTradeFlows = useMemo(() => {
    const flows = workspace?.tradeFlows || [];
    if (tradeScopeFilter === 'ALL') return flows;
    return flows.filter((f: any) => f.trade_scope === tradeScopeFilter);
  }, [workspace, tradeScopeFilter]);

  if (loading && !workspace) {
    return <LoadingBlock label="Memuat pusat intelijen demografi, daya beli konsumen & spasial regional..." />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Domain 12 & 14 · Demographic, Consumer & Regional Spatial Intelligence"
        title="Demographic, Purchasing Power & Spatial Economic Center"
        subtitle="Analisis penduduk, pendapatan riil, daya beli, kemiskinan, tenaga kerja, PDRB, spesialisasi LQ/Shift-Share, ekonometrika spasial, infrastruktur, dan skenario pasar terpadu."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={geoId}
              onChange={(e) => setGeoId(e.target.value)}
              aria-label="Pilih Wilayah Geografis"
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 max-w-[260px]"
            >
              {(workspace?.allRegions || []).map((r: any) => (
                <option key={r.id} value={r.id}>
                  [{r.admin_level}] {r.name} ({r.bps_code})
                </option>
              ))}
            </select>
            <button
              onClick={openKalselDiagnostics}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-300 text-xs font-medium hover:bg-sky-600/20 whitespace-nowrap"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Template Kalsel 10-Q
            </button>
            <button
              onClick={() => loadWorkspace(geoId, activeTab)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      {feedback && (
        <ActionMessage tone={feedback.tone} message={feedback.message} onClose={() => setFeedback(null)} />
      )}

      {/* Provenance & Granularity Strip */}
      {activeGeo && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-3.5 py-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-600 dark:text-slate-300">
            <span className="font-mono font-semibold text-sky-700 dark:text-sky-400">
              {activeGeo.admin_level} · BPS {activeGeo.bps_code}
            </span>
            <span>·</span>
            <span>
              Hierarki:{' '}
              {(workspace?.hierarchyPath || []).map((h: any, idx: number) => (
                <button
                  key={h.id}
                  onClick={() => setGeoId(h.id)}
                  className="hover:underline text-slate-800 dark:text-slate-200 font-medium"
                >
                  {h.name}
                  {idx < workspace.hierarchyPath.length - 1 ? ' → ' : ''}
                </button>
              ))}
            </span>
          </div>
          <div className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
            Periode: 2020–2025 · Sumber: BPS / Susenas / Sakernas / BI · Klasifikasi: ACTUAL + SDC Active
          </div>
        </div>
      )}

      {/* Honest Data Granularity Guard for District/Village */}
      {isMicroLevel && (
        <ActionMessage
          tone="warning"
          message={`Kejujuran Granularitas (${activeGeo.admin_level}): ${activeGeo.granularity_note} Indikator makro tingkat kota (PDRB/Gini/CPI) menggunakan cakupan referensi induk Kota Banjarbaru (6372) tanpa fabrikasi angka mikro.`}
        />
      )}

      {/* 24-Submodule Navigation Ribbon (Domain A & Domain B) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-2.5 space-y-2">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 w-24">
            Domain A · 01–12
          </span>
          {SUBMODULES.filter((s) => s.domain === 'A').map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span className="font-mono opacity-75">{tab.num}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 w-24">
            Domain B · 13–24
          </span>
          {SUBMODULES.filter((s) => s.domain === 'B').map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span className="font-mono opacity-75">{tab.num}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 01. DEMOGRAPHIC OVERVIEW                                              */}
      {/* ===================================================================== */}
      {activeTab === 'overview' && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <KpiCard
              label="Total Penduduk (2025)"
              value={kpis.population2025.toLocaleString('id-ID')}
              meta={`Tumbuh ${kpis.popGrowthPct}% YoY · Urban ${kpis.urbanPct}%`}
              tone="positive"
            />
            <KpiCard
              label="Purchasing Power Index"
              value={String(kpis.purchasingPowerIndex)}
              meta={`Upah riil ${kpis.realWageGrowthPct >= 0 ? '+' : ''}${kpis.realWageGrowthPct}% (Fisher)`}
              tone={kpis.realWageGrowthPct >= 1 ? 'positive' : 'warning'}
            />
            <KpiCard
              label="Pendapatan Riil RT/Bln"
              value={formatIdr(kpis.realIncomeIdr, true)}
              meta={`Disposable ${formatIdr(kpis.disposableIncomeIdr, true)}`}
            />
            <KpiCard
              label="PDRB Nominal (2025)"
              value={`Rp ${kpis.pdrbBillionIdr.toLocaleString('id-ID')} M`}
              meta={`Riil +${kpis.pdrbGrowthPct}% · Per kapita Rp ${kpis.pdrbPerCapitaMillionIdr} Jt`}
              tone="positive"
            />
            <KpiCard
              label="Kemiskinan P0 & Gini"
              value={`${kpis.povertyRatePct}% · ${kpis.giniRatio}`}
              meta={`Grouped Gini terhitung: ${kpis.computedGroupedGini}`}
            />
            <KpiCard
              label="Permintaan Pasar RT/Thn"
              value={`Rp ${kpis.totalHouseholdDemandBillionIdr.toLocaleString('id-ID')} M`}
              meta={`MPC ${kpis.mpcEstimate} · CCI ${kpis.cciIndex}`}
              tone="positive"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title={`Tren Populasi Historis — ${activeGeo.name}`}
              subtitle={`Periode: 2020–2025 · Satuan: Jiwa · Sumber: BPS / Kemendagri · Granularitas: ${activeGeo.admin_level}`}
            >
              <TrendLineChart
                data={popTrendData}
                series={[{ key: 'population', label: 'Total Penduduk', color: ENTERPRISE_PALETTE.primary }]}
                secondarySeries={{ key: 'urbanPct', label: 'Urbanisasi (%)', color: ENTERPRISE_PALETTE.secondary, unitSuffix: '%' }}
                height={230}
                valueFormatter={(v) => Math.round(v).toLocaleString('id-ID')}
              />
            </Panel>

            <Panel
              title="Peta Indikatif Wilayah & Perbandingan Daya Beli (PPI)"
              subtitle="Periode: 2025 · Satuan: Purchasing Power Index · Klik node untuk switch wilayah"
            >
              <GeoBubbleMap
                regions={workspace.regionalComparisons}
                activeGeoId={geoId}
                metricKey="purchasing_power_index"
                metricLabel="PPI"
                onSelectGeo={setGeoId}
              />
            </Panel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Panel
              title="Navigasi Sub-Wilayah Turunan"
              subtitle={`Sub-wilayah langsung di bawah ${activeGeo.name}`}
            >
              {workspace.childRegions.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Wilayah ini berada pada tingkat granularitas terdalam yang terdaftar.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {workspace.childRegions.map((c: any) => (
                    <button
                      key={c.id}
                      onClick={() => setGeoId(c.id)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 hover:border-sky-500 text-xs text-left"
                    >
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">{c.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {c.admin_level} · BPS {c.bps_code} · {c.urban_classification}
                        </div>
                      </div>
                      <span className="text-[11px] text-sky-600 dark:text-sky-400 font-medium">Buka</span>
                    </button>
                  ))}
                </div>
              )}
            </Panel>

            <Panel
              title="Input Data Demografi Terverifikasi (Statistical Disclosure Control)"
              subtitle="Menolak PII individu & sel mikro < 5 rumah tangga secara otomatis"
              className="lg:col-span-2"
            >
              <form onSubmit={handleSubmitObservation} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Tahun Observasi</label>
                  <input
                    type="number"
                    value={obsForm.periodYear}
                    onChange={(e) => setObsForm({ ...obsForm, periodYear: Number(e.target.value) })}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Total Penduduk (Jiwa)</label>
                  <input
                    type="number"
                    value={obsForm.totalPopulation}
                    onChange={(e) => setObsForm({ ...obsForm, totalPopulation: Number(e.target.value) })}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Jumlah Rumah Tangga (Min 5 RT)</label>
                  <input
                    type="number"
                    value={obsForm.householdsCount}
                    onChange={(e) => setObsForm({ ...obsForm, householdsCount: Number(e.target.value) })}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Urbanisasi (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={obsForm.urbanPopulationPct}
                    onChange={(e) => setObsForm({ ...obsForm, urbanPopulationPct: Number(e.target.value) })}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-slate-500 mb-1">Sumber Data Resmi</label>
                  <input
                    type="text"
                    value={obsForm.sourceName}
                    onChange={(e) => setObsForm({ ...obsForm, sourceName: e.target.value })}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5"
                  />
                </div>
                <div className="sm:col-span-3 flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-500">
                    Wilayah target: <strong className="text-slate-800 dark:text-slate-200">{activeGeo.name}</strong>
                  </span>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-medium whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Simpan Observasi Terverifikasi
                  </button>
                </div>
              </form>
            </Panel>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 02. POPULATION INTELLIGENCE (PYRAMID & COHORTS)                       */}
      {/* ===================================================================== */}
      {activeTab === 'population' && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Total Penduduk" value={kpis.population2025.toLocaleString('id-ID')} meta="Proyeksi BPS 2025" />
            <KpiCard label="Dependency Ratio" value={`${kpis.dependencyRatio} / 100`} meta={kpis.dependencyRatio < 50 ? 'Bonus Demografi Aktif' : 'Beban Dependensi Moderat'} tone={kpis.dependencyRatio < 50 ? 'positive' : 'warning'} />
            <KpiCard label="Laju Pertumbuhan" value={`${kpis.popGrowthPct}%`} meta="Tahunan (Alami + Migrasi)" tone="positive" />
            <KpiCard label="Urbanisasi" value={`${kpis.urbanPct}%`} meta={activeGeo.urban_classification} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title={`Piramida Penduduk — ${activeGeo.name}`}
              subtitle="Periode: 2025 · Satuan: % Populasi (Laki-laki vs Perempuan) · Sumber: BPS Proyeksi Penduduk"
            >
              <PopulationPyramidChart rows={series.pyramid || []} />
            </Panel>

            <Panel
              title="Riwayat Struktur Usia & Rumah Tangga (2020–2025)"
              subtitle="Periode: 2020–2025 · Satuan: Jiwa & Rumah Tangga"
            >
              <DataTable
                columns={[
                  { key: 'period_year', label: 'Tahun', render: (r) => <span className="font-mono font-semibold">{r.period_year}</span> },
                  { key: 'total_population', label: 'Penduduk', align: 'right', render: (r) => <span className="font-mono">{Number(r.total_population).toLocaleString('id-ID')}</span> },
                  { key: 'age_0_14', label: '0–14 Thn', align: 'right', render: (r) => <span className="font-mono">{Number(r.age_0_14).toLocaleString('id-ID')}</span> },
                  { key: 'age_15_64', label: '15–64 Thn', align: 'right', render: (r) => <span className="font-mono">{Number(r.age_15_64).toLocaleString('id-ID')}</span> },
                  { key: 'age_65_plus', label: '65+ Thn', align: 'right', render: (r) => <span className="font-mono">{Number(r.age_65_plus).toLocaleString('id-ID')}</span> },
                  { key: 'households_count', label: 'Rumah Tangga', align: 'right', render: (r) => <span className="font-mono">{Number(r.households_count).toLocaleString('id-ID')}</span> },
                ]}
                rows={series.population || []}
              />
            </Panel>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 03. HOUSEHOLD INCOME                                                  */}
      {/* ===================================================================== */}
      {activeTab === 'income' && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Pendapatan Nominal/Bln" value={formatIdr(kpis.meanNominalIncomeIdr)} meta="Rata-rata rumah tangga" />
            <KpiCard label="Pendapatan Riil (Konstan)" value={formatIdr(kpis.realIncomeIdr)} meta="Terkoreksi indeks harga" tone="positive" />
            <KpiCard label="Disposable Income/Bln" value={formatIdr(kpis.disposableIncomeIdr)} meta="Pasca pajak langsung" />
            <KpiCard label="Grouped Gini (Kuintil)" value={String(kpis.computedGroupedGini)} meta="Dihitung langsung dari distribusi Q1–Q5" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title={`Nominal vs Real vs Disposable Income — ${activeGeo.name}`}
              subtitle="Periode: 2020–2025 · Satuan: IDR / Bulan · Sumber: BPS Susenas"
            >
              <TrendLineChart
                data={incomeTrendData}
                series={[
                  { key: 'nominal', label: 'Nominal Income', color: ENTERPRISE_PALETTE.primary },
                  { key: 'disposable', label: 'Disposable Income', color: ENTERPRISE_PALETTE.warning },
                  { key: 'real', label: 'Real Income (Konstan)', color: ENTERPRISE_PALETTE.secondary },
                ]}
                height={240}
                valueFormatter={(v) => formatIdr(v, true)}
              />
            </Panel>

            <Panel
              title="Distribusi Pendapatan Kuintil (Q1 Terbawah — Q5 Teratas)"
              subtitle="Periode: 2025 · Satuan: Pangsa (%) · Sumber: BPS Susenas"
            >
              <EnterpriseBarChart
                data={(series.quintiles || []).map((q: any) => ({ label: q.quintile, sharePct: Number((q.share * 100).toFixed(1)) }))}
                series={[{ key: 'sharePct', label: 'Pangsa Pendapatan (%)', color: ENTERPRISE_PALETTE.accent }]}
                height={240}
                valueFormatter={(v) => `${v}%`}
              />
            </Panel>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 04. PURCHASING POWER                                                  */}
      {/* ===================================================================== */}
      {activeTab === 'purchasing-power' && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Purchasing Power Index" value={String(kpis.purchasingPowerIndex)} meta="Basis Kesejahteraan Riil" tone="positive" />
            <KpiCard label="Pertumbuhan Upah Riil (Fisher)" value={`${kpis.realWageGrowthPct}%`} meta="((1+g_w)/(1+pi))-1" tone="positive" />
            <KpiCard label="Cost of Living Index" value={String(series.purchasingPower?.slice(-1)[0]?.cost_of_living_index || 100)} meta="Indeks Biaya Hidup Relatif" />
            <KpiCard label="PPP per Kapita" value={`$${(series.purchasingPower?.slice(-1)[0]?.ppp_per_capita_usd || 0).toLocaleString('en-US')}`} meta="Paritas Daya Beli USD" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title={`Upah Nominal vs Inflasi Regional & Indeks Daya Beli — ${activeGeo.name}`}
              subtitle="Periode: 2020–2025 · Satuan: % YoY & PPI Index · Sumber: BPS & Bank Indonesia"
            >
              <TrendLineChart
                data={ppTrendData}
                series={[
                  { key: 'wageGrowth', label: 'Upah Nominal (%)', color: ENTERPRISE_PALETTE.secondary },
                  { key: 'inflation', label: 'Inflasi Daerah (%)', color: ENTERPRISE_PALETTE.negative },
                ]}
                secondarySeries={{ key: 'ppi', label: 'Purchasing Power Index', color: ENTERPRISE_PALETTE.primary }}
                height={240}
              />
            </Panel>

            <Panel
              title="Komparasi Daya Beli Riil Antarwilayah & Negara Pembanding"
              subtitle="Periode: 2025 · Satuan: Purchasing Power Index"
            >
              <EnterpriseBarChart
                data={(workspace.regionalComparisons || []).slice(0, 10).map((r: any) => ({
                  label: r.name.replace('Provinsi ', '').replace('Kota ', '').slice(0, 16),
                  ppi: Number(r.purchasing_power_index || 0),
                }))}
                series={[{ key: 'ppi', label: 'Purchasing Power Index', color: ENTERPRISE_PALETTE.primary }]}
                layout="vertical"
                height={260}
              />
            </Panel>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 05. CONSUMPTION PATTERN & 09. CONSUMER BEHAVIOR                       */}
      {/* ===================================================================== */}
      {(activeTab === 'consumption' || activeTab === 'behavior') && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <KpiCard label="Belanja per Kapita/Bln" value={formatIdr(kpis.monthlyExpPerCapitaIdr)} meta="Total konsumsi bulanan" />
            <KpiCard label="MPC (Marginal Propensity)" value={String(kpis.mpcEstimate)} meta="Delta C / Delta Yd" tone="positive" />
            <KpiCard label="Pangsa Makanan" value={`${series.expenditure?.slice(-1)[0]?.food_beverage_pct || 0}%`} meta="Indikator Hukum Engel" />
            <KpiCard label="Belanja Diskresioner" value={`${series.expenditure?.slice(-1)[0]?.discretionary_share_pct || 0}%`} meta={`Essential: ${series.expenditure?.slice(-1)[0]?.essential_share_pct || 0}%`} />
            <KpiCard label="Savings vs Debt/Income" value={`${series.expenditure?.slice(-1)[0]?.savings_rate_pct || 0}% / ${series.expenditure?.slice(-1)[0]?.household_debt_to_income_pct || 0}%`} meta="Tabungan vs Rasio Utang RT" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title={`Komposisi Keranjang Belanja Rumah Tangga (Stacked) — ${activeGeo.name}`}
              subtitle="Periode: 2020–2025 · Satuan: % Total Pengeluaran · Sumber: BPS Susenas"
            >
              <EnterpriseBarChart
                data={expenditureTrendData}
                stacked
                series={[
                  { key: 'food', label: 'Makanan & Minuman', color: ENTERPRISE_PALETTE.primary },
                  { key: 'housing', label: 'Perumahan & Energi', color: ENTERPRISE_PALETTE.accent },
                  { key: 'transport', label: 'Transportasi', color: ENTERPRISE_PALETTE.warning },
                  { key: 'healthEdu', label: 'Kesehatan & Pendidikan', color: ENTERPRISE_PALETTE.secondary },
                  { key: 'digitalDisc', label: 'Digital & Diskresioner', color: ENTERPRISE_PALETTE.neutral },
                ]}
                height={250}
                valueFormatter={(v) => `${v}%`}
              />
            </Panel>

            <Panel
              title="Elastisitas Pendapatan & Harga per Segmen Konsumsi"
              subtitle="Barang kebutuhan pokok (0..1) vs barang elastis tersier (>1)"
            >
              <DataTable
                columns={[
                  { key: 'segment', label: 'Segmen Konsumsi' },
                  { key: 'sharePct', label: 'Pangsa (%)', align: 'right', render: (r) => <span className="font-mono">{r.sharePct}%</span> },
                  { key: 'incomeElasticity', label: 'Elastisitas Pendapatan', align: 'right', render: (r) => <span className="font-mono font-semibold">{r.incomeElasticity}</span> },
                  {
                    key: 'classification',
                    label: 'Kategori Engel',
                    render: (r) => (
                      <StatusLabel
                        status={r.incomeElasticity > 1.15 ? 'DISCRETIONARY_ELASTIC' : 'ESSENTIAL_STABLE'}
                        tone={r.incomeElasticity > 1.15 ? 'info' : 'success'}
                      />
                    ),
                  },
                ]}
                rows={workspace.demandSegments || []}
              />
            </Panel>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 06. CONSUMER CONFIDENCE                                               */}
      {/* ===================================================================== */}
      {activeTab === 'confidence' && (
        <div className="space-y-4">
          <Panel
            title={`Indeks Keyakinan Konsumen (IKK / CCI) — ${activeGeo.name}`}
            subtitle="Periode: 2020–2025 Q4 · Batas Optimisme > 100 · Sumber: Survei Konsumen Bank Indonesia"
          >
            <TrendLineChart
              data={(series.confidence || []).map((c: any) => ({
                label: c.period_code,
                cci: c.cci_index,
                ike: c.current_conditions_index,
                iek: c.future_expectations_index,
                durable: c.durable_purchase_intention_index,
              }))}
              series={[
                { key: 'cci', label: 'Indeks Keyakinan Konsumen (IKK)', color: ENTERPRISE_PALETTE.primary },
                { key: 'ike', label: 'Kondisi Saat Ini (IKE)', color: ENTERPRISE_PALETTE.secondary },
                { key: 'iek', label: 'Ekspektasi Masa Depan (IEK)', color: ENTERPRISE_PALETTE.accent },
                { key: 'durable', label: 'Minat Pembelian Barang Tahan Lama', color: ENTERPRISE_PALETTE.warning },
              ]}
              height={260}
            />
          </Panel>
          <Panel title="Tabel Historis Sentimen & Ekspektasi Konsumen" subtitle="Sumber: Survei Konsumen BI / Regional Proxy">
            <DataTable
              columns={[
                { key: 'period_code', label: 'Periode', render: (r) => <span className="font-mono font-semibold">{r.period_code}</span> },
                { key: 'cci_index', label: 'IKK (CCI)', align: 'right', render: (r) => <span className="font-mono">{r.cci_index}</span> },
                { key: 'current_conditions_index', label: 'IKE Saat Ini', align: 'right', render: (r) => <span className="font-mono">{r.current_conditions_index}</span> },
                { key: 'future_expectations_index', label: 'IEK Ekspektasi', align: 'right', render: (r) => <span className="font-mono">{r.future_expectations_index}</span> },
                { key: 'employment_expectations_index', label: 'Lapangan Kerja', align: 'right', render: (r) => <span className="font-mono">{r.employment_expectations_index}</span> },
                { key: 'durable_purchase_intention_index', label: 'Belanja Durable', align: 'right', render: (r) => <span className="font-mono">{r.durable_purchase_intention_index}</span> },
              ]}
              rows={series.confidence || []}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 07. POVERTY & INEQUALITY                                              */}
      {/* ===================================================================== */}
      {activeTab === 'poverty' && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Kemiskinan Headcount (P0)" value={`${kpis.povertyRatePct}%`} meta="Di bawah garis kemiskinan" tone={kpis.povertyRatePct < 6 ? 'positive' : 'warning'} />
            <KpiCard label="Indeks Kedalaman (P1)" value={String(series.poverty?.slice(-1)[0]?.poverty_gap_p1 || 0)} meta="Jarak rata-rata ke garis kemiskinan" />
            <KpiCard label="Indeks Keparahan (P2)" value={String(series.poverty?.slice(-1)[0]?.poverty_severity_p2 || 0)} meta="Ketimpangan antarpenduduk miskin" />
            <KpiCard label="Rasio Gini" value={String(kpis.giniRatio)} meta={`Grouped Gini: ${kpis.computedGroupedGini}`} />
          </div>

          <Panel
            title={`Dinamika Kemiskinan (P0/P1) & Garis Kemiskinan — ${activeGeo.name}`}
            subtitle="Periode: 2020–2025 · Sumber: BPS Statistik Kemiskinan & Ketimpangan"
          >
            <TrendLineChart
              data={(series.poverty || []).map((p: any) => ({
                label: String(p.period_year),
                p0: p.poverty_rate_p0_pct,
                multidim: p.multidimensional_poverty_pct,
                giniX100: Number((p.gini_ratio * 100).toFixed(1)),
              }))}
              series={[
                { key: 'p0', label: 'Poverty Rate P0 (%)', color: ENTERPRISE_PALETTE.negative },
                { key: 'multidim', label: 'Multidimensional Poverty (%)', color: ENTERPRISE_PALETTE.warning },
                { key: 'giniX100', label: 'Gini Ratio (x100)', color: ENTERPRISE_PALETTE.primary },
              ]}
              height={250}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 08. LABOR MARKET                                                      */}
      {/* ===================================================================== */}
      {activeTab === 'labor' && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="TPAK (LFPR)" value={`${kpis.lfprPct}%`} meta="Partisipasi angkatan kerja" tone="positive" />
            <KpiCard label="Pengangguran Terbuka (TPT)" value={`${kpis.unemploymentRatePct}%`} meta="Sakernas 2025" />
            <KpiCard label="Sektor Informal" value={`${kpis.informalEmploymentPct}%`} meta="Kerentanan pekerja informal" tone={kpis.informalEmploymentPct > 55 ? 'warning' : 'positive'} />
            <KpiCard
              label="Produktivitas / Pekerja"
              value={formatIdr(series.labor?.slice(-1)[0]?.productivity_idr_per_worker_annual || 0, true)}
              meta={`Tenaga kerja terampil tersier: ${series.labor?.slice(-1)[0]?.tertiary_skill_share_pct || 0}%`}
            />
          </div>

          <Panel
            title={`Penyerapan Tenaga Kerja per Sektor (2025) — ${activeGeo.name}`}
            subtitle="Periode: 2025 · Satuan: Jumlah Pekerja · Sumber: BPS Sakernas"
          >
            <EnterpriseBarChart
              data={(workspace.industryLqAndShiftShare || []).map((s: any) => ({
                label: s.sectorName.slice(0, 22),
                employment: s.employment,
              }))}
              series={[{ key: 'employment', label: 'Tenaga Kerja (Jiwa)', color: ENTERPRISE_PALETTE.secondary }]}
              layout="vertical"
              height={260}
              valueFormatter={(v) => Math.round(v).toLocaleString('id-ID')}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 10. MIGRATION & URBANIZATION                                          */}
      {/* ===================================================================== */}
      {activeTab === 'migration' && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <KpiCard
              label="Migrasi Neto per 1.000 Penduduk"
              value={`${series.population?.slice(-1)[0]?.net_migration_rate_per_1k > 0 ? '+' : ''}${series.population?.slice(-1)[0]?.net_migration_rate_per_1k || 0}`}
              meta="Arus masuk/keluar antarwilayah"
              tone={(series.population?.slice(-1)[0]?.net_migration_rate_per_1k || 0) > 2 ? 'positive' : 'neutral'}
            />
            <KpiCard label="Tingkat Urbanisasi" value={`${kpis.urbanPct}%`} meta={`Klasifikasi: ${activeGeo.urban_classification}`} />
            <KpiCard label="Total Fertility Rate (TFR)" value={String(series.population?.slice(-1)[0]?.total_fertility_rate || 2.1)} meta="Rata-rata anak per wanita" />
          </div>

          <Panel title="Perbandingan Daya Tarik Migrasi & Urbanisasi Antarwilayah" subtitle="Periode: 2025 · Sumber: BPS & Kemendagri">
            <DataTable
              columns={[
                { key: 'name', label: 'Wilayah', render: (r) => <button onClick={() => setGeoId(r.geo_id)} className="text-sky-600 dark:text-sky-400 hover:underline font-medium text-left">{r.name}</button> },
                { key: 'admin_level', label: 'Level' },
                { key: 'urban_population_pct', label: 'Urban (%)', align: 'right', render: (r) => <span className="font-mono">{r.urban_population_pct}%</span> },
                { key: 'net_migration_rate_per_1k', label: 'Migrasi Neto /1rb', align: 'right', render: (r) => <span className="font-mono font-semibold">{r.net_migration_rate_per_1k > 0 ? `+${r.net_migration_rate_per_1k}` : r.net_migration_rate_per_1k}</span> },
                { key: 'total_population', label: 'Penduduk 2025', align: 'right', render: (r) => <span className="font-mono">{Number(r.total_population || 0).toLocaleString('id-ID')}</span> },
              ]}
              rows={workspace.regionalComparisons || []}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 11. MARKET POTENTIAL & 12. DEMAND INTELLIGENCE                        */}
      {/* ===================================================================== */}
      {(activeTab === 'market-potential' || activeTab === 'demand') && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <KpiCard label="Total Ukuran Pasar RT Tahunan" value={`Rp ${kpis.totalHouseholdDemandBillionIdr.toLocaleString('id-ID')} M`} meta={`Penduduk x Belanja per Kapita x 12`} tone="positive" />
            <KpiCard label="MPC Konsumen Lokal" value={String(kpis.mpcEstimate)} meta="Sensitivitas ekspansi konsumsi saat pendapatan naik" />
            <KpiCard label="Indeks Keyakinan (IKK)" value={String(kpis.cciIndex)} meta="Sentimen kesiapan belanja ritel" tone="positive" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title={`Ukuran Pasar per Segmen Konsumsi — ${activeGeo.name}`}
              subtitle="Periode: 2025 · Satuan: Miliar IDR / Tahun · Sumber: EIOS Demand Model (BPS Susenas)"
            >
              <EnterpriseBarChart
                data={(workspace.demandSegments || []).map((d: any) => ({
                  label: d.segment.slice(0, 24),
                  marketBillion: d.annualMarketBillionIdr,
                }))}
                series={[{ key: 'marketBillion', label: 'Nilai Pasar Tahunan (Miliar IDR)', color: ENTERPRISE_PALETTE.primary }]}
                layout="vertical"
                height={260}
                valueFormatter={(v) => `Rp ${v.toLocaleString('id-ID')} M`}
              />
            </Panel>

            <Panel
              title="Integrasi Lintas Modul EIOS (Cross-Module Signal Push)"
              subtitle="Teruskan sinyal pasar regional ke Knowledge Graph, Executive Insights & Business Impact"
            >
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  Gunakan sinyal daya beli (<strong>PPI {kpis.purchasingPowerIndex}</strong>) dan estimasi ukuran pasar{' '}
                  <strong>Rp {kpis.totalHouseholdDemandBillionIdr.toLocaleString('id-ID')} Miliar/thn</strong> untuk{' '}
                  <strong>{activeGeo.name}</strong> sebagai masukan strategis perusahaan.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleSyncEios('ONTOLOGY_GRAPH')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-medium whitespace-nowrap"
                  >
                    <Network className="w-3.5 h-3.5" />
                    Sinkron ke Ontology Graph
                  </button>
                  <button
                    onClick={() => handleSyncEios('INDUSTRY_DEMAND')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium whitespace-nowrap"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    Kirim Sinyal Permintaan Pasar
                  </button>
                  <button
                    onClick={() => handleSyncEios('BUSINESS_IMPACT_INSIGHT')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Push ke Executive & Business Impact
                  </button>
                  {onNavigate && (
                    <button
                      onClick={() => onNavigate('econ-ontology-graph')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
                    >
                      Buka Knowledge Graph →
                    </button>
                  )}
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 13. REGIONAL GDP                                                      */}
      {/* ===================================================================== */}
      {activeTab === 'regional-gdp' && kpis && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="PDRB Nominal 2025" value={`Rp ${kpis.pdrbBillionIdr.toLocaleString('id-ID')} M`} meta="Atas dasar harga berlaku" />
            <KpiCard label="Pertumbuhan Riil YoY" value={`${kpis.pdrbGrowthPct}%`} meta="PDRB ADHK 2010" tone="positive" />
            <KpiCard label="PDRB per Kapita" value={`Rp ${kpis.pdrbPerCapitaMillionIdr} Jt`} meta="Per penduduk per tahun" />
            <KpiCard
              label="Komposisi Pengeluaran RT"
              value={`${series.gdp?.slice(-1)[0]?.household_consumption_exp_pct || 0}%`}
              meta={`PMTB/Investasi: ${series.gdp?.slice(-1)[0]?.gross_capital_formation_pct || 0}%`}
            />
          </div>
          <Panel
            title={`Pertumbuhan & Ukuran PDRB — ${activeGeo.name}`}
            subtitle={`Periode: 2020–2025 · Satuan: Miliar IDR & % YoY · Sumber: BPS PDRB`}
          >
            <TrendLineChart
              data={pdrbTrendData}
              series={[{ key: 'nominalPdrb', label: 'PDRB Nominal (Miliar IDR)', color: ENTERPRISE_PALETTE.primary }]}
              secondarySeries={{ key: 'realGrowth', label: 'Pertumbuhan Riil (%)', color: ENTERPRISE_PALETTE.secondary, unitSuffix: '%' }}
              height={250}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 14. REGIONAL INDUSTRY (LQ & SHIFT-SHARE)                              */}
      {/* ===================================================================== */}
      {activeTab === 'regional-industry' && kpis && (
        <div className="space-y-4">
          <ActionMessage
            tone="info"
            message={`Catatan Metodologi Ekonomi Regional: Location Quotient (LQ > 1) mengidentifikasi spesialisasi sektoral relatif dibanding nasional, namun BUKAN bukti otomatis efisiensi atau keunggulan kompetitif tanpa analisis Shift-Share & struktur biaya. HHI Konsentrasi Industri = ${kpis.hhiIndustryConcentration}.`}
          />
          <Panel
            title={`Location Quotient (LQ) & Dekomposisi Shift-Share (2020→2025) — ${activeGeo.name}`}
            subtitle="Memisahkan Efek Pertumbuhan Nasional (NS), Bauran Industri (IM), dan Daya Saing Spesifik Daerah (RS)"
          >
            <DataTable
              columns={[
                { key: 'sectorName', label: 'Sektor Lapangan Usaha' },
                { key: 'contributionPct', label: 'Share PDRB', align: 'right', render: (r) => <span className="font-mono">{r.contributionPct}%</span> },
                { key: 'growthPct', label: 'Tumbuh YoY', align: 'right', render: (r) => <span className="font-mono">{r.growthPct}%</span> },
                { key: 'locationQuotient', label: 'LQ Ratio', align: 'right', render: (r) => <span className="font-mono font-bold text-sky-700 dark:text-sky-400">{r.locationQuotient}</span> },
                { key: 'specializationStatus', label: 'Status Basis', render: (r) => <StatusLabel status={r.specializationStatus} tone={r.locationQuotient > 1.15 ? 'success' : r.locationQuotient >= 0.85 ? 'info' : 'warning'} /> },
                { key: 'ssNS', label: 'Nat. Share', align: 'right', render: (r) => <span className="font-mono">{r.shiftShare.nationalShare.toLocaleString('id-ID')}</span> },
                { key: 'ssIM', label: 'Ind. Mix', align: 'right', render: (r) => <span className="font-mono">{r.shiftShare.industryMix.toLocaleString('id-ID')}</span> },
                {
                  key: 'ssRS',
                  label: 'Regional Shift',
                  align: 'right',
                  render: (r) => (
                    <span className={`font-mono font-semibold ${r.shiftShare.regionalShift >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {r.shiftShare.regionalShift >= 0 ? '+' : ''}
                      {r.shiftShare.regionalShift.toLocaleString('id-ID')}
                    </span>
                  ),
                },
              ]}
              rows={workspace.industryLqAndShiftShare || []}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 15. REGIONAL INFLATION                                                */}
      {/* ===================================================================== */}
      {activeTab === 'regional-inflation' && (
        <div className="space-y-4">
          <Panel
            title={`Inflasi Daerah (Headline vs Volatile Food vs Inti) — ${activeGeo.name}`}
            subtitle="Periode: 2020–2025 · Satuan: % YoY · Sumber: BPS IHK & TPID"
          >
            <TrendLineChart
              data={(series.inflation || []).map((i: any) => ({
                label: i.period_code,
                headline: i.headline_yoy_pct,
                food: i.food_inflation_yoy_pct,
                volatile: i.volatile_food_yoy_pct,
                core: i.core_inflation_yoy_pct,
              }))}
              series={[
                { key: 'headline', label: 'Inflasi Umum (YoY %)', color: ENTERPRISE_PALETTE.primary },
                { key: 'volatile', label: 'Bahan Makanan Bergejolak (%)', color: ENTERPRISE_PALETTE.negative },
                { key: 'core', label: 'Inflasi Inti (%)', color: ENTERPRISE_PALETTE.secondary },
              ]}
              height={250}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 16. REGIONAL INVESTMENT                                               */}
      {/* ===================================================================== */}
      {activeTab === 'regional-investment' && (
        <div className="space-y-4">
          <Panel
            title={`Realisasi Investasi PMDN & PMA — ${activeGeo.name}`}
            subtitle="Periode: 2020–2025 · Satuan: Miliar IDR & Penyerapan Tenaga Kerja · Sumber: Kementerian Investasi / BKPM"
          >
            <EnterpriseBarChart
              data={(series.investment || []).map((v: any) => ({
                label: String(v.period_year),
                pmdn: v.pmdn_domestic_billion_idr,
                pmaIdr: Math.round(v.pma_fdi_usd_million * 15.8),
              }))}
              stacked
              series={[
                { key: 'pmdn', label: 'PMDN Domestik (Miliar IDR)', color: ENTERPRISE_PALETTE.primary },
                { key: 'pmaIdr', label: 'PMA FDI Ekuivalen (Miliar IDR)', color: ENTERPRISE_PALETTE.secondary },
              ]}
              height={250}
            />
          </Panel>
          <Panel title="Rincian Realisasi Tahunan & Penyerapan Kerja" subtitle="Sumber: BKPM / Dinas PMPTSP Daerah">
            <DataTable
              columns={[
                { key: 'period_year', label: 'Tahun', render: (r) => <span className="font-mono font-semibold">{r.period_year}</span> },
                { key: 'pma_fdi_usd_million', label: 'PMA ($ Juta)', align: 'right', render: (r) => <span className="font-mono">${r.pma_fdi_usd_million} M</span> },
                { key: 'pmdn_domestic_billion_idr', label: 'PMDN (Miliar IDR)', align: 'right', render: (r) => <span className="font-mono">Rp {r.pmdn_domestic_billion_idr.toLocaleString('id-ID')}</span> },
                { key: 'total_realization_billion_idr', label: 'Total (Miliar IDR)', align: 'right', render: (r) => <span className="font-mono font-bold">Rp {r.total_realization_billion_idr.toLocaleString('id-ID')}</span> },
                { key: 'top_sector_code', label: 'Sektor Utama' },
                { key: 'jobs_absorbed', label: 'Serapan Kerja', align: 'right', render: (r) => <span className="font-mono">{Number(r.jobs_absorbed).toLocaleString('id-ID')}</span> },
              ]}
              rows={series.investment || []}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 17. INFRASTRUCTURE & LOGISTICS                                        */}
      {/* ===================================================================== */}
      {activeTab === 'infrastructure' && (
        <div className="space-y-4">
          <Panel
            title="Registri Aset Infrastruktur Ekonomi & Konektivitas Wilayah"
            subtitle="Bandara, Pelabuhan, Kawasan Industri, Jalan Arteri, Energi, Telekomunikasi & Air Bersih"
          >
            <DataTable
              columns={[
                { key: 'asset_code', label: 'Kode', render: (r) => <span className="font-mono font-semibold">{r.asset_code}</span> },
                { key: 'name', label: 'Nama Infrastruktur' },
                { key: 'region_name', label: 'Wilayah' },
                { key: 'category', label: 'Kategori' },
                { key: 'capacity_metric', label: 'Kapasitas / Skala' },
                { key: 'connectivity_score', label: 'Skor Konektivitas', align: 'right', render: (r) => <span className="font-mono font-bold text-sky-700 dark:text-sky-400">{r.connectivity_score}/100</span> },
                { key: 'status', label: 'Status', render: (r) => <StatusLabel status={r.status} /> },
              ]}
              rows={workspace.assets || []}
            />
          </Panel>

          <Panel
            title="Jaringan Transportasi & Koridor Logistik Utama"
            subtitle="Jarak riil, waktu tempuh rata-rata, indeks biaya logistik & utilisasi kapasitas"
          >
            <DataTable
              columns={[
                { key: 'corridor_code', label: 'Kode Koridor', render: (r) => <span className="font-mono">{r.corridor_code}</span> },
                { key: 'corridor_name', label: 'Nama Koridor' },
                { key: 'mode', label: 'Moda' },
                { key: 'distance_km', label: 'Jarak (km)', align: 'right', render: (r) => <span className="font-mono">{r.distance_km} km</span> },
                { key: 'avg_travel_hours', label: 'Waktu (jam)', align: 'right', render: (r) => <span className="font-mono">{r.avg_travel_hours} j</span> },
                { key: 'logistics_cost_index', label: 'Cost Index', align: 'right', render: (r) => <span className="font-mono">{r.logistics_cost_index}</span> },
                { key: 'capacity_utilization_pct', label: 'Utilisasi', align: 'right', render: (r) => <span className="font-mono">{r.capacity_utilization_pct}%</span> },
              ]}
              rows={workspace.corridors || []}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 18. SPATIAL ECONOMETRICS                                              */}
      {/* ===================================================================== */}
      {activeTab === 'spatial-econometrics' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={spatialMetric}
                onChange={(e) => setSpatialMetric(e.target.value as any)}
                className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5"
              >
                <option value="PDRB_PER_CAPITA">Metrik: PDRB per Kapita</option>
                <option value="PURCHASING_POWER">Metrik: Purchasing Power Index</option>
                <option value="GROWTH">Metrik: Pertumbuhan PDRB Riil (%)</option>
                <option value="POVERTY">Metrik: Tingkat Kemiskinan (P0 %)</option>
              </select>
              <select
                value={spatialWeight}
                onChange={(e) => setSpatialWeight(e.target.value as any)}
                className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5"
              >
                <option value="INVERSE_DISTANCE">Bobot W: Inverse Haversine Distance</option>
                <option value="KNN_3">Bobot W: K-Nearest Neighbors (K=3)</option>
              </select>
              <button
                onClick={() => runSpatial(false)}
                className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white font-medium whitespace-nowrap"
              >
                Hitung Model Spasial
              </button>
              <button
                onClick={() => runSpatial(true)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-medium whitespace-nowrap"
              >
                Simpan Matriks W ke DB
              </button>
            </div>
            {spatialData && (
              <span className="font-mono text-xs text-slate-500">
                N = {spatialData.regionCount} wilayah Indonesia · Row-Standardized W
              </span>
            )}
          </div>

          {spatialData && (
            <>
              <ActionMessage tone="info" message={spatialData.nonCausalityNote} />

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <KpiCard label="Global Moran's I" value={String(spatialData.moranI)} meta={`Expected I: ${spatialData.expectedI} · Z = ${spatialData.zScore}`} tone={spatialData.moranI > 0.1 ? 'positive' : 'neutral'} />
                <KpiCard label="Geary's C" value={String(spatialData.gearyC)} meta="< 1 = klaster positif" />
                <KpiCard label="SAR Spatial Lag (rho)" value={String(spatialData.models.sar.rhoSpatialLag)} meta={`SAR R² = ${spatialData.models.sar.rSquared} vs OLS R² = ${spatialData.models.ols.rSquared}`} />
                <KpiCard label="SEM Error Lag (lambda)" value={String(spatialData.models.sem.lambdaErrorAutocorr)} meta={`SDM R² = ${spatialData.models.sdm.rSquared}`} />
                <KpiCard
                  label="Beta & Sigma Convergence"
                  value={`β = ${spatialData.convergence.betaCoeff}`}
                  meta={`σ: ${spatialData.convergence.sigmaDispersion2020} → ${spatialData.convergence.sigmaDispersion2025}`}
                  tone={spatialData.convergence.betaCoeff < 0 ? 'positive' : 'warning'}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Panel
                  title={`Moran Scatterplot — ${spatialMetric} (${spatialWeight})`}
                  subtitle="Sumbu X = Nilai Terstandardisasi (Z) · Sumbu Y = Spatial Lag Tetangga (W·Z)"
                >
                  <EnterpriseScatterChart
                    data={spatialData.regionsLisa.map((r: any) => ({
                      x: r.stdVal,
                      y: r.stdLag,
                      label: `${r.name} (${r.lisaQuadrant})`,
                    }))}
                    xLabel="Standardized Metric (Z)"
                    yLabel="Spatial Lag (W·Z)"
                    seriesName="Wilayah LISA"
                    height={260}
                  />
                </Panel>

                <Panel
                  title="Klaster LISA & Koefisien Lokal GWR (Geographically Weighted Regression)"
                  subtitle="Klasifikasi High-High / Low-Low / Spatial Outlier + Elastisitas Lokal ln(Investasi)"
                >
                  <DataTable
                    columns={[
                      { key: 'name', label: 'Wilayah' },
                      { key: 'value', label: 'Nilai', align: 'right', render: (r) => <span className="font-mono">{r.value}</span> },
                      { key: 'spatialLagValue', label: 'Wy Lag', align: 'right', render: (r) => <span className="font-mono">{r.spatialLagValue}</span> },
                      {
                        key: 'lisaQuadrant',
                        label: 'LISA Cluster',
                        render: (r) => (
                          <StatusLabel
                            status={r.lisaQuadrant}
                            tone={r.lisaQuadrant === 'HIGH_HIGH' ? 'success' : r.lisaQuadrant === 'LOW_LOW' ? 'danger' : 'warning'}
                          />
                        ),
                      },
                      {
                        key: 'gwrSlope',
                        label: 'GWR Local β',
                        align: 'right',
                        render: (r) => {
                          const g = spatialData.models.gwrLocal.find((x: any) => x.geoId === r.geoId);
                          return <span className="font-mono">{g?.localSlopeLnInv ?? '-'}</span>;
                        },
                      },
                    ]}
                    rows={spatialData.regionsLisa || []}
                  />
                </Panel>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 19. REGIONAL TRADE (ORIGIN-DESTINATION FLOWS)                         */}
      {/* ===================================================================== */}
      {activeTab === 'regional-trade' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5 text-xs">
              {(['ALL', 'INTERREGIONAL_DOMESTIC', 'INTERNATIONAL_EXPORT'] as const).map((sc) => (
                <button
                  key={sc}
                  onClick={() => setTradeScopeFilter(sc)}
                  className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                    tradeScopeFilter === sc
                      ? 'bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {sc === 'ALL'
                    ? 'Semua Arus (Terpisah Kolom)'
                    : sc === 'INTERREGIONAL_DOMESTIC'
                    ? 'Perdagangan Antarwilayah Domestik'
                    : 'Ekspor Internasional'}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-500 font-mono">
              Pemisahan ketat INTERREGIONAL_DOMESTIC vs INTERNATIONAL_EXPORT mencegah double counting
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title="Peta Aliran Asal–Tujuan Perdagangan (Origin–Destination Flow)"
              subtitle="Garis biru = Perdagangan Domestik Antarwilayah · Garis hijau = Ekspor Internasional"
            >
              <TradeFlowSvgMap flows={filteredTradeFlows} />
            </Panel>

            <Panel title="Matriks Arus Perdagangan Regional & Internasional" subtitle="Periode: 2025 · Satuan: Miliar IDR & Kiloton">
              <DataTable
                columns={[
                  { key: 'origin_name', label: 'Asal' },
                  { key: 'dest_name', label: 'Tujuan' },
                  {
                    key: 'trade_scope',
                    label: 'Lingkup',
                    render: (r) => (
                      <StatusLabel
                        status={r.trade_scope}
                        tone={r.trade_scope === 'INTERREGIONAL_DOMESTIC' ? 'info' : 'success'}
                      />
                    ),
                  },
                  { key: 'commodity_group', label: 'Komoditas' },
                  { key: 'flow_value_billion_idr', label: 'Nilai (M IDR)', align: 'right', render: (r) => <span className="font-mono font-semibold">Rp {r.flow_value_billion_idr.toLocaleString('id-ID')}</span> },
                ]}
                rows={filteredTradeFlows}
              />
            </Panel>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 20. REGIONAL INEQUALITY & CHOROPLETH / BUBBLE MAP                     */}
      {/* ===================================================================== */}
      {activeTab === 'regional-inequality' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Pilih Metrik Peta & Komparasi:</span>
            {([
              { key: 'purchasing_power_index', label: 'Purchasing Power Index' },
              { key: 'pdrb_per_capita_million_idr', label: 'PDRB per Kapita (Jt IDR)' },
              { key: 'poverty_rate_p0_pct', label: 'Kemiskinan P0 (%)' },
            ] as const).map((m) => (
              <button
                key={m.key}
                onClick={() => setMapMetric(m.key)}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  mapMetric === m.key
                    ? 'bg-sky-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <Panel
            title="Peta Distribusi Spasial Indonesia & Poros Kalimantan Selatan (Banjarbakula)"
            subtitle="Periode: 2025 · Sumber: BPS & BKPM · Klik wilayah pada peta untuk menelusuri detail"
          >
            <GeoBubbleMap
              regions={workspace.regionalComparisons}
              activeGeoId={geoId}
              metricKey={mapMetric}
              metricLabel={mapMetric === 'poverty_rate_p0_pct' ? 'P0%' : mapMetric === 'pdrb_per_capita_million_idr' ? 'PDRB/kap' : 'PPI'}
              onSelectGeo={setGeoId}
            />
          </Panel>

          <Panel title="Benchmark Disparity Table: Indonesia, Provinsi, Kota/Kabupaten & Negara Pembanding" subtitle="Sumber: BPS 2025">
            <DataTable
              columns={[
                { key: 'name', label: 'Wilayah', render: (r) => <button onClick={() => setGeoId(r.geo_id)} className="text-sky-600 dark:text-sky-400 hover:underline font-medium text-left">{r.name}</button> },
                { key: 'pdrb_per_capita_million_idr', label: 'PDRB/Kapita', align: 'right', render: (r) => <span className="font-mono">Rp {r.pdrb_per_capita_million_idr} Jt</span> },
                { key: 'purchasing_power_index', label: 'PPI', align: 'right', render: (r) => <span className="font-mono font-semibold">{r.purchasing_power_index}</span> },
                { key: 'total_monthly_per_capita_idr', label: 'Belanja/Kap/Bln', align: 'right', render: (r) => <span className="font-mono">{formatIdr(r.total_monthly_per_capita_idr || 0)}</span> },
                { key: 'poverty_rate_p0_pct', label: 'Kemiskinan', align: 'right', render: (r) => <span className="font-mono">{r.poverty_rate_p0_pct}%</span> },
                { key: 'gini_ratio', label: 'Gini', align: 'right', render: (r) => <span className="font-mono">{r.gini_ratio}</span> },
                { key: 'real_growth_yoy_pct', label: 'Tumbuh YoY', align: 'right', render: (r) => <span className="font-mono">{r.real_growth_yoy_pct}%</span> },
              ]}
              rows={workspace.regionalComparisons || []}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 21. LOCATION INTELLIGENCE                                             */}
      {/* ===================================================================== */}
      {activeTab === 'location-intelligence' && (
        <div className="space-y-4">
          <Panel
            title="Multi-Criteria Site Selection & Kalkulator Jarak Geografis (Haversine)"
            subtitle="Kalibrasi bobot evaluasi lokasi bisnis (Pasar, Daya Beli, Infrastruktur, Tenaga Kerja, Pertumbuhan)"
          >
            <div className="grid grid-cols-2 lg:grid-cols-7 gap-3 text-xs items-end">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Bobot Pasar</label>
                <input type="number" step="0.05" value={locWeights.wMarket} onChange={(e) => setLocWeights({ ...locWeights, wMarket: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Bobot Daya Beli</label>
                <input type="number" step="0.05" value={locWeights.wPurchasingPower} onChange={(e) => setLocWeights({ ...locWeights, wPurchasingPower: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Bobot Infrastruktur</label>
                <input type="number" step="0.05" value={locWeights.wInfra} onChange={(e) => setLocWeights({ ...locWeights, wInfra: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Bobot Tenaga Kerja</label>
                <input type="number" step="0.05" value={locWeights.wLabor} onChange={(e) => setLocWeights({ ...locWeights, wLabor: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Bobot Pertumbuhan</label>
                <input type="number" step="0.05" value={locWeights.wGrowth} onChange={(e) => setLocWeights({ ...locWeights, wGrowth: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Ref Lat (Bandara BDJ)</label>
                <input type="text" value={locWeights.targetLat} onChange={(e) => setLocWeights({ ...locWeights, targetLat: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 font-mono" />
              </div>
              <button
                onClick={runLocationScoring}
                className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white font-medium whitespace-nowrap"
              >
                Hitung Peringkat Lokasi
              </button>
            </div>
          </Panel>

          {locResult && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Panel title="Skor Komposit Kelayakan Lokasi (0–100)" subtitle="Bobot dinormalisasi otomatis = 1.00">
                <EnterpriseBarChart
                  data={locResult.rankings.map((r: any) => ({
                    label: r.name.replace('Provinsi ', '').replace('Kota ', '').slice(0, 18),
                    score: r.compositeScore,
                  }))}
                  series={[{ key: 'score', label: 'Location Composite Score', color: ENTERPRISE_PALETTE.secondary }]}
                  layout="vertical"
                  height={280}
                />
              </Panel>
              <Panel title="Detail Sub-Skor & Jarak Haversine ke Titik Referensi" subtitle="Klik wilayah untuk memilih sebagai fokus aktif">
                <DataTable
                  columns={[
                    { key: 'name', label: 'Wilayah', render: (r) => <button onClick={() => setGeoId(r.geoId)} className="text-sky-600 dark:text-sky-400 hover:underline font-medium text-left">{r.name}</button> },
                    { key: 'compositeScore', label: 'Skor Total', align: 'right', render: (r) => <span className="font-mono font-bold">{r.compositeScore}</span> },
                    { key: 'pp', label: 'Daya Beli', align: 'right', render: (r) => <span className="font-mono">{r.breakdown.purchasingPowerScore}</span> },
                    { key: 'inf', label: 'Infra', align: 'right', render: (r) => <span className="font-mono">{r.breakdown.infrastructureScore}</span> },
                    { key: 'distanceToSyamsudinNoorKm', label: 'Jarak (km)', align: 'right', render: (r) => <span className="font-mono">{r.distanceToSyamsudinNoorKm} km</span> },
                  ]}
                  rows={locResult.rankings}
                />
              </Panel>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 22. REGIONAL FORECASTING                                              */}
      {/* ===================================================================== */}
      {activeTab === 'forecasting' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={fcIndicator}
                onChange={(e) => setFcIndicator(e.target.value as any)}
                className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5"
              >
                <option value="PDRB">PDRB Nominal (Miliar IDR)</option>
                <option value="PDRB_GROWTH">Pertumbuhan PDRB Riil (% YoY)</option>
                <option value="POPULATION">Total Penduduk (Jiwa)</option>
                <option value="INCOME">Pendapatan Rumah Tangga (IDR)</option>
                <option value="PURCHASING_POWER">Purchasing Power Index</option>
                <option value="CONSUMPTION">Pengeluaran per Kapita (IDR)</option>
              </select>
              <select
                value={fcHorizon}
                onChange={(e) => setFcHorizon(Number(e.target.value))}
                className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5"
              >
                <option value={3}>Horizon: 3 Tahun</option>
                <option value={4}>Horizon: 4 Tahun</option>
                <option value={5}>Horizon: 5 Tahun</option>
              </select>
              <button onClick={() => runForecast(false)} className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white font-medium">
                Jalankan Forecast
              </button>
              <button onClick={() => runForecast(true)} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-medium">
                Simpan Hasil ke Registry
              </button>
            </div>
            {fcResult && (
              <div className="font-mono text-slate-500">
                RMSE: {fcResult.accuracy.rmse} · MAPE: {fcResult.accuracy.mapePct}% · {fcResult.modelVersion}
              </div>
            )}
          </div>

          {fcResult && (
            <Panel
              title={`Proyeksi ${fcResult.label} — ${activeGeo.name} (Holt Exponential Smoothing)`}
              subtitle={`Periode: 2020–${2025 + fcHorizon} · Satuan: ${fcResult.unit} · Interval Kepercayaan 95% · Epistemic: ACTUAL vs FORECAST`}
            >
              <TrendLineChart
                data={fcResult.points.map((p: any) => ({
                  label: p.year,
                  actual: p.actual,
                  forecast: p.forecast,
                  ci95Low: p.ci95Low,
                  ci95High: p.ci95High,
                }))}
                variant="line"
                series={[
                  { key: 'actual', label: 'Aktual (BPS)', color: ENTERPRISE_PALETTE.primary },
                  { key: 'forecast', label: 'Proyeksi Holt', color: ENTERPRISE_PALETTE.secondary, dashed: true },
                  { key: 'ci95High', label: 'Batas Atas CI 95%', color: ENTERPRISE_PALETTE.warning, dashed: true },
                  { key: 'ci95Low', label: 'Batas Bawah CI 95%', color: ENTERPRISE_PALETTE.negative, dashed: true },
                ]}
                height={280}
              />
            </Panel>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 23. SCENARIO COMPARISON, FORMULA REGISTRY & GOVERNANCE                */}
      {/* ===================================================================== */}
      {activeTab === 'scenarios' && (
        <div className="space-y-4">
          <Panel
            title={`Simulator Shock Ekonomi Regional — ${activeGeo.name}`}
            subtitle="Uji perubahan harga komoditas, inflasi daerah & percepatan CAPEX infrastruktur"
          >
            <form onSubmit={handleRunScenario} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs items-end">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-500 mb-1">Nama Skenario</label>
                <input type="text" value={scenForm.name} onChange={(e) => setScenForm({ ...scenForm, name: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Shock Komoditas (%)</label>
                <input type="number" step="1" value={scenForm.commodityShockPct} onChange={(e) => setScenForm({ ...scenForm, commodityShockPct: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Shock Inflasi (%)</label>
                <input type="number" step="0.1" value={scenForm.inflationShockPct} onChange={(e) => setScenForm({ ...scenForm, inflationShockPct: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 font-mono" />
              </div>
              <button type="submit" className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white font-medium whitespace-nowrap">
                Simulasikan & Simpan
              </button>
            </form>
          </Panel>

          <Panel title="Perbandingan Skenario Regional Tersimpan" subtitle="Menampilkan proyeksi pertumbuhan PDRB, perubahan daya beli & permintaan pasar">
            <DataTable
              columns={[
                { key: 'scenario_code', label: 'Kode', render: (r) => <span className="font-mono font-semibold">{r.scenario_code}</span> },
                { key: 'name', label: 'Nama Skenario' },
                { key: 'commodity_shock_pct', label: 'Komoditas', align: 'right', render: (r) => <span className="font-mono">{r.commodity_shock_pct}%</span> },
                { key: 'inflation_shock_pct', label: 'Inflasi', align: 'right', render: (r) => <span className="font-mono">{r.inflation_shock_pct}%</span> },
                { key: 'projected_pdrb_growth_pct', label: 'Proyeksi PDRB', align: 'right', render: (r) => <span className="font-mono font-bold">{r.projected_pdrb_growth_pct}%</span> },
                { key: 'projected_purchasing_power_delta_pct', label: 'Δ Daya Beli', align: 'right', render: (r) => <span className="font-mono">{r.projected_purchasing_power_delta_pct}%</span> },
                { key: 'projected_demand_delta_pct', label: 'Δ Permintaan', align: 'right', render: (r) => <span className="font-mono">{r.projected_demand_delta_pct}%</span> },
              ]}
              rows={workspace.scenarios || []}
            />
          </Panel>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel title="Registri Formula Matematis Terverifikasi" subtitle="Semua metrik demografi, consumer & spatial econometrics bersifat traceable">
              <DataTable
                columns={[
                  { key: 'formula_code', label: 'Kode', render: (r) => <span className="font-mono font-semibold">{r.formula_code}</span> },
                  { key: 'name', label: 'Formula' },
                  { key: 'equation_text', label: 'Persamaan', render: (r) => <span className="font-mono text-[11px]">{r.equation_text}</span> },
                ]}
                rows={workspace.formulas || []}
              />
            </Panel>

            <Panel title="Audit Trail Akses & Statistical Disclosure Logs" subtitle="Mencatat pemeriksaan privasi/agregasi dan konsultasi AI regional">
              <DataTable
                columns={[
                  { key: 'actor_role', label: 'Peran' },
                  { key: 'action_type', label: 'Aksi', render: (r) => <span className="font-mono">{r.action_type}</span> },
                  { key: 'detail', label: 'Ringkasan' },
                  { key: 'disclosure_check_passed', label: 'SDC', render: (r) => <StatusLabel status={r.disclosure_check_passed ? 'PASSED' : 'BLOCKED'} /> },
                ]}
                rows={workspace.accessLogs || []}
              />
            </Panel>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 24. AI REGIONAL COPILOT (12 SPECIALIST AGENTS)                        */}
      {/* ===================================================================== */}
      {activeTab === 'copilot' && (
        <div className="space-y-4">
          <Panel
            title="12-Agent Regional & Consumer Economics Copilot"
            subtitle="Setiap jawaban AI wajib berbasis payload terverifikasi EIOS DB dan mencantumkan keterbatasan granularitas"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 mb-4">
              {(workspace.copilotAgents || []).map((ag: any) => (
                <div key={ag.code} className="rounded border border-slate-200 dark:border-slate-800 p-2 bg-slate-50/70 dark:bg-slate-900/50">
                  <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">{ag.name}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">{ag.responsibility}</div>
                </div>
              ))}
            </div>

            <form onSubmit={handleAskCopilot} className="space-y-2.5">
              <textarea
                rows={3}
                value={copilotQ}
                onChange={(e) => setCopilotQ(e.target.value)}
                placeholder="Ajukan pertanyaan riset demografi, daya beli, lokasi cabang, atau ekonomi Kalimantan Selatan / Banjarbaru..."
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCopilotQ('Bagaimana ketergantungan Kalimantan Selatan pada tambang dan potensi pengembangan komersial Kota Banjarbaru dibanding Tanah Laut?')}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Kasus Kalsel & Banjarbaru
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopilotQ('Bandingkan daya beli riil, MPC, serta elastisitas konsumsi Kota Banjarbaru dengan DKI Jakarta dan Jawa Barat untuk ekspansi ritel FMCG.')}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Ekspansi Ritel & Daya Beli
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={copilotLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {copilotLoading ? 'Menganalisis 12 Agen...' : 'Jalankan Riset AI Regional'}
                </button>
              </div>
            </form>
          </Panel>

          {copilotResp?.analysis && (
            <Panel
              title={`Hasil Riset Multi-Agen — ${copilotResp.resolvedGeoName} (BPS ${copilotResp.bpsCode})`}
              subtitle={`Agen aktif: ${(copilotResp.analysis.activatedAgents || []).join(', ')}`}
            >
              <div className="space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">Sintesis Eksekutif</div>
                  <p className="mt-0.5">{copilotResp.analysis.executiveSynthesis}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Demografi & Tenaga Kerja</div>
                    <p className="mt-1">{copilotResp.analysis.demographicAndLaborView}</p>
                  </div>
                  <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Pendapatan, Daya Beli & Permintaan</div>
                    <p className="mt-1">{copilotResp.analysis.incomePurchasingPowerAndDemandView}</p>
                  </div>
                  <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Struktur Industri, Spasial & Infrastruktur</div>
                    <p className="mt-1">{copilotResp.analysis.regionalStructureSpatialAndInfraView}</p>
                  </div>
                  <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-amber-500/5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Audit Bukti & Kesenjangan Data</div>
                    <p className="mt-1">{copilotResp.analysis.evidenceAuditAndDataGaps}</p>
                  </div>
                </div>
                {Array.isArray(copilotResp.analysis.recommendedDecisions) && (
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Rekomendasi Keputusan Berbasis Bukti</div>
                    <ul className="list-disc pl-4 space-y-1">
                      {copilotResp.analysis.recommendedDecisions.map((d: string, i: number) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* KALIMANTAN SELATAN 10-QUESTION TEMPLATE DRAWER                        */}
      {/* ===================================================================== */}
      <DrillDownDrawer
        open={kalselOpen}
        title={kalselDiag?.title || 'Template Riset Kalimantan Selatan & Banjarbaru'}
        subtitle={kalselDiag?.sourceAttribution}
        onClose={() => setKalselOpen(false)}
      >
        {!kalselDiag ? (
          <LoadingBlock label="Menghitung diagnostik 10 pertanyaan Kalimantan Selatan..." />
        ) : (
          <div className="space-y-3">
            {kalselDiag.tenQuestions.map((item: any) => (
              <div key={item.qNo} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                  {item.qNo}. {item.question}
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{item.answer}</p>
              </div>
            ))}
          </div>
        )}
      </DrillDownDrawer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// SUB-VISUALIZATIONS: Population Pyramid, Geo Choropleth/Bubble SVG & OD Map
// ---------------------------------------------------------------------------

function PopulationPyramidChart({ rows }: { rows: any[] }) {
  if (!rows || rows.length === 0) {
    return <div className="text-xs text-slate-500 py-8 text-center">Data kohort umur tidak tersedia.</div>;
  }
  const ordered = [...rows].reverse();
  const maxPct = Math.max(18, ...ordered.flatMap((r) => [Number(r.male_share_pct), Number(r.female_share_pct)]));

  return (
    <div className="space-y-2.5 py-2">
      <div className="flex justify-between text-[11px] font-medium text-slate-500 px-1">
        <span className="text-sky-600 dark:text-sky-400">← Laki-laki (%)</span>
        <span>Kelompok Umur</span>
        <span className="text-emerald-600 dark:text-emerald-400">Perempuan (%) →</span>
      </div>
      {ordered.map((r) => {
        const wMale = Math.max(4, Math.round((Number(r.male_share_pct) / maxPct) * 100));
        const wFem = Math.max(4, Math.round((Number(r.female_share_pct) / maxPct) * 100));
        return (
          <div key={r.age_band} className="grid grid-cols-11 items-center gap-2 text-xs">
            <div className="col-span-4 flex items-center justify-end gap-1.5">
              <span className="font-mono text-[10px] text-slate-500">{r.male_share_pct}%</span>
              <div className="flex-1 flex justify-end bg-slate-100 dark:bg-slate-800/60 rounded-l h-4 overflow-hidden">
                <div className="bg-sky-600 dark:bg-sky-500 h-full rounded-l" style={{ width: `${wMale}%` }} />
              </div>
            </div>
            <div className="col-span-3 text-center font-mono font-semibold text-slate-700 dark:text-slate-200">
              {r.age_band}
            </div>
            <div className="col-span-4 flex items-center gap-1.5">
              <div className="flex-1 bg-slate-100 dark:bg-slate-800/60 rounded-r h-4 overflow-hidden">
                <div className="bg-emerald-600 dark:bg-emerald-500 h-full rounded-r" style={{ width: `${wFem}%` }} />
              </div>
              <span className="font-mono text-[10px] text-slate-500">{r.female_share_pct}%</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function GeoBubbleMap({
  regions,
  activeGeoId,
  metricKey,
  metricLabel,
  onSelectGeo,
}: {
  regions: any[];
  activeGeoId: string;
  metricKey: 'purchasing_power_index' | 'pdrb_per_capita_million_idr' | 'poverty_rate_p0_pct';
  metricLabel: string;
  onSelectGeo: (id: string) => void;
}) {
  const mappable = (regions || []).filter((r) => r.map_x !== null && r.map_y !== null && r.admin_level !== 'COUNTRY' && r.admin_level !== 'ISLAND_CORRIDOR');
  const vals = mappable.map((r) => Number(r[metricKey] || 0));
  const maxVal = Math.max(1, ...vals);

  return (
    <div className="w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-2">
      <svg viewBox="0 0 100 88" className="w-full h-56 select-none">
        {/* Stylized Archipelago Silhouette Reference Polygons (Sumatra, Java, Kalimantan, Sulawesi, Peers) */}
        <polygon points="8,18 23,36 27,54 20,57 6,28" className="fill-slate-200/70 dark:fill-slate-800/70 stroke-slate-300 dark:stroke-slate-700" strokeWidth="0.4" />
        <polygon points="24,66 49,69 52,75 26,73" className="fill-slate-200/80 dark:fill-slate-800/80 stroke-slate-300 dark:stroke-slate-700" strokeWidth="0.4" />
        <polygon points="44,24 62,21 67,38 59,58 45,56 42,39" className="fill-sky-500/10 dark:fill-sky-500/15 stroke-sky-500/40" strokeWidth="0.5" />
        <polygon points="69,28 79,26 81,52 72,53" className="fill-slate-200/70 dark:fill-slate-800/70 stroke-slate-300 dark:stroke-slate-700" strokeWidth="0.4" />
        <text x="53" y="18" className="fill-slate-400 dark:fill-slate-500 text-[3px] font-mono">KALIMANTAN</text>
        <text x="34" y="80" className="fill-slate-400 dark:fill-slate-500 text-[3px] font-mono">JAWA</text>

        {mappable.map((r) => {
          const val = Number(r[metricKey] || 0);
          const norm = val / maxVal;
          const isSelected = r.geo_id === activeGeoId;
          const radius = 2.4 + norm * 2.8;
          const color =
            metricKey === 'poverty_rate_p0_pct'
              ? norm > 0.65 ? '#e11d48' : '#059669'
              : norm > 0.65 ? '#0284c7' : norm > 0.4 ? '#059669' : '#d97706';

          return (
            <g key={r.geo_id} onClick={() => onSelectGeo(r.geo_id)} className="cursor-pointer">
              <circle
                cx={r.map_x}
                cy={r.map_y}
                r={isSelected ? radius + 1.2 : radius}
                fill={color}
                fillOpacity={isSelected ? 0.95 : 0.72}
                stroke={isSelected ? '#ffffff' : '#0f172a'}
                strokeWidth={isSelected ? 0.9 : 0.3}
              />
              <text
                x={r.map_x + radius + 1.2}
                y={r.map_y + 1}
                className="fill-slate-700 dark:fill-slate-200 text-[2.6px] font-medium"
              >
                {r.name.replace('Provinsi ', '').replace('Kota ', '').replace('Kabupaten ', 'Kab. ').split('(')[0].trim()} ({val})
              </text>
            </g>
          );
        })}
      </svg>
      <div className="flex justify-between text-[10px] text-slate-500 font-mono px-1 pt-1">
        <span>Ukuran & warna node mencerminkan {metricLabel} (2025)</span>
        <span>Klik simpul wilayah untuk switch fokus analisis</span>
      </div>
    </div>
  );
}

function TradeFlowSvgMap({ flows }: { flows: any[] }) {
  return (
    <div className="w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-2">
      <svg viewBox="0 0 100 88" className="w-full h-56 select-none">
        <polygon points="24,66 49,69 52,75 26,73" className="fill-slate-200/80 dark:fill-slate-800/80" />
        <polygon points="44,24 62,21 67,38 59,58 45,56 42,39" className="fill-sky-500/10 dark:fill-sky-500/15" />

        {(flows || []).map((f) => {
          const x1 = Number(f.orig_x || 50);
          const y1 = Number(f.orig_y || 50);
          const x2 = Number(f.dest_x || 28);
          const y2 = Number(f.dest_y || 22);
          const cx = (x1 + x2) / 2;
          const cy = Math.min(y1, y2) - 8;
          const isDom = f.trade_scope === 'INTERREGIONAL_DOMESTIC';
          const strokeW = Math.min(2.6, Math.max(0.6, Math.log10(Math.max(10, Number(f.flow_value_billion_idr))) * 0.4));

          return (
            <g key={f.id}>
              <path
                d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`}
                fill="none"
                stroke={isDom ? '#0284c7' : '#059669'}
                strokeWidth={strokeW}
                strokeOpacity={0.75}
                strokeDasharray={isDom ? undefined : '2 1.2'}
              />
              <circle cx={x1} cy={y1} r="1.8" fill={isDom ? '#0284c7' : '#059669'} />
              <circle cx={x2} cy={y2} r="1.8" fill="#f59e0b" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
