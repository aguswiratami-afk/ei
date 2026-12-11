import { db } from '../db.ts';

export const DEMOGRAPHIC_REGIONAL_SCHEMA_VERSION = '2026.12.10_v9_demographic_regional_spatial';

export function runDemographicRegionalMigrations() {
  db.exec(`
    -- 1. CANONICAL GEOGRAPHIC ENTITIES, HIERARCHY, BOUNDARIES & ALIASES
    -- Connects directly to existing EIOS economic_regions (canonical code) & economic_countries (iso3)
    CREATE TABLE IF NOT EXISTS geographic_entities (
      id TEXT PRIMARY KEY,
      region_code TEXT UNIQUE REFERENCES economic_regions(code),
      country_iso3 TEXT NOT NULL REFERENCES economic_countries(iso3),
      parent_id TEXT REFERENCES geographic_entities(id),
      admin_level TEXT NOT NULL CHECK(admin_level IN ('COUNTRY','ISLAND_CORRIDOR','PROVINCE','REGENCY_CITY','DISTRICT','VILLAGE')),
      bps_code TEXT,
      kemendagri_code TEXT,
      name TEXT NOT NULL,
      centroid_lat REAL NOT NULL,
      centroid_lon REAL NOT NULL,
      area_sq_km REAL NOT NULL DEFAULT 0,
      urban_classification TEXT NOT NULL CHECK(urban_classification IN ('METROPOLITAN','URBAN','SEMI_URBAN','RURAL','MIXED')),
      granularity_note TEXT NOT NULL,
      version_tag TEXT NOT NULL DEFAULT 'KEMENDAGRI-2025.1',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geographic_hierarchy (
      ancestor_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      descendant_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      depth INTEGER NOT NULL,
      PRIMARY KEY (ancestor_id, descendant_id)
    );

    CREATE TABLE IF NOT EXISTS geographic_boundaries (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      geometry_type TEXT NOT NULL CHECK(geometry_type IN ('POLYGON_PROXY','BBOX','CORRIDOR_LINE')),
      bbox_json TEXT NOT NULL,
      svg_path_hint TEXT,
      map_x REAL NOT NULL DEFAULT 50,
      map_y REAL NOT NULL DEFAULT 50,
      version_tag TEXT NOT NULL DEFAULT 'BIG-2025.1',
      source_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geographic_aliases (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      alias_name TEXT NOT NULL,
      alias_type TEXT NOT NULL CHECK(alias_type IN ('BPS','KEMENDAGRI','ISO','COMMON','HISTORICAL')),
      UNIQUE(geo_id, alias_name)
    );

    -- 2. DOMAIN A OBSERVATIONS (WITH PROVENANCE, GRANULARITY, VINTAGE & DISCLOSURE CONTROL)
    CREATE TABLE IF NOT EXISTS population_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      total_population INTEGER NOT NULL,
      male_population INTEGER NOT NULL,
      female_population INTEGER NOT NULL,
      age_0_14 INTEGER NOT NULL,
      age_15_64 INTEGER NOT NULL,
      age_65_plus INTEGER NOT NULL,
      households_count INTEGER NOT NULL,
      urban_population_pct REAL NOT NULL,
      net_migration_rate_per_1k REAL NOT NULL DEFAULT 0,
      total_fertility_rate REAL NOT NULL DEFAULT 2.1,
      crude_death_rate_per_1k REAL NOT NULL DEFAULT 6.5,
      granularity TEXT NOT NULL,
      data_classification TEXT NOT NULL CHECK(data_classification IN ('ACTUAL','ESTIMATED','FORECAST','USER_INPUT')),
      source_name TEXT NOT NULL,
      source_url TEXT,
      vintage_tag TEXT NOT NULL DEFAULT 'BPS-V2025.2',
      revision_no INTEGER NOT NULL DEFAULT 1,
      quality_status TEXT NOT NULL DEFAULT 'VERIFIED',
      disclosure_min_cell_ok INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE(geo_id, period_year, data_classification)
    );

    CREATE TABLE IF NOT EXISTS demographic_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      age_band TEXT NOT NULL,
      male_share_pct REAL NOT NULL,
      female_share_pct REAL NOT NULL,
      male_count INTEGER NOT NULL,
      female_count INTEGER NOT NULL,
      source_name TEXT NOT NULL,
      vintage_tag TEXT NOT NULL DEFAULT 'BPS-V2025.2',
      UNIQUE(geo_id, period_year, age_band)
    );

    CREATE TABLE IF NOT EXISTS household_income_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      mean_nominal_monthly_idr REAL NOT NULL,
      median_nominal_monthly_idr REAL NOT NULL,
      wage_share_pct REAL NOT NULL,
      business_share_pct REAL NOT NULL,
      agri_share_pct REAL NOT NULL,
      transfer_share_pct REAL NOT NULL,
      direct_tax_rate_pct REAL NOT NULL,
      price_index_base100 REAL NOT NULL,
      quintile_shares_json TEXT NOT NULL,
      granularity TEXT NOT NULL,
      data_classification TEXT NOT NULL DEFAULT 'ACTUAL',
      source_name TEXT NOT NULL,
      vintage_tag TEXT NOT NULL DEFAULT 'SUSENAS-2025',
      disclosure_min_cell_ok INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE(geo_id, period_year, data_classification)
    );

    CREATE TABLE IF NOT EXISTS purchasing_power_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      nominal_wage_monthly_idr REAL NOT NULL,
      nominal_wage_growth_pct REAL NOT NULL,
      regional_inflation_pct REAL NOT NULL,
      cost_of_living_index REAL NOT NULL,
      purchasing_power_index REAL NOT NULL,
      ppp_per_capita_usd REAL NOT NULL,
      affordability_housing_ratio REAL NOT NULL,
      source_name TEXT NOT NULL,
      vintage_tag TEXT NOT NULL DEFAULT 'BPS-BI-2025',
      updated_at TEXT NOT NULL,
      UNIQUE(geo_id, period_year)
    );

    CREATE TABLE IF NOT EXISTS household_expenditure_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      total_monthly_per_capita_idr REAL NOT NULL,
      food_beverage_pct REAL NOT NULL,
      housing_utilities_pct REAL NOT NULL,
      transportation_pct REAL NOT NULL,
      healthcare_pct REAL NOT NULL,
      education_pct REAL NOT NULL,
      communication_pct REAL NOT NULL,
      recreation_discretionary_pct REAL NOT NULL,
      other_nonfood_pct REAL NOT NULL,
      essential_share_pct REAL NOT NULL,
      discretionary_share_pct REAL NOT NULL,
      savings_rate_pct REAL NOT NULL,
      household_debt_to_income_pct REAL NOT NULL,
      mpc_estimate REAL NOT NULL,
      income_elasticity_food REAL NOT NULL,
      income_elasticity_nonfood REAL NOT NULL,
      price_elasticity_avg REAL NOT NULL,
      source_name TEXT NOT NULL,
      vintage_tag TEXT NOT NULL DEFAULT 'SUSENAS-2025',
      disclosure_min_cell_ok INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE(geo_id, period_year)
    );

    CREATE TABLE IF NOT EXISTS consumer_confidence_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_code TEXT NOT NULL,
      period_date TEXT NOT NULL,
      cci_index REAL NOT NULL,
      current_conditions_index REAL NOT NULL,
      future_expectations_index REAL NOT NULL,
      employment_expectations_index REAL NOT NULL,
      income_expectations_index REAL NOT NULL,
      durable_purchase_intention_index REAL NOT NULL,
      source_name TEXT NOT NULL,
      vintage_tag TEXT NOT NULL DEFAULT 'BI-SK-2025',
      UNIQUE(geo_id, period_code)
    );

    CREATE TABLE IF NOT EXISTS poverty_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      poverty_line_monthly_idr REAL NOT NULL,
      poverty_rate_p0_pct REAL NOT NULL,
      poverty_gap_p1 REAL NOT NULL,
      poverty_severity_p2 REAL NOT NULL,
      gini_ratio REAL NOT NULL,
      multidimensional_poverty_pct REAL NOT NULL,
      upward_mobility_score REAL NOT NULL,
      source_name TEXT NOT NULL,
      vintage_tag TEXT NOT NULL DEFAULT 'BPS-KEMISKINAN-2025',
      UNIQUE(geo_id, period_year)
    );

    CREATE TABLE IF NOT EXISTS labor_market_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      working_age_pop INTEGER NOT NULL,
      labor_force_pop INTEGER NOT NULL,
      lfpr_pct REAL NOT NULL,
      employment_rate_pct REAL NOT NULL,
      unemployment_rate_pct REAL NOT NULL,
      underemployment_rate_pct REAL NOT NULL,
      informal_employment_pct REAL NOT NULL,
      tertiary_skill_share_pct REAL NOT NULL,
      productivity_idr_per_worker_annual REAL NOT NULL,
      sector_employment_json TEXT NOT NULL,
      source_name TEXT NOT NULL,
      vintage_tag TEXT NOT NULL DEFAULT 'SAKERNAS-2025',
      UNIQUE(geo_id, period_year)
    );

    -- 3. DOMAIN B REGIONAL & SPATIAL ECONOMIC OBSERVATIONS
    CREATE TABLE IF NOT EXISTS regional_gdp_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      nominal_pdrb_billion_idr REAL NOT NULL,
      real_pdrb_2010_billion_idr REAL NOT NULL,
      pdrb_per_capita_million_idr REAL NOT NULL,
      real_growth_yoy_pct REAL NOT NULL,
      household_consumption_exp_pct REAL NOT NULL,
      govt_consumption_exp_pct REAL NOT NULL,
      gross_capital_formation_pct REAL NOT NULL,
      net_exports_exp_pct REAL NOT NULL,
      granularity TEXT NOT NULL,
      source_name TEXT NOT NULL,
      vintage_tag TEXT NOT NULL DEFAULT 'BPS-PDRB-2025',
      UNIQUE(geo_id, period_year)
    );

    CREATE TABLE IF NOT EXISTS regional_industry_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      sector_code TEXT NOT NULL,
      sector_name TEXT NOT NULL,
      sector_pdrb_billion_idr REAL NOT NULL,
      sector_growth_pct REAL NOT NULL,
      sector_employment INTEGER NOT NULL,
      sector_contribution_pct REAL NOT NULL,
      source_name TEXT NOT NULL,
      UNIQUE(geo_id, period_year, sector_code)
    );

    CREATE TABLE IF NOT EXISTS regional_inflation_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_code TEXT NOT NULL,
      period_date TEXT NOT NULL,
      cpi_index REAL NOT NULL,
      headline_yoy_pct REAL NOT NULL,
      food_inflation_yoy_pct REAL NOT NULL,
      core_inflation_yoy_pct REAL NOT NULL,
      administered_inflation_yoy_pct REAL NOT NULL,
      volatile_food_yoy_pct REAL NOT NULL,
      source_name TEXT NOT NULL,
      UNIQUE(geo_id, period_code)
    );

    CREATE TABLE IF NOT EXISTS regional_investment_observations (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      period_year INTEGER NOT NULL,
      pma_fdi_usd_million REAL NOT NULL,
      pmdn_domestic_billion_idr REAL NOT NULL,
      total_realization_billion_idr REAL NOT NULL,
      top_sector_code TEXT NOT NULL,
      jobs_absorbed INTEGER NOT NULL,
      investment_growth_pct REAL NOT NULL,
      source_name TEXT NOT NULL,
      UNIQUE(geo_id, period_year)
    );

    -- 4. INFRASTRUCTURE, TRANSPORTATION, CORRIDORS, TRADE & SPATIAL WEIGHTS
    CREATE TABLE IF NOT EXISTS infrastructure_assets (
      id TEXT PRIMARY KEY,
      asset_code TEXT UNIQUE NOT NULL,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('ROAD','BRIDGE','PORT','AIRPORT','RAILWAY','POWER_PLANT','ELECTRICITY_GRID','TELECOM','WATER','INDUSTRIAL_ESTATE','WAREHOUSE','LOGISTICS_HUB')),
      capacity_metric TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('OPERATIONAL','EXPANSION','PLANNED')),
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      connectivity_score REAL NOT NULL,
      source_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transportation_networks (
      id TEXT PRIMARY KEY,
      corridor_code TEXT NOT NULL,
      corridor_name TEXT NOT NULL,
      origin_geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      dest_geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      mode TEXT NOT NULL CHECK(mode IN ('HIGHWAY','MARITIME','AIR_CARGO','RAIL_MULTIMODAL')),
      distance_km REAL NOT NULL,
      avg_travel_hours REAL NOT NULL,
      logistics_cost_index REAL NOT NULL,
      capacity_utilization_pct REAL NOT NULL,
      source_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS regional_trade_flows (
      id TEXT PRIMARY KEY,
      period_year INTEGER NOT NULL,
      origin_geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      dest_geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      trade_scope TEXT NOT NULL CHECK(trade_scope IN ('INTERREGIONAL_DOMESTIC','INTERNATIONAL_EXPORT')),
      commodity_group TEXT NOT NULL,
      flow_value_billion_idr REAL NOT NULL,
      volume_kilotons REAL NOT NULL,
      transport_mode TEXT NOT NULL,
      source_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spatial_weights_matrices (
      id TEXT PRIMARY KEY,
      matrix_code TEXT UNIQUE NOT NULL,
      method TEXT NOT NULL CHECK(method IN ('INVERSE_DISTANCE','QUEEN_CONTIGUITY_PROXY','KNN_3')),
      row_standardized INTEGER NOT NULL DEFAULT 1,
      regions_json TEXT NOT NULL,
      weights_json TEXT NOT NULL,
      moran_i_pdrb REAL NOT NULL,
      geary_c_pdrb REAL NOT NULL,
      z_score REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 5. FORECASTS, DEMAND INTELLIGENCE, SCENARIOS, FORMULA REGISTRY & ACCESS LOGS
    CREATE TABLE IF NOT EXISTS regional_forecasts (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      indicator_code TEXT NOT NULL,
      model_name TEXT NOT NULL,
      model_version TEXT NOT NULL,
      horizon_years INTEGER NOT NULL,
      backtest_rmse REAL NOT NULL,
      backtest_mape_pct REAL NOT NULL,
      points_json TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demand_forecasts (
      id TEXT PRIMARY KEY,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      segment_name TEXT NOT NULL,
      industry_code TEXT NOT NULL,
      estimated_market_size_billion_idr REAL NOT NULL,
      projected_growth_pct REAL NOT NULL,
      income_elasticity REAL NOT NULL,
      purchasing_power_multiplier REAL NOT NULL,
      confidence_band_pct REAL NOT NULL,
      period_year INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS regional_scenarios (
      id TEXT PRIMARY KEY,
      scenario_code TEXT UNIQUE NOT NULL,
      geo_id TEXT NOT NULL REFERENCES geographic_entities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      commodity_shock_pct REAL NOT NULL,
      inflation_shock_pct REAL NOT NULL,
      infra_capex_boost_pct REAL NOT NULL,
      projected_pdrb_growth_pct REAL NOT NULL,
      projected_purchasing_power_delta_pct REAL NOT NULL,
      projected_demand_delta_pct REAL NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demographic_formula_registry (
      formula_code TEXT PRIMARY KEY,
      domain_area TEXT NOT NULL,
      name TEXT NOT NULL,
      equation_text TEXT NOT NULL,
      unit TEXT NOT NULL,
      caveats TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS regional_access_logs (
      id TEXT PRIMARY KEY,
      geo_id TEXT,
      module_tab TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action_type TEXT NOT NULL,
      disclosure_check_passed INTEGER NOT NULL DEFAULT 1,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES (?, 'Demographic, Consumer & Regional Spatial Economic Intelligence', ?)
  `).run(DEMOGRAPHIC_REGIONAL_SCHEMA_VERSION, new Date().toISOString());
}
