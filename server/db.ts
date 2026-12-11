import { DatabaseSync } from 'node:sqlite';
import { runEconomicMigrations } from './migrations/economicMigration.ts';
import { runTransmissionMigrations } from './migrations/transmissionMigration.ts';
import { runScenarioLabMigrations } from './migrations/scenarioLabMigration.ts';
import { runSensitivityMigrations } from './migrations/sensitivityMigration.ts';
import { runOntologyMigrations } from './migrations/ontologyMigration.ts';
import { runResearchCopilotMigrations } from './migrations/researchCopilotMigration.ts';
import { runKnowledgeCenterMigrations } from './migrations/knowledgeCenterMigration.ts';
import { runDemographicRegionalMigrations } from './migrations/demographicRegionalMigration.ts';
import { runInvestmentDecisionMigrations } from './migrations/investmentDecisionMigration.ts';
import fs from 'node:fs';
import path from 'node:path';

const dbDir = path.resolve(process.cwd(), 'database');
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const dbPath = path.join(dbDir, 'eios.db');

function openResilientDatabase(): DatabaseSync {
  const tryInit = () => {
    const conn = new DatabaseSync(dbPath);
    conn.exec(`PRAGMA journal_mode = WAL;`);
    conn.exec(`PRAGMA synchronous = NORMAL;`);
    conn.exec(`PRAGMA foreign_keys = ON;`);
    const check = conn.prepare(`PRAGMA quick_check(1)`).get() as { quick_check?: string } | undefined;
    if (check && check.quick_check && check.quick_check !== 'ok') {
      conn.close();
      throw new Error(`SQLite quick_check failed: ${check.quick_check}`);
    }
    return conn;
  };

  try {
    return tryInit();
  } catch (err) {
    console.warn('SQLite startup recovery triggered:', (err as Error)?.message || err);
    // First remove potentially corrupted/orphaned WAL/SHM files and retry
    for (const suffix of ['-wal', '-shm']) {
      const f = `${dbPath}${suffix}`;
      if (fs.existsSync(f)) {
        try { fs.unlinkSync(f); } catch { /* ignore */ }
      }
    }
    try {
      return tryInit();
    } catch {
      // Main DB file itself is malformed; archive and recreate cleanly
      if (fs.existsSync(dbPath)) {
        try {
          fs.renameSync(dbPath, `${dbPath}.corrupt.${Date.now()}`);
        } catch {
          try { fs.unlinkSync(dbPath); } catch { /* ignore */ }
        }
      }
      return tryInit();
    }
  }
}

export const db = openResilientDatabase();

export function initDatabaseSchema() {
  db.exec(`
    -- WORKSPACE CONFIGURATION
    CREATE TABLE IF NOT EXISTS workspace_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- ORGANIZATION & MASTER DATA
    CREATE TABLE IF NOT EXISTS legal_entities (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('HOLDING','SUBSIDIARY')),
      currency TEXT NOT NULL DEFAULT 'IDR',
      npwp TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE'
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      head_role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cost_centers (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      department_id TEXT NOT NULL REFERENCES departments(id),
      cost_behavior TEXT NOT NULL CHECK(cost_behavior IN ('FIXED','VARIABLE','SEMI_VARIABLE'))
    );

    CREATE TABLE IF NOT EXISTS accounting_periods (
      id TEXT PRIMARY KEY,
      period_code TEXT UNIQUE NOT NULL,
      fiscal_year INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_locked INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS exchange_rates (
      id TEXT PRIMARY KEY,
      from_currency TEXT NOT NULL,
      to_currency TEXT NOT NULL,
      rate REAL NOT NULL CHECK(rate > 0),
      effective_date TEXT NOT NULL
    );

    -- PLATFORM FOUNDATION: DATA, ONTOLOGY, GRAPH, RULES, CALCULATIONS, WORKFLOW, AUDIT
    CREATE TABLE IF NOT EXISTS data_sources (
      id TEXT PRIMARY KEY,
      source_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      source_type TEXT NOT NULL,
      domain TEXT NOT NULL,
      sync_frequency TEXT NOT NULL,
      last_sync_at TEXT NOT NULL,
      quality_score REAL NOT NULL,
      records_ingested INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'HEALTHY'
    );

    CREATE TABLE IF NOT EXISTS ingestion_batches (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL REFERENCES data_sources(id),
      idempotency_key TEXT UNIQUE NOT NULL,
      records_processed INTEGER NOT NULL,
      records_rejected INTEGER NOT NULL DEFAULT 0,
      target_ontology_type TEXT NOT NULL,
      lineage_note TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ontology_types (
      id TEXT PRIMARY KEY,
      type_code TEXT UNIQUE NOT NULL,
      type_name TEXT NOT NULL,
      domain TEXT NOT NULL,
      schema_version TEXT NOT NULL,
      description TEXT NOT NULL,
      properties_json TEXT NOT NULL,
      actions_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS object_relationships (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      source_id TEXT NOT NULL,
      source_label TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_label TEXT NOT NULL,
      relationship_type TEXT NOT NULL,
      cardinality TEXT NOT NULL,
      domain_bridge TEXT NOT NULL,
      provenance TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS business_rules (
      id TEXT PRIMARY KEY,
      rule_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      domain TEXT NOT NULL,
      trigger_event TEXT NOT NULL,
      condition_desc TEXT NOT NULL,
      action_desc TEXT NOT NULL,
      version TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      owner_role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE'
    );

    CREATE TABLE IF NOT EXISTS calculation_definitions (
      id TEXT PRIMARY KEY,
      formula_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      domain TEXT NOT NULL,
      expression TEXT NOT NULL,
      unit TEXT NOT NULL,
      rounding_rule TEXT NOT NULL,
      version TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      test_input_json TEXT NOT NULL,
      expected_output REAL NOT NULL,
      owner_role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workflow_approvals (
      id TEXT PRIMARY KEY,
      workflow_code TEXT UNIQUE NOT NULL,
      object_type TEXT NOT NULL,
      object_id TEXT NOT NULL,
      object_label TEXT NOT NULL,
      domain TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      requester_role TEXT NOT NULL,
      required_approver_role TEXT NOT NULL,
      amount_idr REAL NOT NULL DEFAULT 0,
      sod_status TEXT NOT NULL DEFAULT 'COMPLIANT',
      status TEXT NOT NULL CHECK(status IN ('PENDING','APPROVED','REJECTED')),
      decision_note TEXT,
      decided_by_role TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      object_type TEXT NOT NULL,
      object_id TEXT NOT NULL,
      previous_value TEXT,
      new_value TEXT,
      reason TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- DOMAIN 01: FINANCIAL CONTROL CENTER
    CREATE TABLE IF NOT EXISTS coa_accounts (
      id TEXT PRIMARY KEY,
      account_code TEXT UNIQUE NOT NULL,
      account_name TEXT NOT NULL,
      account_type TEXT NOT NULL CHECK(account_type IN ('ASSET','LIABILITY','EQUITY','REVENUE','COGS','EXPENSE')),
      normal_balance TEXT NOT NULL CHECK(normal_balance IN ('DEBIT','CREDIT')),
      is_current INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      journal_no TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      period_code TEXT NOT NULL REFERENCES accounting_periods(period_code),
      entry_date TEXT NOT NULL,
      journal_type TEXT NOT NULL,
      description TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'IDR',
      total_debit REAL NOT NULL,
      total_credit REAL NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('DRAFT','POSTED','REVERSED')),
      source_module TEXT NOT NULL,
      source_object_id TEXT,
      created_by_role TEXT NOT NULL,
      approved_by_role TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS journal_lines (
      id TEXT PRIMARY KEY,
      journal_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL REFERENCES coa_accounts(id),
      cost_center_id TEXT REFERENCES cost_centers(id),
      debit REAL NOT NULL DEFAULT 0 CHECK(debit >= 0),
      credit REAL NOT NULL DEFAULT 0 CHECK(credit >= 0),
      memo TEXT
    );

    CREATE TABLE IF NOT EXISTS ap_ar_invoices (
      id TEXT PRIMARY KEY,
      invoice_no TEXT UNIQUE NOT NULL,
      invoice_type TEXT NOT NULL CHECK(invoice_type IN ('AP','AR')),
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      counterparty_name TEXT NOT NULL,
      po_id TEXT,
      invoice_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      amount_idr REAL NOT NULL,
      paid_idr REAL NOT NULL DEFAULT 0,
      match_status TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('OPEN','PARTIAL','PAID','EXCEPTION'))
    );

    CREATE TABLE IF NOT EXISTS closing_checklist (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      period_code TEXT NOT NULL,
      task_name TEXT NOT NULL,
      module_area TEXT NOT NULL,
      owner_role TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PENDING','IN_REVIEW','COMPLETED'))
    );

    -- DOMAIN 02: COST INTELLIGENCE CENTER
    CREATE TABLE IF NOT EXISTS cost_drivers_abc (
      id TEXT PRIMARY KEY,
      activity_code TEXT UNIQUE NOT NULL,
      activity_name TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      cost_center_id TEXT NOT NULL REFERENCES cost_centers(id),
      driver_name TEXT NOT NULL,
      total_pool_cost_idr REAL NOT NULL,
      total_driver_volume REAL NOT NULL,
      unit_label TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_costing (
      id TEXT PRIMARY KEY,
      product_code TEXT UNIQUE NOT NULL,
      product_name TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      units_produced INTEGER NOT NULL,
      selling_price_per_unit REAL NOT NULL,
      direct_material_total REAL NOT NULL,
      direct_labor_total REAL NOT NULL,
      variable_overhead_total REAL NOT NULL,
      fixed_overhead_total REAL NOT NULL,
      standard_unit_cost REAL NOT NULL
    );

    -- DOMAIN 03: BUDGET MANAGEMENT CENTER
    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      budget_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      cost_center_id TEXT NOT NULL REFERENCES cost_centers(id),
      category TEXT NOT NULL CHECK(category IN ('OPEX','CAPEX','COGS','REVENUE')),
      fiscal_year INTEGER NOT NULL,
      version TEXT NOT NULL,
      owner_role TEXT NOT NULL,
      approved_amount REAL NOT NULL,
      committed_amount REAL NOT NULL DEFAULT 0,
      obligation_amount REAL NOT NULL DEFAULT 0,
      actual_amount REAL NOT NULL DEFAULT 0,
      forecast_eac REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('DRAFT','APPROVED','LOCKED'))
    );

    -- DOMAIN 04: PROCUREMENT CONTROL CENTER
    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      supplier_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      npwp TEXT NOT NULL,
      risk_rating TEXT NOT NULL CHECK(risk_rating IN ('LOW','MEDIUM','HIGH','CRITICAL')),
      on_time_delivery_pct REAL NOT NULL,
      contract_value_idr REAL NOT NULL,
      total_spend_ytd_idr REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE'
    );

    CREATE TABLE IF NOT EXISTS purchase_requisitions (
      id TEXT PRIMARY KEY,
      pr_number TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      cost_center_id TEXT NOT NULL REFERENCES cost_centers(id),
      budget_id TEXT NOT NULL REFERENCES budgets(id),
      requester_role TEXT NOT NULL,
      description TEXT NOT NULL,
      estimated_amount REAL NOT NULL,
      budget_check_passed INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK(status IN ('PENDING_APPROVAL','APPROVED','REJECTED','CONVERTED_TO_PO')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id TEXT PRIMARY KEY,
      po_number TEXT UNIQUE NOT NULL,
      pr_id TEXT REFERENCES purchase_requisitions(id),
      supplier_id TEXT NOT NULL REFERENCES suppliers(id),
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      cost_center_id TEXT NOT NULL REFERENCES cost_centers(id),
      budget_id TEXT NOT NULL REFERENCES budgets(id),
      description TEXT NOT NULL,
      standard_unit_price REAL NOT NULL,
      actual_unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL,
      total_amount REAL NOT NULL,
      po_date TEXT NOT NULL,
      expected_delivery_date TEXT NOT NULL,
      gr_received_qty INTEGER NOT NULL DEFAULT 0,
      invoiced_amount REAL NOT NULL DEFAULT 0,
      match_status TEXT NOT NULL CHECK(match_status IN ('OPEN','PARTIAL_GR','THREE_WAY_MATCHED','PRICE_VARIANCE_FLAG')),
      status TEXT NOT NULL CHECK(status IN ('RELEASED','RECEIVED','INVOICED','CLOSED'))
    );

    -- DOMAIN 05: FIXED ASSET MANAGEMENT CENTER
    CREATE TABLE IF NOT EXISTS fixed_assets (
      id TEXT PRIMARY KEY,
      asset_tag TEXT UNIQUE NOT NULL,
      qr_code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      cost_center_id TEXT NOT NULL REFERENCES cost_centers(id),
      acquisition_date TEXT NOT NULL,
      acquisition_cost REAL NOT NULL,
      residual_value REAL NOT NULL,
      useful_life_years INTEGER NOT NULL,
      tax_useful_life_years INTEGER NOT NULL,
      depreciation_method TEXT NOT NULL CHECK(depreciation_method IN ('STRAIGHT_LINE','DOUBLE_DECLINING','UNITS_OF_PRODUCTION')),
      accumulated_depreciation REAL NOT NULL,
      tax_accumulated_depreciation REAL NOT NULL,
      impairment_loss REAL NOT NULL DEFAULT 0,
      maintenance_cost_ytd REAL NOT NULL DEFAULT 0,
      downtime_hours_ytd REAL NOT NULL DEFAULT 0,
      condition_status TEXT NOT NULL CHECK(condition_status IN ('GOOD','FAIR','DEGRADED','CRITICAL')),
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','CIP','DISPOSED'))
    );

    CREATE TABLE IF NOT EXISTS asset_maintenance_orders (
      id TEXT PRIMARY KEY,
      order_code TEXT UNIQUE NOT NULL,
      asset_id TEXT NOT NULL REFERENCES fixed_assets(id),
      maintenance_type TEXT NOT NULL CHECK(maintenance_type IN ('PREVENTIVE','CORRECTIVE')),
      description TEXT NOT NULL,
      cost_idr REAL NOT NULL,
      downtime_hours REAL NOT NULL,
      order_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('OPEN','COMPLETED'))
    );

    -- DOMAIN 06: LEASE ACCOUNTING CENTER (PSAK 116 / IFRS 16)
    CREATE TABLE IF NOT EXISTS lease_contracts (
      id TEXT PRIMARY KEY,
      contract_code TEXT UNIQUE NOT NULL,
      lessor_name TEXT NOT NULL,
      asset_description TEXT NOT NULL,
      lease_category TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      commencement_date TEXT NOT NULL,
      lease_term_months INTEGER NOT NULL,
      payment_frequency TEXT NOT NULL CHECK(payment_frequency IN ('MONTHLY','QUARTERLY','ANNUAL')),
      periodic_payment REAL NOT NULL,
      annual_ibr_pct REAL NOT NULL,
      initial_direct_cost REAL NOT NULL DEFAULT 0,
      lease_incentive REAL NOT NULL DEFAULT 0,
      restoration_obligation REAL NOT NULL DEFAULT 0,
      prepayment REAL NOT NULL DEFAULT 0,
      initial_lease_liability REAL NOT NULL,
      initial_rou_asset REAL NOT NULL,
      elapsed_periods INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','MODIFIED','TERMINATED'))
    );

    -- DOMAIN 07: TREASURY & LIQUIDITY CENTER
    CREATE TABLE IF NOT EXISTS bank_accounts (
      id TEXT PRIMARY KEY,
      account_code TEXT UNIQUE NOT NULL,
      bank_name TEXT NOT NULL,
      account_number_masked TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      currency TEXT NOT NULL,
      balance REAL NOT NULL,
      restricted_balance REAL NOT NULL DEFAULT 0,
      account_type TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cash_forecasts (
      id TEXT PRIMARY KEY,
      period_label TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      projected_inflow REAL NOT NULL,
      projected_outflow REAL NOT NULL,
      debt_service REAL NOT NULL,
      capex_outflow REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS debt_facilities (
      id TEXT PRIMARY KEY,
      facility_code TEXT UNIQUE NOT NULL,
      lender TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      principal_idr REAL NOT NULL,
      interest_rate_pct REAL NOT NULL,
      maturity_date TEXT NOT NULL,
      covenant_dscr_min REAL NOT NULL,
      current_dscr REAL NOT NULL,
      status TEXT NOT NULL
    );

    -- DOMAIN 08: TAX COMPLIANCE CENTER (INDONESIA)
    CREATE TABLE IF NOT EXISTS tax_rules (
      id TEXT PRIMARY KEY,
      rule_code TEXT UNIQUE NOT NULL,
      jurisdiction TEXT NOT NULL DEFAULT 'ID',
      tax_type TEXT NOT NULL,
      description TEXT NOT NULL,
      rate_pct REAL NOT NULL,
      effective_date TEXT NOT NULL,
      expiry_date TEXT,
      regulation_ref TEXT NOT NULL,
      version TEXT NOT NULL,
      status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tax_filings (
      id TEXT PRIMARY KEY,
      filing_code TEXT UNIQUE NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      tax_type TEXT NOT NULL,
      period_code TEXT NOT NULL,
      tax_base_idr REAL NOT NULL,
      tax_amount_idr REAL NOT NULL,
      gl_reconciled_idr REAL NOT NULL,
      rule_version TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PREPARED','VALIDATED','APPROVED','SUBMITTED_RECORDED'))
    );

    CREATE TABLE IF NOT EXISTS fiscal_reconciliations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      period_code TEXT NOT NULL,
      accounting_profit REAL NOT NULL,
      permanent_differences REAL NOT NULL,
      temporary_differences REAL NOT NULL,
      tax_loss_carryforward REAL NOT NULL DEFAULT 0,
      tax_rate_pct REAL NOT NULL
    );

    -- DOMAIN 09: ENTERPRISE RISK CENTER
    CREATE TABLE IF NOT EXISTS enterprise_risks (
      id TEXT PRIMARY KEY,
      risk_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      owner_role TEXT NOT NULL,
      likelihood INTEGER NOT NULL CHECK(likelihood BETWEEN 1 AND 5),
      impact INTEGER NOT NULL CHECK(impact BETWEEN 1 AND 5),
      control_effectiveness_pct REAL NOT NULL,
      kri_name TEXT NOT NULL,
      kri_value TEXT NOT NULL,
      kri_threshold TEXT NOT NULL,
      mitigation_plan TEXT NOT NULL,
      linked_object_type TEXT,
      linked_object_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('OPEN','MITIGATING','MONITORED','CLOSED'))
    );

    CREATE TABLE IF NOT EXISTS internal_controls (
      id TEXT PRIMARY KEY,
      control_code TEXT UNIQUE NOT NULL,
      risk_id TEXT NOT NULL REFERENCES enterprise_risks(id),
      objective TEXT NOT NULL,
      control_type TEXT NOT NULL CHECK(control_type IN ('PREVENTIVE','DETECTIVE','CORRECTIVE')),
      frequency TEXT NOT NULL,
      last_tested_date TEXT NOT NULL,
      test_result TEXT NOT NULL CHECK(test_result IN ('EFFECTIVE','DEFICIENT'))
    );

    -- DOMAIN 10: EXECUTIVE INTELLIGENCE CENTER
    CREATE TABLE IF NOT EXISTS executive_insights (
      id TEXT PRIMARY KEY,
      insight_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      domain TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      period_code TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('CRITICAL','HIGH','MEDIUM','OPPORTUNITY')),
      summary TEXT NOT NULL,
      root_cause_hypothesis TEXT NOT NULL,
      supporting_evidence_json TEXT NOT NULL,
      financial_impact_idr REAL NOT NULL,
      operational_impact TEXT NOT NULL,
      risk_impact TEXT NOT NULL,
      recommendation TEXT NOT NULL,
      confidence_pct INTEGER NOT NULL,
      data_completeness_pct INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('NEW','UNDER_REVIEW','CONVERTED_TO_DECISION','DISMISSED'))
    );

    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      decision_code TEXT UNIQUE NOT NULL,
      insight_id TEXT REFERENCES executive_insights(id),
      title TEXT NOT NULL,
      problem_statement TEXT NOT NULL,
      affected_domains TEXT NOT NULL,
      entity_id TEXT NOT NULL REFERENCES legal_entities(id),
      owner_role TEXT NOT NULL,
      chosen_option TEXT NOT NULL,
      financial_impact_idr REAL NOT NULL,
      expected_outcome TEXT NOT NULL,
      actual_outcome TEXT,
      status TEXT NOT NULL CHECK(status IN ('PROPOSED','APPROVED','IN_EXECUTION','REVIEWED')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS action_plans (
      id TEXT PRIMARY KEY,
      action_code TEXT UNIQUE NOT NULL,
      decision_id TEXT REFERENCES decisions(id),
      title TEXT NOT NULL,
      domain TEXT NOT NULL,
      owner_role TEXT NOT NULL,
      priority TEXT NOT NULL CHECK(priority IN ('CRITICAL','HIGH','MEDIUM','LOW')),
      due_date TEXT NOT NULL,
      progress_pct INTEGER NOT NULL DEFAULT 0 CHECK(progress_pct BETWEEN 0 AND 100),
      evidence_note TEXT,
      status TEXT NOT NULL CHECK(status IN ('OPEN','IN_PROGRESS','COMPLETED'))
    );

    -- SYNTHETIC DATA GENERATOR & SIMULATION ENGINE METADATA (ISOLATED FROM REAL DATA)
    CREATE TABLE IF NOT EXISTS synthetic_datasets (
      id TEXT PRIMARY KEY,
      dataset_code TEXT UNIQUE NOT NULL,
      id_prefix TEXT UNIQUE NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      domain TEXT NOT NULL,
      industry TEXT NOT NULL DEFAULT 'MANUFACTURING',
      module TEXT NOT NULL,
      target_records INTEGER NOT NULL,
      actual_records INTEGER NOT NULL DEFAULT 0,
      counts_json TEXT NOT NULL DEFAULT '{}',
      seed TEXT NOT NULL,
      scenario TEXT NOT NULL DEFAULT 'BASE_CASE',
      date_start TEXT NOT NULL,
      date_end TEXT NOT NULL,
      granularity TEXT NOT NULL DEFAULT 'MONTHLY',
      status TEXT NOT NULL CHECK(status IN ('QUEUED','RUNNING','PAUSED','COMPLETED','CANCELLED','FAILED')),
      progress_pct REAL NOT NULL DEFAULT 0,
      processing_speed_rps REAL NOT NULL DEFAULT 0,
      generation_ms INTEGER NOT NULL DEFAULT 0,
      insertion_ms INTEGER NOT NULL DEFAULT 0,
      quality_score REAL NOT NULL DEFAULT 0,
      validation_report_json TEXT,
      benchmark_json TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS synthetic_scenario_runs (
      id TEXT PRIMARY KEY,
      dataset_id TEXT REFERENCES synthetic_datasets(id) ON DELETE CASCADE,
      scenario_name TEXT NOT NULL,
      params_json TEXT NOT NULL,
      baseline_metrics_json TEXT NOT NULL,
      simulated_metrics_json TEXT NOT NULL,
      time_series_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS synthetic_benchmarks (
      id TEXT PRIMARY KEY,
      dataset_id TEXT REFERENCES synthetic_datasets(id) ON DELETE CASCADE,
      target_records INTEGER NOT NULL,
      actual_records INTEGER NOT NULL,
      generation_ms INTEGER NOT NULL,
      insertion_ms INTEGER NOT NULL,
      query_ms INTEGER NOT NULL,
      validation_ms INTEGER NOT NULL,
      memory_mb REAL NOT NULL,
      records_per_sec REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    -- PERFORMANCE INDEXES FOR LARGE-SCALE (100K-1M+) AGGREGATIONS & QUERIES
    CREATE INDEX IF NOT EXISTS idx_dept_entity ON departments(entity_id);
    CREATE INDEX IF NOT EXISTS idx_cc_entity ON cost_centers(entity_id);
    CREATE INDEX IF NOT EXISTS idx_je_entity_period_date ON journal_entries(entity_id, period_code, entry_date);
    CREATE INDEX IF NOT EXISTS idx_je_status ON journal_entries(status);
    CREATE INDEX IF NOT EXISTS idx_jl_journal ON journal_lines(journal_id);
    CREATE INDEX IF NOT EXISTS idx_jl_account ON journal_lines(account_id);
    CREATE INDEX IF NOT EXISTS idx_inv_entity_due ON ap_ar_invoices(entity_id, due_date);
    CREATE INDEX IF NOT EXISTS idx_bud_entity ON budgets(entity_id);
    CREATE INDEX IF NOT EXISTS idx_pr_entity ON purchase_requisitions(entity_id);
    CREATE INDEX IF NOT EXISTS idx_po_entity_date ON purchase_orders(entity_id, po_date);
    CREATE INDEX IF NOT EXISTS idx_po_supplier ON purchase_orders(supplier_id);
    CREATE INDEX IF NOT EXISTS idx_fa_entity ON fixed_assets(entity_id);
    CREATE INDEX IF NOT EXISTS idx_mnt_asset_date ON asset_maintenance_orders(asset_id, order_date);
    CREATE INDEX IF NOT EXISTS idx_lse_entity ON lease_contracts(entity_id);
    CREATE INDEX IF NOT EXISTS idx_bnk_entity ON bank_accounts(entity_id);
    CREATE INDEX IF NOT EXISTS idx_cf_entity ON cash_forecasts(entity_id);
    CREATE INDEX IF NOT EXISTS idx_tax_entity ON tax_filings(entity_id);
    CREATE INDEX IF NOT EXISTS idx_rsk_entity ON enterprise_risks(entity_id);
    CREATE INDEX IF NOT EXISTS idx_ctrl_risk ON internal_controls(risk_id);
    CREATE INDEX IF NOT EXISTS idx_rel_src ON object_relationships(source_type, source_id);
    CREATE INDEX IF NOT EXISTS idx_rel_tgt ON object_relationships(target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_aud_created ON audit_logs(created_at DESC);
  `);

  runEconomicMigrations();
  runTransmissionMigrations();
  runScenarioLabMigrations();
  runSensitivityMigrations();
  runOntologyMigrations();
  runResearchCopilotMigrations();
  runKnowledgeCenterMigrations();
  runDemographicRegionalMigrations();
  runInvestmentDecisionMigrations();
}
