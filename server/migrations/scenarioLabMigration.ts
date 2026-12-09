import { db } from '../db.ts';

export const SCENARIO_LAB_SCHEMA_VERSION = '2026.12.08_v4_economic_scenario_lab';

export function runScenarioLabMigrations() {
  db.exec(`
    -- 1. SCENARIO TEMPLATES (8 CORE TYPES)
    CREATE TABLE IF NOT EXISTS scenario_templates (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      scenario_category TEXT NOT NULL CHECK(scenario_category IN ('BASE_CASE','OPTIMISTIC','PESSIMISTIC','RECESSION','STAGFLATION','CURRENCY_CRISIS','COMMODITY_SHOCK','CUSTOM')),
      modeling_mode TEXT NOT NULL DEFAULT 'MULTI_VARIABLE',
      description TEXT NOT NULL,
      default_horizon_months INTEGER NOT NULL DEFAULT 12,
      default_probability_pct REAL NOT NULL DEFAULT 25,
      recovery_profile TEXT NOT NULL DEFAULT 'U_SHAPED',
      default_variables_json TEXT NOT NULL,
      default_assumptions_json TEXT NOT NULL,
      default_shocks_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 2. SCENARIOS MASTER REGISTRY
    CREATE TABLE IF NOT EXISTS scenarios (
      id TEXT PRIMARY KEY,
      scenario_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      scenario_category TEXT NOT NULL CHECK(scenario_category IN ('BASE_CASE','OPTIMISTIC','PESSIMISTIC','RECESSION','STAGFLATION','CURRENCY_CRISIS','COMMODITY_SHOCK','CUSTOM')),
      modeling_mode TEXT NOT NULL CHECK(modeling_mode IN ('STATIC','DYNAMIC','MULTI_VARIABLE','LINKED','PROBABILISTIC','PATH_BASED','CONDITIONAL')),
      parent_scenario_id TEXT,
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      industry_code TEXT NOT NULL DEFAULT 'MANUFACTURING',
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      baseline_period TEXT NOT NULL DEFAULT '2026-Q4',
      forecast_horizon_months INTEGER NOT NULL DEFAULT 12,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      probability_assumption_pct REAL NOT NULL DEFAULT 25,
      recovery_profile TEXT NOT NULL DEFAULT 'U_SHAPED',
      conditional_rule_json TEXT NOT NULL DEFAULT '{}',
      model_version TEXT NOT NULL DEFAULT 'SLAB-V1.0',
      current_version_no INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK(status IN ('DRAFT','IN_REVIEW','APPROVED','ARCHIVED')),
      is_template_derived INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 3. SCENARIO VERSIONS (IMMUTABLE VERSION SNAPSHOTS)
    CREATE TABLE IF NOT EXISTS scenario_versions (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL,
      version_tag TEXT NOT NULL,
      change_note TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 4. SCENARIO VARIABLES (17 SUPPORTED MACRO & ENTERPRISE VARIABLES)
    CREATE TABLE IF NOT EXISTS scenario_variables (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      variable_code TEXT NOT NULL,
      variable_name TEXT NOT NULL,
      category TEXT NOT NULL,
      baseline_value REAL NOT NULL,
      scenario_value REAL NOT NULL,
      absolute_change REAL NOT NULL,
      percentage_change REAL NOT NULL,
      unit TEXT NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'MONTHLY',
      effective_period TEXT NOT NULL DEFAULT 'T+1M',
      recovery_profile TEXT NOT NULL DEFAULT 'U_SHAPED',
      distribution_type TEXT NOT NULL DEFAULT 'NORMAL',
      std_dev REAL NOT NULL DEFAULT 1.0,
      min_val REAL,
      max_val REAL
    );

    -- 5. SCENARIO ASSUMPTIONS
    CREATE TABLE IF NOT EXISTS scenario_assumptions (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      assumption_key TEXT NOT NULL,
      assumption_label TEXT NOT NULL,
      value_text TEXT NOT NULL,
      numeric_value REAL,
      unit TEXT NOT NULL DEFAULT '',
      rationale TEXT NOT NULL DEFAULT ''
    );

    -- 6. SCENARIO SHOCKS (MAGNITUDE, DIRECTION, ONSET, DURATION, CORRELATION)
    CREATE TABLE IF NOT EXISTS scenario_shocks (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      variable_code TEXT NOT NULL,
      shock_magnitude REAL NOT NULL,
      shock_direction TEXT NOT NULL CHECK(shock_direction IN ('UP','DOWN','VOLATILE','NEUTRAL')),
      starting_period TEXT NOT NULL DEFAULT 'T+0',
      duration_months INTEGER NOT NULL DEFAULT 6,
      recovery_pattern TEXT NOT NULL DEFAULT 'U_SHAPED',
      correlation_group TEXT NOT NULL DEFAULT 'MACRO_CORE'
    );

    -- 7. SCENARIO PATHS (TIME-STEP SHOCK & RECOVERY TRAJECTORIES)
    CREATE TABLE IF NOT EXISTS scenario_paths (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      horizon_month INTEGER NOT NULL,
      period_label TEXT NOT NULL,
      shock_intensity_factor REAL NOT NULL,
      macro_trajectory_json TEXT NOT NULL,
      business_trajectory_json TEXT NOT NULL
    );

    -- 8. SCENARIO SIMULATION JOBS (BACKGROUND EXECUTION & REPRODUCIBLE SEED TRACKING)
    CREATE TABLE IF NOT EXISTS scenario_simulation_jobs (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      simulation_method TEXT NOT NULL CHECK(simulation_method IN ('MONTE_CARLO','HISTORICAL_SHOCK','DETERMINISTIC_STRESS','REVERSE_STRESS','SENSITIVITY','CORRELATED_VARIABLE','MULTI_PERIOD','RECOVERY_PATH')),
      distribution_type TEXT NOT NULL CHECK(distribution_type IN ('NORMAL','LOGNORMAL','UNIFORM','TRIANGULAR','EMPIRICAL','USER_DEFINED')),
      iterations INTEGER NOT NULL DEFAULT 500,
      random_seed INTEGER NOT NULL DEFAULT 202612,
      status TEXT NOT NULL CHECK(status IN ('QUEUED','RUNNING','COMPLETED','FAILED')),
      progress_pct INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      validation_status TEXT NOT NULL DEFAULT 'VALIDATED',
      error_message TEXT,
      created_by TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT
    );

    -- 9. SCENARIO SIMULATION RESULTS (EXPLICIT PROVENANCE SNAPSHOTS)
    CREATE TABLE IF NOT EXISTS scenario_simulation_results (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES scenario_simulation_jobs(id) ON DELETE CASCADE,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      model_version TEXT NOT NULL,
      random_seed INTEGER NOT NULL,
      input_snapshot_json TEXT NOT NULL,
      assumption_snapshot_json TEXT NOT NULL,
      business_impact_json TEXT NOT NULL,
      multi_period_json TEXT NOT NULL,
      monte_carlo_json TEXT NOT NULL,
      stress_testing_json TEXT NOT NULL,
      sensitivity_tornado_json TEXT NOT NULL,
      mitigation_test_json TEXT NOT NULL,
      output_summary_json TEXT NOT NULL,
      validation_status TEXT NOT NULL DEFAULT 'VALIDATED',
      executed_at TEXT NOT NULL
    );

    -- 10. SCENARIO PROBABILITIES (WEIGHTED EXPECTED VALUE ACROSS REGIMES)
    CREATE TABLE IF NOT EXISTS scenario_probabilities (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      probability_pct REAL NOT NULL,
      confidence_level TEXT NOT NULL DEFAULT 'MEDIUM',
      rationale TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 11. SCENARIO COMPARISONS
    CREATE TABLE IF NOT EXISTS scenario_comparisons (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      scenario_ids_json TEXT NOT NULL,
      comparison_metrics_json TEXT NOT NULL,
      heatmap_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 12. SCENARIO APPROVALS (ENTERPRISE GOVERNANCE WORKFLOW)
    CREATE TABLE IF NOT EXISTS scenario_approvals (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL,
      requested_by TEXT NOT NULL,
      approver_role TEXT NOT NULL,
      decision TEXT NOT NULL CHECK(decision IN ('PENDING','APPROVED','REJECTED')),
      comments TEXT NOT NULL DEFAULT '',
      decided_at TEXT NOT NULL
    );

    -- 13. SCENARIO REPORTS (STRUCTURED EXECUTIVE BRIEFINGS)
    CREATE TABLE IF NOT EXISTS scenario_reports (
      id TEXT PRIMARY KEY,
      report_code TEXT UNIQUE NOT NULL,
      scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
      result_id TEXT REFERENCES scenario_simulation_results(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      executive_summary TEXT NOT NULL,
      ten_questions_json TEXT NOT NULL,
      mitigation_recommendations_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- PERFORMANCE INDEXES
    CREATE INDEX IF NOT EXISTS idx_scen_cat_status ON scenarios(scenario_category, status);
    CREATE INDEX IF NOT EXISTS idx_scen_var_sid ON scenario_variables(scenario_id);
    CREATE INDEX IF NOT EXISTS idx_scen_job_sid ON scenario_simulation_jobs(scenario_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_scen_res_sid ON scenario_simulation_results(scenario_id, executed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_scen_app_sid ON scenario_approvals(scenario_id);
    CREATE INDEX IF NOT EXISTS idx_scen_rep_sid ON scenario_reports(scenario_id, created_at DESC);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES (?, 'Economic Scenario Lab & Enterprise Simulation Engine', ?)
  `).run(SCENARIO_LAB_SCHEMA_VERSION, new Date().toISOString());
}
