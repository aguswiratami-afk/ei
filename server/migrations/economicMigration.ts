import { db } from '../db.ts';

export const ECONOMIC_SCHEMA_VERSION = '2026.12.08_v2_economic_intelligence';

export function runEconomicMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );

    -- 1. COUNTRIES & REGIONS TAXONOMY
    CREATE TABLE IF NOT EXISTS economic_countries (
      iso3 TEXT PRIMARY KEY,
      iso2 TEXT NOT NULL,
      name TEXT NOT NULL,
      region_group TEXT NOT NULL,
      currency_code TEXT NOT NULL,
      income_group TEXT NOT NULL,
      central_bank TEXT NOT NULL,
      is_focus INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS economic_regions (
      code TEXT PRIMARY KEY,
      country_iso3 TEXT NOT NULL REFERENCES economic_countries(iso3),
      parent_code TEXT,
      level TEXT NOT NULL CHECK(level IN ('NATIONAL','ISLAND_CORRIDOR','PROVINCIAL','REGENCY')),
      name TEXT NOT NULL,
      bps_area_code TEXT,
      economic_profile TEXT NOT NULL,
      key_sectors_json TEXT NOT NULL DEFAULT '[]'
    );

    -- 2. EXTERNAL DATA SOURCES, CONNECTORS & INGESTION LINEAGE
    CREATE TABLE IF NOT EXISTS economic_data_sources (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      provider TEXT NOT NULL,
      category TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_status TEXT NOT NULL CHECK(api_status IN ('LIVE_PUBLIC_API','NEEDS_API_KEY','MANUAL_IMPORT')),
      auth_mode TEXT NOT NULL,
      license_note TEXT NOT NULL,
      reliability_score REAL NOT NULL DEFAULT 95
    );

    CREATE TABLE IF NOT EXISTS economic_data_connectors (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL REFERENCES economic_data_sources(id),
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      endpoint_template TEXT NOT NULL,
      frequency TEXT NOT NULL,
      sync_interval_min INTEGER NOT NULL DEFAULT 1440,
      last_sync_at TEXT,
      last_status TEXT NOT NULL CHECK(last_status IN ('IDLE','SYNCED','NEEDS_CONFIG','FAILED')),
      last_error TEXT,
      records_synced INTEGER NOT NULL DEFAULT 0,
      config_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS economic_ingestion_jobs (
      id TEXT PRIMARY KEY,
      connector_id TEXT NOT NULL REFERENCES economic_data_connectors(id),
      status TEXT NOT NULL CHECK(status IN ('RUNNING','COMPLETED','FAILED')),
      started_at TEXT NOT NULL,
      completed_at TEXT,
      records_fetched INTEGER NOT NULL DEFAULT 0,
      records_inserted INTEGER NOT NULL DEFAULT 0,
      records_updated INTEGER NOT NULL DEFAULT 0,
      records_rejected INTEGER NOT NULL DEFAULT 0,
      error_detail TEXT
    );

    -- 3. ECONOMIC INDICATORS, TIME-SERIES OBSERVATIONS, REVISIONS & QUALITY
    CREATE TABLE IF NOT EXISTS economic_indicators (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      domain TEXT NOT NULL,
      subdomain TEXT NOT NULL,
      unit TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'NONE',
      frequency TEXT NOT NULL CHECK(frequency IN ('DAILY','MONTHLY','QUARTERLY','YEARLY')),
      methodology TEXT NOT NULL,
      formula_code TEXT,
      seasonal_adjusted INTEGER NOT NULL DEFAULT 0,
      source_code TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_observations (
      id TEXT PRIMARY KEY,
      indicator_code TEXT NOT NULL REFERENCES economic_indicators(code),
      country_iso3 TEXT NOT NULL REFERENCES economic_countries(iso3),
      region_code TEXT NOT NULL REFERENCES economic_regions(code),
      period_code TEXT NOT NULL,
      period_date TEXT NOT NULL,
      value REAL NOT NULL,
      previous_value REAL,
      unit TEXT NOT NULL,
      data_classification TEXT NOT NULL CHECK(data_classification IN ('ACTUAL','ESTIMATED','FORECAST','SYNTHETIC','USER_INPUT')),
      source_name TEXT NOT NULL,
      source_url TEXT,
      revision_no INTEGER NOT NULL DEFAULT 1,
      quality_score REAL NOT NULL DEFAULT 100,
      is_verified INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_by TEXT NOT NULL DEFAULT 'SYSTEM',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(indicator_code, country_iso3, region_code, period_code, data_classification)
    );

    CREATE TABLE IF NOT EXISTS economic_data_revisions (
      id TEXT PRIMARY KEY,
      observation_id TEXT NOT NULL REFERENCES economic_observations(id) ON DELETE CASCADE,
      indicator_code TEXT NOT NULL,
      period_code TEXT NOT NULL,
      old_value REAL,
      new_value REAL NOT NULL,
      reason TEXT NOT NULL,
      revised_by TEXT NOT NULL,
      revised_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_data_quality (
      id TEXT PRIMARY KEY,
      indicator_code TEXT NOT NULL,
      country_iso3 TEXT NOT NULL,
      region_code TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      total_points INTEGER NOT NULL,
      missing_count INTEGER NOT NULL DEFAULT 0,
      outlier_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      frequency_gaps INTEGER NOT NULL DEFAULT 0,
      completeness_pct REAL NOT NULL,
      quality_score REAL NOT NULL,
      issues_json TEXT NOT NULL DEFAULT '[]'
    );

    -- 4. ECONOMETRIC MODELS, VERSIONS & FORECASTS
    CREATE TABLE IF NOT EXISTS economic_models (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      target_indicator TEXT NOT NULL,
      feature_indicators_json TEXT NOT NULL,
      methodology TEXT NOT NULL,
      non_causal_disclaimer TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','DRAFT','ARCHIVED')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_model_versions (
      id TEXT PRIMARY KEY,
      model_id TEXT NOT NULL REFERENCES economic_models(id) ON DELETE CASCADE,
      version_tag TEXT NOT NULL,
      params_json TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      r_squared REAL,
      rmse REAL,
      mae REAL,
      mape REAL,
      sample_size INTEGER NOT NULL,
      trained_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_forecasts (
      id TEXT PRIMARY KEY,
      model_version_id TEXT NOT NULL REFERENCES economic_model_versions(id) ON DELETE CASCADE,
      indicator_code TEXT NOT NULL,
      country_iso3 TEXT NOT NULL,
      region_code TEXT NOT NULL,
      horizon_period TEXT NOT NULL,
      period_date TEXT NOT NULL,
      point_forecast REAL NOT NULL,
      lower_ci_80 REAL NOT NULL,
      upper_ci_80 REAL NOT NULL,
      lower_ci_95 REAL NOT NULL,
      upper_ci_95 REAL NOT NULL,
      data_classification TEXT NOT NULL DEFAULT 'FORECAST' CHECK(data_classification = 'FORECAST'),
      generated_at TEXT NOT NULL
    );

    -- 5. TRANSMISSION CHANNELS, EXPOSURES & SCENARIO SIMULATIONS
    CREATE TABLE IF NOT EXISTS economic_transmission_channels (
      code TEXT PRIMARY KEY,
      macro_variable TEXT NOT NULL,
      enterprise_domain TEXT NOT NULL,
      target_metric TEXT NOT NULL,
      channel_mechanism TEXT NOT NULL,
      elasticity_coeff REAL NOT NULL,
      lag_months INTEGER NOT NULL DEFAULT 0,
      direction TEXT NOT NULL CHECK(direction IN ('POSITIVE','NEGATIVE','NON_LINEAR')),
      classification TEXT NOT NULL CHECK(classification IN ('ECONOMIC_RELATIONSHIP','STATISTICAL_CORRELATION','MODEL_CAUSAL_ESTIMATE','EXPERT_HYPOTHESIS','SCENARIO_ASSUMPTION'))
    );

    CREATE TABLE IF NOT EXISTS economic_business_exposures (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      channel_code TEXT NOT NULL REFERENCES economic_transmission_channels(code),
      exposure_driver TEXT NOT NULL,
      base_exposure_idr REAL NOT NULL,
      sensitivity_pct_per_unit REAL NOT NULL,
      hedge_ratio_pct REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_scenarios (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      regime TEXT NOT NULL CHECK(regime IN ('BASE_CASE','OPTIMISTIC','DISINFLATION_EASING','STAGFLATION_SHOCK','CURRENCY_CRISIS','COMMODITY_BOOM','CUSTOM')),
      description TEXT NOT NULL,
      shocks_json TEXT NOT NULL,
      classification TEXT NOT NULL DEFAULT 'SCENARIO_ASSUMPTION',
      is_preset INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_scenario_runs (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL REFERENCES economic_scenarios(id) ON DELETE CASCADE,
      entity_id TEXT NOT NULL,
      horizon_months INTEGER NOT NULL DEFAULT 12,
      params_json TEXT NOT NULL,
      impact_summary_json TEXT NOT NULL,
      domain_impacts_json TEXT NOT NULL,
      monte_carlo_json TEXT NOT NULL,
      sensitivity_matrix_json TEXT NOT NULL,
      tornado_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 6. GEOPOLITICAL EVENTS, RESEARCH LIBRARY, CITATIONS & ALERTS
    CREATE TABLE IF NOT EXISTS economic_events (
      id TEXT PRIMARY KEY,
      event_date TEXT NOT NULL,
      country_iso3 TEXT NOT NULL REFERENCES economic_countries(iso3),
      region_code TEXT NOT NULL REFERENCES economic_regions(code),
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('CRITICAL','HIGH','MEDIUM','LOW')),
      summary TEXT NOT NULL,
      source_name TEXT NOT NULL,
      affected_indicators_json TEXT NOT NULL DEFAULT '[]',
      data_classification TEXT NOT NULL DEFAULT 'ACTUAL'
    );

    CREATE TABLE IF NOT EXISTS economic_research_docs (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      domain TEXT NOT NULL,
      author_org TEXT NOT NULL,
      publish_year INTEGER NOT NULL,
      summary TEXT NOT NULL,
      methodology_note TEXT NOT NULL,
      source_url TEXT NOT NULL,
      is_verified INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS economic_citations (
      id TEXT PRIMARY KEY,
      object_type TEXT NOT NULL,
      object_id TEXT NOT NULL,
      doc_id TEXT REFERENCES economic_research_docs(id),
      observation_id TEXT REFERENCES economic_observations(id),
      quote_note TEXT NOT NULL,
      cited_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_alerts (
      id TEXT PRIMARY KEY,
      indicator_code TEXT NOT NULL,
      country_iso3 TEXT NOT NULL,
      region_code TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('CRITICAL','HIGH','MEDIUM','INFO')),
      alert_type TEXT NOT NULL,
      title TEXT NOT NULL,
      metric_value REAL NOT NULL,
      threshold_value REAL NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
      triggered_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_watchlists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      indicator_code TEXT NOT NULL REFERENCES economic_indicators(code),
      country_iso3 TEXT NOT NULL REFERENCES economic_countries(iso3),
      region_code TEXT NOT NULL REFERENCES economic_regions(code),
      threshold_high REAL,
      threshold_low REAL,
      notes TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economic_reports (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      question TEXT NOT NULL,
      country_iso3 TEXT NOT NULL,
      region_code TEXT NOT NULL,
      report_json TEXT NOT NULL,
      observations_grounded INTEGER NOT NULL DEFAULT 0,
      model_name TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- PERFORMANCE INDEXES FOR ECONOMIC SERIES & QUERIES
    CREATE INDEX IF NOT EXISTS idx_econ_obs_lookup ON economic_observations(indicator_code, country_iso3, region_code, period_date DESC);
    CREATE INDEX IF NOT EXISTS idx_econ_obs_class ON economic_observations(data_classification);
    CREATE INDEX IF NOT EXISTS idx_econ_rev_obs ON economic_data_revisions(observation_id);
    CREATE INDEX IF NOT EXISTS idx_econ_fc_model ON economic_forecasts(model_version_id, horizon_period);
    CREATE INDEX IF NOT EXISTS idx_econ_sc_run ON economic_scenario_runs(scenario_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_econ_alert_status ON economic_alerts(status, severity);
    CREATE INDEX IF NOT EXISTS idx_econ_events_date ON economic_events(event_date DESC);
    CREATE INDEX IF NOT EXISTS idx_econ_reports_created ON economic_reports(created_at DESC);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES (?, 'Economic Intelligence OS Expansion (Domains 10-26)', ?)
  `).run(ECONOMIC_SCHEMA_VERSION, new Date().toISOString());
}
