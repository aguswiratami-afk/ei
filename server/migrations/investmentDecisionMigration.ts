import { db } from '../db.ts';

export const INVESTMENT_DECISION_SCHEMA_VERSION = '2026.12.10_v10_investment_executive_decision';

export function runInvestmentDecisionMigrations() {
  db.exec(`
    -- =========================================================================
    -- DOMAIN A: CAPITAL MARKETS, CLIMATE, FDI, DOMESTIC INV, CAPITAL FORMATION
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS market_outlook_observations (
      id TEXT PRIMARY KEY,
      market_type TEXT NOT NULL CHECK(market_type IN ('EQUITY','GOVT_BOND','CORP_BOND','LIQUIDITY','VOLATILITY')),
      instrument_code TEXT NOT NULL,
      instrument_name TEXT NOT NULL,
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      tenor_label TEXT,
      period_code TEXT NOT NULL,
      value REAL NOT NULL,
      unit TEXT NOT NULL,
      pe_ratio REAL,
      pbv_ratio REAL,
      dividend_yield_pct REAL,
      spread_bps REAL,
      data_classification TEXT NOT NULL CHECK(data_classification IN ('ACTUAL','DELAYED','HISTORICAL','FORECAST','SIMULATED')),
      regime_label TEXT NOT NULL DEFAULT 'NEUTRAL',
      source_name TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(instrument_code, period_code, data_classification)
    );

    CREATE TABLE IF NOT EXISTS investment_climate_scores (
      id TEXT PRIMARY KEY,
      country_iso3 TEXT NOT NULL,
      region_code TEXT NOT NULL DEFAULT 'NATIONAL',
      jurisdiction_name TEXT NOT NULL,
      period_year INTEGER NOT NULL,
      regulatory_score REAL NOT NULL,
      economic_stability_score REAL NOT NULL,
      business_env_score REAL NOT NULL,
      market_access_score REAL NOT NULL,
      infrastructure_score REAL NOT NULL,
      labor_availability_score REAL NOT NULL,
      incentives_score REAL NOT NULL,
      weights_json TEXT NOT NULL,
      composite_score REAL NOT NULL,
      methodology_note TEXT NOT NULL,
      source_name TEXT NOT NULL,
      UNIQUE(country_iso3, region_code, period_year)
    );

    CREATE TABLE IF NOT EXISTS fdi_observations (
      id TEXT PRIMARY KEY,
      flow_direction TEXT NOT NULL CHECK(flow_direction IN ('INFLOW','OUTFLOW')),
      stage TEXT NOT NULL CHECK(stage IN ('ANNOUNCED','COMMITTED','REALIZED')),
      entry_mode TEXT NOT NULL CHECK(entry_mode IN ('GREENFIELD','CROSS_BORDER_MA','REINVESTED_EARNINGS')),
      origin_country TEXT NOT NULL,
      destination_country TEXT NOT NULL,
      region_name TEXT NOT NULL,
      industry_name TEXT NOT NULL,
      period_year INTEGER NOT NULL,
      amount_usd_million REAL NOT NULL,
      jobs_projected INTEGER NOT NULL DEFAULT 0,
      data_classification TEXT NOT NULL CHECK(data_classification IN ('ACTUAL','ESTIMATED','FORECAST')),
      source_name TEXT NOT NULL,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS domestic_investment_observations (
      id TEXT PRIMARY KEY,
      stage TEXT NOT NULL CHECK(stage IN ('PIPELINE','REALIZED')),
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      province_name TEXT NOT NULL,
      industry_name TEXT NOT NULL,
      period_year INTEGER NOT NULL,
      amount_billion_idr REAL NOT NULL,
      yoy_growth_pct REAL NOT NULL,
      projects_count INTEGER NOT NULL DEFAULT 0,
      data_classification TEXT NOT NULL CHECK(data_classification IN ('ACTUAL','ESTIMATED','FORECAST')),
      source_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS capital_formation_observations (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL CHECK(scope IN ('NATIONAL_GFCF','CORPORATE_CAPEX')),
      entity_id TEXT,
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      sector_owner TEXT NOT NULL CHECK(sector_owner IN ('PRIVATE','PUBLIC','INFRASTRUCTURE','CORPORATE_ENTITY')),
      asset_class TEXT NOT NULL CHECK(asset_class IN ('MACHINERY_EQUIPMENT','CONSTRUCTION','INFRASTRUCTURE_NETWORK','INTANGIBLE_RD','CONSOLIDATED_GFCF')),
      period_year INTEGER NOT NULL,
      amount_billion_idr REAL NOT NULL,
      share_of_gdp_or_rev_pct REAL NOT NULL,
      yoy_growth_pct REAL NOT NULL,
      data_classification TEXT NOT NULL CHECK(data_classification IN ('ACTUAL','ESTIMATED','FORECAST')),
      source_name TEXT NOT NULL,
      definition_note TEXT NOT NULL
    );

    -- =========================================================================
    -- DOMAIN A: PROJECT ECONOMICS, FEASIBILITY, ALLOCATION, WACC, VALUATION, RISK
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS investment_profiles (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      policy_code TEXT UNIQUE NOT NULL,
      hurdle_wacc_pct REAL NOT NULL,
      min_irr_spread_pct REAL NOT NULL,
      max_payback_years REAL NOT NULL,
      target_debt_ratio_pct REAL NOT NULL,
      tax_rate_pct REAL NOT NULL DEFAULT 22.0,
      currency TEXT NOT NULL DEFAULT 'IDR',
      approval_authority_matrix_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS investment_opportunities (
      id TEXT PRIMARY KEY,
      opportunity_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      industry_name TEXT NOT NULL,
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      region_name TEXT NOT NULL,
      estimated_capex_idr REAL NOT NULL,
      expected_irr_pct REAL NOT NULL,
      strategic_alignment_score REAL NOT NULL,
      climate_attractiveness_score REAL NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('IDENTIFIED','SCREENING','FEASIBILITY','APPROVED','DEFERRED')),
      linked_project_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS investment_projects (
      id TEXT PRIMARY KEY,
      project_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      name TEXT NOT NULL,
      objective TEXT NOT NULL,
      scope TEXT NOT NULL,
      industry_name TEXT NOT NULL,
      country_iso3 TEXT NOT NULL DEFAULT 'IDN',
      region_name TEXT NOT NULL,
      lifecycle_years INTEGER NOT NULL CHECK(lifecycle_years BETWEEN 1 AND 30),
      initial_investment_idr REAL NOT NULL,
      terminal_value_idr REAL NOT NULL DEFAULT 0,
      depreciation_years INTEGER NOT NULL DEFAULT 10,
      tax_rate_pct REAL NOT NULL DEFAULT 22.0,
      working_capital_pct_rev REAL NOT NULL DEFAULT 8.0,
      debt_financing_pct REAL NOT NULL DEFAULT 40.0,
      debt_interest_pct REAL NOT NULL DEFAULT 8.5,
      inflation_rate_pct REAL NOT NULL DEFAULT 2.8,
      strategic_fit_score REAL NOT NULL DEFAULT 80,
      risk_score REAL NOT NULL DEFAULT 35,
      dependency_project_id TEXT,
      approval_status TEXT NOT NULL CHECK(approval_status IN ('DRAFT','IN_REVIEW','APPROVED','REJECTED','ACTIVE')),
      model_version TEXT NOT NULL DEFAULT 'v1.0',
      owner_role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS investment_assumptions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES investment_projects(id) ON DELETE CASCADE,
      version_tag TEXT NOT NULL,
      cashflow_basis TEXT NOT NULL CHECK(cashflow_basis IN ('NOMINAL','REAL')),
      tax_basis TEXT NOT NULL CHECK(tax_basis IN ('AFTER_TAX','PRE_TAX')),
      leverage_basis TEXT NOT NULL CHECK(leverage_basis IN ('UNLEVERED','LEVERED')),
      discount_rate_pct REAL NOT NULL,
      finance_rate_pct REAL NOT NULL,
      reinvest_rate_pct REAL NOT NULL,
      revenue_growth_pct REAL NOT NULL,
      opex_escalation_pct REAL NOT NULL,
      fx_usd_idr REAL NOT NULL DEFAULT 15920,
      source_note TEXT NOT NULL,
      is_approved INTEGER NOT NULL DEFAULT 0,
      approved_by_role TEXT,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_cashflow_schedules (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES investment_projects(id) ON DELETE CASCADE,
      version_tag TEXT NOT NULL,
      period_year INTEGER NOT NULL,
      capex_idr REAL NOT NULL,
      revenue_idr REAL NOT NULL,
      opex_idr REAL NOT NULL,
      depreciation_idr REAL NOT NULL,
      working_capital_delta_idr REAL NOT NULL,
      interest_idr REAL NOT NULL,
      tax_idr REAL NOT NULL,
      unit_volume REAL NOT NULL DEFAULT 0,
      unit_price_idr REAL NOT NULL DEFAULT 0,
      variable_cost_per_unit_idr REAL NOT NULL DEFAULT 0,
      fixed_cost_idr REAL NOT NULL DEFAULT 0,
      free_cash_flow_idr REAL NOT NULL,
      UNIQUE(project_id, version_tag, period_year)
    );

    CREATE TABLE IF NOT EXISTS investment_appraisals (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES investment_projects(id) ON DELETE CASCADE,
      assumption_version TEXT NOT NULL,
      cashflow_basis TEXT NOT NULL,
      tax_basis TEXT NOT NULL,
      leverage_basis TEXT NOT NULL,
      discount_rate_pct REAL NOT NULL,
      npv_idr REAL NOT NULL,
      irr_pct REAL,
      irr_status TEXT NOT NULL CHECK(irr_status IN ('UNIQUE','MULTIPLE_SIGN_CHANGES','NO_REAL_IRR')),
      irr_note TEXT NOT NULL,
      mirr_pct REAL,
      payback_years REAL,
      discounted_payback_years REAL,
      profitability_index REAL NOT NULL,
      break_even_revenue_idr REAL NOT NULL,
      break_even_units REAL NOT NULL,
      formula_version TEXT NOT NULL,
      verified_pass INTEGER NOT NULL DEFAULT 1,
      computed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS capital_budgets (
      id TEXT PRIMARY KEY,
      budget_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      fiscal_year INTEGER NOT NULL,
      total_ceiling_idr REAL NOT NULL,
      committed_idr REAL NOT NULL DEFAULT 0,
      target_hurdle_pi REAL NOT NULL DEFAULT 1.15,
      notes TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS capital_allocations (
      id TEXT PRIMARY KEY,
      allocation_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      capital_ceiling_idr REAL NOT NULL,
      objective_mode TEXT NOT NULL CHECK(objective_mode IN ('MAX_NPV_OPTIMIZATION','PI_RANKING','MCDA_BALANCED','IRR_BENCHMARK')),
      selected_project_ids_json TEXT NOT NULL,
      rejected_project_ids_json TEXT NOT NULL,
      total_capex_allocated_idr REAL NOT NULL,
      total_portfolio_npv_idr REAL NOT NULL,
      weighted_pi REAL NOT NULL,
      rationale_summary TEXT NOT NULL,
      comparison_json TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wacc_models (
      id TEXT PRIMARY KEY,
      model_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      project_id TEXT,
      version_tag TEXT NOT NULL,
      equity_method TEXT NOT NULL CHECK(equity_method IN ('CAPM','BUILD_UP','DIVIDEND_GROWTH')),
      cashflow_basis TEXT NOT NULL CHECK(cashflow_basis IN ('NOMINAL','REAL')),
      currency TEXT NOT NULL DEFAULT 'IDR',
      risk_free_rate_pct REAL NOT NULL,
      equity_risk_premium_pct REAL NOT NULL,
      beta REAL NOT NULL,
      country_risk_premium_pct REAL NOT NULL DEFAULT 0,
      alt_equity_premium_pct REAL NOT NULL DEFAULT 0,
      dividend_yield_pct REAL NOT NULL DEFAULT 0,
      dividend_growth_pct REAL NOT NULL DEFAULT 0,
      cost_of_equity_pct REAL NOT NULL,
      pretax_cost_of_debt_pct REAL NOT NULL,
      tax_rate_pct REAL NOT NULL,
      aftertax_cost_of_debt_pct REAL NOT NULL,
      debt_weight_pct REAL NOT NULL,
      equity_weight_pct REAL NOT NULL,
      wacc_pct REAL NOT NULL,
      sensitivity_matrix_json TEXT NOT NULL,
      source_note TEXT NOT NULL,
      is_approved INTEGER NOT NULL DEFAULT 0,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS valuation_models (
      id TEXT PRIMARY KEY,
      valuation_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      project_id TEXT,
      target_name TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'IDR',
      dcf_pv_fcf_idr REAL NOT NULL,
      dcf_pv_terminal_idr REAL NOT NULL,
      enterprise_value_idr REAL NOT NULL,
      total_debt_idr REAL NOT NULL,
      cash_and_equivalents_idr REAL NOT NULL,
      net_debt_idr REAL NOT NULL,
      equity_value_idr REAL NOT NULL,
      wacc_pct REAL NOT NULL,
      terminal_growth_pct REAL NOT NULL,
      ev_ebitda_multiple REAL NOT NULL,
      ev_revenue_multiple REAL NOT NULL,
      pe_ratio REAL NOT NULL,
      pb_ratio REAL NOT NULL,
      comps_json TEXT NOT NULL,
      precedents_json TEXT NOT NULL,
      sensitivity_json TEXT NOT NULL,
      consistency_note TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS investment_scenarios (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES investment_projects(id) ON DELETE CASCADE,
      scenario_type TEXT NOT NULL CHECK(scenario_type IN ('BASE_CASE','OPTIMISTIC','PESSIMISTIC','STRESS','MACRO_SHOCK','INDUSTRY_SHOCK','FINANCIAL_SHOCK')),
      name TEXT NOT NULL,
      probability_pct REAL,
      macro_gdp_delta_pct REAL NOT NULL DEFAULT 0,
      macro_cpi_delta_pct REAL NOT NULL DEFAULT 0,
      rate_delta_bps REAL NOT NULL DEFAULT 0,
      fx_delta_pct REAL NOT NULL DEFAULT 0,
      revenue_shock_pct REAL NOT NULL DEFAULT 0,
      opex_shock_pct REAL NOT NULL DEFAULT 0,
      effective_wacc_pct REAL NOT NULL,
      npv_idr REAL NOT NULL,
      irr_pct REAL,
      payback_years REAL,
      mc_iterations INTEGER NOT NULL DEFAULT 500,
      mc_p5_npv_idr REAL,
      mc_p50_npv_idr REAL,
      mc_p95_npv_idr REAL,
      mc_negative_npv_prob_pct REAL,
      mc_histogram_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS investment_risks (
      id TEXT PRIMARY KEY,
      risk_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      project_id TEXT,
      risk_category TEXT NOT NULL CHECK(risk_category IN ('MARKET','CREDIT','LIQUIDITY','OPERATIONAL','REGULATORY','COUNTRY','CURRENCY','INTEREST_RATE','PROJECT','COUNTERPARTY','EXECUTION')),
      title TEXT NOT NULL,
      probability_pct REAL NOT NULL,
      impact_score INTEGER NOT NULL CHECK(impact_score BETWEEN 1 AND 5),
      likelihood_score INTEGER NOT NULL CHECK(likelihood_score BETWEEN 1 AND 5),
      exposure_idr REAL NOT NULL,
      inherent_risk_score REAL NOT NULL,
      control_effectiveness_pct REAL NOT NULL,
      residual_risk_score REAL NOT NULL,
      scoring_methodology TEXT NOT NULL,
      mitigation_plan TEXT NOT NULL,
      stress_loss_idr REAL NOT NULL DEFAULT 0,
      linked_enterprise_risk_id TEXT,
      owner_role TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('OPEN','MITIGATING','MONITORED','CLOSED')),
      created_at TEXT NOT NULL
    );

    -- =========================================================================
    -- DOMAIN B: INTELLIGENCE REPORTING, BRIEFINGS, MEMOS, DECKS, TRACKING
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS executive_briefings (
      id TEXT PRIMARY KEY,
      briefing_code TEXT UNIQUE NOT NULL,
      cadence TEXT NOT NULL CHECK(cadence IN ('DAILY','WEEKLY','MONTHLY','QUARTERLY','ANNUAL')),
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      period_label TEXT NOT NULL,
      sections_json TEXT NOT NULL,
      source_datasets_json TEXT NOT NULL,
      model_version TEXT NOT NULL,
      owner_role TEXT NOT NULL,
      approval_status TEXT NOT NULL CHECK(approval_status IN ('DRAFT','IN_REVIEW','APPROVED')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS intelligence_reports (
      id TEXT PRIMARY KEY,
      report_code TEXT UNIQUE NOT NULL,
      report_type TEXT NOT NULL CHECK(report_type IN ('ECONOMIC_OUTLOOK','INDUSTRY_OUTLOOK','COUNTRY_RISK','BUSINESS_IMPACT','SCENARIO_REPORT','RESEARCH_CUSTOM','INVESTMENT_ANALYSIS','PROJECT_FEASIBILITY')),
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      scope_label TEXT NOT NULL,
      actual_data_json TEXT NOT NULL,
      forecasts_json TEXT NOT NULL,
      assumptions_json TEXT NOT NULL,
      analyst_interpretations_json TEXT NOT NULL,
      sections_json TEXT NOT NULL,
      citations_json TEXT NOT NULL,
      source_dataset TEXT NOT NULL,
      model_version TEXT NOT NULL,
      version_no INTEGER NOT NULL DEFAULT 1,
      owner_role TEXT NOT NULL,
      approval_status TEXT NOT NULL CHECK(approval_status IN ('DRAFT','IN_REVIEW','APPROVED')),
      approved_by_role TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automated_report_schedules (
      id TEXT PRIMARY KEY,
      schedule_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      report_type TEXT NOT NULL,
      frequency TEXT NOT NULL CHECK(frequency IN ('DAILY','WEEKLY','MONTHLY','QUARTERLY','ANNUAL','CUSTOM')),
      cron_or_rule TEXT NOT NULL,
      distribution_roles_json TEXT NOT NULL,
      auto_approve_allowed INTEGER NOT NULL DEFAULT 0,
      last_run_at TEXT,
      next_run_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','PAUSED'))
    );

    CREATE TABLE IF NOT EXISTS decision_memos (
      id TEXT PRIMARY KEY,
      memo_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      project_id TEXT,
      linked_decision_id TEXT,
      linked_workflow_id TEXT,
      decision_category TEXT NOT NULL DEFAULT 'CAPITAL_ALLOCATION',
      title TEXT NOT NULL,
      decision_owner TEXT NOT NULL,
      decision_context TEXT NOT NULL,
      problem_statement TEXT NOT NULL,
      strategic_objective TEXT NOT NULL,
      supporting_evidence_json TEXT NOT NULL,
      alternatives_json TEXT NOT NULL,
      financial_implications TEXT NOT NULL,
      economic_implications TEXT NOT NULL,
      risk_assessment TEXT NOT NULL,
      scenario_comparison TEXT NOT NULL,
      recommended_alternative TEXT NOT NULL,
      required_resources_idr REAL NOT NULL,
      implementation_plan TEXT NOT NULL,
      approval_authority TEXT NOT NULL,
      approval_status TEXT NOT NULL CHECK(approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
      created_by_role TEXT NOT NULL,
      approved_by_role TEXT,
      approved_at TEXT,
      review_schedule TEXT NOT NULL,
      decision_history_json TEXT NOT NULL,
      version_no INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS board_presentations (
      id TEXT PRIMARY KEY,
      deck_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      template_name TEXT NOT NULL,
      slides_json TEXT NOT NULL,
      source_dataset TEXT NOT NULL,
      model_version TEXT NOT NULL,
      owner_role TEXT NOT NULL,
      approval_status TEXT NOT NULL CHECK(approval_status IN ('DRAFT','APPROVED')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recommendation_trackers (
      id TEXT PRIMARY KEY,
      rec_code TEXT UNIQUE NOT NULL,
      memo_id TEXT REFERENCES decision_memos(id) ON DELETE SET NULL,
      linked_decision_id TEXT,
      linked_action_id TEXT,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      action_owner TEXT NOT NULL,
      implementation_plan TEXT NOT NULL,
      milestones_json TEXT NOT NULL,
      deadline TEXT NOT NULL,
      progress_pct INTEGER NOT NULL DEFAULT 0 CHECK(progress_pct BETWEEN 0 AND 100),
      status TEXT NOT NULL CHECK(status IN ('OPEN','IN_PROGRESS','ESCALATED','COMPLETED')),
      escalation_note TEXT,
      evidence_of_completion TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outcome_monitoring (
      id TEXT PRIMARY KEY,
      outcome_code TEXT UNIQUE NOT NULL,
      memo_id TEXT REFERENCES decision_memos(id) ON DELETE SET NULL,
      project_id TEXT REFERENCES investment_projects(id) ON DELETE SET NULL,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      expected_outcome TEXT NOT NULL,
      actual_outcome TEXT NOT NULL,
      expected_financial_impact_idr REAL NOT NULL,
      actual_financial_impact_idr REAL NOT NULL,
      expected_timeline_days INTEGER NOT NULL,
      actual_timeline_days INTEGER NOT NULL,
      budget_idr REAL NOT NULL,
      actual_spend_idr REAL NOT NULL,
      forecast_variance_pct REAL NOT NULL,
      risk_realization TEXT NOT NULL,
      strategic_target_pct REAL NOT NULL,
      lessons_learned TEXT NOT NULL,
      assumption_review TEXT NOT NULL,
      review_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS investment_formula_registry (
      formula_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      domain TEXT NOT NULL,
      definition TEXT NOT NULL,
      input_schema_json TEXT NOT NULL,
      unit TEXT NOT NULL,
      calculation_logic TEXT NOT NULL,
      validation_rule TEXT NOT NULL,
      test_input_json TEXT NOT NULL,
      expected_output REAL NOT NULL,
      version TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_inv_proj_entity ON investment_projects(entity_id);
    CREATE INDEX IF NOT EXISTS idx_inv_cf_proj ON project_cashflow_schedules(project_id, version_tag);
    CREATE INDEX IF NOT EXISTS idx_inv_risk_entity ON investment_risks(entity_id);
    CREATE INDEX IF NOT EXISTS idx_inv_memo_entity ON decision_memos(entity_id, approval_status);
    CREATE INDEX IF NOT EXISTS idx_inv_rec_memo ON recommendation_trackers(memo_id);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
    VALUES (?, 'Investment, Capital Allocation & Executive Decision Intelligence Center', ?)
  `).run(INVESTMENT_DECISION_SCHEMA_VERSION, new Date().toISOString());
}
