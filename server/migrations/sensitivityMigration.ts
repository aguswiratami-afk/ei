import { db } from '../db.ts';

export function runSensitivityMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sensitivity_models (
      id TEXT PRIMARY KEY,
      model_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      industry_code TEXT NOT NULL DEFAULT 'MANUFACTURING',
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      active_version TEXT NOT NULL DEFAULT 'v2.3.0',
      baseline_source TEXT NOT NULL DEFAULT 'LIVE_ENTERPRISE_LEDGER',
      nonlinear_enabled INTEGER NOT NULL DEFAULT 1,
      interaction_enabled INTEGER NOT NULL DEFAULT 1,
      monte_carlo_runs INTEGER NOT NULL DEFAULT 10000,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('DRAFT','ACTIVE','ARCHIVED')),
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensitivity_model_versions (
      id TEXT PRIMARY KEY,
      model_id TEXT NOT NULL REFERENCES sensitivity_models(id) ON DELETE CASCADE,
      version_tag TEXT NOT NULL,
      change_note TEXT NOT NULL,
      parameters_snapshot_json TEXT NOT NULL,
      assumptions_json TEXT NOT NULL,
      validation_status TEXT NOT NULL DEFAULT 'PASSED',
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensitivity_inputs (
      id TEXT PRIMARY KEY,
      variable_code TEXT UNIQUE NOT NULL,
      variable_name TEXT NOT NULL,
      dimension_type TEXT NOT NULL CHECK(dimension_type IN ('ECONOMIC','BUSINESS')),
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      baseline_value REAL NOT NULL,
      default_shock_pct REAL NOT NULL,
      min_shock_pct REAL NOT NULL,
      max_shock_pct REAL NOT NULL,
      step_pct REAL NOT NULL,
      std_dev REAL NOT NULL,
      nonlinearity_beta REAL NOT NULL DEFAULT 0.08,
      formula_role TEXT NOT NULL,
      linked_indicator_code TEXT,
      description TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sensitivity_outputs (
      id TEXT PRIMARY KEY,
      output_code TEXT UNIQUE NOT NULL,
      output_name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      formula_expression TEXT NOT NULL,
      description TEXT NOT NULL,
      higher_is_better INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sensitivity_parameters (
      id TEXT PRIMARY KEY,
      model_id TEXT NOT NULL REFERENCES sensitivity_models(id) ON DELETE CASCADE,
      industry_code TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      variable_code TEXT NOT NULL,
      output_code TEXT NOT NULL,
      linear_elasticity REAL NOT NULL,
      convexity_factor REAL NOT NULL DEFAULT 0.05,
      fx_interaction_coeff REAL NOT NULL DEFAULT 0.0,
      pass_through_ratio REAL NOT NULL DEFAULT 0.5,
      lag_quarters INTEGER NOT NULL DEFAULT 1,
      confidence_pct REAL NOT NULL DEFAULT 90,
      is_custom INTEGER NOT NULL DEFAULT 0,
      updated_by_role TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(model_id, industry_code, entity_id, variable_code, output_code)
    );

    CREATE TABLE IF NOT EXISTS sensitivity_runs (
      id TEXT PRIMARY KEY,
      run_code TEXT UNIQUE NOT NULL,
      model_id TEXT NOT NULL REFERENCES sensitivity_models(id) ON DELETE CASCADE,
      model_version TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      industry_code TEXT NOT NULL,
      scenario_id TEXT,
      analysis_mode TEXT NOT NULL,
      method TEXT NOT NULL,
      timeframe TEXT NOT NULL CHECK(timeframe IN ('MONTHLY','QUARTERLY','ANNUALLY','ROLLING_12M','CUSTOM')),
      window_periods INTEGER NOT NULL DEFAULT 12,
      primary_output_code TEXT NOT NULL,
      row_variable_code TEXT,
      col_variable_code TEXT,
      assumptions_json TEXT NOT NULL,
      validation_summary_json TEXT NOT NULL,
      summary_kpis_json TEXT NOT NULL,
      executed_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensitivity_results (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES sensitivity_runs(id) ON DELETE CASCADE,
      variable_code TEXT NOT NULL,
      variable_name TEXT NOT NULL,
      output_code TEXT NOT NULL,
      method TEXT NOT NULL,
      shock_label TEXT NOT NULL,
      input_delta_pct REAL NOT NULL,
      baseline_output REAL NOT NULL,
      simulated_output REAL NOT NULL,
      absolute_delta REAL NOT NULL,
      percentage_delta REAL NOT NULL,
      elasticity REAL NOT NULL,
      partial_derivative REAL NOT NULL,
      finite_difference REAL NOT NULL,
      linear_component REAL NOT NULL,
      interaction_component REAL NOT NULL,
      rank_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sensitivity_matrix_cells (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES sensitivity_runs(id) ON DELETE CASCADE,
      row_variable_code TEXT NOT NULL,
      col_variable_code TEXT NOT NULL,
      output_code TEXT NOT NULL,
      row_delta_pct REAL NOT NULL,
      col_delta_pct REAL NOT NULL,
      row_input_value REAL NOT NULL,
      col_input_value REAL NOT NULL,
      output_value REAL NOT NULL,
      baseline_value REAL NOT NULL,
      delta_from_baseline REAL NOT NULL,
      pct_from_baseline REAL NOT NULL,
      linear_delta REAL NOT NULL,
      nonlinear_interaction_delta REAL NOT NULL,
      intensity_score REAL NOT NULL,
      formula_breakdown_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensitivity_thresholds (
      id TEXT PRIMARY KEY,
      model_id TEXT NOT NULL REFERENCES sensitivity_models(id) ON DELETE CASCADE,
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      metric_code TEXT NOT NULL,
      metric_label TEXT NOT NULL,
      operator TEXT NOT NULL CHECK(operator IN ('>','>=','<','<=')),
      threshold_value REAL NOT NULL,
      unit TEXT NOT NULL,
      driver_variable_code TEXT NOT NULL,
      reverse_breach_delta_pct REAL,
      reverse_breach_input_value REAL,
      current_value REAL,
      breach_status TEXT NOT NULL DEFAULT 'SAFE',
      policy_note TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_by_role TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensitivity_elasticities (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES sensitivity_runs(id) ON DELETE CASCADE,
      variable_code TEXT NOT NULL,
      variable_name TEXT NOT NULL,
      output_code TEXT NOT NULL,
      elasticity REAL NOT NULL,
      partial_derivative REAL NOT NULL,
      interpretation TEXT NOT NULL,
      direction TEXT NOT NULL,
      historical_elasticity REAL NOT NULL,
      forecast_elasticity REAL NOT NULL,
      r_squared REAL NOT NULL DEFAULT 0.82
    );

    CREATE TABLE IF NOT EXISTS sensitivity_reports (
      id TEXT PRIMARY KEY,
      report_code TEXT UNIQUE NOT NULL,
      run_id TEXT NOT NULL REFERENCES sensitivity_runs(id) ON DELETE CASCADE,
      model_id TEXT NOT NULL REFERENCES sensitivity_models(id) ON DELETE CASCADE,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      executive_summary TEXT NOT NULL,
      ten_questions_json TEXT NOT NULL,
      validation_report_json TEXT NOT NULL,
      assumptions_json TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sens_param_lookup ON sensitivity_parameters(model_id, industry_code, variable_code);
    CREATE INDEX IF NOT EXISTS idx_sens_run_created ON sensitivity_runs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sens_res_run ON sensitivity_results(run_id, rank_order);
    CREATE INDEX IF NOT EXISTS idx_sens_cell_run ON sensitivity_matrix_cells(run_id, row_delta_pct, col_delta_pct);
    CREATE INDEX IF NOT EXISTS idx_sens_elast_run ON sensitivity_elasticities(run_id);
    CREATE INDEX IF NOT EXISTS idx_sens_thresh_model ON sensitivity_thresholds(model_id, entity_id);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES ('2026.12.08_v5_economic_sensitivity_matrix', 'Economic Sensitivity Matrix Engine (11 tables)', ?)
  `).run(new Date().toISOString());
}
