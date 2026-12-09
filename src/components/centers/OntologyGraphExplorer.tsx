import React, { useEffect, useState, useCallback } from 'react';
import { GitBranch, RotateCcw } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { CenterId, PersonaRole } from '../../types/eios';
import { FeedbackBanner, LoadingState, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';

interface Props {
  entityId: string;
  role: PersonaRole;
  onNavigate: (center: CenterId) => void;
}

const DOMAIN_COLORS: Record<string, string> = {
  LegalEntity: '#0284c7',
  CostCenter: '#0d9488',
  Budget: '#2563eb',
  PurchaseRequisition: '#7c3aed',
  PurchaseOrder: '#9333ea',
  Supplier: '#db2777',
  Invoice: '#ea580c',
  JournalEntry: '#16a34a',
  FixedAsset: '#d97706',
  LeaseContract: '#0891b2',
  BankAccount: '#059669',
  TaxFiling: '#4f46e5',
  EnterpriseRisk: '#dc2626',
  ExecutiveInsight: '#0369a1',
  ExecutiveDecision: '#1d4ed8',
  MacroVariable: '#0284c7',
  EnterpriseDomain: '#10b981',
};

const TYPE_TO_CENTER: Record<string, CenterId> = {
  LegalEntity: 'financial',
  CostCenter: 'cost',
  Budget: 'budget',
  PurchaseRequisition: 'procurement',
  PurchaseOrder: 'procurement',
  Supplier: 'procurement',
  Invoice: 'financial',
  JournalEntry: 'financial',
  FixedAsset: 'fixed-assets',
  LeaseContract: 'leases',
  BankAccount: 'treasury',
  TaxFiling: 'tax',
  EnterpriseRisk: 'risk',
  ExecutiveInsight: 'executive',
  ExecutiveDecision: 'executive',
  MacroVariable: 'econ-overview',
  EnterpriseDomain: 'econ-impact-market',
};

export function OntologyGraphExplorer({ entityId, role, onNavigate }: Props) {
  const [graph, setGraph] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rootFilter, setRootFilter] = useState<{ type?: string; id?: string }>({});
  const [selectedNode, setSelectedNode] = useState<any>(null);

  const loadGraph = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ entityId });
      if (rootFilter.type && rootFilter.id) {
        qs.set('rootType', rootFilter.type);
        qs.set('rootId', rootFilter.id);
      }
      const res = await apiRequest(`/ontology/graph?${qs.toString()}`, { role });
      setGraph(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [entityId, role, rootFilter]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  if (loading && !graph) return <LoadingState label="Memetakan Ontology & Relationship Graph..." />;

  const nodes: any[] = graph?.nodes || [];
  const edges: any[] = graph?.edges || [];

  // Deterministic clean layered SVG layout
  const width = 920;
  const cols = 4;
  const totalRows = Math.max(1, Math.ceil(nodes.length / cols));
  const height = Math.max(460, totalRows * 105 + 40);
  const nodePositions = new Map<string, { x: number; y: number }>();
  nodes.forEach((n, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = 115 + col * ((width - 230) / Math.max(1, cols - 1));
    const y = 70 + row * ((height - 130) / Math.max(1, totalRows - 1));
    nodePositions.set(n.key, { x, y });
  });

  const relatedEdges = selectedNode
    ? edges.filter(
        (e) =>
          `${e.source_type}:${e.source_id}` === selectedNode.key ||
          `${e.target_type}:${e.target_id}` === selectedNode.key
      )
    : edges;

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Platform · Enterprise Ontology & Graph"
        title="Ontology Explorer & Relationship Graph"
        subtitle="Telusuri relasi objek lintas domain (multi-hop) dari entitas, anggaran, pengadaan, aset, pajak hingga risiko."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {nodes.slice(0, 2).map((n) => (
              <button
                key={n.key}
                onClick={() => setRootFilter({ type: n.type, id: n.id })}
                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Fokus: {n.label.length > 18 ? `${n.label.slice(0, 16)}…` : n.label}
              </button>
            ))}
            <button
              onClick={() => {
                setRootFilter({});
                setSelectedNode(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-sky-700 hover:bg-sky-800 text-white whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        }
      />

      {error && <FeedbackBanner type="error" message={error} onClose={() => setError(null)} />}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <Panel
          className="xl:col-span-8"
          title="Interactive Relationship Graph"
          subtitle={`${nodes.length} Objek Terhubung · ${edges.length} Relasi Lintas Domain (Klik node untuk inspeksi)`}
        >
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-[#0B1120]">
            {nodes.length === 0 ? (
              <div className="h-[320px] flex flex-col items-center justify-center gap-3 px-6 text-center">
                <GitBranch className="w-7 h-7 text-slate-400" />
                <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Belum ada objek bisnis terhubung di Ontology Graph
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                  Tambahkan entitas hukum, anggaran, pengadaan, aset, atau risiko melalui Modul Input Data untuk memvisualisasikan relasi lintas domain.
                </p>
                <button
                  onClick={() => onNavigate('data-input')}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-700 hover:bg-sky-800 text-white"
                >
                  Buka Modul Input Data
                </button>
              </div>
            ) : (
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[720px] h-[440px]">
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="26" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
                </marker>
              </defs>
              {edges.map((e) => {
                const s = nodePositions.get(`${e.source_type}:${e.source_id}`);
                const t = nodePositions.get(`${e.target_type}:${e.target_id}`);
                if (!s || !t) return null;
                const isHighlighted =
                  !selectedNode ||
                  `${e.source_type}:${e.source_id}` === selectedNode.key ||
                  `${e.target_type}:${e.target_id}` === selectedNode.key;
                const midX = (s.x + t.x) / 2;
                const midY = (s.y + t.y) / 2;
                return (
                  <g key={e.id} opacity={isHighlighted ? 1 : 0.18}>
                    <line
                      x1={s.x}
                      y1={s.y}
                      x2={t.x}
                      y2={t.y}
                      stroke={isHighlighted && selectedNode ? '#0284c7' : '#64748b'}
                      strokeWidth={isHighlighted && selectedNode ? 1.8 : 1.1}
                      markerEnd="url(#arrow)"
                    />
                    <text
                      x={midX}
                      y={midY - 4}
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
                    >
                      {e.relationship_type}
                    </text>
                  </g>
                );
              })}
              {nodes.map((n) => {
                const pos = nodePositions.get(n.key);
                if (!pos) return null;
                const color = DOMAIN_COLORS[n.type] || '#475569';
                const isSelected = selectedNode?.key === n.key;
                return (
                  <g
                    key={n.key}
                    transform={`translate(${pos.x},${pos.y})`}
                    onClick={() => setSelectedNode(n)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={-84}
                      y={-22}
                      width={168}
                      height={44}
                      rx={6}
                      fill={isSelected ? color : '#111827'}
                      fillOpacity={isSelected ? 0.18 : 0.92}
                      stroke={color}
                      strokeWidth={isSelected ? 2.4 : 1.3}
                    />
                    <text x={0} y={-5} textAnchor="middle" fill={color} className="text-[9px] font-mono font-semibold">
                      {n.type} ({n.id})
                    </text>
                    <text x={0} y={11} textAnchor="middle" fill="#e2e8f0" className="text-[10px] font-medium">
                      {n.label.length > 24 ? `${n.label.slice(0, 22)}…` : n.label}
                    </text>
                  </g>
                );
              })}
            </svg>
            )}
          </div>
        </Panel>

        <Panel
          className="xl:col-span-4"
          title={selectedNode ? `Inspeksi Objek: ${selectedNode.id}` : 'Detail Relasi & Provenance'}
          subtitle={selectedNode ? `${selectedNode.type} · ${selectedNode.label}` : 'Pilih node pada graph atau tinjau semua relasi'}
          rightSlot={
            selectedNode && TYPE_TO_CENTER[selectedNode.type] ? (
              <button
                onClick={() => onNavigate(TYPE_TO_CENTER[selectedNode.type])}
                className="px-2.5 py-1 text-xs font-medium rounded bg-sky-700 text-white whitespace-nowrap"
              >
                Buka Domain
              </button>
            ) : null
          }
        >
          <div className="space-y-3 max-h-[410px] overflow-y-auto pr-1">
            {selectedNode && (
              <div className="p-3 rounded border border-sky-500/30 bg-sky-500/5 text-xs space-y-1.5">
                <div className="font-mono font-semibold text-sky-700 dark:text-sky-400">{selectedNode.type}</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{selectedNode.label}</div>
                <button
                  onClick={() => setRootFilter({ type: selectedNode.type, id: selectedNode.id })}
                  className="inline-flex items-center gap-1 text-xs text-sky-700 dark:text-sky-400 hover:underline pt-1"
                >
                  <GitBranch className="w-3 h-3" />
                  Filter Graph Multi-Hop dari Objek Ini
                </button>
              </div>
            )}
            {relatedEdges.map((e: any) => (
              <div key={e.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{e.relationship_type}</span>
                  <StatusLabel status={e.cardinality} tone="info" />
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  {e.source_label} → {e.target_label}
                </div>
                <div className="text-[11px] text-slate-500">
                  {e.domain_bridge} · Sumber: {e.provenance}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Ontology Type Registry */}
      <Panel title="Enterprise Object Type Registry" subtitle="Definisi skema objek bisnis, properti, versi, dan tindakan terotorisasi">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-1.5 px-2 text-left font-medium">Object Type</th>
                <th className="py-1.5 px-2 text-left font-medium">Domain</th>
                <th className="py-1.5 px-2 text-left font-medium">Versi</th>
                <th className="py-1.5 px-2 text-left font-medium">Properti Kunci</th>
                <th className="py-1.5 px-2 text-left font-medium">Actions</th>
                <th className="py-1.5 px-2 text-left font-medium">Deskripsi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {(graph?.ontologyTypes || []).map((ot: any) => (
                <tr key={ot.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-1.5 px-2 font-mono font-semibold text-sky-700 dark:text-sky-400">{ot.type_code}</td>
                  <td className="py-1.5 px-2 text-slate-700 dark:text-slate-300">{ot.domain}</td>
                  <td className="py-1.5 px-2 font-mono">{ot.schema_version}</td>
                  <td className="py-1.5 px-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {(ot.properties || []).join(', ')}
                  </td>
                  <td className="py-1.5 px-2 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                    {(ot.actions || []).join(', ')}
                  </td>
                  <td className="py-1.5 px-2 text-slate-600 dark:text-slate-400 max-w-xs">{ot.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
