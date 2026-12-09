import { db } from '../db.ts';

export const TRANSMISSION_SCHEMA_VERSION = '2026.12.08_v3_macro_transmission_map';

export function runTransmissionMigrations() {
  db.exec(`
    -- 1. TRANSMISSION ECONOMIC VARIABLE REGISTRY (5 GROUPS, REUSES economic_indicators & economic_observations)
    CREATE TABLE IF NOT EXISTS transmission_variables (
      id TEXT PRIMARY KEY,
      variable_code TEXT UNIQUE NOT NULL,
      indicator_code TEXT NOT NULL REFERENCES economic_indicators(code),
      name TEXT NOT NULL,
      variable_group TEXT NOT NULL CHECK(variable_group IN ('Macroeconomic','Monetary','Currency','Commodity','Trade')),
      unit TEXT NOT NULL,
      frequency TEXT NOT NULL CHECK(frequency IN ('DAILY','MONTHLY','QUARTERLY','YEARLY')),
      source TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'IDN',
      baseline_value REAL NOT NULL,
      latest_value REAL NOT NULL,
      baseline_period TEXT NOT NULL,
      publication_date TEXT NOT NULL,
      data_quality_status TEXT NOT NULL CHECK(data_quality_status IN ('VERIFIED_LIVE','VERIFIED_OFFICIAL','ESTIMATED','MANUAL_VERIFIED','NEEDS_REFRESH')),
      historical_series_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT ''
    );

    -- 2. TRANSMISSION CHANNELS (7 CHANNELS + SECONDARY PATHWAYS)
    CREATE TABLE IF NOT EXISTS transmission_channels (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      channel_group TEXT NOT NULL CHECK(channel_group IN ('INFLATION','INTEREST_RATE','EXCHANGE_RATE','COMMODITY','DEMAND','CREDIT_LIQUIDITY','TRADE_SUPPLY_CHAIN')),
      pathway_label TEXT NOT NULL,
      primary_or_secondary TEXT NOT NULL CHECK(primary_or_secondary IN ('PRIMARY','SECONDARY')),
      steps_json TEXT NOT NULL,
      mechanism_summary TEXT NOT NULL,
      default_lag_months INTEGER NOT NULL DEFAULT 1,
      epistemic_classification TEXT NOT NULL CHECK(epistemic_classification IN ('CAUSAL','TRANSMISSION_PASS_THROUGH','MODEL_ESTIMATE','STATISTICAL_CORRELATION'))
    );

    -- 3. TRANSMISSION RELATIONSHIPS (11 NODE TYPES x 8 EDGE TYPES DIRECTED GRAPH)
    CREATE TABLE IF NOT EXISTS transmission_relationships (
      id TEXT PRIMARY KEY,
      source_node_id TEXT NOT NULL,
      source_node_type TEXT NOT NULL CHECK(source_node_type IN ('EconomicVariable','TransmissionChannel','Industry','Company','CostDriver','RevenueDriver','FinancialAccount','Supplier','CustomerSegment','Risk','Opportunity')),
      source_label TEXT NOT NULL,
      target_node_id TEXT NOT NULL,
      target_node_type TEXT NOT NULL CHECK(target_node_type IN ('EconomicVariable','TransmissionChannel','Industry','Company','CostDriver','RevenueDriver','FinancialAccount','Supplier','CustomerSegment','Risk','Opportunity')),
      target_label TEXT NOT NULL,
      edge_type TEXT NOT NULL CHECK(edge_type IN ('INFLUENCES','CAUSES','CORRELATES_WITH','TRANSMITS_THROUGH','AFFECTS','EXPOSED_TO','MITIGATED_BY','AMPLIFIED_BY')),
      mechanism TEXT NOT NULL,
      coefficient REAL NOT NULL,
      direction TEXT NOT NULL CHECK(direction IN ('POSITIVE','NEGATIVE','NON_LINEAR')),
      lag_period_months INTEGER NOT NULL DEFAULT 0,
      confidence_score REAL NOT NULL DEFAULT 0.85,
      epistemic_classification TEXT NOT NULL CHECK(epistemic_classification IN ('CAUSAL','TRANSMISSION_PASS_THROUGH','MODEL_ESTIMATE','STATISTICAL_CORRELATION')),
      causal_supported INTEGER NOT NULL DEFAULT 0,
      evidence TEXT NOT NULL,
      model_version TEXT NOT NULL DEFAULT 'TMAP-V1.0',
      effective_period TEXT NOT NULL DEFAULT '2026-Q4',
      industry_scope TEXT NOT NULL DEFAULT 'ALL',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    -- 4. INDUSTRY & COMPANY SPECIFIC TRANSMISSION COEFFICIENTS (NO UNIVERSAL COEFFICIENT)
    CREATE TABLE IF NOT EXISTS transmission_coefficients (
      id TEXT PRIMARY KEY,
      industry_code TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT 'ALL',
      fx_import_share REAL NOT NULL,
      fx_pass_through REAL NOT NULL,
      inflation_cost_pass_through REAL NOT NULL,
      wage_pass_through REAL NOT NULL,
      wage_share_of_opex REAL NOT NULL,
      material_share_of_cogs REAL NOT NULL,
      energy_share_of_cogs REAL NOT NULL,
      logistics_share_of_cogs REAL NOT NULL,
      commodity_pass_through REAL NOT NULL,
      rate_debt_pass_through REAL NOT NULL,
      floating_debt_share REAL NOT NULL,
      demand_elasticity REAL NOT NULL,
      price_elasticity REAL NOT NULL,
      credit_demand_sensitivity REAL NOT NULL,
      freight_pass_through REAL NOT NULL,
      lag_t0_weight REAL NOT NULL,
      lag_t1_weight REAL NOT NULL,
      lag_t3_weight REAL NOT NULL,
      lag_t6_weight REAL NOT NULL,
      lag_t12_weight REAL NOT NULL,
      model_version TEXT NOT NULL DEFAULT 'TMAP-V1.0',
      effective_period TEXT NOT NULL DEFAULT '2026-Q4',
      calibration_note TEXT NOT NULL,
      UNIQUE(industry_code, entity_id)
    );

    -- 5. TRANSMISSION MODELS & 6. MODEL VERSIONS
    CREATE TABLE IF NOT EXISTS transmission_models (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      formula_summary TEXT NOT NULL,
      methodology TEXT NOT NULL,
      scope TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transmission_model_versions (
      id TEXT PRIMARY KEY,
      model_id TEXT NOT NULL REFERENCES transmission_models(id) ON DELETE CASCADE,
      version_tag TEXT NOT NULL,
      effective_period TEXT NOT NULL,
      calibration_sample_size INTEGER NOT NULL,
      r_squared REAL,
      rmse REAL,
      parameters_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    -- 7. 14 INDUSTRY EXPOSURE PROFILES
    CREATE TABLE IF NOT EXISTS industry_exposures (
      id TEXT PRIMARY KEY,
      industry_code TEXT UNIQUE NOT NULL,
      industry_name TEXT NOT NULL,
      sector_category TEXT NOT NULL,
      revenue_exposure_score REAL NOT NULL,
      input_cost_exposure_score REAL NOT NULL,
      labor_cost_exposure_score REAL NOT NULL,
      fx_exposure_score REAL NOT NULL,
      interest_rate_exposure_score REAL NOT NULL,
      commodity_exposure_score REAL NOT NULL,
      demand_exposure_score REAL NOT NULL,
      regulatory_exposure_score REAL NOT NULL,
      overall_vulnerability_score REAL NOT NULL,
      primary_transmission_channel TEXT NOT NULL,
      key_drivers_json TEXT NOT NULL,
      risks_json TEXT NOT NULL,
      opportunities_json TEXT NOT NULL,
      mitigation_options_json TEXT NOT NULL
    );

    -- 8. COMPANY / SUBSIDIARY / BU / SUPPLIER / DEBT EXPOSURE MAPPING
    CREATE TABLE IF NOT EXISTS company_exposures (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      cost_center_id TEXT,
      industry_code TEXT NOT NULL REFERENCES industry_exposures(industry_code),
      exposure_scope TEXT NOT NULL CHECK(exposure_scope IN ('COMPANY','SUBSIDIARY','BUSINESS_UNIT','BRANCH','PRODUCT','SUPPLIER','CUSTOMER','CURRENCY','DEBT','COMMODITY','COST_CENTER')),
      exposure_name TEXT NOT NULL,
      driver_category TEXT NOT NULL,
      base_exposure_idr REAL NOT NULL,
      fx_share_pct REAL NOT NULL DEFAULT 0,
      floating_debt_share_pct REAL NOT NULL DEFAULT 0,
      import_dependency_pct REAL NOT NULL DEFAULT 0,
      hedge_ratio_pct REAL NOT NULL DEFAULT 0,
      lag_months INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    -- 9. TRANSMISSION CALCULATIONS (EXECUTION RUNS)
    CREATE TABLE IF NOT EXISTS transmission_calculations (
      id TEXT PRIMARY KEY,
      run_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      model_version_id TEXT NOT NULL,
      industry_code TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      horizon_months INTEGER NOT NULL DEFAULT 12,
      shocks_json TEXT NOT NULL,
      assumptions_json TEXT NOT NULL,
      baseline_snapshot_json TEXT NOT NULL,
      summary_metrics_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','ARCHIVED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 10. TRANSMISSION RESULTS (ACCOUNT-LEVEL DIRECT / INDIRECT / ROUND 1-2 / LAG BREAKDOWN)
    CREATE TABLE IF NOT EXISTS transmission_results (
      id TEXT PRIMARY KEY,
      calculation_id TEXT NOT NULL REFERENCES transmission_calculations(id) ON DELETE CASCADE,
      account_line TEXT NOT NULL,
      account_label TEXT NOT NULL,
      baseline_idr REAL NOT NULL,
      direct_impact_idr REAL NOT NULL,
      indirect_impact_idr REAL NOT NULL,
      first_round_idr REAL NOT NULL,
      second_round_idr REAL NOT NULL,
      total_impact_idr REAL NOT NULL,
      projected_idr REAL NOT NULL,
      pct_change REAL NOT NULL,
      lag_breakdown_json TEXT NOT NULL,
      formula_trace TEXT NOT NULL
    );

    -- 11. TRANSMISSION PATHS (RANKED MULTI-HOP PROPAGATION CHAINS)
    CREATE TABLE IF NOT EXISTS transmission_paths (
      id TEXT PRIMARY KEY,
      calculation_id TEXT,
      source_node_id TEXT NOT NULL,
      target_node_id TEXT NOT NULL,
      path_nodes_json TEXT NOT NULL,
      path_labels_json TEXT NOT NULL,
      hop_count INTEGER NOT NULL,
      cumulative_weight REAL NOT NULL,
      cumulative_lag_months INTEGER NOT NULL,
      estimated_impact_idr REAL NOT NULL,
      epistemic_classification TEXT NOT NULL
    );

    -- 12. EVIDENCE & METHODOLOGY LINEAGE
    CREATE TABLE IF NOT EXISTS transmission_evidence (
      id TEXT PRIMARY KEY,
      relationship_or_channel TEXT NOT NULL,
      title TEXT NOT NULL,
      source_institution TEXT NOT NULL,
      publication_year INTEGER NOT NULL,
      effective_period TEXT NOT NULL,
      epistemic_classification TEXT NOT NULL,
      methodology_note TEXT NOT NULL,
      empirical_range TEXT NOT NULL,
      source_url TEXT NOT NULL
    );

    -- 13. STRUCTURED TRANSMISSION REPORTS (ANSWERING ALL 10 DIAGNOSTIC QUESTIONS)
    CREATE TABLE IF NOT EXISTS transmission_reports (
      id TEXT PRIMARY KEY,
      report_code TEXT UNIQUE NOT NULL,
      calculation_id TEXT REFERENCES transmission_calculations(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      industry_code TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      executive_summary TEXT NOT NULL,
      ten_questions_json TEXT NOT NULL,
      comparison_json TEXT NOT NULL DEFAULT '{}',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- INDEXES FOR FAST GRAPH & ANALYTICAL LOOKUPS
    CREATE INDEX IF NOT EXISTS idx_tmap_rel_src ON transmission_relationships(source_node_id, industry_scope);
    CREATE INDEX IF NOT EXISTS idx_tmap_rel_tgt ON transmission_relationships(target_node_id, industry_scope);
    CREATE INDEX IF NOT EXISTS idx_tmap_coeff_ind ON transmission_coefficients(industry_code, entity_id);
    CREATE INDEX IF NOT EXISTS idx_tmap_comp_ent ON company_exposures(entity_id, industry_code);
    CREATE INDEX IF NOT EXISTS idx_tmap_calc_created ON transmission_calculations(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tmap_res_calc ON transmission_results(calculation_id);
    CREATE INDEX IF NOT EXISTS idx_tmap_path_calc ON transmission_paths(calculation_id);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES (?, 'Macro Transmission Map & Impact Intelligence Engine', ?)
  `).run(TRANSMISSION_SCHEMA_VERSION, new Date().toISOString());
}
