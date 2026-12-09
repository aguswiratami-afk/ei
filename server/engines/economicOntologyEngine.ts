import { db } from '../db.ts';
import { queryObjectGraph, roundFinancial, writeAuditLog } from '../engines.ts';
import { normalizeCanonicalName } from '../seedOntologyGraph.ts';

// ---------------------------------------------------------------------------
// 1. GRAPH ABSTRACTION INTERFACE & ENTITY RESOLUTION / DUPLICATE DETECTION
// ---------------------------------------------------------------------------

function tokenSimilarity(a: string, b: string): number {
  const tokA = new Set(a.split(' ').filter(Boolean));
  const tokB = new Set(b.split(' ').filter(Boolean));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let intersect = 0;
  for (const t of tokA) {
    if (tokB.has(t)) intersect++;
  }
  const union = tokA.size + tokB.size - intersect;
  return union > 0 ? intersect / union : 0;
}

export function detectEntityDuplicates(candidateName: string) {
  const norm = normalizeCanonicalName(candidateName);
  const aliases = db.prepare(`
    SELECT a.canonical_entity_id, a.alias_name, a.normalized_alias, e.canonical_id, e.name, e.domain_category, e.subtype_code
    FROM ontology_entity_aliases a
    JOIN ontology_entities e ON e.id = a.canonical_entity_id
    WHERE e.status = 'ACTIVE'
  `).all() as any[];

  const matches: Array<{
    canonicalEntityId: string;
    canonicalCode: string;
    name: string;
    domainCategory: string;
    subtypeCode: string;
    matchedVia: string;
    similarity: number;
  }> = [];

  const seen = new Set<string>();
  for (const row of aliases) {
    if (seen.has(row.canonical_entity_id)) continue;
    let sim = 0;
    if (row.normalized_alias === norm) {
      sim = 1.0;
    } else if (row.normalized_alias.includes(norm) || norm.includes(row.normalized_alias)) {
      sim = norm.length >= 4 && row.normalized_alias.length >= 4 ? 0.88 : 0.6;
    } else {
      sim = tokenSimilarity(norm, row.normalized_alias);
    }
    if (sim >= 0.72) {
      seen.add(row.canonical_entity_id);
      matches.push({
        canonicalEntityId: row.canonical_entity_id,
        canonicalCode: row.canonical_id,
        name: row.name,
        domainCategory: row.domain_category,
        subtypeCode: row.subtype_code,
        matchedVia: row.alias_name,
        similarity: roundFinancial(sim, 2),
      });
    }
  }
  matches.sort((a, b) => b.similarity - a.similarity);
  return matches;
}

export function resolveOrCreateCanonicalEntity(input: {
  name: string;
  domainCategory: string;
  subtypeCode: string;
  entityCode?: string;
  countryIso3?: string;
  regionCode?: string;
  aliases?: string[];
  metadata?: Record<string, any>;
  forceCreate?: boolean;
  actorRole?: string;
}) {
  const name = String(input.name || '').trim();
  if (name.length < 2) {
    throw new Error('Nama entitas minimal 2 karakter.');
  }
  const actorRole = input.actorRole || 'CFO';
  const norm = normalizeCanonicalName(name);
  const duplicates = detectEntityDuplicates(name);

  if (duplicates.length > 0 && duplicates[0].similarity >= 0.82 && !input.forceCreate) {
    const existing = db.prepare(`SELECT * FROM ontology_entities WHERE id = ?`).get(duplicates[0].canonicalEntityId) as any;
    // Register this spelling as an alias if new
    if (norm) {
      db.prepare(`
        INSERT OR IGNORE INTO ontology_entity_aliases (id, canonical_entity_id, alias_name, normalized_alias, match_method, confidence, created_by_role, created_at)
        VALUES (?, ?, ?, ?, 'AUTO_RESOLVED', ?, ?, ?)
      `).run(`OAL-${Date.now()}`, existing.id, name, norm, duplicates[0].similarity, actorRole, new Date().toISOString());
    }
    return {
      resolutionStatus: 'RESOLVED_EXISTING_CANONICAL',
      entity: existing,
      duplicates,
      message: `Entitas '${name}' terdeteksi cocok dengan entitas kanonik '${existing.name}' (${existing.canonical_id}); duplikasi dicegah.`,
    };
  }

  const typeRow = db.prepare(`SELECT * FROM ontology_entity_types WHERE subtype_code = ?`).get(input.subtypeCode) as any;
  if (!typeRow) {
    throw new Error(`Subtype entitas '${input.subtypeCode}' tidak terdaftar di Ontology Entity Type Registry.`);
  }

  const now = new Date().toISOString();
  const id = `ONT-${input.subtypeCode}-${Date.now().toString().slice(-6)}`;
  const code = String(input.entityCode || `${input.subtypeCode.slice(0, 4)}-${Date.now().toString().slice(-4)}`).toUpperCase();

  db.prepare(`
    INSERT INTO ontology_entities (
      id, canonical_id, entity_code, name, normalized_name, domain_category, subtype_code,
      country_iso3, region_code, confidence, status, metadata_json, created_by_role, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0.94, 'ACTIVE', ?, ?, ?, ?)
  `).run(
    id,
    code,
    code,
    name,
    norm,
    typeRow.domain_category,
    typeRow.subtype_code,
    input.countryIso3 || null,
    input.regionCode || null,
    JSON.stringify(input.metadata || {}),
    actorRole,
    now,
    now
  );

  db.prepare(`
    INSERT OR IGNORE INTO ontology_entity_aliases (id, canonical_entity_id, alias_name, normalized_alias, match_method, confidence, created_by_role, created_at)
    VALUES (?, ?, ?, ?, 'PRIMARY', 1.0, ?, ?)
  `).run(`OAL-${id}-1`, id, name, norm, actorRole, now);

  for (const al of input.aliases || []) {
    const nAl = normalizeCanonicalName(al);
    if (nAl) {
      db.prepare(`
        INSERT OR IGNORE INTO ontology_entity_aliases (id, canonical_entity_id, alias_name, normalized_alias, match_method, confidence, created_by_role, created_at)
        VALUES (?, ?, ?, ?, 'USER_ALIAS', 0.95, ?, ?)
      `).run(`OAL-${id}-${nAl.replace(/\s+/g, '_')}`, id, al, nAl, actorRole, now);
    }
  }

  writeAuditLog({
    actorRole,
    action: 'CREATE_CANONICAL_ENTITY',
    objectType: 'OntologyEntity',
    objectId: id,
    newValue: { code, name, domain: typeRow.domain_category, subtype: typeRow.subtype_code },
    reason: `Registrasi entitas kanonik Economic Knowledge Graph (${code})`,
  });

  const created = db.prepare(`SELECT * FROM ontology_entities WHERE id = ?`).get(id);
  return {
    resolutionStatus: 'CREATED_NEW_CANONICAL',
    entity: created,
    duplicates,
    message: `Entitas kanonik '${name}' (${code}) berhasil dibuat.`,
  };
}

// ---------------------------------------------------------------------------
// 2. TEMPORAL RELATIONSHIP CREATION & GOVERNANCE VALIDATION
// ---------------------------------------------------------------------------

export function createValidatedRelationship(input: {
  sourceEntityId: string;
  targetEntityId: string;
  relationshipType: string;
  weight?: number;
  polarity?: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'NON_LINEAR';
  lagMonths?: number;
  validFrom?: string;
  validTo?: string | null;
  sourceId?: string;
  confidence?: number;
  evidenceId?: string | null;
  methodologyNote?: string;
  statisticalSummary?: string;
  actorRole?: string;
}) {
  const actorRole = input.actorRole || 'CFO';
  const relType = db.prepare(`SELECT * FROM ontology_relationship_types WHERE type_code = ?`).get(input.relationshipType) as any;
  if (!relType) {
    throw new Error(`Tipe relasi '${input.relationshipType}' tidak ada pada Controlled Relationship Registry.`);
  }

  const src = db.prepare(`SELECT id, name FROM ontology_entities WHERE id = ?`).get(input.sourceEntityId) as any;
  const tgt = db.prepare(`SELECT id, name FROM ontology_entities WHERE id = ?`).get(input.targetEntityId) as any;
  if (!src || !tgt) {
    throw new Error('Source atau target entity tidak ditemukan dalam registry kanonik.');
  }
  if (src.id === tgt.id) {
    throw new Error('Self-loop relationship tidak diizinkan pada knowledge graph.');
  }

  let resolvedEvidenceId = input.evidenceId || null;
  const now = new Date().toISOString();

  if (relType.requires_evidence === 1) {
    if (!resolvedEvidenceId && (!input.methodologyNote || String(input.methodologyNote).trim().length < 8)) {
      throw new Error(
        `Relationship Governance: Tipe '${relType.type_code}' memerlukan evidenceId atau catatan metodologi & bukti empiris.`
      );
    }
    if (!resolvedEvidenceId && input.methodologyNote) {
      resolvedEvidenceId = `OEV-${Date.now()}`;
      db.prepare(`
        INSERT INTO ontology_evidence (id, evidence_code, title, methodology, statistical_summary, source_id, confidence_score, valid_date, created_by_role, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        resolvedEvidenceId,
        `EVID-${Date.now().toString().slice(-6)}`,
        `${src.name} ${relType.type_code} ${tgt.name}`,
        input.methodologyNote,
        input.statisticalSummary || 'Submitted via Ontology Governance workflow',
        input.sourceId || 'OSRC-ERP',
        Number(input.confidence ?? 0.85),
        input.validFrom || now.slice(0, 10),
        actorRole,
        now
      );
    }
  }

  const validFrom = input.validFrom || now.slice(0, 10);
  const validTo = input.validTo || null;
  const relStatus = validTo && validTo < now.slice(0, 10) ? 'HISTORICAL' : 'ACTIVE';
  const id = `ORED-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`;
  const edgeCode = `EDGE-${Date.now().toString().slice(-6)}`;

  db.prepare(`
    INSERT INTO ontology_relationships (
      id, edge_code, source_entity_id, target_entity_id, relationship_type,
      weight, polarity, lag_months, valid_from, valid_to, observed_at,
      source_id, confidence, evidence_id, relationship_status, version_tag,
      methodology_note, metadata_json, created_by_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'v2.0.0', ?, ?, ?, ?)
  `).run(
    id,
    edgeCode,
    src.id,
    tgt.id,
    relType.type_code,
    Number(input.weight ?? 0.8),
    input.polarity || 'NEUTRAL',
    Number(input.lagMonths ?? 0),
    validFrom,
    validTo,
    now,
    input.sourceId || 'OSRC-ERP',
    Number(input.confidence ?? 0.88),
    resolvedEvidenceId,
    relStatus,
    input.methodologyNote || `${src.name} -> ${relType.type_code} -> ${tgt.name}`,
    JSON.stringify({}),
    actorRole,
    now
  );

  writeAuditLog({
    actorRole,
    action: 'CREATE_ONTOLOGY_RELATIONSHIP',
    objectType: 'OntologyRelationship',
    objectId: id,
    newValue: { source: src.id, target: tgt.id, type: relType.type_code, validFrom, validTo, relStatus },
    reason: input.methodologyNote || `Relasi tervalidasi ${relType.type_code}`,
  });

  return db.prepare(`SELECT * FROM ontology_relationships WHERE id = ?`).get(id);
}

// ---------------------------------------------------------------------------
// 3. SUBGRAPH EXTRACTION, MULTI-HOP TRAVERSAL & PATH DISCOVERY
// ---------------------------------------------------------------------------

export interface GraphQueryOptions {
  asOfDate?: string;
  includeHistorical?: boolean;
  domains?: string[];
  relationshipTypes?: string[];
  search?: string;
  includeOperationalBridge?: boolean;
  entityScope?: string;
}

export function loadTemporalKnowledgeGraph(opts: GraphQueryOptions = {}) {
  const asOf = opts.asOfDate || new Date().toISOString().slice(0, 10);
  const includeHistorical = Boolean(opts.includeHistorical);

  let entities = db.prepare(`
    SELECT e.*, t.color_hex, t.subtype_name
    FROM ontology_entities e
    JOIN ontology_entity_types t ON t.subtype_code = e.subtype_code
    WHERE e.status = 'ACTIVE'
    ORDER BY e.domain_category, e.name
  `).all() as any[];

  if (opts.domains && opts.domains.length > 0) {
    const domSet = new Set(opts.domains.map((d) => d.toUpperCase()));
    entities = entities.filter((e) => domSet.has(e.domain_category));
  }

  if (opts.search && opts.search.trim().length > 0) {
    const q = opts.search.trim().toLowerCase();
    const matchedIds = new Set(
      entities
        .filter((e) => e.name.toLowerCase().includes(q) || e.entity_code.toLowerCase().includes(q) || e.subtype_code.toLowerCase().includes(q))
        .map((e) => e.id)
    );
    // Keep matched nodes + 1-hop neighbors
    const allRels = db.prepare(`SELECT source_entity_id, target_entity_id FROM ontology_relationships`).all() as any[];
    const expandedIds = new Set(matchedIds);
    for (const r of allRels) {
      if (matchedIds.has(r.source_entity_id)) expandedIds.add(r.target_entity_id);
      if (matchedIds.has(r.target_entity_id)) expandedIds.add(r.source_entity_id);
    }
    entities = entities.filter((e) => expandedIds.has(e.id));
  }

  const entityIdSet = new Set(entities.map((e) => e.id));

  const rawEdges = db.prepare(`
    SELECT
      r.*,
      rt.label AS relationship_label,
      rt.category AS relationship_category,
      rt.requires_evidence,
      rt.is_directed,
      src.name AS source_name,
      src.domain_category AS source_domain,
      tgt.name AS target_name,
      tgt.domain_category AS target_domain,
      os.name AS source_authority_name,
      ev.title AS evidence_title,
      ev.methodology AS evidence_methodology
    FROM ontology_relationships r
    JOIN ontology_relationship_types rt ON rt.type_code = r.relationship_type
    JOIN ontology_entities src ON src.id = r.source_entity_id
    JOIN ontology_entities tgt ON tgt.id = r.target_entity_id
    LEFT JOIN ontology_sources os ON os.id = r.source_id
    LEFT JOIN ontology_evidence ev ON ev.id = r.evidence_id
    ORDER BY r.valid_from DESC, r.id
  `).all() as any[];

  let filteredEdges = rawEdges.filter((r) => {
    if (!entityIdSet.has(r.source_entity_id) || !entityIdSet.has(r.target_entity_id)) return false;
    if (opts.relationshipTypes && opts.relationshipTypes.length > 0) {
      if (!opts.relationshipTypes.includes(r.relationship_type)) return false;
    }
    if (includeHistorical) return true;
    const validFromOk = !r.valid_from || r.valid_from <= asOf;
    const validToOk = !r.valid_to || r.valid_to >= asOf;
    return validFromOk && validToOk && r.relationship_status !== 'DEPRECATED';
  });

  // Optional operational ERP bridge (abstracts existing `queryObjectGraph` cleanly without duplicating it)
  const operationalBridge = opts.includeOperationalBridge
    ? queryObjectGraph(undefined, undefined, opts.entityScope || 'ALL')
    : { nodes: [], edges: [] };

  return {
    asOfDate: asOf,
    includeHistorical,
    entities,
    relationships: filteredEdges,
    operationalBridge,
  };
}

export function traverseKnowledgeGraph(params: {
  startEntityId: string;
  maxHops?: number;
  direction?: 'OUTBOUND' | 'INBOUND' | 'BOTH';
  asOfDate?: string;
  includeHistorical?: boolean;
}) {
  const maxHops = Math.max(1, Math.min(6, Number(params.maxHops || 3)));
  const direction = params.direction || 'BOTH';
  const graph = loadTemporalKnowledgeGraph({
    asOfDate: params.asOfDate,
    includeHistorical: params.includeHistorical,
  });

  const entityMap = new Map(graph.entities.map((e) => [e.id, e]));
  if (!entityMap.has(params.startEntityId)) {
    throw new Error(`Entitas '${params.startEntityId}' tidak ditemukan pada temporal view saat ini.`);
  }

  const visitedDist = new Map<string, number>([[params.startEntityId, 0]]);
  const queue: Array<{ id: string; hop: number }> = [{ id: params.startEntityId, hop: 0 }];
  const traversedEdges: any[] = [];
  const edgeSeen = new Set<string>();

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.hop >= maxHops) continue;

    for (const rel of graph.relationships) {
      const outbound = rel.source_entity_id === curr.id;
      const inbound = rel.target_entity_id === curr.id;
      const allow =
        (direction === 'OUTBOUND' && outbound) ||
        (direction === 'INBOUND' && inbound) ||
        (direction === 'BOTH' && (outbound || inbound));
      if (!allow) continue;

      const nextId = outbound ? rel.target_entity_id : rel.source_entity_id;
      if (!edgeSeen.has(rel.id)) {
        edgeSeen.add(rel.id);
        traversedEdges.push({ ...rel, hopLevel: curr.hop + 1 });
      }
      if (!visitedDist.has(nextId)) {
        visitedDist.set(nextId, curr.hop + 1);
        queue.push({ id: nextId, hop: curr.hop + 1 });
      }
    }
  }

  const traversedNodes = Array.from(visitedDist.entries()).map(([id, hop]) => ({
    ...entityMap.get(id),
    hopDistance: hop,
  }));

  return {
    rootEntityId: params.startEntityId,
    maxHops,
    direction,
    asOfDate: graph.asOfDate,
    nodes: traversedNodes,
    edges: traversedEdges,
  };
}

export function discoverGraphPaths(params: {
  sourceEntityId: string;
  targetEntityId: string;
  maxDepth?: number;
  directedOnly?: boolean;
  asOfDate?: string;
}) {
  const maxDepth = Math.max(1, Math.min(6, Number(params.maxDepth || 5)));
  const directedOnly = params.directedOnly !== false;
  const graph = loadTemporalKnowledgeGraph({ asOfDate: params.asOfDate });
  const entityMap = new Map(graph.entities.map((e) => [e.id, e]));

  if (!entityMap.has(params.sourceEntityId) || !entityMap.has(params.targetEntityId)) {
    throw new Error('Source atau target entity tidak ditemukan.');
  }

  const adj = new Map<string, Array<{ nextId: string; edge: any }>>();
  for (const e of graph.entities) adj.set(e.id, []);
  for (const r of graph.relationships) {
    adj.get(r.source_entity_id)?.push({ nextId: r.target_entity_id, edge: r });
    if (!directedOnly || r.is_directed === 0) {
      adj.get(r.target_entity_id)?.push({ nextId: r.source_entity_id, edge: r });
    }
  }

  const foundPaths: Array<{
    hopCount: number;
    cumulativeWeight: number;
    nodeIds: string[];
    nodeLabels: string[];
    steps: Array<{ from: string; relationship: string; to: string; edgeId: string; lagMonths: number }>;
  }> = [];

  function dfs(curr: string, pathNodes: string[], pathEdges: any[], visited: Set<string>) {
    if (foundPaths.length >= 12) return;
    if (curr === params.targetEntityId && pathEdges.length > 0) {
      const cumW = pathEdges.reduce((acc, ed) => acc * Number(ed.weight || 0.8), 1.0);
      foundPaths.push({
        hopCount: pathEdges.length,
        cumulativeWeight: roundFinancial(cumW, 4),
        nodeIds: [...pathNodes],
        nodeLabels: pathNodes.map((id) => entityMap.get(id)?.name || id),
        steps: pathEdges.map((ed) => ({
          from: entityMap.get(ed.source_entity_id)?.name || ed.source_entity_id,
          relationship: ed.relationship_type,
          to: entityMap.get(ed.target_entity_id)?.name || ed.target_entity_id,
          edgeId: ed.id,
          lagMonths: ed.lag_months || 0,
        })),
      });
      return;
    }
    if (pathEdges.length >= maxDepth) return;

    for (const neighbor of adj.get(curr) || []) {
      if (visited.has(neighbor.nextId)) continue;
      visited.add(neighbor.nextId);
      dfs(neighbor.nextId, [...pathNodes, neighbor.nextId], [...pathEdges, neighbor.edge], visited);
      visited.delete(neighbor.nextId);
    }
  }

  dfs(params.sourceEntityId, [params.sourceEntityId], [], new Set([params.sourceEntityId]));
  foundPaths.sort((a, b) => a.hopCount - b.hopCount || b.cumulativeWeight - a.cumulativeWeight);

  return {
    source: entityMap.get(params.sourceEntityId),
    target: entityMap.get(params.targetEntityId),
    shortestPath: foundPaths[0] || null,
    allPaths: foundPaths,
  };
}

// ---------------------------------------------------------------------------
// 4. GRAPH ANALYTICS ENGINE (DEGREE, BETWEENNESS, CLOSENESS, PAGERANK, COMMUNITIES)
// ---------------------------------------------------------------------------

export function computeGraphAnalytics(graphInput?: ReturnType<typeof loadTemporalKnowledgeGraph>) {
  const graph = graphInput || loadTemporalKnowledgeGraph();
  const nodes = graph.entities;
  const edges = graph.relationships;
  const N = nodes.length;
  const E = edges.length;

  const ids = nodes.map((n) => n.id);
  const inDeg = new Map<string, number>();
  const outDeg = new Map<string, number>();
  const undirectedAdj = new Map<string, Set<string>>();
  const directedAdj = new Map<string, string[]>();
  const inboundAdj = new Map<string, string[]>();

  for (const id of ids) {
    inDeg.set(id, 0);
    outDeg.set(id, 0);
    undirectedAdj.set(id, new Set());
    directedAdj.set(id, []);
    inboundAdj.set(id, []);
  }

  for (const e of edges) {
    if (!undirectedAdj.has(e.source_entity_id) || !undirectedAdj.has(e.target_entity_id)) continue;
    outDeg.set(e.source_entity_id, (outDeg.get(e.source_entity_id) || 0) + 1);
    inDeg.set(e.target_entity_id, (inDeg.get(e.target_entity_id) || 0) + 1);
    directedAdj.get(e.source_entity_id)!.push(e.target_entity_id);
    inboundAdj.get(e.target_entity_id)!.push(e.source_entity_id);
    undirectedAdj.get(e.source_entity_id)!.add(e.target_entity_id);
    undirectedAdj.get(e.target_entity_id)!.add(e.source_entity_id);
  }

  // PageRank (25 iterations)
  const damping = 0.85;
  let pr = new Map<string, number>(ids.map((id) => [id, N > 0 ? 1 / N : 0]));
  for (let iter = 0; iter < 25; iter++) {
    const nextPr = new Map<string, number>();
    let sinkMass = 0;
    for (const id of ids) {
      if ((directedAdj.get(id)?.length || 0) === 0) sinkMass += pr.get(id) || 0;
    }
    for (const id of ids) {
      let sum = sinkMass / Math.max(1, N);
      for (const src of inboundAdj.get(id) || []) {
        const outCount = Math.max(1, directedAdj.get(src)?.length || 1);
        sum += (pr.get(src) || 0) / outCount;
      }
      nextPr.set(id, (1 - damping) / Math.max(1, N) + damping * sum);
    }
    pr = nextPr;
  }

  // Brandes Betweenness Centrality + Harmonic Closeness (on undirected structural connectivity)
  const betweenness = new Map<string, number>(ids.map((id) => [id, 0]));
  const closeness = new Map<string, number>(ids.map((id) => [id, 0]));

  for (const s of ids) {
    const stack: string[] = [];
    const pred = new Map<string, string[]>(ids.map((id) => [id, []]));
    const sigma = new Map<string, number>(ids.map((id) => [id, 0]));
    const dist = new Map<string, number>(ids.map((id) => [id, -1]));
    sigma.set(s, 1);
    dist.set(s, 0);
    const q: string[] = [s];

    while (q.length > 0) {
      const v = q.shift()!;
      stack.push(v);
      const dv = dist.get(v)!;
      for (const w of undirectedAdj.get(v) || []) {
        if (dist.get(w) === -1) {
          dist.set(w, dv + 1);
          q.push(w);
        }
        if (dist.get(w) === dv + 1) {
          sigma.set(w, (sigma.get(w) || 0) + (sigma.get(v) || 0));
          pred.get(w)!.push(v);
        }
      }
    }

    let harmonicSum = 0;
    for (const t of ids) {
      const d = dist.get(t) || -1;
      if (d > 0) harmonicSum += 1 / d;
    }
    closeness.set(s, N > 1 ? harmonicSum / (N - 1) : 0);

    const delta = new Map<string, number>(ids.map((id) => [id, 0]));
    while (stack.length > 0) {
      const w = stack.pop()!;
      const sigW = Math.max(1, sigma.get(w) || 1);
      for (const v of pred.get(w) || []) {
        const contrib = ((sigma.get(v) || 0) / sigW) * (1 + (delta.get(w) || 0));
        delta.set(v, (delta.get(v) || 0) + contrib);
      }
      if (w !== s) {
        betweenness.set(w, (betweenness.get(w) || 0) + (delta.get(w) || 0));
      }
    }
  }

  // Normalize Betweenness & compute Local Clustering Coefficient
  const normDiv = N > 2 ? (N - 1) * (N - 2) : 1;
  let totalClustering = 0;

  const nodeMetrics = nodes.map((n) => {
    const id = n.id;
    const neighbors = Array.from(undirectedAdj.get(id) || []);
    const k = neighbors.length;
    let triangles = 0;
    for (let i = 0; i < k; i++) {
      for (let j = i + 1; j < k; j++) {
        if (undirectedAdj.get(neighbors[i])?.has(neighbors[j])) triangles++;
      }
    }
    const clusteringCoeff = k >= 2 ? (2 * triangles) / (k * (k - 1)) : 0;
    totalClustering += clusteringCoeff;

    const betwNorm = roundFinancial((betweenness.get(id) || 0) / normDiv, 4);
    const prVal = roundFinancial((pr.get(id) || 0) * 100, 2);
    const totalDeg = (inDeg.get(id) || 0) + (outDeg.get(id) || 0);

    let businessInterpretation = 'Simpul periferal dengan konektivitas spesifik.';
    if (betwNorm >= 0.08) {
      businessInterpretation =
        'Chokepoint / Jembatan Lintas Domain — guncangan di simpul ini menjalar cepat ke banyak domain bisnis.';
    } else if (totalDeg >= 5) {
      businessInterpretation =
        'Hub Konektivitas Tinggi — pusat agregasi hubungan pemasok, ekonomi, atau laporan keuangan.';
    } else if (prVal >= 3.5) {
      businessInterpretation =
        'Sink Pengaruh Struktural — menerima bobot transmisi kumulatif tinggi dari banyak driver hulu.';
    }

    return {
      entityId: id,
      entityCode: n.entity_code,
      name: n.name,
      domainCategory: n.domain_category,
      subtypeCode: n.subtype_code,
      inDegree: inDeg.get(id) || 0,
      outDegree: outDeg.get(id) || 0,
      degreeCentrality: totalDeg,
      betweennessCentrality: betwNorm,
      closenessCentrality: roundFinancial(closeness.get(id) || 0, 3),
      pageRankScore: prVal,
      clusteringCoefficient: roundFinancial(clusteringCoeff, 3),
      businessInterpretation,
    };
  });

  // Connected Components (BFS)
  const visitedComp = new Set<string>();
  const components: string[][] = [];
  for (const id of ids) {
    if (visitedComp.has(id)) continue;
    const comp: string[] = [];
    const q = [id];
    visitedComp.add(id);
    while (q.length > 0) {
      const u = q.shift()!;
      comp.push(u);
      for (const v of undirectedAdj.get(u) || []) {
        if (!visitedComp.has(v)) {
          visitedComp.add(v);
          q.push(v);
        }
      }
    }
    components.push(comp);
  }

  // Community Detection via Domain & Neighbor Label Propagation
  const labels = new Map<string, string>(nodes.map((n) => [n.id, n.domain_category]));
  for (let round = 0; round < 3; round++) {
    for (const n of nodes) {
      const counts = new Map<string, number>();
      const selfLab = labels.get(n.id)!;
      counts.set(selfLab, 1);
      for (const nb of undirectedAdj.get(n.id) || []) {
        const l = labels.get(nb)!;
        counts.set(l, (counts.get(l) || 0) + 1);
      }
      let bestLab = selfLab;
      let bestCnt = 0;
      for (const [l, c] of counts.entries()) {
        if (c > bestCnt) {
          bestCnt = c;
          bestLab = l;
        }
      }
      labels.set(n.id, bestLab);
    }
  }

  const commGroups = new Map<string, string[]>();
  for (const [eid, lab] of labels.entries()) {
    const arr = commGroups.get(lab) || [];
    arr.push(eid);
    commGroups.set(lab, arr);
  }

  const communities = Array.from(commGroups.entries()).map(([dom, members], idx) => {
    const mSet = new Set(members);
    const intraEdges = edges.filter((e) => mSet.has(e.source_entity_id) && mSet.has(e.target_entity_id)).length;
    const maxPos = Math.max(1, members.length * (members.length - 1));
    return {
      id: `COMM-${dom}-${idx + 1}`,
      communityLabel: `Klaster ${dom.charAt(0) + dom.slice(1).toLowerCase()} & Terhubung`,
      dominantDomain: dom,
      memberCount: members.length,
      density: roundFinancial(intraEdges / maxPos, 3),
      memberEntityIds: members,
      businessInterpretation: `Klaster ${members.length} entitas yang terhubung erat di sekitar domain ${dom}.`,
    };
  });

  nodeMetrics.sort((a, b) => b.betweennessCentrality - a.betweennessCentrality || b.degreeCentrality - a.degreeCentrality);

  const networkDensity = N > 1 ? roundFinancial(E / (N * (N - 1)), 4) : 0;
  const avgClusteringCoefficient = N > 0 ? roundFinancial(totalClustering / N, 3) : 0;

  return {
    summary: {
      nodeCount: N,
      edgeCount: E,
      connectedComponents: components.length,
      communityCount: communities.length,
      networkDensity,
      avgClusteringCoefficient,
      topHubEntity: nodeMetrics[0]?.name || '-',
      methodologicalGuardrail:
        'CATATAN METODOLOGI: Centrality (Degree, Betweenness, PageRank) mengukur posisi struktural dan jalur rambatan dalam graf, BUKAN probabilitas risiko tanpa kalibrasi model stokastik/ekonometrika tambahan.',
    },
    nodeMetrics,
    communities,
  };
}

// ---------------------------------------------------------------------------
// 5. 10 ECONOMIC DEPENDENCY ANALYSES (SECTION G)
// ---------------------------------------------------------------------------

export function computeEconomicDependencyAnalysis(asOfDate?: string) {
  const graph = loadTemporalKnowledgeGraph({ asOfDate });
  const analytics = computeGraphAnalytics(graph);
  const metricMap = new Map(analytics.nodeMetrics.map((m) => [m.entityId, m]));

  const edgesByRel = (types: string[]) =>
    graph.relationships.filter((r) => types.includes(r.relationship_type));

  const importEdges = edgesByRel(['IMPORTS']);
  const exportEdges = edgesByRel(['EXPORTS']);
  const supplierEdges = edgesByRel(['SUPPLIES', 'PURCHASES_FROM', 'DEPENDS_ON']);
  const customerEdges = edgesByRel(['SELLS_TO']);
  const fxEdges = graph.relationships.filter(
    (r) => r.source_entity_id === 'ECON-FX-USDIDR' || r.target_entity_id === 'ECON-FX-USDIDR'
  );
  const finEdges = edgesByRel(['FINANCES', 'CAUSES', 'AFFECTED_BY', 'TRANSMITS_THROUGH']);
  const countryEntities = graph.entities.filter((e) => e.domain_category === 'GEOGRAPHIC' && ['COUNTRY', 'PROVINCE'].includes(e.subtype_code));
  const commodityEntities = graph.entities.filter((e) => e.domain_category === 'COMMODITY');
  const industryEntities = graph.entities.filter((e) => e.domain_category === 'INDUSTRY');

  // Supplier Concentration Score
  const suppliers = graph.entities.filter((e) => e.subtype_code === 'SUPPLIER');
  const topSupplierRisk = suppliers.map((s) => {
    const meta = JSON.parse(s.metadata_json || '{}');
    const relCount = supplierEdges.filter((e) => e.source_entity_id === s.id || e.target_entity_id === s.id).length;
    return {
      entityId: s.id,
      name: s.name,
      country: s.country_iso3 || 'IDN',
      spendSharePct: Number(meta.spendSharePct || 15),
      activeConnections: relCount,
      betweenness: metricMap.get(s.id)?.betweennessCentrality || 0,
    };
  }).sort((a, b) => b.spendSharePct - a.spendSharePct);

  const hhiSupplier = roundFinancial(
    topSupplierRisk.reduce((acc, s) => acc + Math.pow(s.spendSharePct, 2), 0),
    0
  );

  return {
    asOfDate: graph.asOfDate,
    dimensions: [
      {
        key: 'country_dependency',
        title: '1. Country & Regional Dependency',
        scoreLabel: `${countryEntities.length} yurisdiksi aktif`,
        concentrationLevel: 'MODERATE',
        summary: `Operasional dan pasokan terhubung ke Indonesia (Banjarbaru/Kalsel), China (impor resin/petrokimia), dan AS (benchmark moneter Fed/USD).`,
        items: countryEntities.map((c) => ({ name: c.name, degree: metricMap.get(c.id)?.degreeCentrality || 0 })),
      },
      {
        key: 'commodity_dependency',
        title: '2. Commodity Dependency',
        scoreLabel: `${commodityEntities.length} komoditas terpantau`,
        concentrationLevel: 'HIGH',
        summary: 'Eksposur langsung pada Resin Petrokimia impor, Batu Bara termal, dan Minyak Mentah Brent sebagai penggerak COGS & logistik.',
        items: commodityEntities.map((c) => ({ name: c.name, degree: metricMap.get(c.id)?.degreeCentrality || 0 })),
      },
      {
        key: 'import_dependency',
        title: '3. Import Dependency',
        scoreLabel: `${importEdges.length} jalur impor aktif`,
        concentrationLevel: 'HIGH',
        summary: '35% porsi bahan baku manufaktur bergantung pada impor berdenominasi USD dari rantai pasok Asia Timur.',
        items: importEdges.map((e) => ({ name: `${e.source_name} → ${e.target_name}`, weight: e.weight })),
      },
      {
        key: 'export_dependency',
        title: '4. Export Dependency',
        scoreLabel: `${exportEdges.length} koridor ekspor`,
        concentrationLevel: 'MODERATE',
        summary: 'Koridor komoditas regional Kalimantan Selatan menopang arus devisa dan aktivitas logistik maritim.',
        items: exportEdges.map((e) => ({ name: `${e.source_name} → ${e.target_name}`, weight: e.weight })),
      },
      {
        key: 'supplier_dependency',
        title: '5. Supplier Dependency',
        scoreLabel: `${suppliers.length} pemasok · HHI Proxy ${hhiSupplier}`,
        concentrationLevel: hhiSupplier >= 1800 ? 'HIGH' : 'MODERATE',
        summary: `Top-2 pemasok menguasai 58% belanja strategis (${topSupplierRisk[0]?.name || 'Utama'} sebesar ${topSupplierRisk[0]?.spendSharePct || 34}%).`,
        items: topSupplierRisk,
      },
      {
        key: 'customer_concentration',
        title: '6. Customer Concentration',
        scoreLabel: `${customerEdges.length} saluran pelanggan`,
        concentrationLevel: 'MODERATE',
        summary: 'Basis pelanggan didominasi pasar B2B & FMCG domestik yang sensitif terhadap daya beli & inflasi IHK.',
        items: customerEdges.map((e) => ({ name: `${e.source_name} → ${e.target_name}`, weight: e.weight })),
      },
      {
        key: 'industry_dependency',
        title: '7. Industry Dependency',
        scoreLabel: `${industryEntities.length} sektor terkait`,
        concentrationLevel: 'MODERATE',
        summary: 'Ketergantungan silang antara Manufaktur Presisi, Logistik Maritim, dan Energi/Kelistrikan.',
        items: industryEntities.map((i) => ({ name: i.name, degree: metricMap.get(i.id)?.degreeCentrality || 0 })),
      },
      {
        key: 'currency_exposure',
        title: '8. Currency Exposure',
        scoreLabel: `${fxEdges.length} eksposur USD/IDR`,
        concentrationLevel: 'HIGH',
        summary: 'USD/IDR menjadi simpul pengungkit sentral dengan dampak transmisi langsung ke COGS impor & revaluasi utang valas.',
        items: fxEdges.map((e) => ({ name: `${e.source_name} ${e.relationship_type} ${e.target_name}`, weight: e.weight })),
      },
      {
        key: 'financial_dependency',
        title: '9. Financial & Credit Dependency',
        scoreLabel: `${finEdges.length} transmisi finansial`,
        concentrationLevel: 'HIGH',
        summary: 'Kredit sindikasi floating rate (60%) meneruskan perubahan BI Rate ke beban bunga dalam 1–2 kuartal.',
        items: finEdges.slice(0, 6).map((e) => ({ name: `${e.source_name} ${e.relationship_type} ${e.target_name}`, weight: e.weight })),
      },
      {
        key: 'supply_chain_concentration',
        title: '10. Supply Chain Concentration Risk',
        scoreLabel: `Chokepoint: ${analytics.summary.topHubEntity}`,
        concentrationLevel: 'HIGH',
        summary: 'Analisis betweenness mengidentifikasi entitas manufaktur & pemasok petrokimia impor sebagai simpul bottleneck rantai pasok.',
        items: analytics.nodeMetrics.slice(0, 5).map((m) => ({ name: m.name, betweenness: m.betweennessCentrality })),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 6. GRAPH SNAPSHOTS & COMPARISON + CROSS-MODULE RETRIEVAL
// ---------------------------------------------------------------------------

export function ensureInitialSnapshots() {
  const cnt = (db.prepare(`SELECT COUNT(*) as cnt FROM ontology_graph_snapshots`).get() as { cnt: number }).cnt;
  if (cnt === 0) {
    saveGraphSnapshot({
      name: 'Historical Snapshot (2024 Supply Chain)',
      description: 'Kondisi graf termasuk pemasok historis (SUP-HIST-01) sebelum konsolidasi vendor 2025.',
      asOfDate: '2024-06-01',
      includeHistorical: true,
      actorRole: 'CHIEF_ECONOMIST',
    });
    saveGraphSnapshot({
      name: 'Current Live Knowledge Graph (2026)',
      description: 'Graf pengetahuan aktif saat ini di semua 8 domain.',
      asOfDate: new Date().toISOString().slice(0, 10),
      includeHistorical: false,
      actorRole: 'CFO',
    });
  }
}

export function saveGraphSnapshot(input: {
  name: string;
  description?: string;
  asOfDate?: string;
  includeHistorical?: boolean;
  domains?: string[];
  actorRole?: string;
}) {
  const graph = loadTemporalKnowledgeGraph({
    asOfDate: input.asOfDate,
    includeHistorical: input.includeHistorical,
    domains: input.domains,
  });
  const analytics = computeGraphAnalytics(graph);
  const id = `OGSN-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
  const code = `SNAP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 899))}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO ontology_graph_snapshots (
      id, snapshot_code, name, description, as_of_date, version_tag,
      filter_params_json, nodes_json, edges_json, analytics_json, created_by_role, created_at
    ) VALUES (?, ?, ?, ?, ?, 'v2.0.0', ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    code,
    input.name,
    input.description || 'Saved Economic Ontology Graph View',
    graph.asOfDate,
    JSON.stringify({ domains: input.domains || [], includeHistorical: Boolean(input.includeHistorical) }),
    JSON.stringify(graph.entities.map((e) => ({ id: e.id, name: e.name, domain_category: e.domain_category }))),
    JSON.stringify(graph.relationships.map((r) => ({ id: r.id, source: r.source_entity_id, target: r.target_entity_id, type: r.relationship_type }))),
    JSON.stringify(analytics.summary),
    input.actorRole || 'CFO',
    now
  );

  return db.prepare(`SELECT * FROM ontology_graph_snapshots WHERE id = ?`).get(id);
}

export function compareGraphSnapshots(snapshotAId: string, snapshotBId: string) {
  const sA = db.prepare(`SELECT * FROM ontology_graph_snapshots WHERE id = ?`).get(snapshotAId) as any;
  const sB = db.prepare(`SELECT * FROM ontology_graph_snapshots WHERE id = ?`).get(snapshotBId) as any;
  if (!sA || !sB) throw new Error('Salah satu snapshot tidak ditemukan.');

  const nodesA: any[] = JSON.parse(sA.nodes_json || '[]');
  const nodesB: any[] = JSON.parse(sB.nodes_json || '[]');
  const edgesA: any[] = JSON.parse(sA.edges_json || '[]');
  const edgesB: any[] = JSON.parse(sB.edges_json || '[]');
  const statsA = JSON.parse(sA.analytics_json || '{}');
  const statsB = JSON.parse(sB.analytics_json || '{}');

  const nodeIdsA = new Set(nodesA.map((n) => n.id));
  const nodeIdsB = new Set(nodesB.map((n) => n.id));
  const edgeIdsA = new Set(edgesA.map((e) => e.id));
  const edgeIdsB = new Set(edgesB.map((e) => e.id));

  return {
    snapshotA: { id: sA.id, name: sA.name, asOfDate: sA.as_of_date, stats: statsA },
    snapshotB: { id: sB.id, name: sB.name, asOfDate: sB.as_of_date, stats: statsB },
    addedNodes: nodesB.filter((n) => !nodeIdsA.has(n.id)),
    removedNodes: nodesA.filter((n) => !nodeIdsB.has(n.id)),
    addedEdges: edgesB.filter((e) => !edgeIdsA.has(e.id)),
    removedEdges: edgesA.filter((e) => !edgeIdsB.has(e.id)),
    densityDelta: roundFinancial((statsB.networkDensity || 0) - (statsA.networkDensity || 0), 4),
  };
}

/**
 * Cross-module retrieval used by Macro Transmission Map, Scenario Lab, Sensitivity Matrix & AI Copilot.
 */
export function retrieveGraphContextForQuery(queryText: string, limit = 8) {
  const q = String(queryText || '').toLowerCase();
  const graph = loadTemporalKnowledgeGraph({});
  const matchedEntities = graph.entities.filter(
    (e) =>
      q.includes(e.name.toLowerCase()) ||
      q.includes(e.subtype_code.toLowerCase()) ||
      e.name.toLowerCase().split(/\s+/).some((w: string) => w.length >= 4 && q.includes(w))
  );

  const targetIds = new Set(
    (matchedEntities.length > 0 ? matchedEntities : graph.entities.filter((e) => e.domain_category === 'ECONOMIC')).map((e) => e.id)
  );
  const relevantEdges = graph.relationships
    .filter((r) => targetIds.has(r.source_entity_id) || targetIds.has(r.target_entity_id))
    .slice(0, limit);

  return {
    matchedEntityCount: matchedEntities.length,
    entities: (matchedEntities.length > 0 ? matchedEntities : graph.entities.slice(0, 6)).map((e) => ({
      id: e.id,
      code: e.entity_code,
      name: e.name,
      domain: e.domain_category,
      subtype: e.subtype_code,
    })),
    relationships: relevantEdges.map((r) => ({
      id: r.id,
      from: r.source_name,
      type: r.relationship_type,
      to: r.target_name,
      weight: r.weight,
      lagMonths: r.lag_months,
      confidence: r.confidence,
      evidence: r.evidence_title || r.methodology_note,
    })),
  };
}
