import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Compass,
  Download,
  Expand,
  Filter,
  GitBranch,
  Layers,
  Minimize2,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Waypoints,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { CenterId, PersonaRole } from '../../../types/eios';
import {
  ActionMessage,
  DataTable,
  KpiCard,
  LoadingBlock,
  PageHeader,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';
import { EnterpriseBarChart } from '../../charts';

type TabId = 'graph' | 'dependencies' | 'analytics' | 'governance';

interface Props {
  entityId: string;
  role: PersonaRole;
  onNavigate?: (center: CenterId) => void;
}

const DOMAIN_META: Array<{ code: string; label: string; color: string; xBand: number; yBand: number }> = [
  { code: 'GEOGRAPHIC', label: 'Geographic', color: '#0284c7', xBand: 0.10, yBand: 0.22 },
  { code: 'EVENT', label: 'Events & Shocks', color: '#dc2626', xBand: 0.30, yBand: 0.14 },
  { code: 'ECONOMIC', label: 'Economic', color: '#6366f1', xBand: 0.32, yBand: 0.44 },
  { code: 'COMMODITY', label: 'Commodities', color: '#d97706', xBand: 0.13, yBand: 0.68 },
  { code: 'INDUSTRY', label: 'Industry', color: '#0d9488', xBand: 0.52, yBand: 0.24 },
  { code: 'CORPORATE', label: 'Corporate', color: '#2563eb', xBand: 0.56, yBand: 0.56 },
  { code: 'FINANCIAL', label: 'Financial', color: '#16a34a', xBand: 0.84, yBand: 0.42 },
  { code: 'DATA', label: 'Data & Models', color: '#64748b', xBand: 0.80, yBand: 0.78 },
];

const DOMAIN_COLOR_MAP: Record<string, string> = Object.fromEntries(DOMAIN_META.map((d) => [d.code, d.color]));

const TEMPORAL_DATES = [
  { label: '2021-06', value: '2021-06-01' },
  { label: '2022-06', value: '2022-06-01' },
  { label: '2023-06', value: '2023-06-01' },
  { label: '2024-06', value: '2024-06-01' },
  { label: '2025-06', value: '2025-06-01' },
  { label: '2026-12 (Live)', value: '2026-12-31' },
];

export function EconomicOntologyGraphCenter({ entityId, role, onNavigate }: Props) {
  const [activeTab, setActiveTab] = useState<TabId>('graph');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Filters & Temporal controls
  const [asOfDate, setAsOfDate] = useState<string>('2026-12-31');
  const [includeHistorical, setIncludeHistorical] = useState<boolean>(false);
  const [selectedDomain, setSelectedDomain] = useState<string>('ALL');
  const [selectedRelType, setSelectedRelType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [includeOperationalBridge, setIncludeOperationalBridge] = useState<boolean>(false);

  // Core loaded state
  const [graphPayload, setGraphPayload] = useState<any>(null);
  const [dependenciesPayload, setDependenciesPayload] = useState<any>(null);
  const [crossModuleCtx, setCrossModuleCtx] = useState<Record<string, any>>({});

  // Canvas Zoom, Pan, Expand/Collapse, Selection, Traversal & Path Finding
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const [selectedEntityId, setSelectedEntityId] = useState<string>('CORP-MFG');
  const [selectedEntityDetail, setSelectedEntityDetail] = useState<any>(null);
  const [selectedEdge, setSelectedEdge] = useState<any>(null);
  const [collapsedNodeIds, setCollapsedNodeIds] = useState<Set<string>>(new Set());
  const [focusedSubgraphIds, setFocusedSubgraphIds] = useState<Set<string> | null>(null);

  // Traversal & Path State
  const [traverseRootId, setTraverseRootId] = useState<string>('CORP-MFG');
  const [traverseHops, setTraverseHops] = useState<number>(2);
  const [traverseDirection, setTraverseDirection] = useState<'BOTH' | 'OUTBOUND' | 'INBOUND'>('BOTH');
  const [pathSourceId, setPathSourceId] = useState<string>('EVT-FED-BI');
  const [pathTargetId, setPathTargetId] = useState<string>('FIN-DEBT');
  const [pathResult, setPathResult] = useState<any>(null);

  // Snapshot Comparison State
  const [snapshotName, setSnapshotName] = useState<string>('');
  const [snapAId, setSnapAId] = useState<string>('');
  const [snapBId, setSnapBId] = useState<string>('');
  const [snapshotComparison, setSnapshotComparison] = useState<any>(null);

  // Modals: Add Entity & Add Relationship + Live Duplicate Checker
  const [showAddEntity, setShowAddEntity] = useState(false);
  const [newEntName, setNewEntName] = useState('');
  const [newEntDomain, setNewEntDomain] = useState('CORPORATE');
  const [newEntSubtype, setNewEntSubtype] = useState('SUPPLIER');
  const [newEntCountry, setNewEntCountry] = useState('IDN');
  const [newEntAliases, setNewEntAliases] = useState('');
  const [duplicateMatches, setDuplicateMatches] = useState<any[]>([]);
  const [dupProbeName, setDupProbeName] = useState('');
  const [dupProbeResults, setDupProbeResults] = useState<any[]>([]);

  const [showAddRel, setShowAddRel] = useState(false);
  const [newRelSource, setNewRelSource] = useState('CORP-SUP-ENE');
  const [newRelTarget, setNewRelTarget] = useState('FIN-COGS');
  const [newRelType, setNewRelType] = useState('CAUSES');
  const [newRelWeight, setNewRelWeight] = useState('0.78');
  const [newRelPolarity, setNewRelPolarity] = useState<'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'NON_LINEAR'>('NEGATIVE');
  const [newRelLag, setNewRelLag] = useState('1');
  const [newRelValidFrom, setNewRelValidFrom] = useState('2026-01-01');
  const [newRelValidTo, setNewRelValidTo] = useState('');
  const [newRelSourceId, setNewRelSourceId] = useState('OSRC-ERP');
  const [newRelMethodology, setNewRelMethodology] = useState('');

  const loadGraphData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        entityId,
        asOfDate,
        includeHistorical: String(includeHistorical),
        includeOperationalBridge: String(includeOperationalBridge),
      });
      if (selectedDomain !== 'ALL') qs.set('domains', selectedDomain);
      if (selectedRelType !== 'ALL') qs.set('relationshipTypes', selectedRelType);
      if (searchQuery.trim()) qs.set('search', searchQuery.trim());

      const [gRes, dRes] = await Promise.all([
        apiRequest<any>(`/ontology/graph?${qs.toString()}`, { role }),
        apiRequest<any>(`/ontology/dependencies?asOfDate=${encodeURIComponent(asOfDate)}`, { role }),
      ]);
      setGraphPayload(gRes);
      setDependenciesPayload(dRes);

      if (gRes.snapshots?.length >= 2 && !snapAId && !snapBId) {
        setSnapAId(gRes.snapshots[gRes.snapshots.length - 1].id);
        setSnapBId(gRes.snapshots[0].id);
      }
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal memuat Economic Knowledge Graph.' });
    } finally {
      setLoading(false);
    }
  }, [entityId, role, asOfDate, includeHistorical, includeOperationalBridge, selectedDomain, selectedRelType, searchQuery, snapAId, snapBId]);

  useEffect(() => {
    loadGraphData();
  }, [loadGraphData]);

  // Load detailed entity provenance + aliases when selected node changes
  useEffect(() => {
    if (!selectedEntityId) return;
    apiRequest<any>(
      `/ontology/entities/${encodeURIComponent(selectedEntityId)}?asOfDate=${encodeURIComponent(asOfDate)}&includeHistorical=${String(includeHistorical)}`,
      { role }
    )
      .then((res) => setSelectedEntityDetail(res))
      .catch(() => setSelectedEntityDetail(null));
  }, [selectedEntityId, asOfDate, includeHistorical, role]);

  // Live duplicate check while typing entity name
  useEffect(() => {
    const trimmed = newEntName.trim();
    if (!showAddEntity || trimmed.length < 3) {
      setDuplicateMatches([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<any>('/ontology/entities/check-duplicate', {
        method: 'POST',
        role,
        body: { name: trimmed },
      })
        .then((res) => setDuplicateMatches(res.matches || []))
        .catch(() => setDuplicateMatches([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [newEntName, showAddEntity, role]);

  // Load cross-module context when governance tab opens
  useEffect(() => {
    if (activeTab !== 'governance') return;
    Promise.all([
      apiRequest<any>('/ontology/cross-module/transmission-map', { role }),
      apiRequest<any>('/ontology/cross-module/scenario-lab', { role }),
      apiRequest<any>('/ontology/cross-module/sensitivity-matrix', { role }),
      apiRequest<any>('/ontology/cross-module/ai-copilot', { role }),
    ])
      .then(([tm, sl, sm, ai]) => {
        setCrossModuleCtx({
          'transmission-map': tm,
          'scenario-lab': sl,
          'sensitivity-matrix': sm,
          'ai-copilot': ai,
        });
      })
      .catch(() => {});
  }, [activeTab, role]);

  const knowledgeGraph = graphPayload?.knowledgeGraph || { entities: [], relationships: [] };
  const analytics = graphPayload?.analytics || { summary: {}, nodeMetrics: [], communities: [] };
  const entityTypes: any[] = graphPayload?.entityTypes || [];
  const relationshipTypes: any[] = graphPayload?.relationshipTypes || [];
  const sources: any[] = graphPayload?.sources || [];
  const snapshots: any[] = graphPayload?.snapshots || [];

  const subtypeOptions = useMemo(
    () => entityTypes.filter((t) => t.domain_category === newEntDomain),
    [entityTypes, newEntDomain]
  );

  useEffect(() => {
    if (subtypeOptions.length > 0 && !subtypeOptions.some((s) => s.subtype_code === newEntSubtype)) {
      setNewEntSubtype(subtypeOptions[0].subtype_code);
    }
  }, [subtypeOptions, newEntSubtype]);

  // Visible nodes & edges respecting Collapse & Traversal Subgraph Filter
  const visibleEntities = useMemo(() => {
    const all: any[] = knowledgeGraph.entities || [];
    return all.filter((e) => {
      if (collapsedNodeIds.has(e.id)) return false;
      if (focusedSubgraphIds && !focusedSubgraphIds.has(e.id)) return false;
      return true;
    });
  }, [knowledgeGraph.entities, collapsedNodeIds, focusedSubgraphIds]);

  const visibleIdSet = useMemo(() => new Set(visibleEntities.map((e) => e.id)), [visibleEntities]);

  const visibleRelationships = useMemo(() => {
    const rels: any[] = knowledgeGraph.relationships || [];
    return rels.filter((r) => visibleIdSet.has(r.source_entity_id) && visibleIdSet.has(r.target_entity_id));
  }, [knowledgeGraph.relationships, visibleIdSet]);

  // Deterministic multi-domain layout inside SVG (1160 x 620 virtual canvas)
  const nodePositions = useMemo(() => {
    const W = 1160;
    const H = 620;
    const byDomain: Record<string, any[]> = {};
    for (const ent of visibleEntities) {
      if (!byDomain[ent.domain_category]) byDomain[ent.domain_category] = [];
      byDomain[ent.domain_category].push(ent);
    }

    const pos: Record<string, { x: number; y: number }> = {};
    for (const dom of DOMAIN_META) {
      const list = byDomain[dom.code] || [];
      const cx = dom.xBand * W;
      const cy = dom.yBand * H;
      const count = list.length;
      list.forEach((ent, idx) => {
        if (count === 1) {
          pos[ent.id] = { x: cx, y: cy };
        } else {
          const cols = Math.min(3, Math.ceil(Math.sqrt(count)));
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const totalRows = Math.ceil(count / cols);
          const dx = (col - (cols - 1) / 2) * 86;
          const dy = (row - (totalRows - 1) / 2) * 62;
          pos[ent.id] = {
            x: Math.max(54, Math.min(W - 54, cx + dx)),
            y: Math.max(40, Math.min(H - 42, cy + dy)),
          };
        }
      });
    }
    return pos;
  }, [visibleEntities]);

  // Highlight sets for discovered shortest path
  const pathNodeSet = useMemo(() => new Set<string>(pathResult?.shortestPath?.nodeIds || []), [pathResult]);
  const pathEdgeSet = useMemo(
    () => new Set<string>((pathResult?.shortestPath?.steps || []).map((s: any) => s.edgeId)),
    [pathResult]
  );

  // Actions
  async function handleRunTraversal(customRootId?: string) {
    const rootId = customRootId || traverseRootId;
    if (!rootId) return;
    setBusyAction(true);
    try {
      const res = await apiRequest<any>('/ontology/graph/traverse', {
        method: 'POST',
        role,
        body: {
          rootEntityId: rootId,
          maxHops: traverseHops,
          direction: traverseDirection,
          asOfDate,
          includeHistorical,
        },
      });
      setFocusedSubgraphIds(new Set(res.nodes.map((n: any) => n.id)));
      setSelectedEntityId(rootId);
      setFeedback({
        tone: 'success',
        message: `Traversal ${traverseHops}-Hop (${traverseDirection}) menemukan ${res.nodes.length} entitas & ${res.edges.length} relasi terhubung.`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal menjalankan traversal.' });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDiscoverPaths() {
    if (!pathSourceId || !pathTargetId) return;
    setBusyAction(true);
    try {
      const res = await apiRequest<any>('/ontology/graph/path', {
        method: 'POST',
        role,
        body: {
          sourceEntityId: pathSourceId,
          targetEntityId: pathTargetId,
          maxDepth: 5,
          directedOnly: false,
          asOfDate,
        },
      });
      setPathResult(res);
      if (res.shortestPath) {
        setFeedback({
          tone: 'success',
          message: `Ditemukan ${res.allPaths.length} jalur transmisi. Jalur terpendek: ${res.shortestPath.hopCount} hop (bobot kumulatif ${res.shortestPath.cumulativeWeight}).`,
        });
      } else {
        setFeedback({
          tone: 'info',
          message: 'Tidak ada jalur terhubung antar kedua entitas pada tanggal & filter aktif saat ini.',
        });
      }
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal mencari jalur.' });
    } finally {
      setBusyAction(false);
    }
  }

  function handleExpandNeighbors(entityIdToExpand: string) {
    const neighbors = new Set<string>([entityIdToExpand]);
    for (const rel of knowledgeGraph.relationships || []) {
      if (rel.source_entity_id === entityIdToExpand) neighbors.add(rel.target_entity_id);
      if (rel.target_entity_id === entityIdToExpand) neighbors.add(rel.source_entity_id);
    }
    setCollapsedNodeIds((prev) => {
      const next = new Set(prev);
      for (const n of neighbors) next.delete(n);
      return next;
    });
    if (focusedSubgraphIds) {
      setFocusedSubgraphIds((prev) => {
        const next = new Set(prev || []);
        for (const n of neighbors) next.add(n);
        return next;
      });
    }
  }

  function handleCollapseNode(entityIdToHide: string) {
    if (visibleEntities.length <= 2) return;
    setCollapsedNodeIds((prev) => {
      const next = new Set(prev);
      next.add(entityIdToHide);
      return next;
    });
  }

  async function handleCreateEntity(forceCreate = false) {
    if (!newEntName.trim()) return;
    setBusyAction(true);
    try {
      const res = await apiRequest<any>('/ontology/entities', {
        method: 'POST',
        role,
        body: {
          name: newEntName.trim(),
          domainCategory: newEntDomain,
          subtypeCode: newEntSubtype,
          countryIso3: newEntCountry || undefined,
          aliases: newEntAliases
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          forceCreate,
        },
      });
      setFeedback({
        tone: res.resolutionStatus === 'RESOLVED_EXISTING_CANONICAL' ? 'info' : 'success',
        message: res.message,
      });
      setShowAddEntity(false);
      setNewEntName('');
      setNewEntAliases('');
      if (res.entity?.id) setSelectedEntityId(res.entity.id);
      await loadGraphData();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal menambah entitas.' });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCreateRelationship(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction(true);
    try {
      await apiRequest<any>('/ontology/relationships', {
        method: 'POST',
        role,
        body: {
          sourceEntityId: newRelSource,
          targetEntityId: newRelTarget,
          relationshipType: newRelType,
          weight: Number(newRelWeight),
          polarity: newRelPolarity,
          lagMonths: Number(newRelLag),
          validFrom: newRelValidFrom,
          validTo: newRelValidTo || null,
          sourceId: newRelSourceId,
          methodologyNote: newRelMethodology,
        },
      });
      setFeedback({
        tone: 'success',
        message: `Relasi '${newRelType}' berhasil divalidasi & disimpan pada Temporal Knowledge Graph.`,
      });
      setShowAddRel(false);
      setNewRelMethodology('');
      await loadGraphData();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Validasi relasi gagal.' });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveSnapshot() {
    setBusyAction(true);
    try {
      const label = snapshotName.trim() || `Snapshot ${asOfDate} (${selectedDomain})`;
      const res = await apiRequest<any>('/ontology/graph/snapshot', {
        method: 'POST',
        role,
        body: {
          name: label,
          description: `Disimpan dari workspace (${visibleEntities.length} simpul, ${visibleRelationships.length} relasi)`,
          asOfDate,
          includeHistorical,
          domains: selectedDomain !== 'ALL' ? [selectedDomain] : undefined,
        },
      });
      setSnapshotName('');
      setFeedback({
        tone: 'success',
        message: `Snapshot '${res.snapshot.name}' (${res.snapshot.snapshot_code}) berhasil disimpan.`,
      });
      await loadGraphData();
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal menyimpan snapshot.' });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCompareSnapshots() {
    if (!snapAId || !snapBId) return;
    setBusyAction(true);
    try {
      const res = await apiRequest<any>('/ontology/graph/snapshot/compare', {
        method: 'POST',
        role,
        body: { snapshotAId: snapAId, snapshotBId: snapBId },
      });
      setSnapshotComparison(res);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message || 'Gagal membandingkan snapshot.' });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRunDuplicateProbe() {
    if (!dupProbeName.trim()) return;
    try {
      const res = await apiRequest<any>('/ontology/entities/check-duplicate', {
        method: 'POST',
        role,
        body: { name: dupProbeName.trim() },
      });
      setDupProbeResults(res.matches || []);
    } catch (err: any) {
      setFeedback({ tone: 'error', message: err.message });
    }
  }

  function handleExportGraphJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      asOfDate,
      includeHistorical,
      entityScope: entityId,
      analyticsSummary: analytics.summary,
      entities: visibleEntities,
      relationships: visibleRelationships,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eios-knowledge-graph-${asOfDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const selectedRelTypeMeta = relationshipTypes.find((r) => r.type_code === newRelType);
  const requiresCausalEvidence = Boolean(selectedRelTypeMeta?.requires_evidence);

  if (loading && !graphPayload) {
    return <LoadingBlock label="Memuat Economic Ontology Graph & Analytics..." />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic Intelligence · Master Ontology Graph"
        title="Economic Ontology Graph"
        subtitle="Pusat Knowledge Graph lintas 8 domain ekonomi-korporasi, relasi temporal berbukti empiris, traversal multi-hop, dan analitik struktur ketergantungan."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setShowAddEntity(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Entitas
            </button>
            <button
              onClick={() => setShowAddRel(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <GitBranch className="w-3.5 h-3.5" />
              Relasi
            </button>
            <button
              onClick={handleSaveSnapshot}
              disabled={busyAction}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              Simpan Snapshot
            </button>
            <button
              onClick={handleExportGraphJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        }
      />

      {feedback && (
        <ActionMessage tone={feedback.tone} message={feedback.message} onClose={() => setFeedback(null)} />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard
          label="Entitas Kanonik Aktif"
          value={String(visibleEntities.length)}
          meta={`${analytics.summary?.communityCount || 0} klaster · 8 domain`}
        />
        <KpiCard
          label="Relasi Temporal"
          value={String(visibleRelationships.length)}
          meta={`Per ${asOfDate} · ${includeHistorical ? 'Termasuk Historis' : 'Aktif Saja'}`}
        />
        <KpiCard
          label="Kepadatan Graf & Komponen"
          value={`${((analytics.summary?.networkDensity || 0) * 100).toFixed(2)}%`}
          meta={`${analytics.summary?.connectedComponents || 1} komponen · Clust ${(analytics.summary?.avgClusteringCoefficient || 0).toFixed(3)}`}
        />
        <KpiCard
          label="Chokepoint Struktural Utama"
          value={analytics.nodeMetrics?.[0]?.entityCode || '-'}
          meta={`${analytics.summary?.topHubEntity || '-'} · Betw ${(analytics.nodeMetrics?.[0]?.betweennessCentrality || 0).toFixed(3)}`}
          tone="warning"
        />
        <KpiCard
          label="Tata Kelola & Lineage"
          value={`${sources.length} Sumber`}
          meta={`${graphPayload?.evidences?.length || 0} bukti empiris · Strict CAUSES`}
          tone="positive"
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'graph', label: 'Knowledge Graph Workspace', icon: Network },
              { id: 'dependencies', label: '10 Analisis Dependensi', icon: Layers },
              { id: 'analytics', label: 'Analitik Graf & Klaster', icon: Compass },
              { id: 'governance', label: 'Tata Kelola, Snapshot & Integrasi', icon: ShieldCheck },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={loadGraphData}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 whitespace-nowrap"
        >
          <RefreshCw className="w-3 h-3" />
          Sinkronkan Ulang
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: INTERACTIVE KNOWLEDGE GRAPH WORKSPACE                          */}
      {/* ===================================================================== */}
      {activeTab === 'graph' && (
        <div className="space-y-3.5">
          {/* Controls Toolbar */}
          <Panel
            title="Filter Temporal, Domain & Pencarian Graf"
            subtitle="Kendalikan tanggal validitas, filter 8 domain ontologi, 25 tipe relasi, dan integrasi graf operasional ERP"
            rightSlot={
              <div className="flex items-center gap-2 text-[11px]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeHistorical}
                    onChange={(e) => setIncludeHistorical(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  Tampilkan Historis
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeOperationalBridge}
                    onChange={(e) => setIncludeOperationalBridge(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  Jembatan ERP ({graphPayload?.nodes?.length || 0})
                </label>
              </div>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
              <div className="md:col-span-3 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari simpul / kode / subtipe..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>

              <div className="md:col-span-3 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={selectedDomain}
                  onChange={(e) => setSelectedDomain(e.target.value)}
                  aria-label="Filter Domain Ontologi"
                  className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                >
                  <option value="ALL">Semua 8 Domain Ontologi</option>
                  {DOMAIN_META.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.label} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={selectedRelType}
                  onChange={(e) => setSelectedRelType(e.target.value)}
                  aria-label="Filter Tipe Relasi"
                  className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                >
                  <option value="ALL">Semua 25 Tipe Relasi Terkontrol</option>
                  {relationshipTypes.map((rt) => (
                    <option key={rt.type_code} value={rt.type_code}>
                      {rt.type_code} · {rt.category}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  aria-label="Time Slider Tanggal Graf"
                  className="w-full px-2 py-1.5 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                >
                  {TEMPORAL_DATES.map((td) => (
                    <option key={td.value} value={td.value}>
                      As-Of {td.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Multi-Hop Traversal & Shortest Path Strip */}
            <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
              <div className="lg:col-span-6 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Multi-Hop:
                </span>
                <select
                  value={traverseRootId}
                  onChange={(e) => setTraverseRootId(e.target.value)}
                  className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 max-w-[180px]"
                >
                  {(knowledgeGraph.entities || []).map((ent: any) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.name}
                    </option>
                  ))}
                </select>
                <select
                  value={traverseHops}
                  onChange={(e) => setTraverseHops(Number(e.target.value))}
                  className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                >
                  <option value={1}>1 Hop</option>
                  <option value={2}>2 Hops</option>
                  <option value={3}>3 Hops</option>
                  <option value={4}>4 Hops</option>
                </select>
                <select
                  value={traverseDirection}
                  onChange={(e) => setTraverseDirection(e.target.value as any)}
                  className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                >
                  <option value="BOTH">Dua Arah</option>
                  <option value="OUTBOUND">Outbound</option>
                  <option value="INBOUND">Inbound</option>
                </select>
                <button
                  onClick={() => handleRunTraversal()}
                  disabled={busyAction}
                  className="px-2.5 py-1 rounded bg-slate-800 dark:bg-slate-700 text-white text-xs font-medium hover:bg-slate-700 whitespace-nowrap"
                >
                  Ekstrak Subgraf
                </button>
                {(focusedSubgraphIds || collapsedNodeIds.size > 0) && (
                  <button
                    onClick={() => {
                      setFocusedSubgraphIds(null);
                      setCollapsedNodeIds(new Set());
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Graf
                  </button>
                )}
              </div>

              <div className="lg:col-span-6 flex flex-wrap items-center gap-1.5 lg:justify-end">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Shortest Path:
                </span>
                <select
                  value={pathSourceId}
                  onChange={(e) => setPathSourceId(e.target.value)}
                  className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 max-w-[165px]"
                >
                  {(knowledgeGraph.entities || []).map((ent: any) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.name}
                    </option>
                  ))}
                </select>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={pathTargetId}
                  onChange={(e) => setPathTargetId(e.target.value)}
                  className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 max-w-[165px]"
                >
                  {(knowledgeGraph.entities || []).map((ent: any) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleDiscoverPaths}
                  disabled={busyAction}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap"
                >
                  <Waypoints className="w-3.5 h-3.5" />
                  Cari Jalur
                </button>
              </div>
            </div>
          </Panel>

          {/* Main Split: Interactive SVG Canvas (8 cols) + Provenance & Metric Inspector (4 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
            <div className="xl:col-span-8">
              <Panel
                title={`Kanvas Graf Pengetahuan (${visibleEntities.length} Simpul · ${visibleRelationships.length} Relasi)`}
                subtitle="Klik simpul/garis untuk melihat sumber, bukti, dan sentralitas · Seret area kosong untuk pan · Scroll/tombol untuk zoom"
                rightSlot={
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      aria-label="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono tabular-nums px-1.5 text-slate-600 dark:text-slate-300">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      aria-label="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        setZoom(1);
                        setPan({ x: 0, y: 0 });
                      }}
                      className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Reset
                    </button>
                  </div>
                }
              >
                <div
                  className="relative w-full h-[500px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080D18] overflow-hidden select-none cursor-grab active:cursor-grabbing"
                  onWheel={(e) => {
                    e.preventDefault();
                    const delta = e.deltaY > 0 ? -0.08 : 0.08;
                    setZoom((z) => Math.max(0.55, Math.min(2.2, Number((z + delta).toFixed(2)))));
                  }}
                  onMouseDown={(e) => {
                    if ((e.target as HTMLElement).tagName === 'svg' || (e.target as HTMLElement).dataset.bg === '1') {
                      dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
                    }
                  }}
                  onMouseMove={(e) => {
                    if (!dragRef.current.active) return;
                    setPan({
                      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
                    });
                  }}
                  onMouseUp={() => {
                    dragRef.current.active = false;
                  }}
                  onMouseLeave={() => {
                    dragRef.current.active = false;
                  }}
                >
                  <svg viewBox="0 0 1160 620" className="w-full h-full">
                    <defs>
                      <marker id="arrow-active" viewBox="0 0 10 10" refX="20" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#64748b" />
                      </marker>
                      <marker id="arrow-path" viewBox="0 0 10 10" refX="20" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
                      </marker>
                      <marker id="arrow-causal" viewBox="0 0 10 10" refX="20" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#f59e0b" />
                      </marker>
                    </defs>

                    <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                      {/* Subtle Domain Clusters */}
                      {DOMAIN_META.map((dom) => (
                        <g key={dom.code}>
                          <text
                            x={dom.xBand * 1160}
                            y={Math.max(20, dom.yBand * 620 - 52)}
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="600"
                            fill={dom.color}
                            opacity="0.85"
                          >
                            {dom.code}
                          </text>
                        </g>
                      ))}

                      {/* Relationship Edges */}
                      {visibleRelationships.map((rel: any) => {
                        const p1 = nodePositions[rel.source_entity_id];
                        const p2 = nodePositions[rel.target_entity_id];
                        if (!p1 || !p2) return null;

                        const isHighlighted = pathEdgeSet.has(rel.id);
                        const isSelected = selectedEdge?.id === rel.id;
                        const isCausal = rel.relationship_type === 'CAUSES';
                        const isHistorical = rel.relationship_status === 'HISTORICAL';

                        const stroke = isHighlighted
                          ? '#10b981'
                          : isSelected
                          ? '#38bdf8'
                          : isCausal
                          ? '#f59e0b'
                          : isHistorical
                          ? '#94a3b8'
                          : '#475569';

                        const midX = (p1.x + p2.x) / 2;
                        const midY = (p1.y + p2.y) / 2;

                        return (
                          <g
                            key={rel.id}
                            onClick={() => setSelectedEdge(rel)}
                            className="cursor-pointer"
                          >
                            <line
                              x1={p1.x}
                              y1={p1.y}
                              x2={p2.x}
                              y2={p2.y}
                              stroke={stroke}
                              strokeWidth={isHighlighted ? 3.2 : isSelected ? 2.6 : Math.max(1.1, (rel.weight || 0.7) * 1.8)}
                              strokeDasharray={isHistorical ? '5,4' : undefined}
                              strokeOpacity={pathEdgeSet.size > 0 && !isHighlighted ? 0.25 : 0.78}
                              markerEnd={
                                isHighlighted
                                  ? 'url(#arrow-path)'
                                  : isCausal
                                  ? 'url(#arrow-causal)'
                                  : 'url(#arrow-active)'
                              }
                            />
                            {(isHighlighted || isSelected || isCausal) && (
                              <text
                                x={midX}
                                y={midY - 4}
                                textAnchor="middle"
                                fontSize="8.5"
                                fontWeight="600"
                                fill={isHighlighted ? '#10b981' : isCausal ? '#f59e0b' : '#38bdf8'}
                              >
                                {rel.relationship_type}
                              </text>
                            )}
                          </g>
                        );
                      })}

                      {/* Entity Nodes */}
                      {visibleEntities.map((ent: any) => {
                        const pt = nodePositions[ent.id];
                        if (!pt) return null;
                        const isSelected = selectedEntityId === ent.id;
                        const isOnPath = pathNodeSet.has(ent.id);
                        const fillColor = DOMAIN_COLOR_MAP[ent.domain_category] || '#0284c7';
                        const metric = (analytics.nodeMetrics || []).find((m: any) => m.entityId === ent.id);
                        const radius = Math.min(20, Math.max(10, 10 + (metric?.degreeCentrality || 1) * 0.9));

                        return (
                          <g
                            key={ent.id}
                            transform={`translate(${pt.x}, ${pt.y})`}
                            onClick={() => {
                              setSelectedEntityId(ent.id);
                              setSelectedEdge(null);
                            }}
                            onDoubleClick={() => handleExpandNeighbors(ent.id)}
                            className="cursor-pointer"
                            opacity={pathNodeSet.size > 0 && !isOnPath && !isSelected ? 0.35 : 1}
                          >
                            {(isSelected || isOnPath) && (
                              <circle
                                r={radius + 5}
                                fill="none"
                                stroke={isOnPath ? '#10b981' : '#38bdf8'}
                                strokeWidth="2.5"
                              />
                            )}
                            <circle r={radius} fill={fillColor} stroke="#0f172a" strokeWidth="1.5" />
                            <text
                              y={radius + 12}
                              textAnchor="middle"
                              fontSize="9.5"
                              fontWeight={isSelected || isOnPath ? '700' : '500'}
                              className="fill-slate-800 dark:fill-slate-200"
                            >
                              {ent.name.length > 22 ? `${ent.name.slice(0, 20)}..` : ent.name}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  </svg>
                </div>

                {/* Graph Legend */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-3">
                    {DOMAIN_META.map((d) => (
                      <span key={d.code} className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: d.color }} />
                        {d.label}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 font-mono">
                    <span className="text-amber-600 dark:text-amber-400">━━ CAUSES (Evidenced)</span>
                    <span className="text-emerald-600 dark:text-emerald-400">━━ Shortest Path</span>
                    <span className="text-slate-500">- - Historical</span>
                  </div>
                </div>
              </Panel>

              {/* Shortest & Alternative Paths Output */}
              {pathResult?.allPaths?.length > 0 && (
                <div className="mt-3.5">
                  <Panel
                    title={`Jalur Transmisi Ditemukan: ${pathResult.source?.name} → ${pathResult.target?.name}`}
                    subtitle={`${pathResult.allPaths.length} jalur ditemukan per tanggal ${asOfDate}`}
                  >
                    <div className="space-y-2">
                      {pathResult.allPaths.slice(0, 4).map((p: any, idx: number) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {idx === 0 ? 'Jalur Terpendek' : `Alternatif #${idx + 1}`} · {p.hopCount} Hop
                            </span>
                            <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                              Bobot Kumulatif: {p.cumulativeWeight}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1">
                            {p.steps.map((st: any, sIdx: number) => (
                              <span key={sIdx} className="inline-flex items-center gap-1">
                                <span className="font-medium text-slate-900 dark:text-slate-100">{st.from}</span>
                                <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400">
                                  —[{st.relationship} · L{st.lagMonths}m]→
                                </span>
                                {sIdx === p.steps.length - 1 && (
                                  <span className="font-medium text-slate-900 dark:text-slate-100">{st.to}</span>
                                )}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </Panel>
                </div>
              )}
            </div>

            {/* Right Column: Provenance, Metrics & Edge Inspector */}
            <div className="xl:col-span-4 space-y-3.5">
              {selectedEdge ? (
                <Panel
                  title="Inspektor Relasi & Bukti"
                  subtitle={`${selectedEdge.relationship_type} · ${selectedEdge.edge_code}`}
                  rightSlot={
                    <button
                      onClick={() => setSelectedEdge(null)}
                      className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                    >
                      Lihat Simpul
                    </button>
                  }
                >
                  <div className="space-y-3 text-xs">
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {selectedEdge.source_name} → {selectedEdge.target_name}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-slate-500">
                        <span>Bobot: {selectedEdge.weight}</span>
                        <span>·</span>
                        <span>Lag: {selectedEdge.lag_months} bln</span>
                        <span>·</span>
                        <span>Conf: {Math.round((selectedEdge.confidence || 0.9) * 100)}%</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <div className="text-slate-500">Valid Dari</div>
                        <div className="font-mono font-medium">{selectedEdge.valid_from}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Valid Hingga</div>
                        <div className="font-mono font-medium">{selectedEdge.valid_to || 'Aktif Berkelanjutan'}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Status Temporal</div>
                        <StatusLabel status={selectedEdge.relationship_status} />
                      </div>
                      <div>
                        <div className="text-slate-500">Sumber Otoritatif</div>
                        <div className="font-medium truncate">{selectedEdge.source_authority_name || selectedEdge.source_id}</div>
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Catatan Metodologi & Bukti Empiris
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {selectedEdge.evidence_methodology || selectedEdge.methodology_note || 'Terverifikasi pada repositori ontologi EIOS.'}
                      </p>
                    </div>
                  </div>
                </Panel>
              ) : (
                <Panel
                  title={selectedEntityDetail?.entity?.name || 'Inspektor Entitas'}
                  subtitle={
                    selectedEntityDetail?.entity
                      ? `${selectedEntityDetail.entity.domain_category} · ${selectedEntityDetail.entity.subtype_name} · ${selectedEntityDetail.entity.canonical_id}`
                      : 'Pilih simpul pada graf'
                  }
                  rightSlot={
                    selectedEntityDetail?.entity && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleExpandNeighbors(selectedEntityDetail.entity.id)}
                          title="Expand Neighbor Nodes"
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Expand className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleCollapseNode(selectedEntityDetail.entity.id)}
                          title="Collapse Node"
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Minimize2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )
                  }
                >
                  {selectedEntityDetail?.entity ? (
                    <div className="space-y-3 text-xs">
                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                        <div>
                          <div className="text-[10px] text-slate-500">Degree (In / Out)</div>
                          <div className="font-mono font-semibold tabular-nums">
                            {selectedEntityDetail.metrics?.degreeCentrality || 0} (
                            {selectedEntityDetail.metrics?.inDegree || 0} / {selectedEntityDetail.metrics?.outDegree || 0})
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Betweenness Centrality</div>
                          <div className="font-mono font-semibold tabular-nums">
                            {(selectedEntityDetail.metrics?.betweennessCentrality || 0).toFixed(4)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">PageRank Share</div>
                          <div className="font-mono font-semibold tabular-nums">
                            {(selectedEntityDetail.metrics?.pageRankScore || 0).toFixed(2)}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Harmonic Closeness</div>
                          <div className="font-mono font-semibold tabular-nums">
                            {(selectedEntityDetail.metrics?.closenessCentrality || 0).toFixed(3)}
                          </div>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">Interpretasi Struktural: </span>
                        {selectedEntityDetail.metrics?.businessInterpretation}
                      </div>

                      {selectedEntityDetail.aliases?.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Alias Terdaftar ({selectedEntityDetail.aliases.length})
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {selectedEntityDetail.aliases.map((a: any) => a.alias_name).join(' · ')}
                          </div>
                        </div>
                      )}

                      {selectedEntityDetail.attributes?.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Atribut Kuantitatif
                          </div>
                          <div className="space-y-1">
                            {selectedEntityDetail.attributes.map((at: any) => (
                              <div key={at.id} className="flex justify-between text-[11px] font-mono">
                                <span className="text-slate-500">{at.attr_key}</span>
                                <span className="font-semibold">
                                  {at.attr_value} {at.unit}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          onClick={() => {
                            setTraverseRootId(selectedEntityDetail.entity.id);
                            handleRunTraversal(selectedEntityDetail.entity.id);
                          }}
                          className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium whitespace-nowrap"
                        >
                          Traverse 2-Hop dari Sini
                        </button>
                        <button
                          onClick={() => setPathSourceId(selectedEntityDetail.entity.id)}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] whitespace-nowrap"
                        >
                          Jadikan Source Path
                        </button>
                        <button
                          onClick={() => setPathTargetId(selectedEntityDetail.entity.id)}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] whitespace-nowrap"
                        >
                          Jadikan Target Path
                        </button>
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Relasi Langsung ({selectedEntityDetail.neighborhood?.edges?.filter((e: any) => e.hopLevel === 1).length || 0})
                        </div>
                        <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                          {(selectedEntityDetail.neighborhood?.edges || [])
                            .filter((e: any) => e.hopLevel === 1)
                            .map((rel: any) => (
                              <button
                                key={rel.id}
                                onClick={() => setSelectedEdge(rel)}
                                className="w-full text-left p-2 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-[11px]"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-sky-600 dark:text-sky-400">{rel.relationship_type}</span>
                                  <span className="text-[10px] text-slate-500">{rel.relationship_status}</span>
                                </div>
                                <div className="text-slate-700 dark:text-slate-300 truncate mt-0.5">
                                  {rel.source_name} → {rel.target_name}
                                </div>
                              </button>
                            ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500">Klik simpul pada kanvas untuk inspeksi mendalam.</div>
                  )}
                </Panel>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: 10 ECONOMIC DEPENDENCY ANALYSES (SECTION G)                    */}
      {/* ===================================================================== */}
      {activeTab === 'dependencies' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(dependenciesPayload?.dimensions || []).map((dim: any) => (
              <Panel
                key={dim.key}
                title={dim.title}
                subtitle={dim.scoreLabel}
                rightSlot={<StatusLabel status={dim.concentrationLevel} />}
              >
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-2.5">{dim.summary}</p>
                <div className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-2">
                  {(dim.items || []).slice(0, 5).map((item: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-700 dark:text-slate-300 truncate">{item.name}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                        {item.spendSharePct !== undefined
                          ? `${item.spendSharePct}% spend · Betw ${item.betweenness}`
                          : item.betweenness !== undefined
                          ? `Betw ${item.betweenness}`
                          : item.degree !== undefined
                          ? `Degree ${item.degree}`
                          : `Bobot ${item.weight}`}
                      </span>
                    </div>
                  ))}
                </div>
              </Panel>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: GRAPH ANALYTICS ENGINE & COMMUNITIES (SECTION H)               */}
      {/* ===================================================================== */}
      {activeTab === 'analytics' && (
        <div className="space-y-4">
          {/* Anti-Misinterpretation Methodological Guardrail */}
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <div className="font-semibold">Guardrail Interpretasi Analitik Graf</div>
              <p className="mt-0.5 leading-relaxed opacity-90">
                {analytics.summary?.methodologicalGuardrail}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7">
              <Panel
                title="Top 10 Simpul Struktural (PageRank % & Betweenness ×100)"
                subtitle="Identifikasi hub penerima pengaruh kumulatif dan jembatan lintas domain"
              >
                <EnterpriseBarChart
                  height={250}
                  data={(analytics.nodeMetrics || []).slice(0, 10).map((m: any) => ({
                    label: m.entityCode,
                    pageRank: m.pageRankScore,
                    betweennessX100: Number((m.betweennessCentrality * 100).toFixed(2)),
                  }))}
                  series={[
                    { key: 'betweennessX100', label: 'Betweenness (×100)', color: '#d97706' },
                    { key: 'pageRank', label: 'PageRank (%)', color: '#0284c7' },
                  ]}
                />
              </Panel>
            </div>

            <div className="lg:col-span-5">
              <Panel
                title={`Komunitas & Klaster Terdeteksi (${analytics.communities?.length || 0})`}
                subtitle="Label Propagation Community Detection lintas domain"
              >
                <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                  {(analytics.communities || []).map((c: any) => (
                    <div
                      key={c.id}
                      className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{c.communityLabel}</span>
                        <span className="font-mono text-[11px] text-sky-600 dark:text-sky-400">
                          {c.memberCount} simpul · dens {c.density}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{c.businessInterpretation}</p>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
          </div>

          <Panel
            title="Matriks Sentralitas Lengkap Seluruh Entitas"
            subtitle="Degree (In/Out), Brandes Betweenness, Harmonic Closeness, PageRank, dan Local Clustering Coefficient"
          >
            <DataTable
              rows={analytics.nodeMetrics || []}
              columns={[
                {
                  key: 'name',
                  label: 'Entitas Kanonik',
                  render: (r) => (
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {r.entityCode} · {r.domainCategory}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'degreeCentrality',
                  label: 'Degree (In/Out)',
                  align: 'right',
                  render: (r) => (
                    <span className="font-mono tabular-nums">
                      {r.degreeCentrality} ({r.inDegree}/{r.outDegree})
                    </span>
                  ),
                },
                {
                  key: 'betweennessCentrality',
                  label: 'Betweenness',
                  align: 'right',
                  render: (r) => <span className="font-mono tabular-nums">{r.betweennessCentrality.toFixed(4)}</span>,
                },
                {
                  key: 'closenessCentrality',
                  label: 'Closeness',
                  align: 'right',
                  render: (r) => <span className="font-mono tabular-nums">{r.closenessCentrality.toFixed(3)}</span>,
                },
                {
                  key: 'pageRankScore',
                  label: 'PageRank (%)',
                  align: 'right',
                  render: (r) => <span className="font-mono tabular-nums">{r.pageRankScore.toFixed(2)}%</span>,
                },
                {
                  key: 'clusteringCoefficient',
                  label: 'Clustering',
                  align: 'right',
                  render: (r) => <span className="font-mono tabular-nums">{r.clusteringCoefficient.toFixed(3)}</span>,
                },
                { key: 'businessInterpretation', label: 'Interpretasi Bisnis' },
              ]}
            />
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: DATA GOVERNANCE, SNAPSHOT COMPARISON & CROSS-MODULE LINKS      */}
      {/* ===================================================================== */}
      {activeTab === 'governance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Snapshot Comparison */}
            <Panel
              title="Snapshot Versioning & Temporal Comparison"
              subtitle="Bandingkan perubahan struktur graf antar waktu (mis. Supply Chain 2024 vs Live 2026)"
            >
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Snapshot Baseline (A)</label>
                    <select
                      value={snapAId}
                      onChange={(e) => setSnapAId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      {snapshots.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.as_of_date})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Snapshot Pembanding (B)</label>
                    <select
                      value={snapBId}
                      onChange={(e) => setSnapBId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      {snapshots.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.as_of_date})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  onClick={handleCompareSnapshots}
                  disabled={busyAction || !snapAId || !snapBId}
                  className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap"
                >
                  Bandingkan Struktur Snapshot
                </button>

                {snapshotComparison && (
                  <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2 text-xs">
                    <div className="grid grid-cols-3 gap-2 font-mono">
                      <div>
                        <div className="text-[10px] text-slate-500">Simpul (+ / -)</div>
                        <div className="font-semibold">
                          +{snapshotComparison.addedNodes.length} / -{snapshotComparison.removedNodes.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Relasi (+ / -)</div>
                        <div className="font-semibold">
                          +{snapshotComparison.addedEdges.length} / -{snapshotComparison.removedEdges.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Delta Kepadatan</div>
                        <div className="font-semibold tabular-nums">{snapshotComparison.densityDelta}</div>
                      </div>
                    </div>
                    {snapshotComparison.removedEdges?.length > 0 && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="font-semibold">Relasi Berakhir / Dihapus dari A→B: </span>
                        {snapshotComparison.removedEdges.map((e: any) => `${e.source} -[${e.type}]-> ${e.target}`).join('; ')}
                      </div>
                    )}
                    {snapshotComparison.addedEdges?.length > 0 && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="font-semibold">Relasi Baru di B: </span>
                        {snapshotComparison.addedEdges.map((e: any) => `${e.source} -[${e.type}]-> ${e.target}`).join('; ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Panel>

            {/* Entity Resolution & Duplicate Probe */}
            <Panel
              title="Tata Kelola Data: Deteksi Duplikasi & Resolusi Kanonik"
              subtitle="Uji pencocokan alias otomatis untuk mencegah fragmentasi simpul (mis. PT Kaltim Borneo Energi Tbk)"
            >
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={dupProbeName}
                    onChange={(e) => setDupProbeName(e.target.value)}
                    placeholder="Ketik nama kandidat entitas (mis. PT Kaltim Borneo Energi Tbk)..."
                    className="flex-1 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                  <button
                    onClick={handleRunDuplicateProbe}
                    className="px-3 py-1.5 rounded bg-slate-800 dark:bg-slate-700 text-white text-xs font-medium whitespace-nowrap"
                  >
                    Cek Duplikat
                  </button>
                </div>

                {dupProbeResults.length > 0 ? (
                  <div className="space-y-1.5">
                    {dupProbeResults.map((m) => (
                      <div
                        key={m.canonicalEntityId}
                        className="p-2.5 rounded border border-amber-500/30 bg-amber-500/10 text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            Cocok: {m.name} ({m.canonicalCode})
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">
                            Matched via alias "{m.matchedVia}" · {m.domainCategory}/{m.subtypeCode}
                          </div>
                        </div>
                        <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                          {Math.round(m.similarity * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Masukkan kandidat nama untuk memverifikasi kesamaan dengan registry kanonik & alias.
                  </div>
                )}

                <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Sumber Data Terdaftar ({sources.length})
                  </div>
                  {sources.map((s) => (
                    <div key={s.id} className="flex justify-between">
                      <span>
                        {s.name} ({s.authority_type})
                      </span>
                      <span className="font-mono">Rel {Math.round((s.reliability_score || 0.9) * 100)}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          </div>

          {/* Cross-Module Integration Panel */}
          <Panel
            title="Integrasi Pengetahuan Lintas Modul EIOS"
            subtitle="Konteks Knowledge Graph yang disuntikkan ke Macro Transmission Map, Scenario Lab, Sensitivity Matrix & AI Copilot"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {[
                { key: 'transmission-map', title: 'Macro Transmission Map', center: 'econ-transmission-map' as CenterId },
                { key: 'scenario-lab', title: 'Economic Scenario Lab', center: 'econ-scenario-lab' as CenterId },
                { key: 'sensitivity-matrix', title: 'Sensitivity Matrix', center: 'econ-sensitivity-matrix' as CenterId },
                { key: 'ai-copilot', title: 'AI Research Copilot', center: 'ai-analyst' as CenterId },
              ].map((mod) => {
                const ctx = crossModuleCtx[mod.key];
                return (
                  <div
                    key={mod.key}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{mod.title}</span>
                        <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      </div>
                      <div className="mt-1.5 text-[11px] font-mono text-slate-500">
                        {ctx?.entities?.length || 0} entitas · {ctx?.relationships?.length || 0} relasi terhubung
                      </div>
                      <div className="mt-2 space-y-1">
                        {(ctx?.relationships || []).slice(0, 3).map((r: any) => (
                          <div key={r.id} className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                            {r.from} → {r.to} ({r.type})
                          </div>
                        ))}
                      </div>
                    </div>
                    {onNavigate && (
                      <button
                        onClick={() => onNavigate(mod.center)}
                        className="mt-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Buka Modul
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADD CANONICAL ENTITY WITH LIVE DUPLICATE WARNING               */}
      {/* ===================================================================== */}
      {showAddEntity && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 shadow-2xl space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Tambah Entitas Kanonik Baru
              </h3>
              <button
                onClick={() => setShowAddEntity(false)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Tutup
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Nama Entitas</label>
                <input
                  type="text"
                  value={newEntName}
                  onChange={(e) => setNewEntName(e.target.value)}
                  placeholder="Contoh: PT Logam Nusantara atau Pelabuhan Trisakti"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>

              {duplicateMatches.length > 0 && (
                <div className="p-2.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-[11px]">
                  <div className="font-semibold">Peringatan Kemungkinan Duplikasi:</div>
                  {duplicateMatches.slice(0, 2).map((m) => (
                    <div key={m.canonicalEntityId} className="mt-0.5">
                      • Cocok dengan <strong>{m.name}</strong> ({m.canonicalCode}) — Kemiripan {Math.round(m.similarity * 100)}%
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Domain (1–8)</label>
                  <select
                    value={newEntDomain}
                    onChange={(e) => setNewEntDomain(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    {DOMAIN_META.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Subtipe</label>
                  <select
                    value={newEntSubtype}
                    onChange={(e) => setNewEntSubtype(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    {subtypeOptions.map((st) => (
                      <option key={st.subtype_code} value={st.subtype_code}>
                        {st.subtype_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Kode Negara (ISO3)</label>
                  <input
                    type="text"
                    value={newEntCountry}
                    onChange={(e) => setNewEntCountry(e.target.value.toUpperCase())}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Alias (pisahkan koma)</label>
                  <input
                    type="text"
                    value={newEntAliases}
                    onChange={(e) => setNewEntAliases(e.target.value)}
                    placeholder="Alias A, Alias B"
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              {duplicateMatches.length > 0 && (
                <button
                  onClick={() => handleCreateEntity(true)}
                  disabled={busyAction}
                  className="px-3 py-1.5 rounded border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-medium whitespace-nowrap"
                >
                  Paksa Buat Entitas Baru
                </button>
              )}
              <button
                onClick={() => handleCreateEntity(false)}
                disabled={busyAction || !newEntName.trim()}
                className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
              >
                {duplicateMatches.length > 0 ? 'Resolve ke Kanonik / Simpan' : 'Simpan Entitas Kanonik'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADD VALIDATED TEMPORAL RELATIONSHIP                            */}
      {/* ===================================================================== */}
      {showAddRel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleCreateRelationship}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Tambah Relasi Temporal Tervalidasi
              </h3>
              <button
                type="button"
                onClick={() => setShowAddRel(false)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Tutup
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Entitas Sumber</label>
                  <select
                    value={newRelSource}
                    onChange={(e) => setNewRelSource(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    {(knowledgeGraph.entities || []).map((e: any) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Entitas Target</label>
                  <select
                    value={newRelTarget}
                    onChange={(e) => setNewRelTarget(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    {(knowledgeGraph.entities || []).map((e: any) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Controlled Relationship Type</label>
                  <select
                    value={newRelType}
                    onChange={(e) => setNewRelType(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    {relationshipTypes.map((rt) => (
                      <option key={rt.type_code} value={rt.type_code}>
                        {rt.type_code} {rt.requires_evidence ? '(Wajib Bukti)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Sumber Otoritas</label>
                  <select
                    value={newRelSourceId}
                    onChange={(e) => setNewRelSourceId(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Bobot (0–1)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    max="1"
                    value={newRelWeight}
                    onChange={(e) => setNewRelWeight(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Polaritas</label>
                  <select
                    value={newRelPolarity}
                    onChange={(e) => setNewRelPolarity(e.target.value as any)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="POSITIVE">POSITIVE</option>
                    <option value="NEGATIVE">NEGATIVE</option>
                    <option value="NEUTRAL">NEUTRAL</option>
                    <option value="NON_LINEAR">NON_LINEAR</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Lag (Bulan)</label>
                  <input
                    type="number"
                    min="0"
                    max="36"
                    value={newRelLag}
                    onChange={(e) => setNewRelLag(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Valid Dari</label>
                  <input
                    type="date"
                    value={newRelValidFrom}
                    onChange={(e) => setNewRelValidFrom(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Valid Hingga (Opsional)</label>
                  <input
                    type="date"
                    value={newRelValidTo}
                    onChange={(e) => setNewRelValidTo(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Metodologi & Bukti Empiris {requiresCausalEvidence && <span className="text-rose-500">* (Wajib untuk {newRelType})</span>}
                </label>
                <textarea
                  rows={2}
                  value={newRelMethodology}
                  onChange={(e) => setNewRelMethodology(e.target.value)}
                  required={requiresCausalEvidence}
                  placeholder={
                    requiresCausalEvidence
                      ? 'Wajib menjelaskan metode regresi/audit empiris (min. 8 karakter)...'
                      : 'Catatan opsional hubungan atau sumber kontrak...'
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAddRel(false)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
              >
                Validasi & Simpan Relasi
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
