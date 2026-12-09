import { db } from '../db.ts';

export function runOntologyMigrations() {
  db.exec(`
    -- 1. ONTOLOGY ENTITY TYPES (8 DOMAINS: GEOGRAPHIC, ECONOMIC, INDUSTRY, COMMODITY, CORPORATE, FINANCIAL, EVENT, DATA)
    CREATE TABLE IF NOT EXISTS ontology_entity_types (
      id TEXT PRIMARY KEY,
      domain_category TEXT NOT NULL CHECK(domain_category IN ('GEOGRAPHIC','ECONOMIC','INDUSTRY','COMMODITY','CORPORATE','FINANCIAL','EVENT','DATA')),
      subtype_code TEXT UNIQUE NOT NULL,
      subtype_name TEXT NOT NULL,
      color_hex TEXT NOT NULL,
      description TEXT NOT NULL
    );

    -- 2. CANONICAL ENTITY REGISTRY
    CREATE TABLE IF NOT EXISTS ontology_entities (
      id TEXT PRIMARY KEY,
      canonical_id TEXT UNIQUE NOT NULL,
      entity_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      domain_category TEXT NOT NULL CHECK(domain_category IN ('GEOGRAPHIC','ECONOMIC','INDUSTRY','COMMODITY','CORPORATE','FINANCIAL','EVENT','DATA')),
      subtype_code TEXT NOT NULL REFERENCES ontology_entity_types(subtype_code),
      country_iso3 TEXT,
      region_code TEXT,
      source_table TEXT,
      source_record_id TEXT,
      confidence REAL NOT NULL DEFAULT 0.95,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','HISTORICAL','MERGED','DEPRECATED')),
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_by_role TEXT NOT NULL DEFAULT 'SYSTEM',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 3. ENTITY ALIAS REGISTRY (ENTITY RESOLUTION & DEDUPLICATION)
    CREATE TABLE IF NOT EXISTS ontology_entity_aliases (
      id TEXT PRIMARY KEY,
      canonical_entity_id TEXT NOT NULL REFERENCES ontology_entities(id) ON DELETE CASCADE,
      alias_name TEXT NOT NULL,
      normalized_alias TEXT NOT NULL,
      match_method TEXT NOT NULL DEFAULT 'EXACT_NORMALIZED',
      confidence REAL NOT NULL DEFAULT 1.0,
      created_by_role TEXT NOT NULL DEFAULT 'SYSTEM',
      created_at TEXT NOT NULL,
      UNIQUE(normalized_alias)
    );

    -- 4. CONTROLLED RELATIONSHIP TYPE REGISTRY (24+ SEMANTIC RELATIONS + METHOD-BACKED CAUSES)
    CREATE TABLE IF NOT EXISTS ontology_relationship_types (
      type_code TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('SPATIAL','OWNERSHIP','SUPPLY_CHAIN','MARKET','CAUSAL_EVIDENCED','MEASUREMENT','FINANCIAL','REGULATORY')),
      requires_evidence INTEGER NOT NULL DEFAULT 0,
      is_directed INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL
    );

    -- 5. SOURCE ATTRIBUTION REGISTRY
    CREATE TABLE IF NOT EXISTS ontology_sources (
      id TEXT PRIMARY KEY,
      source_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      authority_type TEXT NOT NULL,
      reliability_score REAL NOT NULL DEFAULT 0.9,
      url TEXT,
      created_at TEXT NOT NULL
    );

    -- 6. EVIDENCE & METHODOLOGY REGISTRY
    CREATE TABLE IF NOT EXISTS ontology_evidence (
      id TEXT PRIMARY KEY,
      evidence_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      methodology TEXT NOT NULL,
      statistical_summary TEXT NOT NULL,
      source_id TEXT REFERENCES ontology_sources(id),
      confidence_score REAL NOT NULL DEFAULT 0.85,
      valid_date TEXT NOT NULL,
      created_by_role TEXT NOT NULL DEFAULT 'CHIEF_ECONOMIST',
      created_at TEXT NOT NULL
    );

    -- 7. TEMPORAL KNOWLEDGE GRAPH RELATIONSHIPS
    CREATE TABLE IF NOT EXISTS ontology_relationships (
      id TEXT PRIMARY KEY,
      edge_code TEXT UNIQUE NOT NULL,
      source_entity_id TEXT NOT NULL REFERENCES ontology_entities(id) ON DELETE CASCADE,
      target_entity_id TEXT NOT NULL REFERENCES ontology_entities(id) ON DELETE CASCADE,
      relationship_type TEXT NOT NULL REFERENCES ontology_relationship_types(type_code),
      weight REAL NOT NULL DEFAULT 1.0,
      polarity TEXT NOT NULL DEFAULT 'NEUTRAL' CHECK(polarity IN ('POSITIVE','NEGATIVE','NEUTRAL','NON_LINEAR')),
      lag_months INTEGER NOT NULL DEFAULT 0,
      valid_from TEXT NOT NULL,
      valid_to TEXT,
      observed_at TEXT NOT NULL,
      source_id TEXT REFERENCES ontology_sources(id),
      confidence REAL NOT NULL DEFAULT 0.88,
      evidence_id TEXT REFERENCES ontology_evidence(id),
      relationship_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(relationship_status IN ('ACTIVE','HISTORICAL','PROPOSED','DEPRECATED')),
      version_tag TEXT NOT NULL DEFAULT 'v2.0.0',
      methodology_note TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_by_role TEXT NOT NULL DEFAULT 'SYSTEM',
      created_at TEXT NOT NULL
    );

    -- 8. ENTITY STRUCTURED ATTRIBUTES
    CREATE TABLE IF NOT EXISTS ontology_attributes (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL REFERENCES ontology_entities(id) ON DELETE CASCADE,
      attr_key TEXT NOT NULL,
      attr_value TEXT NOT NULL,
      unit TEXT,
      as_of_date TEXT NOT NULL,
      source_id TEXT REFERENCES ontology_sources(id),
      UNIQUE(entity_id, attr_key)
    );

    -- 9. GRAPH VERSIONS
    CREATE TABLE IF NOT EXISTS ontology_graph_versions (
      id TEXT PRIMARY KEY,
      version_tag TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL,
      node_count INTEGER NOT NULL DEFAULT 0,
      edge_count INTEGER NOT NULL DEFAULT 0,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 10. GRAPH SNAPSHOTS (FOR SNAPSHOT COMPARISON & SAVED VIEWS)
    CREATE TABLE IF NOT EXISTS ontology_graph_snapshots (
      id TEXT PRIMARY KEY,
      snapshot_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      as_of_date TEXT NOT NULL,
      version_tag TEXT NOT NULL,
      filter_params_json TEXT NOT NULL DEFAULT '{}',
      nodes_json TEXT NOT NULL,
      edges_json TEXT NOT NULL,
      analytics_json TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 11. GRAPH QUERIES & SAVED EXPLORATIONS
    CREATE TABLE IF NOT EXISTS ontology_graph_queries (
      id TEXT PRIMARY KEY,
      query_name TEXT NOT NULL,
      query_type TEXT NOT NULL CHECK(query_type IN ('SEARCH','TRAVERSAL','SHORTEST_PATH','SUBGRAPH','DEPENDENCY','AI_RETRIEVAL')),
      params_json TEXT NOT NULL,
      result_summary_json TEXT NOT NULL,
      executed_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 12. COMMUNITY CLUSTERS
    CREATE TABLE IF NOT EXISTS ontology_communities (
      id TEXT PRIMARY KEY,
      snapshot_ref TEXT NOT NULL,
      community_label TEXT NOT NULL,
      dominant_domain TEXT NOT NULL,
      member_count INTEGER NOT NULL,
      density REAL NOT NULL,
      member_entity_ids_json TEXT NOT NULL,
      business_interpretation TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ont_ent_domain ON ontology_entities(domain_category, subtype_code);
    CREATE INDEX IF NOT EXISTS idx_ont_ent_norm ON ontology_entities(normalized_name);
    CREATE INDEX IF NOT EXISTS idx_ont_alias_norm ON ontology_entity_aliases(normalized_alias);
    CREATE INDEX IF NOT EXISTS idx_ont_rel_src ON ontology_relationships(source_entity_id, relationship_status);
    CREATE INDEX IF NOT EXISTS idx_ont_rel_tgt ON ontology_relationships(target_entity_id, relationship_status);
    CREATE INDEX IF NOT EXISTS idx_ont_rel_temporal ON ontology_relationships(valid_from, valid_to);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES ('2026.12.09_v6_economic_ontology_graph', 'Economic Ontology Knowledge Graph (12 tables)', ?)
  `).run(new Date().toISOString());
}
