import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { queryObjectGraph, writeAuditLog } from '../engines.ts';
import { requireRoleWrite, resolveValidatedRole } from '../middleware/security.ts';
import {
  compareGraphSnapshots,
  computeEconomicDependencyAnalysis,
  computeGraphAnalytics,
  createValidatedRelationship,
  detectEntityDuplicates,
  discoverGraphPaths,
  ensureInitialSnapshots,
  loadTemporalKnowledgeGraph,
  resolveOrCreateCanonicalEntity,
  retrieveGraphContextForQuery,
  saveGraphSnapshot,
  traverseKnowledgeGraph,
} from '../engines/economicOntologyEngine.ts';

export const ontologyRouter = Router();

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

// ---------------------------------------------------------------------------
// 1. UNIFIED GRAPH ENDPOINT (Legacy Compatible + Temporal Knowledge Graph)
// ---------------------------------------------------------------------------

ontologyRouter.get('/graph', (req: Request, res: Response) => {
  try {
    ensureInitialSnapshots();

    const rootType = req.query.rootType ? String(req.query.rootType) : undefined;
    const rootId = req.query.rootId ? String(req.query.rootId) : undefined;
    const entityId = String(req.query.entityId || 'ALL').trim() || 'ALL';

    const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : new Date().toISOString().slice(0, 10);
    const includeHistorical = String(req.query.includeHistorical || 'false') === 'true';
    const domainsRaw = req.query.domains ? String(req.query.domains) : '';
    const domains = domainsRaw ? domainsRaw.split(',').map((d) => d.trim()).filter(Boolean) : undefined;
    const relTypesRaw = req.query.relationshipTypes ? String(req.query.relationshipTypes) : '';
    const relationshipTypes = relTypesRaw ? relTypesRaw.split(',').map((r) => r.trim()).filter(Boolean) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    const includeOperationalBridge = String(req.query.includeOperationalBridge || 'false') === 'true';

    // Preserve legacy `queryObjectGraph` output for OntologyGraphExplorer & existing callers
    const legacyGraph = queryObjectGraph(rootType, rootId, entityId);
    const ontologyTypes = db
      .prepare(`SELECT * FROM ontology_types ORDER BY type_code`)
      .all()
      .map((o: any) => ({
        ...o,
        properties: JSON.parse(o.properties_json),
        actions: JSON.parse(o.actions_json),
      }));

    // Temporal 8-domain Economic Knowledge Graph
    const knowledgeGraph = loadTemporalKnowledgeGraph({
      asOfDate,
      includeHistorical,
      domains,
      relationshipTypes,
      search,
      includeOperationalBridge,
      entityScope: entityId,
    });
    const analytics = computeGraphAnalytics(knowledgeGraph);

    const entityTypes = db.prepare(`SELECT * FROM ontology_entity_types ORDER BY domain_category, subtype_name`).all();
    const relationshipTypesCatalog = db
      .prepare(`SELECT * FROM ontology_relationship_types ORDER BY category, type_code`)
      .all();
    const sources = db.prepare(`SELECT * FROM ontology_sources ORDER BY reliability_score DESC`).all();
    const evidences = db.prepare(`SELECT * FROM ontology_evidence ORDER BY valid_date DESC`).all();
    const snapshots = db
      .prepare(`SELECT id, snapshot_code, name, description, as_of_date, version_tag, analytics_json, created_by_role, created_at FROM ontology_graph_snapshots ORDER BY created_at DESC`)
      .all()
      .map((s: any) => ({ ...s, analytics: JSON.parse(s.analytics_json || '{}') }));
    const versions = db.prepare(`SELECT * FROM ontology_graph_versions ORDER BY created_at DESC`).all();

    res.json({
      ...legacyGraph,
      ontologyTypes,
      knowledgeGraph,
      analytics,
      entityTypes,
      relationshipTypes: relationshipTypesCatalog,
      sources,
      evidences,
      snapshots,
      versions,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat Economic Ontology Graph.' });
  }
});

// ---------------------------------------------------------------------------
// 2. CANONICAL ENTITIES & DATA GOVERNANCE (DEDUPLICATION + ALIAS REGISTRY)
// ---------------------------------------------------------------------------

ontologyRouter.get('/entities', (req: Request, res: Response) => {
  try {
    const domain = req.query.domain ? String(req.query.domain).toUpperCase() : '';
    const subtype = req.query.subtype ? String(req.query.subtype).toUpperCase() : '';
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';

    let rows = db
      .prepare(`
        SELECT
          e.*,
          t.color_hex,
          t.subtype_name,
          (SELECT COUNT(*) FROM ontology_entity_aliases a WHERE a.canonical_entity_id = e.id) AS alias_count,
          (SELECT COUNT(*) FROM ontology_relationships r WHERE (r.source_entity_id = e.id OR r.target_entity_id = e.id) AND r.relationship_status = 'ACTIVE') AS active_edge_count
        FROM ontology_entities e
        JOIN ontology_entity_types t ON t.subtype_code = e.subtype_code
        WHERE e.status = 'ACTIVE'
        ORDER BY e.domain_category, e.name
      `)
      .all() as any[];

    if (domain && domain !== 'ALL') {
      rows = rows.filter((r) => r.domain_category === domain);
    }
    if (subtype && subtype !== 'ALL') {
      rows = rows.filter((r) => r.subtype_code === subtype);
    }
    if (search) {
      rows = rows.filter(
        (r) =>
          r.name.toLowerCase().includes(search) ||
          r.canonical_id.toLowerCase().includes(search) ||
          r.subtype_code.toLowerCase().includes(search)
      );
    }

    const totalAliases = (db.prepare(`SELECT COUNT(*) as cnt FROM ontology_entity_aliases`).get() as { cnt: number }).cnt;
    const totalSources = (db.prepare(`SELECT COUNT(*) as cnt FROM ontology_sources`).get() as { cnt: number }).cnt;

    res.json({
      count: rows.length,
      entities: rows,
      governanceSummary: {
        canonicalEntitiesCount: rows.length,
        totalAliasesRegistered: totalAliases,
        registeredSourcesCount: totalSources,
        deduplicationPolicy: 'Canonical ID + Normalized Token/Alias Matching >= 0.82',
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat daftar entitas ontologi.' });
  }
});

ontologyRouter.get('/entities/:id', (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : undefined;
    const includeHistorical = String(req.query.includeHistorical || 'true') === 'true';

    const entity = db
      .prepare(`
        SELECT e.*, t.color_hex, t.subtype_name, t.description AS subtype_description
        FROM ontology_entities e
        JOIN ontology_entity_types t ON t.subtype_code = e.subtype_code
        WHERE e.id = ?
      `)
      .get(id) as any;

    if (!entity) {
      return res.status(404).json({ error: `Entitas '${id}' tidak ditemukan.` });
    }

    const aliases = db
      .prepare(`SELECT * FROM ontology_entity_aliases WHERE canonical_entity_id = ? ORDER BY confidence DESC`)
      .all(id);
    const attributes = db
      .prepare(`
        SELECT a.*, s.name AS source_name
        FROM ontology_attributes a
        LEFT JOIN ontology_sources s ON s.id = a.source_id
        WHERE a.entity_id = ?
        ORDER BY a.as_of_date DESC
      `)
      .all(id);

    const neighborhood = traverseKnowledgeGraph({
      startEntityId: id,
      maxHops: 2,
      direction: 'BOTH',
      asOfDate,
      includeHistorical,
    });

    const analytics = computeGraphAnalytics();
    const nodeMetric = analytics.nodeMetrics.find((m) => m.entityId === id) || null;

    res.json({
      entity,
      aliases,
      attributes,
      metrics: nodeMetric,
      neighborhood,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat detail entitas.' });
  }
});

ontologyRouter.post('/entities/check-duplicate', (req: Request, res: Response) => {
  try {
    const candidateName = String(req.body?.name || '').trim();
    if (!candidateName) {
      return res.json({ matches: [] });
    }
    const matches = detectEntityDuplicates(candidateName);
    res.json({ candidateName, matches });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal memeriksa duplikasi entitas.' });
  }
});

ontologyRouter.post('/entities', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const result = resolveOrCreateCanonicalEntity({
      name: req.body?.name,
      domainCategory: req.body?.domainCategory,
      subtypeCode: req.body?.subtypeCode,
      entityCode: req.body?.entityCode,
      countryIso3: req.body?.countryIso3,
      regionCode: req.body?.regionCode,
      aliases: Array.isArray(req.body?.aliases) ? req.body.aliases : undefined,
      metadata: req.body?.metadata || {},
      forceCreate: Boolean(req.body?.forceCreate),
      actorRole,
    });

    const status = result.resolutionStatus === 'CREATED_NEW_CANONICAL' ? 201 : 200;
    res.status(status).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mendaftarkan entitas kanonik.' });
  }
});

// ---------------------------------------------------------------------------
// 3. TEMPORAL RELATIONSHIPS & GOVERNANCE VALIDATION
// ---------------------------------------------------------------------------

ontologyRouter.get('/relationships', (req: Request, res: Response) => {
  try {
    const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : new Date().toISOString().slice(0, 10);
    const includeHistorical = String(req.query.includeHistorical || 'false') === 'true';
    const relType = req.query.relationshipType ? String(req.query.relationshipType) : '';

    const graph = loadTemporalKnowledgeGraph({
      asOfDate,
      includeHistorical,
      relationshipTypes: relType && relType !== 'ALL' ? [relType] : undefined,
    });

    res.json({
      asOfDate: graph.asOfDate,
      includeHistorical: graph.includeHistorical,
      count: graph.relationships.length,
      relationships: graph.relationships,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat daftar relasi temporal.' });
  }
});

ontologyRouter.post('/relationships', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const created = createValidatedRelationship({
      sourceEntityId: req.body?.sourceEntityId,
      targetEntityId: req.body?.targetEntityId,
      relationshipType: req.body?.relationshipType,
      weight: req.body?.weight !== undefined ? Number(req.body.weight) : undefined,
      polarity: req.body?.polarity,
      lagMonths: req.body?.lagMonths !== undefined ? Number(req.body.lagMonths) : undefined,
      validFrom: req.body?.validFrom,
      validTo: req.body?.validTo || null,
      sourceId: req.body?.sourceId,
      confidence: req.body?.confidence !== undefined ? Number(req.body.confidence) : undefined,
      evidenceId: req.body?.evidenceId || null,
      methodologyNote: req.body?.methodologyNote,
      statisticalSummary: req.body?.statisticalSummary,
      actorRole,
    });
    res.status(201).json({ relationship: created });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Validasi relasi ontologi gagal.' });
  }
});

// ---------------------------------------------------------------------------
// 4. GRAPH QUERY, MULTI-HOP TRAVERSAL & PATH DISCOVERY
// ---------------------------------------------------------------------------

ontologyRouter.post('/graph/query', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const domains = Array.isArray(req.body?.domains) ? req.body.domains : undefined;
    const relationshipTypes = Array.isArray(req.body?.relationshipTypes) ? req.body.relationshipTypes : undefined;
    const asOfDate = req.body?.asOfDate ? String(req.body.asOfDate) : undefined;
    const includeHistorical = Boolean(req.body?.includeHistorical);
    const search = req.body?.search ? String(req.body.search) : undefined;
    const includeOperationalBridge = Boolean(req.body?.includeOperationalBridge);
    const entityScope = req.body?.entityId ? String(req.body.entityId) : 'ALL';

    const graph = loadTemporalKnowledgeGraph({
      asOfDate,
      includeHistorical,
      domains,
      relationshipTypes,
      search,
      includeOperationalBridge,
      entityScope,
    });
    const analytics = computeGraphAnalytics(graph);

    const qId = `OGQ-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`;
    db.prepare(`
      INSERT INTO ontology_graph_queries (id, query_name, query_type, params_json, result_summary_json, executed_by_role, created_at)
      VALUES (?, ?, 'SUBGRAPH', ?, ?, ?, ?)
    `).run(
      qId,
      `Subgraph Query (${asOfDate || 'LIVE'})`,
      JSON.stringify({ domains, relationshipTypes, asOfDate, includeHistorical, search }),
      JSON.stringify({ nodeCount: graph.entities.length, edgeCount: graph.relationships.length }),
      actorRole,
      new Date().toISOString()
    );

    res.json({ queryId: qId, graph, analytics });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menjalankan graph query.' });
  }
});

ontologyRouter.post('/graph/traverse', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const rootEntityId = String(req.body?.rootEntityId || req.body?.startEntityId || '').trim();
    if (!rootEntityId) {
      return res.status(400).json({ error: 'rootEntityId wajib dipilih untuk graph traversal.' });
    }
    const maxHops = Number(req.body?.maxHops || 3);
    const direction = (req.body?.direction || 'BOTH') as 'OUTBOUND' | 'INBOUND' | 'BOTH';
    const asOfDate = req.body?.asOfDate ? String(req.body.asOfDate) : undefined;
    const includeHistorical = Boolean(req.body?.includeHistorical);

    const result = traverseKnowledgeGraph({
      startEntityId: rootEntityId,
      maxHops,
      direction,
      asOfDate,
      includeHistorical,
    });

    db.prepare(`
      INSERT INTO ontology_graph_queries (id, query_name, query_type, params_json, result_summary_json, executed_by_role, created_at)
      VALUES (?, ?, 'TRAVERSAL', ?, ?, ?, ?)
    `).run(
      `OGQ-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`,
      `Traversal ${maxHops}-Hop (${rootEntityId})`,
      JSON.stringify({ rootEntityId, maxHops, direction, asOfDate }),
      JSON.stringify({ nodeCount: result.nodes.length, edgeCount: result.edges.length }),
      actorRole,
      new Date().toISOString()
    );

    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal melakukan multi-hop traversal.' });
  }
});

ontologyRouter.post('/graph/path', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const sourceEntityId = String(req.body?.sourceEntityId || '').trim();
    const targetEntityId = String(req.body?.targetEntityId || '').trim();
    if (!sourceEntityId || !targetEntityId) {
      return res.status(400).json({ error: 'sourceEntityId dan targetEntityId wajib dipilih.' });
    }
    const maxDepth = Number(req.body?.maxDepth || 5);
    const directedOnly = req.body?.directedOnly !== false;
    const asOfDate = req.body?.asOfDate ? String(req.body.asOfDate) : undefined;

    const result = discoverGraphPaths({
      sourceEntityId,
      targetEntityId,
      maxDepth,
      directedOnly,
      asOfDate,
    });

    db.prepare(`
      INSERT INTO ontology_graph_queries (id, query_name, query_type, params_json, result_summary_json, executed_by_role, created_at)
      VALUES (?, ?, 'SHORTEST_PATH', ?, ?, ?, ?)
    `).run(
      `OGQ-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`,
      `Path ${sourceEntityId} -> ${targetEntityId}`,
      JSON.stringify({ sourceEntityId, targetEntityId, maxDepth, directedOnly }),
      JSON.stringify({ shortestHops: result.shortestPath?.hopCount || 0, totalPaths: result.allPaths.length }),
      actorRole,
      new Date().toISOString()
    );

    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mencari jalur transmisi.' });
  }
});

// ---------------------------------------------------------------------------
// 5. ANALYTICS, 10 DEPENDENCIES, SNAPSHOTS & CROSS-MODULE INTEGRATION
// ---------------------------------------------------------------------------

ontologyRouter.get('/analytics', (req: Request, res: Response) => {
  try {
    const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : undefined;
    const includeHistorical = String(req.query.includeHistorical || 'false') === 'true';
    const domainsRaw = req.query.domains ? String(req.query.domains) : '';
    const domains = domainsRaw ? domainsRaw.split(',').filter(Boolean) : undefined;

    const graph = loadTemporalKnowledgeGraph({ asOfDate, includeHistorical, domains });
    const analytics = computeGraphAnalytics(graph);
    res.json({ asOfDate: graph.asOfDate, ...analytics });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal menghitung metrik graph analytics.' });
  }
});

ontologyRouter.get('/dependencies', (req: Request, res: Response) => {
  try {
    const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : undefined;
    const analysis = computeEconomicDependencyAnalysis(asOfDate);
    res.json(analysis);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal menghitung analisis dependensi ekonomi.' });
  }
});

ontologyRouter.get('/graph/snapshot', (_req: Request, res: Response) => {
  try {
    ensureInitialSnapshots();
    const snapshots = db
      .prepare(`SELECT * FROM ontology_graph_snapshots ORDER BY created_at DESC`)
      .all()
      .map((s: any) => ({
        ...s,
        filterParams: JSON.parse(s.filter_params_json || '{}'),
        analytics: JSON.parse(s.analytics_json || '{}'),
      }));
    res.json({ snapshots });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat daftar snapshot.' });
  }
});

ontologyRouter.post('/graph/snapshot', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const name = String(req.body?.name || `Knowledge Graph Snapshot ${new Date().toISOString().slice(0, 10)}`);
    const snap = saveGraphSnapshot({
      name,
      description: req.body?.description,
      asOfDate: req.body?.asOfDate,
      includeHistorical: Boolean(req.body?.includeHistorical),
      domains: Array.isArray(req.body?.domains) ? req.body.domains : undefined,
      actorRole,
    }) as any;

    writeAuditLog({
      actorRole,
      action: 'SAVE_ONTOLOGY_SNAPSHOT',
      objectType: 'OntologyGraphSnapshot',
      objectId: snap.id,
      newValue: { name: snap.name, asOfDate: snap.as_of_date },
      reason: 'Penyimpanan snapshot temporal Economic Knowledge Graph',
    });

    res.status(201).json({
      snapshot: {
        ...snap,
        analytics: JSON.parse(snap.analytics_json || '{}'),
      },
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menyimpan snapshot graph.' });
  }
});

ontologyRouter.post('/graph/snapshot/compare', (req: Request, res: Response) => {
  try {
    const snapshotAId = String(req.body?.snapshotAId || '').trim();
    const snapshotBId = String(req.body?.snapshotBId || '').trim();
    if (!snapshotAId || !snapshotBId) {
      return res.status(400).json({ error: 'snapshotAId dan snapshotBId wajib dipilih.' });
    }
    const comparison = compareGraphSnapshots(snapshotAId, snapshotBId);
    res.json(comparison);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membandingkan snapshot.' });
  }
});

ontologyRouter.get('/cross-module/:module', (req: Request, res: Response) => {
  try {
    const mod = String(req.params.module || '').toLowerCase();
    const queryMap: Record<string, string> = {
      'transmission-map': 'usd/idr inflation bi rate cogs revenue ebitda',
      'scenario-lab': 'stagflation gdp oil rate scenario',
      'sensitivity-matrix': 'usd/idr commodity inflation interest rate ebitda cash flow',
      'ai-copilot': 'indonesia supply chain currency monetary risk',
      procurement: 'supplier resin coal import concentration',
      treasury: 'debt bi rate cash flow liquidity',
    };
    const context = retrieveGraphContextForQuery(queryMap[mod] || mod, 12);
    res.json({ module: mod, ...context });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat konteks lintas modul.' });
  }
});
