import { db } from '../db.ts';

export function runResearchCopilotMigrations() {
  db.exec(`
    -- 1. AI AGENT REGISTRY (All 11 Specialized Research Agents)
    CREATE TABLE IF NOT EXISTS ai_agent_registry (
      agent_code TEXT PRIMARY KEY,
      agent_name TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('ORCHESTRATOR','DOMAIN_SPECIALIST','QUANTITATIVE','GOVERNANCE_VALIDATION')),
      domain_scope TEXT NOT NULL,
      allowed_tools_json TEXT NOT NULL,
      description TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    -- 2. AI MODEL REGISTRY
    CREATE TABLE IF NOT EXISTS ai_model_registry (
      model_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      model_type TEXT NOT NULL CHECK(model_type IN ('LLM','ECONOMETRIC','SIMULATION','ONTOLOGY_GRAPH')),
      version_tag TEXT NOT NULL,
      is_free_tier INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      notes TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 3. AI PROMPT VERSIONS
    CREATE TABLE IF NOT EXISTS ai_prompt_versions (
      id TEXT PRIMARY KEY,
      agent_code TEXT NOT NULL REFERENCES ai_agent_registry(agent_code),
      version_tag TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      governance_constraints_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 4. AI RESEARCH PROJECTS
    CREATE TABLE IF NOT EXISTS ai_research_projects (
      id TEXT PRIMARY KEY,
      project_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('QUEUED','RUNNING','COMPLETED','FAILED','NEEDS_REVIEW')),
      primary_domain TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      region_code TEXT NOT NULL DEFAULT 'IDN-NAT',
      model_id TEXT NOT NULL,
      prompt_version_id TEXT NOT NULL,
      current_stage TEXT NOT NULL DEFAULT 'USER_QUESTION',
      progress_pct INTEGER NOT NULL DEFAULT 0,
      confidence_score REAL NOT NULL DEFAULT 0,
      review_status TEXT NOT NULL DEFAULT 'PENDING_HUMAN_REVIEW' CHECK(review_status IN ('PENDING_HUMAN_REVIEW','APPROVED','REVISION_REQUESTED')),
      reproducibility_hash TEXT NOT NULL,
      token_usage_json TEXT NOT NULL DEFAULT '{}',
      error_message TEXT,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 5. AI RESEARCH QUESTIONS (Initial + Follow-Up Continuity)
    CREATE TABLE IF NOT EXISTS ai_research_questions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      sequence_no INTEGER NOT NULL DEFAULT 1,
      question_text TEXT NOT NULL,
      intent_classification TEXT NOT NULL,
      target_domains_json TEXT NOT NULL,
      asked_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 6. AI RESEARCH PLANS (12-Stage Workflow Execution Log)
    CREATE TABLE IF NOT EXISTS ai_research_plans (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL DEFAULT 1,
      stages_json TEXT NOT NULL,
      methodology_notes TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 7. AI AGENT RUNS
    CREATE TABLE IF NOT EXISTS ai_agent_runs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES ai_research_questions(id) ON DELETE CASCADE,
      agent_code TEXT NOT NULL REFERENCES ai_agent_registry(agent_code),
      execution_order INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PENDING','RUNNING','COMPLETED','SKIPPED','FAILED')),
      duration_ms INTEGER NOT NULL DEFAULT 0,
      findings_json TEXT NOT NULL DEFAULT '{}',
      assumptions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    -- 8. AI RESEARCH TASKS
    CREATE TABLE IF NOT EXISTS ai_research_tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      agent_code TEXT NOT NULL REFERENCES ai_agent_registry(agent_code),
      task_title TEXT NOT NULL,
      task_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PENDING','RUNNING','COMPLETED','FAILED')),
      output_summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    -- 9. AI RESEARCH EVIDENCE (Verified Official + Internal Sources)
    CREATE TABLE IF NOT EXISTS ai_research_evidence (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      evidence_code TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_category TEXT NOT NULL CHECK(source_category IN ('PRIMARY_OFFICIAL','INTERNAL_LEDGER','SECONDARY_RESEARCH','AI_INTERPRETATION')),
      source_url TEXT NOT NULL,
      publication_date TEXT NOT NULL,
      retrieval_date TEXT NOT NULL,
      data_period TEXT NOT NULL,
      extract_text TEXT NOT NULL,
      related_claim TEXT NOT NULL,
      reliability_assessment TEXT NOT NULL CHECK(reliability_assessment IN ('HIGH','MEDIUM','LIMITED')),
      verification_status TEXT NOT NULL CHECK(verification_status IN ('VERIFIED','UNVERIFIED','GAP_FLAGGED')),
      created_at TEXT NOT NULL
    );

    -- 10. AI RESEARCH CLAIMS
    CREATE TABLE IF NOT EXISTS ai_research_claims (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      claim_code TEXT NOT NULL,
      section_key TEXT NOT NULL,
      claim_text TEXT NOT NULL,
      epistemic_tag TEXT NOT NULL CHECK(epistemic_tag IN ('ACTUAL','STATISTICAL_CORRELATION','MODEL_ESTIMATE','SCENARIO_ASSUMPTION','AI_INTERPRETATION')),
      requires_citation INTEGER NOT NULL DEFAULT 1,
      verification_status TEXT NOT NULL CHECK(verification_status IN ('SUPPORTED','PARTIALLY_SUPPORTED','UNSUPPORTED_FLAGGED')),
      created_at TEXT NOT NULL
    );

    -- 11. AI RESEARCH CITATIONS
    CREATE TABLE IF NOT EXISTS ai_research_citations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      claim_id TEXT NOT NULL REFERENCES ai_research_claims(id) ON DELETE CASCADE,
      evidence_id TEXT NOT NULL REFERENCES ai_research_evidence(id) ON DELETE CASCADE,
      support_score REAL NOT NULL,
      verifier_note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 12. AI RESEARCH REPORTS (17-Section Institutional Research Reports)
    CREATE TABLE IF NOT EXISTS ai_research_reports (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      report_json TEXT NOT NULL,
      markdown_content TEXT NOT NULL,
      citation_coverage_pct REAL NOT NULL,
      hallucination_check_status TEXT NOT NULL CHECK(hallucination_check_status IN ('PASSED','WARNINGS','BLOCKED')),
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 13. AI RESEARCH VERSIONS (Reproducibility & History Snapshots)
    CREATE TABLE IF NOT EXISTS ai_research_versions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      version_tag TEXT NOT NULL,
      change_summary TEXT NOT NULL,
      assumptions_snapshot_json TEXT NOT NULL,
      model_outputs_snapshot_json TEXT NOT NULL,
      reproducibility_hash TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 14. AI RESEARCH ANNOTATIONS & FOLLOW-UP TASKS
    CREATE TABLE IF NOT EXISTS ai_research_annotations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      annotation_type TEXT NOT NULL CHECK(annotation_type IN ('ANALYST_NOTE','REVIEW_SIGNOFF','FOLLOW_UP_TASK','ASSUMPTION_OVERRIDE')),
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','RESOLVED')),
      author_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 15. AI TOOL EXECUTION LOGS
    CREATE TABLE IF NOT EXISTS ai_tool_execution_logs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES ai_research_projects(id) ON DELETE CASCADE,
      agent_code TEXT NOT NULL,
      tool_name TEXT NOT NULL,
      module_source TEXT NOT NULL,
      input_params_json TEXT NOT NULL,
      output_summary_json TEXT NOT NULL,
      execution_ms INTEGER NOT NULL,
      authorized_role TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('SUCCESS','DENIED','FAILED')),
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_proj_status ON ai_research_projects(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_tasks_proj ON ai_research_tasks(project_id);
    CREATE INDEX IF NOT EXISTS idx_ai_ev_proj ON ai_research_evidence(project_id);
    CREATE INDEX IF NOT EXISTS idx_ai_logs_proj ON ai_tool_execution_logs(project_id);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES ('2026.12.09_v7_ai_research_copilot', 'AI Economic Research Copilot Multi-Agent Platform (15 tables)', ?)
  `).run(new Date().toISOString());
}
