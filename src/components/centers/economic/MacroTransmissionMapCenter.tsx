import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Filter,
  GitBranch,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { PersonaRole, formatIdr } from '../../../types/eios';
import {
  ActionMessage,
  DataTable,
  KpiCard,
  LoadingBlock,
  PageHeader,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';
import {
  ENTERPRISE_PALETTE,
  EnterpriseBarChart,
  FinancialWaterfall,
  TrendLineChart,
} from '../../charts';

type TabId = 'network' | 'quantifier' | 'registries' | 'reports';

interface Props {
  entityId: string;
  role: PersonaRole;
}

const VARIABLE_GROUPS = ['ALL', 'Macroeconomic', 'Monetary', 'Currency', 'Commodity', 'Trade'] as const;
const EDGE_TYPES = ['ALL', 'INFLUENCES', 'CAUSES', 'CORRELATES_WITH', 'TRANSMITS_THROUGH', 'AFFECTS', 'EXPOSED_TO', 'MITIGATED_BY', 'AMPLIFIED_BY'] as const;
const EXPOSURE_SCOPES = ['COMPANY', 'SUBSIDIARY', 'BUSINESS_UNIT', 'BRANCH', 'PRODUCT', 'SUPPLIER', 'CUSTOMER', 'CURRENCY', 'DEBT', 'COMMODITY', 'COST_CENTER'] as const;
const NODE_TYPES = ['EconomicVariable', 'TransmissionChannel', 'Industry', 'Company', 'CostDriver', 'RevenueDriver', 'FinancialAccount', 'Supplier', 'CustomerSegment', 'Risk', 'Opportunity'] as const;

export function MacroTransmissionMapCenter({ entityId, role }: Props) {
  const [activeTab, setActiveTab] = useState<TabId>('network');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [overview, setOverview] = useState<any>(null);

  // Graph filters & interaction
  const [graphIndustry, setGraphIndustry] = useState<string>('ALL');
  const [graphVarGroup, setGraphVarGroup] = useState<string>('ALL');
  const [graphEdgeType, setGraphEdgeType] = useState<string>('ALL');
  const [graphMaxDepth, setGraphMaxDepth] = useState<number>(5);
  const [graphSourceFilter, setGraphSourceFilter] = useState<string>('ALL');
  const [heatmapMode, setHeatmapMode] = useState<boolean>(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedPathIndex, setSelectedPathIndex] = useState<number>(0);
  const [filteredGraph, setFilteredGraph] = useState<any>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Simulation / Quantifier state
  const [simIndustry, setSimIndustry] = useState<string>('MANUFACTURING');
  const [horizonMonths, setHorizonMonths] = useState<number>(12);
  const [inflationDeltaPct, setInflationDeltaPct] = useState<number>(1.8);
  const [interestRateDeltaBps, setInterestRateDeltaBps] = useState<number>(100);
  const [usdIdrDeltaPct, setUsdIdrDeltaPct] = useState<number>(6.0);
  const [commodityPriceDeltaPct, setCommodityPriceDeltaPct] = useState<number>(12.0);
  const [gdpDemandDeltaPct, setGdpDemandDeltaPct] = useState<number>(-0.8);
  const [wageDeltaPct, setWageDeltaPct] = useState<number>(5.5);
  const [freightRateDeltaPct, setFreightRateDeltaPct] = useState<number>(14.0);
  const [creditGrowthDeltaPct, setCreditGrowthDeltaPct] = useState<number>(-2.0);
  const [customPassThrough, setCustomPassThrough] = useState<string>('');
  const [hedgeCoverage, setHedgeCoverage] = useState<string>('');
  const [simResult, setSimResult] = useState<any>(null);

  // Registry filters
  const [varGroupFilter, setVarGroupFilter] = useState<string>('ALL');
  const [varSearch, setVarSearch] = useState<string>('');

  // Editable Coefficient state
  const [coeffEdit, setCoeffEdit] = useState<any>(null);

  // Company Exposure form
  const [newExpScope, setNewExpScope] = useState<string>('SUPPLIER');
  const [newExpName, setNewExpName] = useState<string>('');
  const [newExpIndustry, setNewExpIndustry] = useState<string>('MANUFACTURING');
  const [newExpAmount, setNewExpAmount] = useState<string>('12000000000');
  const [newExpFxShare, setNewExpFxShare] = useState<string>('45');
  const [newExpDebtShare, setNewExpDebtShare] = useState<string>('0');
  const [newExpHedge, setNewExpHedge] = useState<string>('20');

  // Custom Relationship form
  const [relSourceLabel, setRelSourceLabel] = useState<string>('');
  const [relSourceType, setRelSourceType] = useState<string>('EconomicVariable');
  const [relTargetLabel, setRelTargetLabel] = useState<string>('');
  const [relTargetType, setRelTargetType] = useState<string>('CostDriver');
  const [relEdgeType, setRelEdgeType] = useState<string>('INFLUENCES');
  const [relCoeff, setRelCoeff] = useState<string>('0.55');
  const [relLag, setRelLag] = useState<string>('2');
  const [relMechanism, setRelMechanism] = useState<string>('');
  const [relEvidence, setRelEvidence] = useState<string>('');
  const [relCausalSupported, setRelCausalSupported] = useState<boolean>(false);

  // Multi-period run comparison
  const [compareRunA, setCompareRunA] = useState<string>('');
  const [compareRunB, setCompareRunB] = useState<string>('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<any>(`/transmission/overview?entityId=${encodeURIComponent(entityId)}&industryCode=${encodeURIComponent(simIndustry)}`, { role });
      setOverview(data);
      setFilteredGraph(data.graph);
      if (data.activeSimulation && !simResult) {
        setSimResult(data.activeSimulation);
      }
      if (data.recentCalculations?.length >= 2 && !compareRunA) {
        setCompareRunA(data.recentCalculations[0].id);
        setCompareRunB(data.recentCalculations[1].id);
      } else if (data.recentCalculations?.length === 1 && !compareRunA) {
        setCompareRunA(data.recentCalculations[0].id);
      }
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [entityId, role, simIndustry]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Sync coefficient editor whenever industry changes
  useEffect(() => {
    if (!overview?.coefficients) return;
    const match = overview.coefficients.find((c: any) => c.industry_code === simIndustry && c.entity_id === entityId)
      || overview.coefficients.find((c: any) => c.industry_code === simIndustry && c.entity_id === 'ALL');
    if (match) setCoeffEdit({ ...match });
  }, [overview, simIndustry, entityId]);

  const applyGraphFilters = async (overrideSource?: string) => {
    const src = overrideSource ?? graphSourceFilter;
    try {
      const qs = new URLSearchParams({
        industryCode: graphIndustry,
        variableGroup: graphVarGroup,
        edgeType: graphEdgeType,
        maxDepth: String(graphMaxDepth),
        sourceFilter: src,
      });
      const g = await apiRequest<any>(`/transmission/graph?${qs.toString()}`, { role });
      setFilteredGraph(g);
      setSelectedPathIndex(0);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  };

  const handleRunCalculation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/transmission/calculate', {
        method: 'POST',
        role,
        body: {
          title: `Simulasi ${simIndustry} (${horizonMonths}M)`,
          industryCode: simIndustry,
          entityId,
          horizonMonths,
          inflationDeltaPct,
          interestRateDeltaBps,
          usdIdrDeltaPct,
          commodityPriceDeltaPct,
          gdpDemandDeltaPct,
          wageDeltaPct,
          freightRateDeltaPct,
          creditGrowthDeltaPct,
          customPassThroughOverride: customPassThrough !== '' ? Number(customPassThrough) : undefined,
          hedgeCoverageOverridePct: hedgeCoverage !== '' ? Number(hedgeCoverage) : undefined,
          persist: true,
        },
      });
      setSimResult(res);
      setFeedback({ tone: 'success', message: `Kalkulasi ${res.runCode} tersimpan (${res.industryProfile?.industry_name}).` });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCoefficients = async () => {
    if (!coeffEdit) return;
    setBusy(true);
    setFeedback(null);
    try {
      await apiRequest('/transmission/coefficients', {
        method: 'POST',
        role,
        body: {
          industryCode: simIndustry,
          entityId: 'ALL',
          fxImportShare: coeffEdit.fx_import_share,
          fxPassThrough: coeffEdit.fx_pass_through,
          inflationCostPassThrough: coeffEdit.inflation_cost_pass_through,
          wagePassThrough: coeffEdit.wage_pass_through,
          commodityPassThrough: coeffEdit.commodity_pass_through,
          rateDebtPassThrough: coeffEdit.rate_debt_pass_through,
          floatingDebtShare: coeffEdit.floating_debt_share,
          demandElasticity: coeffEdit.demand_elasticity,
          calibrationNote: coeffEdit.calibration_note,
        },
      });
      setFeedback({ tone: 'success', message: `Koefisien industri ${simIndustry} berhasil diperbarui.` });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateExposure = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await apiRequest('/transmission/company-exposures', {
        method: 'POST',
        role,
        body: {
          entityId,
          industryCode: newExpIndustry,
          exposureScope: newExpScope,
          exposureName: newExpName,
          baseExposureIdr: Number(newExpAmount),
          fxSharePct: Number(newExpFxShare),
          floatingDebtSharePct: Number(newExpDebtShare),
          hedgeRatioPct: Number(newExpHedge),
        },
      });
      setNewExpName('');
      setFeedback({ tone: 'success', message: 'Pemetaan eksposur perusahaan baru tersimpan.' });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRelationship = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await apiRequest('/transmission/relationships', {
        method: 'POST',
        role,
        body: {
          sourceLabel: relSourceLabel,
          sourceNodeType: relSourceType,
          targetLabel: relTargetLabel,
          targetNodeType: relTargetType,
          edgeType: relEdgeType,
          coefficient: Number(relCoeff),
          lagPeriodMonths: Number(relLag),
          mechanism: relMechanism,
          evidence: relEvidence,
          causalSupported: relCausalSupported,
          industryScope: graphIndustry,
        },
      });
      setRelSourceLabel('');
      setRelTargetLabel('');
      setRelMechanism('');
      setRelEvidence('');
      setFeedback({ tone: 'success', message: 'Hubungan transmisi baru ditambahkan ke graf.' });
      await loadOverview();
      await applyGraphFilters();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateReport = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const rep = await apiRequest<any>('/transmission/reports', {
        method: 'POST',
        role,
        body: {
          calculationId: simResult?.runId,
          compareCalculationId: compareRunB || undefined,
          industryCode: simIndustry,
          entityId,
        },
      });
      setFeedback({ tone: 'success', message: `Laporan ${rep.report_code} menjawab seluruh 10 pertanyaan diagnostik telah dibuat.` });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleExportGraph = (format: 'svg' | 'json') => {
    if (!filteredGraph) return;
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(filteredGraph, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `macro-transmission-graph-${graphIndustry.toLowerCase()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    if (svgRef.current) {
      const xml = new XMLSerializer().serializeToString(svgRef.current);
      const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `macro-transmission-network-${graphIndustry.toLowerCase()}.svg`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  // Compute radial coordinates inspired by "Heterogeneous Propagation Network" reference
  const layoutGraph = useMemo(() => {
    const nodes: any[] = filteredGraph?.nodes || [];
    const edges: any[] = filteredGraph?.edges || [];
    const W = 960;
    const H = 480;
    const cx = W / 2;
    const cy = H / 2;

    const outer = nodes.filter((n) => n.ringTier === 'OUTER_VARIABLE');
    const middle = nodes.filter((n) => n.ringTier === 'MIDDLE_TRANSMISSION');
    const inner = nodes.filter((n) => n.ringTier === 'INNER_ENTERPRISE');

    const pos = new Map<string, { x: number; y: number; r: number; color: string; stroke: string; node: any }>();

    const placeRing = (
      arr: any[],
      rx: number,
      ry: number,
      baseR: number,
      maxExtraR: number,
      fill: string,
      stroke: string,
      angleOffset = -Math.PI / 2
    ) => {
      const n = Math.max(1, arr.length);
      arr.forEach((node, idx) => {
        const theta = angleOffset + (idx / n) * Math.PI * 2;
        const weightFactor = Math.min(1, Number(node.cascadeWeight || 0) / 8);
        const radius = baseR + weightFactor * maxExtraR;
        pos.set(node.id, {
          x: cx + Math.cos(theta) * rx,
          y: cy + Math.sin(theta) * ry,
          r: radius,
          color: fill,
          stroke,
          node,
        });
      });
    };

    placeRing(outer, 415, 200, 7, 5, '#475569', '#94A3B8', -Math.PI / 2);
    placeRing(middle, 275, 140, 8, 6, '#DC2626', '#FCA5A5', -Math.PI / 3);
    placeRing(inner, 118, 68, 12, 11, '#22C55E', '#86EFAC', -Math.PI / 4);

    return { W, H, pos, nodes, edges };
  }, [filteredGraph]);

  const activePathNodes = useMemo(() => {
    const paths = filteredGraph?.paths || [];
    const p = paths[selectedPathIndex];
    return new Set<string>(p?.pathNodes || []);
  }, [filteredGraph, selectedPathIndex]);

  const activeSummary = simResult?.summaryMetrics || overview?.activeSimulation?.summaryMetrics || {};
  const activeResults: any[] = simResult?.results || overview?.activeSimulation?.results || [];

  const waterfallData = useMemo(() => {
    const rev = activeResults.find((r) => r.accountLine === 'REVENUE');
    const cogs = activeResults.find((r) => r.accountLine === 'COGS');
    const opex = activeResults.find((r) => r.accountLine === 'OPEX');
    const ebitda = activeResults.find((r) => r.accountLine === 'EBITDA');
    if (!ebitda) return [];
    return [
      { label: 'Base EBITDA', value: Math.round(ebitda.baselineIdr / 1e6), stepType: 'start' as const, description: 'EBITDA baseline sebelum guncangan' },
      { label: 'Revenue Δ', value: Math.round((rev?.totalImpactIdr || 0) / 1e6), stepType: 'delta' as const, description: 'Perubahan permintaan, ekspor FX & komoditas' },
      { label: 'COGS Δ', value: -Math.round((cogs?.totalImpactIdr || 0) / 1e6), stepType: 'delta' as const, description: 'Kenaikan COGS mengurangi EBITDA' },
      { label: 'OPEX Δ', value: -Math.round((opex?.totalImpactIdr || 0) / 1e6), stepType: 'delta' as const, description: 'Kenaikan upah & logistik distribusi' },
      { label: 'Proj EBITDA', value: Math.round(ebitda.projectedIdr / 1e6), stepType: 'total' as const, description: 'EBITDA proyeksi pasca transmisi' },
    ];
  }, [activeResults]);

  const directVsIndirectChart = useMemo(() => {
    return activeResults
      .filter((r) => ['REVENUE', 'COGS', 'OPEX', 'EBITDA', 'CASH_FLOW'].includes(r.accountLine))
      .map((r) => ({
        label: r.accountLine.replace('_', ' '),
        direct: Math.round(r.directImpactIdr / 1e6),
        indirect: Math.round(r.indirectImpactIdr / 1e6),
      }));
  }, [activeResults]);

  const filteredVariables = useMemo(() => {
    const vars: any[] = overview?.variables || [];
    return vars.filter((v) => {
      if (varGroupFilter !== 'ALL' && v.variable_group !== varGroupFilter) return false;
      if (varSearch.trim()) {
        const q = varSearch.toLowerCase();
        return v.name.toLowerCase().includes(q) || v.variable_code.toLowerCase().includes(q) || v.source.toLowerCase().includes(q);
      }
      return true;
    });
  }, [overview, varGroupFilter, varSearch]);

  const selectedNodeInfo = useMemo(() => {
    if (!selectedNodeId || !filteredGraph) return null;
    const node = filteredGraph.nodes.find((n: any) => n.id === selectedNodeId);
    if (!node) return null;
    const inbound = filteredGraph.edges.filter((e: any) => e.target_node_id === selectedNodeId);
    const outbound = filteredGraph.edges.filter((e: any) => e.source_node_id === selectedNodeId);
    return { node, inbound, outbound };
  }, [selectedNodeId, filteredGraph]);

  const multiRunDiff = useMemo(() => {
    const calcs: any[] = overview?.recentCalculations || [];
    const a = calcs.find((c) => c.id === compareRunA);
    const b = calcs.find((c) => c.id === compareRunB);
    if (!a || !b) return null;
    return {
      a,
      b,
      ebitdaDiff: (a.summaryMetrics?.ebitdaImpactIdr || 0) - (b.summaryMetrics?.ebitdaImpactIdr || 0),
      revDiff: (a.summaryMetrics?.revenueImpactIdr || 0) - (b.summaryMetrics?.revenueImpactIdr || 0),
      cfDiff: (a.summaryMetrics?.cashFlowImpactIdr || 0) - (b.summaryMetrics?.cashFlowImpactIdr || 0),
    };
  }, [overview, compareRunA, compareRunB]);

  if (loading && !overview) {
    return <LoadingBlock label="Memuat Macro Transmission Map & Engine Kuantitatif..." />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic Intelligence · Master Prompt 01"
        title="Macro Transmission Map"
        subtitle="Mesin transmisi indikator makro, moneter, kurs, komoditas & perdagangan terhadap struktur biaya, laporan keuangan, modal kerja, dan risiko lintas 14 industri."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => handleRunCalculation()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              Hitung Transmisi
            </button>
            <button
              onClick={loadOverview}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {feedback && (
        <ActionMessage tone={feedback.tone} message={feedback.message} onClose={() => setFeedback(null)} />
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'network', label: '1. Overview & Propagation Network', icon: GitBranch },
          { id: 'quantifier', label: '2. Quantifier, Time-Lag & Elasticity', icon: Sliders },
          { id: 'registries', label: '3. Registries & 14-Industry Exposures', icon: Layers },
          { id: 'reports', label: '4. Monitoring, Evidence & 10-Q Reports', icon: FileText },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as TabId)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                active
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* KPI Strip (Always visible summary) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiCard
          label="Dampak EBITDA"
          value={formatIdr(activeSummary.ebitdaImpactIdr || 0, true)}
          meta={`${activeSummary.ebitdaImpactPct ?? 0}% vs baseline (${activeSummary.industryName || simIndustry})`}
          tone={(activeSummary.ebitdaImpactIdr || 0) >= 0 ? 'positive' : 'danger'}
        />
        <KpiCard
          label="Dampak Revenue"
          value={formatIdr(activeSummary.revenueImpactIdr || 0, true)}
          meta={`Elastisitas permintaan & ekspor FX`}
          tone={(activeSummary.revenueImpactIdr || 0) >= 0 ? 'positive' : 'warning'}
        />
        <KpiCard
          label="Tekanan COGS"
          value={formatIdr(activeSummary.cogsImpactIdr || 0, true)}
          meta={`Pass-through material, FX & energi`}
          tone={(activeSummary.cogsImpactIdr || 0) <= 0 ? 'positive' : 'danger'}
        />
        <KpiCard
          label="Dampak OPEX"
          value={formatIdr(activeSummary.opexImpactIdr || 0, true)}
          meta={`Upah UMP & distribusi logistik`}
          tone={(activeSummary.opexImpactIdr || 0) <= 0 ? 'positive' : 'warning'}
        />
        <KpiCard
          label="Arus Kas Operasi"
          value={formatIdr(activeSummary.cashFlowImpactIdr || 0, true)}
          meta={`Modal Kerja: ${formatIdr(activeSummary.workingCapitalImpactIdr || 0, true)}`}
          tone={(activeSummary.cashFlowImpactIdr || 0) >= 0 ? 'positive' : 'danger'}
        />
        <KpiCard
          label="Skor Kerentanan"
          value={`${activeSummary.vulnerabilityScore ?? 75}/100`}
          meta={`Sumber: ${activeSummary.baselineSource === 'EIOS_ACTUAL_LEDGER' ? 'GL Aktual EIOS' : 'Model Proxy'} · Hedge ${activeSummary.hedgeCoveragePct ?? 15}%`}
          tone="neutral"
        />
      </div>

      {/* TAB 1: HETEROGENEOUS PROPAGATION NETWORK + WATERFALL + PATH ANALYSIS */}
      {activeTab === 'network' && (
        <div className="space-y-4">
          <Panel
            title="Heterogeneous Propagation Network"
            subtitle="Graf transmisi berarah G = (V, E) lintas variabel makro, kanal transmisi/driver industri, dan simpul dampak perusahaan (ukuran simpul sebanding bobot kaskade)."
            rightSlot={
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setHeatmapMode((v) => !v)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                    heatmapMode
                      ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Impact Heatmap: {heatmapMode ? 'ON' : 'OFF'}
                </button>
                <button
                  onClick={() => handleExportGraph('svg')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3 h-3" /> SVG
                </button>
                <button
                  onClick={() => handleExportGraph('json')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3 h-3" /> JSON
                </button>
              </div>
            }
          >
            {/* Graph Filter Toolbar */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 mb-3">
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Industri</label>
                <select
                  value={graphIndustry}
                  onChange={(e) => setGraphIndustry(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                >
                  <option value="ALL">ALL (Cross-Industry)</option>
                  {(overview?.industries || []).map((ind: any) => (
                    <option key={ind.industry_code} value={ind.industry_code}>{ind.industry_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Grup Indikator</label>
                <select
                  value={graphVarGroup}
                  onChange={(e) => setGraphVarGroup(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                >
                  {VARIABLE_GROUPS.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Tipe Edge</label>
                <select
                  value={graphEdgeType}
                  onChange={(e) => setGraphEdgeType(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                >
                  {EDGE_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Fokus Simpul Sumber</label>
                <select
                  value={graphSourceFilter}
                  onChange={(e) => setGraphSourceFilter(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                >
                  <option value="ALL">Semua Variabel</option>
                  {(overview?.variables || []).slice(0, 18).map((v: any) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Kedalaman (Hops: {graphMaxDepth})</label>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={graphMaxDepth}
                  onChange={(e) => setGraphMaxDepth(Number(e.target.value))}
                  className="w-full mt-1.5"
                />
              </div>
              <div className="flex items-end gap-1">
                <button
                  onClick={() => applyGraphFilters()}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
                >
                  <Filter className="w-3 h-3" /> Terapkan
                </button>
                <button
                  onClick={() => {
                    setGraphIndustry('ALL');
                    setGraphVarGroup('ALL');
                    setGraphEdgeType('ALL');
                    setGraphMaxDepth(5);
                    setGraphSourceFilter('ALL');
                    setSelectedNodeId(null);
                    setFilteredGraph(overview?.graph);
                  }}
                  title="Reset filter graf"
                  className="p-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Radial / Concentric Network Canvas matching visual reference */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-9 rounded-lg border border-slate-800 bg-[#0B1120] p-3 relative overflow-hidden">
                <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1.5">
                  <span className="font-semibold tracking-tight text-slate-100">Propagation Network</span>
                  <span className="text-[10px] text-slate-400">
                    Klik simpul untuk inspeksi · Garis oranye menandai jalur transmisi terpilih
                  </span>
                </div>

                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${layoutGraph.W} ${layoutGraph.H}`}
                  className="w-full h-[380px] sm:h-[420px] select-none"
                >
                  <defs>
                    <marker id="tmap-arrow" viewBox="0 0 10 10" refX="14" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
                      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#64748B" />
                    </marker>
                    <marker id="tmap-arrow-active" viewBox="0 0 10 10" refX="14" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#F59E0B" />
                    </marker>
                  </defs>

                  {/* Subtle concentric orbital guide rings */}
                  <ellipse cx={layoutGraph.W / 2} cy={layoutGraph.H / 2} rx={415} ry={200} fill="none" stroke="#1E293B" strokeWidth={1} strokeDasharray="3 5" />
                  <ellipse cx={layoutGraph.W / 2} cy={layoutGraph.H / 2} rx={275} ry={140} fill="none" stroke="#1E293B" strokeWidth={1} strokeDasharray="3 5" />
                  <ellipse cx={layoutGraph.W / 2} cy={layoutGraph.H / 2} rx={118} ry={68} fill="none" stroke="#1E293B" strokeWidth={1} strokeDasharray="3 5" />

                  {/* Directed Edges */}
                  {layoutGraph.edges.map((edge: any) => {
                    const s = layoutGraph.pos.get(edge.source_node_id);
                    const t = layoutGraph.pos.get(edge.target_node_id);
                    if (!s || !t) return null;
                    const isNodeFocus = selectedNodeId && (edge.source_node_id === selectedNodeId || edge.target_node_id === selectedNodeId);
                    const isPathEdge = activePathNodes.has(edge.source_node_id) && activePathNodes.has(edge.target_node_id);
                    const intensity = heatmapMode ? Math.min(0.9, 0.2 + Math.abs(Number(edge.coefficient || 0.4)) * 0.45) : 0.35;
                    const strokeColor = isNodeFocus || isPathEdge
                      ? '#F59E0B'
                      : edge.edge_type === 'CAUSES'
                      ? '#38BDF8'
                      : edge.edge_type === 'MITIGATED_BY'
                      ? '#10B981'
                      : '#94A3B8';

                    return (
                      <line
                        key={edge.id}
                        x1={s.x}
                        y1={s.y}
                        x2={t.x}
                        y2={t.y}
                        stroke={strokeColor}
                        strokeOpacity={isNodeFocus || isPathEdge ? 0.95 : intensity}
                        strokeWidth={isNodeFocus || isPathEdge ? 1.8 : 0.9}
                        strokeDasharray={edge.edge_type === 'CORRELATES_WITH' ? '3 3' : undefined}
                        markerEnd={isNodeFocus || isPathEdge ? 'url(#tmap-arrow-active)' : 'url(#tmap-arrow)'}
                      >
                        <title>{`${edge.source_label} --[${edge.edge_type} | coeff ${edge.coefficient} | lag ${edge.lag_period_months}m | ${edge.epistemic_classification}]--> ${edge.target_label}`}</title>
                      </line>
                    );
                  })}

                  {/* Nodes */}
                  {layoutGraph.nodes.map((node: any) => {
                    const p = layoutGraph.pos.get(node.id);
                    if (!p) return null;
                    const isSelected = selectedNodeId === node.id;
                    const inPath = activePathNodes.has(node.id);
                    const labelShort = node.label.length > 22 ? `${node.label.slice(0, 20)}..` : node.label;

                    return (
                      <g
                        key={node.id}
                        onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
                        className="cursor-pointer"
                      >
                        {(isSelected || inPath) && (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={p.r + 5}
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth={1.6}
                            strokeOpacity={0.9}
                          />
                        )}
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={p.r}
                          fill={p.color}
                          stroke={p.stroke}
                          strokeWidth={1.2}
                          fillOpacity={0.92}
                        />
                        <text
                          x={p.x}
                          y={p.y - p.r - 4}
                          textAnchor="middle"
                          fontSize={node.ringTier === 'INNER_ENTERPRISE' ? '9.5' : '8.5'}
                          fontWeight={node.ringTier === 'INNER_ENTERPRISE' ? '600' : '400'}
                          fill={isSelected || inPath ? '#FCD34D' : '#CBD5E1'}
                        >
                          {labelShort}
                        </text>
                        <title>{`${node.label} (${node.nodeType}) | Cascade Weight: ${node.cascadeWeight}`}</title>
                      </g>
                    );
                  })}
                </svg>

                {/* Color Legend matching visual reference */}
                <div className="flex flex-wrap items-center justify-center gap-6 pt-2 border-t border-slate-800/90 text-[11px] text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-500 border border-slate-300" />
                    Economic Variables (Outer)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-600 border border-red-300" />
                    Channels, Industries & Drivers (Middle)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-emerald-200" />
                    Enterprise Accounts & Risks (Core)
                  </span>
                </div>

                {/* 4-Column Metric Footer Card Strip matching reference screenshot */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-3">
                  <div className="rounded border border-slate-800 bg-slate-900/80 px-3 py-2.5 text-center">
                    <div className="text-base font-semibold font-mono tabular-nums text-slate-100">
                      {filteredGraph?.stats?.outerVariableNodes ?? 0}
                    </div>
                    <div className="text-[10px] tracking-wider uppercase text-slate-400 mt-0.5">VARIABLES</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-900/80 px-3 py-2.5 text-center">
                    <div className="text-base font-semibold font-mono tabular-nums text-slate-100">
                      {filteredGraph?.stats?.middleTransmissionNodes ?? 0}
                    </div>
                    <div className="text-[10px] tracking-wider uppercase text-slate-400 mt-0.5">TRANSMISSION NODES</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-900/80 px-3 py-2.5 text-center">
                    <div className="text-base font-semibold font-mono tabular-nums text-slate-100">
                      {filteredGraph?.stats?.innerEnterpriseNodes ?? 0}
                    </div>
                    <div className="text-[10px] tracking-wider uppercase text-slate-400 mt-0.5">ENTERPRISE HUBS</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-900/80 px-3 py-2.5 text-center">
                    <div className="text-base font-semibold font-mono tabular-nums text-slate-100">
                      {filteredGraph?.stats?.distinctEdgeTypes ?? 0}
                    </div>
                    <div className="text-[10px] tracking-wider uppercase text-slate-400 mt-0.5">EDGE TYPES</div>
                  </div>
                </div>
              </div>

              {/* Right Side Inspector: Selected Node or Top Multi-Hop Paths */}
              <div className="lg:col-span-3 space-y-3">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                    {selectedNodeInfo ? 'Inspeksi Simpul Graf' : 'Inspeksi & Path Analysis'}
                  </div>
                  {selectedNodeInfo ? (
                    <div className="space-y-2 text-[11px]">
                      <div className="font-medium text-sky-700 dark:text-sky-400">{selectedNodeInfo.node.label}</div>
                      <div className="flex items-center justify-between text-slate-500">
                        <span>Tipe: {selectedNodeInfo.node.nodeType}</span>
                        <span className="font-mono">Bobot: {selectedNodeInfo.node.cascadeWeight}</span>
                      </div>
                      <div className="flex gap-1.5 pt-1">
                        <button
                          onClick={() => {
                            setGraphSourceFilter(selectedNodeInfo.node.id);
                            applyGraphFilters(selectedNodeInfo.node.id);
                          }}
                          className="flex-1 px-2 py-1 rounded bg-sky-600 text-white text-[11px] font-medium"
                        >
                          Fokus Subgraf
                        </button>
                        <button
                          onClick={() => setSelectedNodeId(null)}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
                        >
                          Tutup
                        </button>
                      </div>
                      <div className="pt-1 border-t border-slate-200 dark:border-slate-800 max-h-48 overflow-y-auto space-y-1">
                        <div className="font-semibold text-slate-700 dark:text-slate-300">Inbound ({selectedNodeInfo.inbound.length}):</div>
                        {selectedNodeInfo.inbound.slice(0, 4).map((e: any) => (
                          <div key={e.id} className="text-[10px] text-slate-600 dark:text-slate-400">
                            {e.source_label} → <span className="font-mono">{e.edge_type}</span> ({e.coefficient}, lag {e.lag_period_months}m)
                          </div>
                        ))}
                        <div className="font-semibold text-slate-700 dark:text-slate-300 pt-1">Outbound ({selectedNodeInfo.outbound.length}):</div>
                        {selectedNodeInfo.outbound.slice(0, 4).map((e: any) => (
                          <div key={e.id} className="text-[10px] text-slate-600 dark:text-slate-400">
                            <span className="font-mono">{e.edge_type}</span> → {e.target_label} ({e.epistemic_classification})
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Klik simpul mana saja di peta jaringan untuk melihat bobot kaskade, mekanisme transmisi, jeda waktu, serta klasifikasi kausal vs korelasi.
                    </p>
                  )}
                </div>

                {/* Strongest Multi-Hop Transmission Paths */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Jalur Transmisi Terkuat (Multi-Hop)
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {(filteredGraph?.paths || []).slice(0, 6).map((p: any, idx: number) => (
                      <button
                        key={idx}
                        onClick={() => setSelectedPathIndex(idx)}
                        className={`w-full text-left p-2 rounded border text-[10px] transition-colors ${
                          selectedPathIndex === idx
                            ? 'border-amber-500/60 bg-amber-500/10 text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="font-medium truncate">{p.pathLabels.join(' → ')}</div>
                        <div className="flex items-center justify-between text-slate-500 mt-0.5 font-mono">
                          <span>{p.hopCount} hop · lag {p.cumulativeLagMonths}m</span>
                          <span>w={p.cumulativeWeight}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </Panel>

          {/* Financial Impact Waterfall + Direct vs Indirect Bar Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel title="Jembatan Dampak Finansial (EBITDA Waterfall)" subtitle="Nilai dalam Juta IDR dari baseline hingga proyeksi pasca transmisi">
              <FinancialWaterfall
                data={waterfallData}
                height={240}
                valueFormatter={(v) => `${Number(v).toLocaleString('id-ID')} Jt`}
              />
            </Panel>
            <Panel title="Dampak Langsung (Direct) vs Tidak Langsung (Indirect)" subtitle="Perbandingan efek ronde pertama dan rambatan lanjutan (Juta IDR)">
              <EnterpriseBarChart
                data={directVsIndirectChart}
                series={[
                  { key: 'direct', label: 'Direct Impact (Jt)', color: ENTERPRISE_PALETTE.primary },
                  { key: 'indirect', label: 'Indirect / 2nd-Round (Jt)', color: ENTERPRISE_PALETTE.warning },
                ]}
                height={240}
                showZeroLine
                valueFormatter={(v) => `${Number(v).toLocaleString('id-ID')} Jt`}
              />
            </Panel>
          </div>
        </div>
      )}

      {/* TAB 2: IMPACT QUANTIFIER, TIME-LAG & ELASTICITY LAB */}
      {activeTab === 'quantifier' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Simulation Controls */}
            <Panel
              title="Konfigurasi Shock Makro & Parameter Industri"
              subtitle="Pilih salah satu dari 14 industri (koefisien unik per sektor, bukan koefisien tunggal)."
              className="lg:col-span-5"
            >
              <form onSubmit={handleRunCalculation} className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">Industri Target (14 Sektor)</label>
                    <select
                      value={simIndustry}
                      onChange={(e) => setSimIndustry(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                    >
                      {(overview?.industries || []).map((ind: any) => (
                        <option key={ind.industry_code} value={ind.industry_code}>{ind.industry_name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">Horizon (Bulan)</label>
                    <input
                      type="number"
                      min={3}
                      max={24}
                      value={horizonMonths}
                      onChange={(e) => setHorizonMonths(Number(e.target.value))}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500">Inflasi Δ (%)</label>
                    <input type="number" step="0.1" value={inflationDeltaPct} onChange={(e) => setInflationDeltaPct(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Suku Bunga Δ (bps)</label>
                    <input type="number" step="25" value={interestRateDeltaBps} onChange={(e) => setInterestRateDeltaBps(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">USD/IDR Δ (%)</label>
                    <input type="number" step="0.5" value={usdIdrDeltaPct} onChange={(e) => setUsdIdrDeltaPct(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Komoditas Δ (%)</label>
                    <input type="number" step="1" value={commodityPriceDeltaPct} onChange={(e) => setCommodityPriceDeltaPct(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Permintaan PDB Δ (%)</label>
                    <input type="number" step="0.2" value={gdpDemandDeltaPct} onChange={(e) => setGdpDemandDeltaPct(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Upah Δ (%)</label>
                    <input type="number" step="0.5" value={wageDeltaPct} onChange={(e) => setWageDeltaPct(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Freight Δ (%)</label>
                    <input type="number" step="1" value={freightRateDeltaPct} onChange={(e) => setFreightRateDeltaPct(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Kredit Δ (%)</label>
                    <input type="number" step="0.5" value={creditGrowthDeltaPct} onChange={(e) => setCreditGrowthDeltaPct(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] text-slate-500">Override Pass-Through (opsional 0-1)</label>
                    <input type="number" step="0.05" min="0" max="1" placeholder="Default sektor" value={customPassThrough} onChange={(e) => setCustomPassThrough(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Override FX Hedge % (opsional)</label>
                    <input type="number" step="5" min="0" max="100" placeholder="Default perusahaan" value={hedgeCoverage} onChange={(e) => setHedgeCoverage(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-medium disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  Eksekusi & Simpan Simulasi Transmisi
                </button>
              </form>
            </Panel>

            {/* Time-Lag Analysis Chart */}
            <Panel
              title="Time-Lag Propagation Curve (T+0 hingga T+12M)"
              subtitle="Evolusi rambatan dampak EBITDA, Revenue, COGS, dan Cash Flow per periode waktu (Juta IDR)."
              className="lg:col-span-7"
            >
              <TrendLineChart
                data={(simResult?.timeLagCurve || []).map((t: any) => ({
                  label: t.period,
                  ebitda: Math.round(t.ebitdaDelta / 1e6),
                  revenue: Math.round(t.revenueDelta / 1e6),
                  cogs: Math.round(t.cogsDelta / 1e6),
                  cashFlow: Math.round(t.cashFlowDelta / 1e6),
                }))}
                series={[
                  { key: 'ebitda', label: 'EBITDA Δ (Jt)', color: ENTERPRISE_PALETTE.primary },
                  { key: 'revenue', label: 'Revenue Δ (Jt)', color: ENTERPRISE_PALETTE.positive },
                  { key: 'cogs', label: 'COGS Δ (Jt)', color: ENTERPRISE_PALETTE.negative },
                  { key: 'cashFlow', label: 'Cash Flow Δ (Jt)', color: ENTERPRISE_PALETTE.warning },
                ]}
                variant="line"
                showZeroLine
                height={265}
                valueFormatter={(v) => `${Number(v).toLocaleString('id-ID')} Jt`}
              />
            </Panel>
          </div>

          {/* Traceable Financial Account Breakdown */}
          <Panel
            title="Kuantifikasi Dampak Lintas Pos Laporan Keuangan (Traceable Formulas)"
            subtitle="Memisahkan Direct vs Indirect, Putaran Pertama vs Kedua, dan jejak rumus eksplisit setiap akun."
          >
            <DataTable
              columns={[
                { key: 'accountLabel', label: 'Pos Laporan Keuangan', render: (r) => <span className="font-medium text-slate-900 dark:text-slate-100">{r.accountLabel}</span> },
                { key: 'baselineIdr', label: 'Baseline', align: 'right', render: (r) => <span className="font-mono tabular-nums">{formatIdr(r.baselineIdr, true)}</span> },
                { key: 'firstRoundIdr', label: 'Round 1', align: 'right', render: (r) => <span className="font-mono tabular-nums">{formatIdr(r.firstRoundIdr, true)}</span> },
                { key: 'secondRoundIdr', label: 'Round 2', align: 'right', render: (r) => <span className="font-mono tabular-nums">{formatIdr(r.secondRoundIdr, true)}</span> },
                {
                  key: 'totalImpactIdr',
                  label: 'Total Δ',
                  align: 'right',
                  render: (r) => (
                    <span className={`font-mono font-semibold tabular-nums ${r.totalImpactIdr >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {r.totalImpactIdr >= 0 ? '+' : ''}{formatIdr(r.totalImpactIdr, true)} ({r.pctChange}%)
                    </span>
                  ),
                },
                { key: 'projectedIdr', label: 'Proyeksi', align: 'right', render: (r) => <span className="font-mono tabular-nums">{formatIdr(r.projectedIdr, true)}</span> },
                { key: 'formulaTrace', label: 'Jejak Formula', render: (r) => <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{r.formulaTrace}</span> },
              ]}
              rows={activeResults}
            />
          </Panel>

          {/* Cross-Industry Ranking + Editable Coefficient Calibration */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Panel
              title="Peringkat Dampak Lintas 14 Industri (Shock Identik)"
              subtitle="Perbandingan persentase perubahan EBITDA di seluruh 14 industri akibat parameter koefisien unik masing-masing."
              className="lg:col-span-7"
            >
              <EnterpriseBarChart
                data={(simResult?.crossIndustryRanking || []).map((r: any) => ({
                  label: r.industryName,
                  ebitdaPct: r.netEbitdaImpactPct,
                }))}
                series={[{ key: 'ebitdaPct', label: 'EBITDA Impact %', color: ENTERPRISE_PALETTE.primary }]}
                height={300}
                showZeroLine
                valueFormatter={(v) => `${v}%`}
              />
            </Panel>

            <Panel
              title={`Kalibrasi Koefisien & Elastisitas (${simIndustry})`}
              subtitle="Ubah parameter pass-through & elastisitas sektor lalu simpan ke database."
              className="lg:col-span-5"
              rightSlot={
                <button
                  onClick={handleSaveCoefficients}
                  disabled={busy || !coeffEdit}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  <Save className="w-3 h-3" /> Simpan
                </button>
              }
            >
              {coeffEdit && (
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[10px] text-slate-500">FX Import Share (0-1)</label>
                    <input type="number" step="0.02" value={coeffEdit.fx_import_share} onChange={(e) => setCoeffEdit({ ...coeffEdit, fx_import_share: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">FX Pass-Through (0-1)</label>
                    <input type="number" step="0.02" value={coeffEdit.fx_pass_through} onChange={(e) => setCoeffEdit({ ...coeffEdit, fx_pass_through: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Inflation Cost Pass-Through</label>
                    <input type="number" step="0.02" value={coeffEdit.inflation_cost_pass_through} onChange={(e) => setCoeffEdit({ ...coeffEdit, inflation_cost_pass_through: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Wage Pass-Through</label>
                    <input type="number" step="0.02" value={coeffEdit.wage_pass_through} onChange={(e) => setCoeffEdit({ ...coeffEdit, wage_pass_through: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Commodity Pass-Through</label>
                    <input type="number" step="0.02" value={coeffEdit.commodity_pass_through} onChange={(e) => setCoeffEdit({ ...coeffEdit, commodity_pass_through: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Interest Rate Pass-Through</label>
                    <input type="number" step="0.02" value={coeffEdit.rate_debt_pass_through} onChange={(e) => setCoeffEdit({ ...coeffEdit, rate_debt_pass_through: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Floating Debt Share (0-1)</label>
                    <input type="number" step="0.02" value={coeffEdit.floating_debt_share} onChange={(e) => setCoeffEdit({ ...coeffEdit, floating_debt_share: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Demand Elasticity</label>
                    <input type="number" step="0.05" value={coeffEdit.demand_elasticity} onChange={(e) => setCoeffEdit({ ...coeffEdit, demand_elasticity: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div className="col-span-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    {coeffEdit.calibration_note}
                  </div>
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      {/* TAB 3: REGISTRIES (VARIABLES, CHANNELS) & EXPOSURES (14 INDUSTRIES + COMPANY) */}
      {activeTab === 'registries' && (
        <div className="space-y-4">
          {/* Economic Variable Registry (5 Groups) */}
          <Panel
            title="Economic Variable Registry (5 Grup · Tersinkronisasi dengan Shared Economic Observations)"
            subtitle="Menghindari duplikasi data master/time-series; nilai live otomatis diambil dari economic_observations."
            rightSlot={
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={varGroupFilter}
                  onChange={(e) => setVarGroupFilter(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                >
                  {VARIABLE_GROUPS.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Cari variabel..."
                  value={varSearch}
                  onChange={(e) => setVarSearch(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs w-40"
                />
              </div>
            }
          >
            <DataTable
              columns={[
                { key: 'variable_code', label: 'ID / Kode', render: (r) => <span className="font-mono text-[11px]">{r.variable_code}</span> },
                { key: 'name', label: 'Indikator Ekonomi', render: (r) => <span className="font-medium text-slate-900 dark:text-slate-100">{r.name}</span> },
                { key: 'variable_group', label: 'Kelompok' },
                { key: 'latest_value', label: 'Nilai Terkini', align: 'right', render: (r) => <span className="font-mono font-semibold tabular-nums">{Number(r.latest_value).toLocaleString('id-ID')} {r.unit}</span> },
                { key: 'frequency', label: 'Frekuensi' },
                { key: 'country', label: 'Negara' },
                { key: 'publication_date', label: 'Tgl Rilis' },
                { key: 'source', label: 'Sumber' },
                { key: 'data_quality_status', label: 'Kualitas', render: (r) => <StatusLabel status={r.data_quality_status} tone={r.is_live_synced ? 'success' : 'info'} /> },
              ]}
              rows={filteredVariables}
            />
          </Panel>

          {/* 7 Transmission Channels Registry */}
          <Panel
            title="Transmission Channel Registry (7 Kanal Utama & Jalur Sekunder)"
            subtitle="Memisahkan hubungan struktural, pass-through, estimasi model, dan korelasi statistik secara eksplisit."
          >
            <DataTable
              columns={[
                { key: 'code', label: 'Kanal', render: (r) => <span className="font-mono text-[11px]">{r.code}</span> },
                { key: 'channel_group', label: 'Domain' },
                { key: 'pathway_label', label: 'Jalur Transmisi', render: (r) => <span className="font-medium text-slate-800 dark:text-slate-200">{r.pathway_label}</span> },
                { key: 'default_lag_months', label: 'Lag', align: 'right', render: (r) => <span className="font-mono">{r.default_lag_months} bln</span> },
                { key: 'epistemic_classification', label: 'Klasifikasi', render: (r) => <StatusLabel status={r.epistemic_classification} tone={r.epistemic_classification === 'CAUSAL' ? 'success' : r.epistemic_classification === 'STATISTICAL_CORRELATION' ? 'warning' : 'info'} /> },
              ]}
              rows={overview?.channels || []}
            />
          </Panel>

          {/* 14-Industry Exposure Mapping */}
          <Panel
            title="14-Industry Exposure Matrix"
            subtitle="Skor eksposur spesifik 14 industri terhadap revenue, material, tenaga kerja, kurs, bunga, komoditas, permintaan & regulasi."
          >
            <DataTable
              columns={[
                { key: 'industry_name', label: 'Industri (14)', render: (r) => <span className="font-semibold text-slate-900 dark:text-slate-100">{r.industry_name}</span> },
                { key: 'revenue_exposure_score', label: 'Rev', align: 'right' },
                { key: 'input_cost_exposure_score', label: 'Input', align: 'right' },
                { key: 'labor_cost_exposure_score', label: 'Labor', align: 'right' },
                { key: 'fx_exposure_score', label: 'FX', align: 'right' },
                { key: 'interest_rate_exposure_score', label: 'Rate', align: 'right' },
                { key: 'commodity_exposure_score', label: 'Comm', align: 'right' },
                { key: 'demand_exposure_score', label: 'Demand', align: 'right' },
                { key: 'regulatory_exposure_score', label: 'Reg', align: 'right' },
                {
                  key: 'overall_vulnerability_score',
                  label: 'Vulnerability',
                  align: 'right',
                  render: (r) => (
                    <StatusLabel
                      status={`${r.overall_vulnerability_score}/100`}
                      tone={r.overall_vulnerability_score >= 76 ? 'danger' : r.overall_vulnerability_score >= 68 ? 'warning' : 'success'}
                    />
                  ),
                },
                { key: 'primary_transmission_channel', label: 'Jalur Dominan', render: (r) => <span className="font-mono text-[11px]">{r.primary_transmission_channel}</span> },
              ]}
              rows={overview?.industries || []}
            />
          </Panel>

          {/* Company Exposure & Custom Relationship Builders */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title="Company / BU / Supplier / Debt Exposure Mapping"
              subtitle="Terhubung dengan legal_entities & cost_centers EIOS."
            >
              <form onSubmit={handleCreateExposure} className="grid grid-cols-2 gap-2 text-xs mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-[10px] text-slate-500">Scope Eksposur</label>
                  <select value={newExpScope} onChange={(e) => setNewExpScope(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                    {EXPOSURE_SCOPES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500">Industri</label>
                  <select value={newExpIndustry} onChange={(e) => setNewExpIndustry(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                    {(overview?.industries || []).map((i: any) => <option key={i.industry_code} value={i.industry_code}>{i.industry_name}</option>)}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] text-slate-500">Nama Eksposur / Unit / Pemasok / Fasilitas</label>
                  <input required value={newExpName} onChange={(e) => setNewExpName(e.target.value)} placeholder="mis. Kontrak Impor Baja Jepang JPY" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1" />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500">Nilai Eksposur (IDR)</label>
                  <input type="number" required value={newExpAmount} onChange={(e) => setNewExpAmount(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <div>
                    <label className="block text-[10px] text-slate-500">FX %</label>
                    <input type="number" value={newExpFxShare} onChange={(e) => setNewExpFxShare(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Float %</label>
                    <input type="number" value={newExpDebtShare} onChange={(e) => setNewExpDebtShare(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Hedge %</label>
                    <input type="number" value={newExpHedge} onChange={(e) => setNewExpHedge(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono" />
                  </div>
                </div>
                <button type="submit" disabled={busy} className="col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white font-medium">
                  <Plus className="w-3.5 h-3.5" /> Tambah Pemetaan Eksposur
                </button>
              </form>

              <DataTable
                columns={[
                  { key: 'exposure_scope', label: 'Scope', render: (r) => <span className="font-mono text-[10px]">{r.exposure_scope}</span> },
                  { key: 'exposure_name', label: 'Eksposur', render: (r) => <span className="font-medium">{r.exposure_name}</span> },
                  { key: 'base_exposure_idr', label: 'Nilai (IDR)', align: 'right', render: (r) => <span className="font-mono">{formatIdr(r.base_exposure_idr, true)}</span> },
                  { key: 'hedge_ratio_pct', label: 'Hedge', align: 'right', render: (r) => <span className="font-mono">{r.hedge_ratio_pct}%</span> },
                ]}
                rows={overview?.companyExposures || []}
              />
            </Panel>

            <Panel
              title="Tambah Link Hubungan Ekonomi (Causal Discipline Enforced)"
              subtitle="Tipe CAUSES ditolak tanpa bukti kausal eksplisit (gunakan INFLUENCES / CORRELATES_WITH untuk hubungan empiris)."
            >
              <form onSubmit={handleCreateRelationship} className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="block text-[10px] text-slate-500">Simpul Sumber</label>
                  <input required value={relSourceLabel} onChange={(e) => setRelSourceLabel(e.target.value)} placeholder="mis. Harga Gas LNG" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1" />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500">Tipe Simpul Sumber</label>
                  <select value={relSourceType} onChange={(e) => setRelSourceType(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                    {NODE_TYPES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500">Simpul Target</label>
                  <input required value={relTargetLabel} onChange={(e) => setRelTargetLabel(e.target.value)} placeholder="mis. Biaya Utilitas Pabrik" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1" />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500">Tipe Simpul Target</label>
                  <select value={relTargetType} onChange={(e) => setRelTargetType(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                    {NODE_TYPES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500">Edge Type (8 Tipe)</label>
                  <select value={relEdgeType} onChange={(e) => setRelEdgeType(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                    {EDGE_TYPES.filter((e) => e !== 'ALL').map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block text-[10px] text-slate-500">Koefisien</label>
                    <input type="number" step="0.05" value={relCoeff} onChange={(e) => setRelCoeff(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Lag (bln)</label>
                    <input type="number" value={relLag} onChange={(e) => setRelLag(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono" />
                  </div>
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] text-slate-500">Mekanisme Transmisi</label>
                  <input required value={relMechanism} onChange={(e) => setRelMechanism(e.target.value)} placeholder="Penjelasan alur transmisi ekonomi/keuangan" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1" />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] text-slate-500">Sumber Bukti / Referensi Metodologi</label>
                  <input value={relEvidence} onChange={(e) => setRelEvidence(e.target.value)} placeholder="mis. Kontrak tarif gas industri ESDM 2026" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1" />
                </div>
                <label className="col-span-2 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <input type="checkbox" checked={relCausalSupported} onChange={(e) => setRelCausalSupported(e.target.checked)} />
                  Didukung bukti kausal struktural/akuntansi (wajib dicentang bila memilih CAUSES)
                </label>
                <button type="submit" disabled={busy} className="col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium">
                  <Plus className="w-3.5 h-3.5" /> Tambah Link ke Graf Transmisi
                </button>
              </form>
            </Panel>
          </div>
        </div>
      )}

      {/* TAB 4: MONITORING, EVIDENCE, MULTI-PERIOD COMPARISON & 10-Q REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          {/* Monitoring + Multi-Period Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title="Impact Monitoring & Risk/Opportunity Mitigation"
              subtitle={`Profil risiko, peluang, dan alternatif respons bisnis untuk ${simResult?.industryProfile?.industry_name || simIndustry}`}
            >
              {(() => {
                const activeInd = (overview?.industries || []).find((i: any) => i.industry_code === simIndustry);
                if (!activeInd) return null;
                return (
                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="font-semibold text-rose-700 dark:text-rose-400 mb-1">Risiko Utama Teridentifikasi:</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                        {activeInd.risks.map((r: string, i: number) => <li key={i}>{r}</li>)}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Peluang Bisnis:</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                        {activeInd.opportunities.map((o: string, i: number) => <li key={i}>{o}</li>)}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-sky-700 dark:text-sky-400 mb-1">Alternatif Respons & Mitigasi:</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                        {activeInd.mitigationOptions.map((m: string, i: number) => <li key={i}>{m}</li>)}
                      </ul>
                    </div>
                  </div>
                );
              })()}
            </Panel>

            <Panel
              title="Multi-Period & Multi-Run Comparison"
              subtitle="Bandingkan dua simulasi transmisi tersimpan untuk memantau pergeseran dampak."
            >
              <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                <div>
                  <label className="block text-[10px] text-slate-500">Simulasi A (Saat Ini)</label>
                  <select value={compareRunA} onChange={(e) => setCompareRunA(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                    {(overview?.recentCalculations || []).map((c: any) => (
                      <option key={c.id} value={c.id}>{c.run_code} ({c.industry_code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500">Simulasi B (Pembanding)</label>
                  <select value={compareRunB} onChange={(e) => setCompareRunB(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                    <option value="">-- Pilih Pembanding --</option>
                    {(overview?.recentCalculations || []).map((c: any) => (
                      <option key={c.id} value={c.id}>{c.run_code} ({c.industry_code})</option>
                    ))}
                  </select>
                </div>
              </div>

              {multiRunDiff ? (
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500">Selisih EBITDA (A - B)</div>
                    <div className={`font-mono font-semibold mt-0.5 ${multiRunDiff.ebitdaDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {formatIdr(multiRunDiff.ebitdaDiff, true)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500">Selisih Revenue</div>
                    <div className="font-mono font-semibold mt-0.5">{formatIdr(multiRunDiff.revDiff, true)}</div>
                  </div>
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500">Selisih Arus Kas</div>
                    <div className="font-mono font-semibold mt-0.5">{formatIdr(multiRunDiff.cfDiff, true)}</div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-500 py-3">
                  Jalankan minimal dua simulasi pada Tab Quantifier untuk membandingkan perbedaan dampak antar periode/skenario.
                </div>
              )}
            </Panel>
          </div>

          {/* Evidence & Methodology */}
          <Panel
            title="Evidence & Methodology Lineage"
            subtitle="Versi model kuantitatif, periode efektif, klasifikasi kausal/korelasional, dan sumber metodologi empiris."
          >
            <DataTable
              columns={[
                { key: 'relationship_or_channel', label: 'Kanal / Model', render: (r) => <span className="font-mono text-[11px]">{r.relationship_or_channel}</span> },
                { key: 'title', label: 'Referensi Empiris', render: (r) => <span className="font-medium">{r.title}</span> },
                { key: 'source_institution', label: 'Institusi' },
                { key: 'effective_period', label: 'Periode Efektif' },
                { key: 'empirical_range', label: 'Rentang Empiris', render: (r) => <span className="font-mono text-[11px]">{r.empirical_range}</span> },
                { key: 'epistemic_classification', label: 'Klasifikasi', render: (r) => <StatusLabel status={r.epistemic_classification} /> },
              ]}
              rows={overview?.evidence || []}
            />
          </Panel>

          {/* 10-Question Structured Transmission Reports */}
          <Panel
            title="Transmission Reports (10 Pertanyaan Diagnostik Sistem)"
            subtitle="Laporan otomatis terstruktur yang menjawab seluruh 10 pertanyaan kunci dari indikator makro hingga alternatif respons bisnis."
            rightSlot={
              <button
                onClick={handleGenerateReport}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Buat Laporan 10-Pertanyaan
              </button>
            }
          >
            {(overview?.reports || []).length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">
                Belum ada laporan transmisi tersimpan. Klik "Buat Laporan 10-Pertanyaan" untuk menghasilkan analisis lengkap.
              </div>
            ) : (
              <div className="space-y-4">
                {(overview?.reports || []).slice(0, 2).map((rep: any) => (
                  <div key={rep.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{rep.title}</div>
                        <div className="text-[11px] text-slate-500">{rep.report_code} · Dibuat {new Date(rep.created_at).toLocaleString('id-ID')}</div>
                      </div>
                      <StatusLabel status={rep.industry_code} tone="info" />
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{rep.executive_summary}</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {(rep.ten_questions || []).map((q: any) => (
                        <div key={q.no} className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-2.5 text-xs">
                          <div className="font-semibold text-sky-700 dark:text-sky-400">
                            {q.no}. {q.question}
                          </div>
                          <div className="mt-1 text-slate-600 dark:text-slate-300 leading-snug">{q.answer}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
