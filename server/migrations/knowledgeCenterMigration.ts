import { db } from '../db.ts';

export function runKnowledgeCenterMigrations() {
  db.exec(`
    -- 1. RESEARCH COLLECTIONS & FOLDERS
    CREATE TABLE IF NOT EXISTS research_collections (
      id TEXT PRIMARY KEY,
      collection_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      parent_collection_id TEXT REFERENCES research_collections(id),
      access_classification TEXT NOT NULL DEFAULT 'PUBLIC' CHECK(access_classification IN ('PUBLIC','INTERNAL','CONFIDENTIAL','RESTRICTED')),
      owner_role TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      soft_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 2. RESEARCH INSTITUTIONS DIRECTORY (IMF, WB, OECD, BIS, BI, BPS, OJK, Kemenkeu, etc.)
    CREATE TABLE IF NOT EXISTS research_institutions (
      id TEXT PRIMARY KEY,
      institution_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      institution_type TEXT NOT NULL CHECK(institution_type IN ('MULTILATERAL','CENTRAL_BANK','STATISTICS_AGENCY','MINISTRY','ACADEMIC_THINKTANK','INTERNAL_CORP')),
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      official_url TEXT NOT NULL,
      api_access_status TEXT NOT NULL CHECK(api_access_status IN ('PUBLIC_REST_API','RSS_OR_WEB_IMPORT','MANUAL_OR_DOI_IMPORT','INTERNAL_LEDGER')),
      api_notes TEXT NOT NULL,
      reliability_score REAL NOT NULL DEFAULT 0.92,
      licensing_notes TEXT NOT NULL,
      last_checked_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 3. RESEARCH DOCUMENTS (Library, Academic & Institutional Repository)
    CREATE TABLE IF NOT EXISTS research_documents (
      id TEXT PRIMARY KEY,
      doc_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      authors_json TEXT NOT NULL DEFAULT '[]',
      institution_id TEXT REFERENCES research_institutions(id),
      institution_name TEXT NOT NULL,
      publication_year INTEGER NOT NULL,
      publication_type TEXT NOT NULL CHECK(publication_type IN (
        'ECONOMIC_PAPER','ECONOMIC_REPORT','ECONOMIC_STUDY','WORKING_PAPER','POLICY_PAPER',
        'MARKET_RESEARCH','ACADEMIC_JOURNAL','THESIS','DISSERTATION','CONFERENCE_PAPER',
        'INSTITUTIONAL_BRIEF','INTERNAL_RESEARCH'
      )),
      research_track TEXT NOT NULL DEFAULT 'INSTITUTIONAL' CHECK(research_track IN ('ACADEMIC','INSTITUTIONAL','INTERNAL','MARKET')),
      doi TEXT,
      issn_isbn TEXT,
      source_url TEXT,
      research_domain TEXT NOT NULL,
      research_topic TEXT NOT NULL,
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      economic_sector TEXT NOT NULL DEFAULT 'Cross-Sector',
      industry_code TEXT NOT NULL DEFAULT 'ALL',
      methodology TEXT NOT NULL,
      data_period TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      abstract TEXT NOT NULL,
      keywords_json TEXT NOT NULL DEFAULT '[]',
      collection_id TEXT REFERENCES research_collections(id),
      file_name TEXT,
      file_mime TEXT,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER NOT NULL DEFAULT 1,
      duplicate_hash TEXT NOT NULL,
      access_classification TEXT NOT NULL DEFAULT 'INTERNAL' CHECK(access_classification IN ('PUBLIC','INTERNAL','CONFIDENTIAL','RESTRICTED')),
      copyright_license TEXT NOT NULL DEFAULT 'Institutional / Educational Fair Use',
      verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK(verification_status IN ('VERIFIED','PENDING','NEEDS_REVIEW','FLAGGED')),
      doc_version INTEGER NOT NULL DEFAULT 1,
      full_text TEXT NOT NULL,
      structured_summary_json TEXT NOT NULL DEFAULT '{}',
      academic_structure_json TEXT NOT NULL DEFAULT '{}',
      citation_count INTEGER NOT NULL DEFAULT 0,
      uploaded_by_role TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      retention_until TEXT NOT NULL DEFAULT '2031-12-31',
      soft_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 4. DOCUMENT VERSIONS
    CREATE TABLE IF NOT EXISTS document_versions (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL,
      change_summary TEXT NOT NULL,
      duplicate_hash TEXT NOT NULL,
      metadata_snapshot_json TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 5. TAGS & DOCUMENT TAGS
    CREATE TABLE IF NOT EXISTS research_tags (
      id TEXT PRIMARY KEY,
      tag_name TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_document_tags (
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES research_tags(id) ON DELETE CASCADE,
      PRIMARY KEY (document_id, tag_id)
    );

    -- 6. DOCUMENT INTELLIGENCE: SECTIONS, TABLES, FIGURES, EXTRACTIONS
    CREATE TABLE IF NOT EXISTS document_sections (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      section_order INTEGER NOT NULL,
      section_type TEXT NOT NULL,
      heading TEXT NOT NULL,
      page_start INTEGER NOT NULL DEFAULT 1,
      page_end INTEGER NOT NULL DEFAULT 1,
      content_text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_tables (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      table_index INTEGER NOT NULL,
      caption TEXT NOT NULL,
      page_number INTEGER NOT NULL DEFAULT 1,
      headers_json TEXT NOT NULL DEFAULT '[]',
      rows_json TEXT NOT NULL DEFAULT '[]',
      source_note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_figures (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      figure_index INTEGER NOT NULL,
      caption TEXT NOT NULL,
      chart_type TEXT NOT NULL,
      page_number INTEGER NOT NULL DEFAULT 1,
      extracted_series_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_extractions (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      pipeline_stage TEXT NOT NULL,
      parser_engine TEXT NOT NULL,
      ocr_applied INTEGER NOT NULL DEFAULT 0,
      ai_enhanced INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','PARTIAL','FAILED')),
      summary_notes TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 7. RESEARCH VARIABLES, METHODOLOGIES & FINDINGS
    CREATE TABLE IF NOT EXISTS research_variables (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      variable_name TEXT NOT NULL,
      variable_role TEXT NOT NULL CHECK(variable_role IN ('DEPENDENT','INDEPENDENT','CONTROL','MEDIATING','MODERATING','INSTRUMENTAL')),
      definition TEXT NOT NULL,
      measurement TEXT NOT NULL,
      unit TEXT NOT NULL,
      transformation TEXT NOT NULL DEFAULT 'Level',
      data_source TEXT NOT NULL,
      linked_eios_indicator TEXT,
      source_page INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_methodologies (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      methodology_family TEXT NOT NULL,
      design_type TEXT NOT NULL,
      sample_description TEXT NOT NULL,
      sample_size TEXT NOT NULL,
      estimation_strategy TEXT NOT NULL,
      limitations TEXT NOT NULL,
      source_page INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_findings (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      finding_code TEXT NOT NULL,
      finding_statement TEXT NOT NULL,
      supporting_evidence TEXT NOT NULL,
      related_variable TEXT NOT NULL,
      statistical_significance TEXT,
      effect_direction TEXT NOT NULL CHECK(effect_direction IN ('POSITIVE','NEGATIVE','MIXED','NEUTRAL','NON_LINEAR')),
      effect_magnitude TEXT,
      research_context TEXT NOT NULL,
      source_page INTEGER NOT NULL DEFAULT 1,
      confidence_status TEXT NOT NULL CHECK(confidence_status IN ('HIGH','MODERATE','PRELIMINARY','CONTEXT_DEPENDENT')),
      created_at TEXT NOT NULL
    );

    -- 8. EVIDENCE-TO-CLAIM MAPPING & DOCUMENT EMBEDDINGS
    CREATE TABLE IF NOT EXISTS research_evidence_claims (
      id TEXT PRIMARY KEY,
      document_id TEXT REFERENCES research_documents(id) ON DELETE SET NULL,
      claim_text TEXT NOT NULL,
      evidence_type TEXT NOT NULL CHECK(evidence_type IN ('DIRECT','SUPPORTING','INDIRECT','CONFLICTING','INSUFFICIENT')),
      extracted_text TEXT NOT NULL,
      page_or_section TEXT NOT NULL,
      research_context TEXT NOT NULL,
      confidence_assessment REAL NOT NULL DEFAULT 0.85,
      verification_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK(verification_status IN ('VERIFIED','PENDING','FLAGGED')),
      linked_ontology_entity_id TEXT,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_embeddings (
      document_id TEXT PRIMARY KEY REFERENCES research_documents(id) ON DELETE CASCADE,
      embedding_model TEXT NOT NULL,
      dimensions INTEGER NOT NULL,
      vector_json TEXT NOT NULL,
      lexical_terms_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 9. RESEARCH COMPARISONS
    CREATE TABLE IF NOT EXISTS research_comparisons (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      topic TEXT NOT NULL,
      document_ids_json TEXT NOT NULL,
      comparison_matrix_json TEXT NOT NULL,
      consistency_audit_json TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 10. SYSTEMATIC LITERATURE REVIEWS & RESEARCH GAPS
    CREATE TABLE IF NOT EXISTS literature_reviews (
      id TEXT PRIMARY KEY,
      review_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      research_topic TEXT NOT NULL,
      research_questions_json TEXT NOT NULL DEFAULT '[]',
      search_strategy TEXT NOT NULL,
      inclusion_criteria_json TEXT NOT NULL DEFAULT '[]',
      exclusion_criteria_json TEXT NOT NULL DEFAULT '[]',
      thematic_clusters_json TEXT NOT NULL DEFAULT '[]',
      synthesis_text TEXT NOT NULL DEFAULT '',
      conceptual_framework_json TEXT NOT NULL DEFAULT '{}',
      theoretical_framework TEXT NOT NULL DEFAULT '',
      workflow_step INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK(status IN ('DRAFT','IN_PROGRESS','COMPLETED','APPROVED')),
      owner_role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS literature_items (
      id TEXT PRIMARY KEY,
      review_id TEXT NOT NULL REFERENCES literature_reviews(id) ON DELETE CASCADE,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      screening_status TEXT NOT NULL DEFAULT 'INCLUDED' CHECK(screening_status IN ('CANDIDATE','INCLUDED','EXCLUDED')),
      exclusion_reason TEXT,
      theme_label TEXT NOT NULL DEFAULT 'General Macroeconomic Mechanism',
      extracted_evidence_note TEXT NOT NULL DEFAULT '',
      quality_rating TEXT NOT NULL DEFAULT 'HIGH',
      created_at TEXT NOT NULL,
      UNIQUE(review_id, document_id)
    );

    CREATE TABLE IF NOT EXISTS research_gaps (
      id TEXT PRIMARY KEY,
      review_id TEXT REFERENCES literature_reviews(id) ON DELETE CASCADE,
      gap_code TEXT NOT NULL,
      gap_category TEXT NOT NULL CHECK(gap_category IN ('UNDEREXPLORED_TOPIC','MISSING_VARIABLE','GEOGRAPHIC_GAP','PERIOD_GAP','METHODOLOGICAL_GAP','CONFLICTING_EVIDENCE','SAMPLE_COVERAGE')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      supporting_document_ids_json TEXT NOT NULL DEFAULT '[]',
      suggested_research_question TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'AI_CANDIDATE_UNVERIFIED' CHECK(verification_status IN ('AI_CANDIDATE_UNVERIFIED','RESEARCHER_VERIFIED','REJECTED')),
      verified_by_role TEXT,
      created_at TEXT NOT NULL
    );

    -- 11. CITATION MANAGEMENT & CITATION NETWORK
    CREATE TABLE IF NOT EXISTS research_citations_library (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      citation_key TEXT UNIQUE NOT NULL,
      authors_json TEXT NOT NULL,
      publication_year INTEGER NOT NULL,
      title TEXT NOT NULL,
      journal_or_publisher TEXT NOT NULL,
      volume_issue_pages TEXT DEFAULT '',
      doi TEXT,
      url TEXT,
      validation_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK(validation_status IN ('VERIFIED','MISSING_DOI','INCOMPLETE_METADATA')),
      duplicate_fingerprint TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS citation_relationships (
      id TEXT PRIMARY KEY,
      citing_document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      cited_document_id TEXT NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
      relationship_type TEXT NOT NULL CHECK(relationship_type IN ('CITES','EXTENDS','REPLICATES','CONTRADICTS','VALIDATES')),
      context_note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(citing_document_id, cited_document_id, relationship_type)
    );

    -- 12. RESEARCH NOTEBOOKS, HYPOTHESES, NOTES & REPRODUCIBLE EXPERIMENTS
    CREATE TABLE IF NOT EXISTS research_notebooks (
      id TEXT PRIMARY KEY,
      notebook_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      research_objective TEXT NOT NULL,
      research_questions_json TEXT NOT NULL DEFAULT '[]',
      linked_document_ids_json TEXT NOT NULL DEFAULT '[]',
      linked_eios_datasets_json TEXT NOT NULL DEFAULT '[]',
      variables_json TEXT NOT NULL DEFAULT '[]',
      owner_role TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      version_no INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','ARCHIVED','PUBLISHED')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_hypotheses (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES research_notebooks(id) ON DELETE CASCADE,
      hypothesis_code TEXT NOT NULL,
      statement TEXT NOT NULL,
      null_hypothesis TEXT NOT NULL,
      variables_involved_json TEXT NOT NULL DEFAULT '[]',
      test_status TEXT NOT NULL DEFAULT 'UNTESTED' CHECK(test_status IN ('UNTESTED','SUPPORTED','REJECTED','INCONCLUSIVE')),
      evidence_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_notes (
      id TEXT PRIMARY KEY,
      notebook_id TEXT REFERENCES research_notebooks(id) ON DELETE CASCADE,
      document_id TEXT REFERENCES research_documents(id) ON DELETE SET NULL,
      note_type TEXT NOT NULL CHECK(note_type IN ('ANALYTICAL_NOTE','METHOD_NOTE','ANNOTATION','OBSERVATION')),
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      page_ref TEXT,
      author_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_experiments (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES research_notebooks(id) ON DELETE CASCADE,
      experiment_name TEXT NOT NULL,
      engine_used TEXT NOT NULL CHECK(engine_used IN ('OLS_REGRESSION','CORRELATION_MATRIX','HOLT_FORECAST','TRANSMISSION_MAP','SCENARIO_LAB')),
      dataset_version TEXT NOT NULL,
      model_version TEXT NOT NULL,
      parameters_json TEXT NOT NULL,
      results_json TEXT NOT NULL,
      reproducibility_hash TEXT NOT NULL,
      executed_by_role TEXT NOT NULL,
      executed_at TEXT NOT NULL
    );

    -- 13. RESEARCH PUBLICATIONS, VERSIONS & APPROVALS
    CREATE TABLE IF NOT EXISTS research_publications (
      id TEXT PRIMARY KEY,
      pub_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      publication_type TEXT NOT NULL CHECK(publication_type IN (
        'ECONOMIC_RESEARCH_REPORT','ACADEMIC_PAPER','WORKING_PAPER','POLICY_BRIEF',
        'INSTITUTIONAL_SUMMARY','LITERATURE_REVIEW','METHODOLOGY_REPORT','EXECUTIVE_BRIEFING'
      )),
      citation_style TEXT NOT NULL DEFAULT 'APA7' CHECK(citation_style IN ('APA7','HARVARD','CHICAGO','MLA','IEEE','VANCOUVER')),
      sections_json TEXT NOT NULL DEFAULT '[]',
      referenced_document_ids_json TEXT NOT NULL DEFAULT '[]',
      included_table_ids_json TEXT NOT NULL DEFAULT '[]',
      included_chart_specs_json TEXT NOT NULL DEFAULT '[]',
      notebook_id TEXT REFERENCES research_notebooks(id) ON DELETE SET NULL,
      review_id TEXT REFERENCES literature_reviews(id) ON DELETE SET NULL,
      version_no INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','IN_REVIEW','APPROVED','PUBLISHED','ARCHIVED')),
      author_role TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_publication_versions (
      id TEXT PRIMARY KEY,
      publication_id TEXT NOT NULL REFERENCES research_publications(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL,
      change_summary TEXT NOT NULL,
      sections_snapshot_json TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_approvals (
      id TEXT PRIMARY KEY,
      publication_id TEXT NOT NULL REFERENCES research_publications(id) ON DELETE CASCADE,
      decision TEXT NOT NULL CHECK(decision IN ('APPROVED','REVISION_REQUESTED','REJECTED')),
      reviewer_role TEXT NOT NULL,
      comments TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 14. ACCESS & GOVERNANCE LOGS
    CREATE TABLE IF NOT EXISTS research_access_logs (
      id TEXT PRIMARY KEY,
      document_id TEXT,
      action_type TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      access_classification TEXT NOT NULL DEFAULT 'INTERNAL',
      granted INTEGER NOT NULL DEFAULT 1,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rdoc_domain ON research_documents(research_domain, research_track, soft_deleted);
    CREATE INDEX IF NOT EXISTS idx_rdoc_hash ON research_documents(duplicate_hash);
    CREATE INDEX IF NOT EXISTS idx_rvar_doc ON research_variables(document_id);
    CREATE INDEX IF NOT EXISTS idx_rfind_doc ON research_findings(document_id);
    CREATE INDEX IF NOT EXISTS idx_revclm_doc ON research_evidence_claims(document_id);
    CREATE INDEX IF NOT EXISTS idx_ralog_doc ON research_access_logs(document_id, created_at DESC);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES ('2026.12.09_v8_knowledge_intelligence_center', 'Economic Research & Knowledge Intelligence Center (26 tables integrated with EIOS)', ?)
  `).run(new Date().toISOString());
}
