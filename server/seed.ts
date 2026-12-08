import { db } from './db.ts';
import { calculateLeaseSchedule } from './engines.ts';

/**
 * Clears all operational company/transaction tables while preserving
 * system structural metadata (COA, accounting periods, FX, tax rules,
 * ontology types, business rules, calculation registry, data sources).
 */
export function clearOperationalData() {
  db.exec('BEGIN');
  try {
    const tablesToClear = [
      'synthetic_benchmarks',
      'synthetic_scenario_runs',
      'synthetic_datasets',
      'action_plans',
      'decisions',
      'executive_insights',
      'internal_controls',
      'enterprise_risks',
      'fiscal_reconciliations',
      'tax_filings',
      'debt_facilities',
      'cash_forecasts',
      'bank_accounts',
      'lease_contracts',
      'asset_maintenance_orders',
      'fixed_assets',
      'purchase_orders',
      'purchase_requisitions',
      'suppliers',
      'budgets',
      'product_costing',
      'cost_drivers_abc',
      'closing_checklist',
      'ap_ar_invoices',
      'journal_lines',
      'journal_entries',
      'workflow_approvals',
      'object_relationships',
      'ingestion_batches',
      'audit_logs',
      'cost_centers',
      'departments',
      'legal_entities',
    ];
    for (const tbl of tablesToClear) {
      db.exec(`DELETE FROM ${tbl}`);
    }
    db.prepare(`INSERT OR REPLACE INTO workspace_meta (key, value) VALUES ('workspace_mode', 'clean')`).run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Seeds ONLY non-company system structural metadata (COA, periods, FX, tax rules,
 * ontology schemas, business rules, calculation test suite, data connectors)
 * and ensures the initial startup is clean (no sample template shown directly).
 */
export function seedSystemMetadata() {
  const now = '2026-12-06T09:00:00.000Z';

  db.exec('BEGIN');
  try {
    // 1. Accounting Periods
    const periodCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM accounting_periods`).get() as { cnt: number }).cnt;
    if (periodCnt === 0) {
      const insertPeriod = db.prepare(`INSERT INTO accounting_periods (id, period_code, fiscal_year, start_date, end_date, is_locked) VALUES (?, ?, ?, ?, ?, ?)`);
      insertPeriod.run('PER-2026-10', '2026-10', 2026, '2026-10-01', '2026-10-31', 1);
      insertPeriod.run('PER-2026-11', '2026-11', 2026, '2026-11-01', '2026-11-30', 1);
      insertPeriod.run('PER-2026-12', '2026-12', 2026, '2026-12-01', '2026-12-31', 0);
    }

    // 2. Exchange Rates
    const fxCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM exchange_rates`).get() as { cnt: number }).cnt;
    if (fxCnt === 0) {
      const insertFx = db.prepare(`INSERT INTO exchange_rates (id, from_currency, to_currency, rate, effective_date) VALUES (?, ?, ?, ?, ?)`);
      insertFx.run('FX-USD-IDR', 'USD', 'IDR', 15850, '2026-12-01');
      insertFx.run('FX-SGD-IDR', 'SGD', 'IDR', 11820, '2026-12-01');
      insertFx.run('FX-EUR-IDR', 'EUR', 'IDR', 16940, '2026-12-01');
    }

    // 3. Chart of Accounts (Standard COA)
    const coaCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM coa_accounts`).get() as { cnt: number }).cnt;
    if (coaCnt === 0) {
      const insertCoa = db.prepare(`INSERT INTO coa_accounts (id, account_code, account_name, account_type, normal_balance, is_current) VALUES (?, ?, ?, ?, ?, ?)`);
      insertCoa.run('COA-1110', '1110', 'Kas dan Setara Kas', 'ASSET', 'DEBIT', 1);
      insertCoa.run('COA-1120', '1120', 'Piutang Usaha (Accounts Receivable)', 'ASSET', 'DEBIT', 1);
      insertCoa.run('COA-1130', '1130', 'Persediaan Bahan Baku & Barang Jadi', 'ASSET', 'DEBIT', 1);
      insertCoa.run('COA-1140', '1140', 'PPN Masukan (Input VAT)', 'ASSET', 'DEBIT', 1);
      insertCoa.run('COA-1210', '1210', 'Aset Tetap — Mesin & Peralatan', 'ASSET', 'DEBIT', 0);
      insertCoa.run('COA-1219', '1219', 'Akumulasi Penyusutan Aset Tetap', 'ASSET', 'CREDIT', 0);
      insertCoa.run('COA-1220', '1220', 'Aset Hak Guna (ROU Asset PSAK 116)', 'ASSET', 'DEBIT', 0);
      insertCoa.run('COA-2110', '2110', 'Utang Usaha (Accounts Payable)', 'LIABILITY', 'CREDIT', 1);
      insertCoa.run('COA-2120', '2120', 'Utang Pajak (PPN Keluaran & PPh)', 'LIABILITY', 'CREDIT', 1);
      insertCoa.run('COA-2130', '2130', 'Liabilitas Sewa Jangka Pendek', 'LIABILITY', 'CREDIT', 1);
      insertCoa.run('COA-2210', '2210', 'Utang Bank Jangka Panjang', 'LIABILITY', 'CREDIT', 0);
      insertCoa.run('COA-2220', '2220', 'Liabilitas Sewa Jangka Panjang (PSAK 116)', 'LIABILITY', 'CREDIT', 0);
      insertCoa.run('COA-3100', '3100', 'Modal Disetor & Saldo Laba', 'EQUITY', 'CREDIT', 0);
      insertCoa.run('COA-4100', '4100', 'Pendapatan Usaha', 'REVENUE', 'CREDIT', 1);
      insertCoa.run('COA-5100', '5100', 'Beban Pokok Penjualan (COGS)', 'COGS', 'DEBIT', 1);
      insertCoa.run('COA-6100', '6100', 'Beban Operasional & Pemeliharaan', 'EXPENSE', 'DEBIT', 1);
      insertCoa.run('COA-6200', '6200', 'Beban Penyusutan & Amortisasi ROU', 'EXPENSE', 'DEBIT', 1);
      insertCoa.run('COA-6300', '6300', 'Beban Bunga Pinjaman & Sewa', 'EXPENSE', 'DEBIT', 1);
      insertCoa.run('COA-7100', '7100', 'Beban Pajak Penghasilan Badan', 'EXPENSE', 'DEBIT', 1);
    }

    // 4. Tax Regulation Rules (Indonesia)
    const taxRuleCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM tax_rules`).get() as { cnt: number }).cnt;
    if (taxRuleCnt === 0) {
      const insertTaxRule = db.prepare(`INSERT INTO tax_rules (id, rule_code, jurisdiction, tax_type, description, rate_pct, effective_date, expiry_date, regulation_ref, version, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      insertTaxRule.run('TXR-01', 'ID-PPN-11', 'ID', 'PPN', 'Tarif Umum PPN Penyerahan Dalam Negeri', 11.0, '2022-04-01', '2024-12-31', 'UU HPP No. 7 Tahun 2021 Pasal 7', 'v1.0', 'SUPERSEDED');
      insertTaxRule.run('TXR-02', 'ID-PPN-12-LUX', 'ID', 'PPN', 'Tarif PPN 12% dengan DPP Nilai Lain 11/12 untuk Non-Mewah (Efektif 11%)', 11.0, '2025-01-01', null, 'PMK No. 131 Tahun 2024', 'v2.1', 'ACTIVE');
      insertTaxRule.run('TXR-03', 'ID-PPH-BADAN', 'ID', 'PPH_BADAN', 'Tarif Tunggal Pajak Penghasilan Badan', 22.0, '2022-01-01', null, 'UU HPP No. 7 Tahun 2021 Pasal 17', 'v1.2', 'ACTIVE');
      insertTaxRule.run('TXR-04', 'ID-PPH-23-JASA', 'ID', 'PPH_23', 'Pemotongan PPh Pasal 23 atas Jasa Teknik & Pemeliharaan', 2.0, '2015-07-01', null, 'PMK-141/PMK.03/2015', 'v1.0', 'ACTIVE');
      insertTaxRule.run('TXR-05', 'ID-PPH-4-2-SEWA', 'ID', 'PPH_4_2', 'PPh Final Sewa Tanah dan/atau Bangunan', 10.0, '2017-01-01', null, 'PP No. 34 Tahun 2017', 'v1.0', 'ACTIVE');
    }

    // 5. Data Source Connectors
    const insertDS = db.prepare(`INSERT OR IGNORE INTO data_sources (id, source_code, name, source_type, domain, sync_frequency, last_sync_at, quality_score, records_ingested, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertDS.run('DS-01', 'ERP-SAP-S4', 'SAP S/4HANA Core ERP Ledger', 'ERP_API', 'Financial & Procurement', 'REALTIME_15M', now, 100.0, 0, 'HEALTHY');
    insertDS.run('DS-02', 'BNK-HOST-API', 'Corporate Banking Host-to-Host ISO 20022', 'BANKING_ISO20022', 'Treasury & Cash', 'HOURLY', now, 100.0, 0, 'HEALTHY');
    insertDS.run('DS-03', 'TAX-EFAKTUR', 'DJP e-Faktur & e-Bupot Gateway', 'TAX_GATEWAY', 'Tax Compliance', 'DAILY', now, 100.0, 0, 'HEALTHY');
    insertDS.run('DS-04', 'IOT-PLANT-CNC', 'Plant SCADA & Asset Downtime Telemetry', 'IOT_STREAM', 'Fixed Asset & Cost', 'EVERY_5M', now, 100.0, 0, 'HEALTHY');
    insertDS.run('DS-05', 'EIOS-MANUAL-INPUT', 'EIOS Unified Data Input & CSV/JSON Importer', 'MANUAL_ENTRY', 'Cross-Domain', 'ON_DEMAND', now, 100.0, 0, 'HEALTHY');

    // 6. Ontology Types
    const ontCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM ontology_types`).get() as { cnt: number }).cnt;
    if (ontCnt === 0) {
      const insertOnt = db.prepare(`INSERT INTO ontology_types (id, type_code, type_name, domain, schema_version, description, properties_json, actions_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
      insertOnt.run('ONT-01', 'LegalEntity', 'Legal Entity / Perusahaan', 'Organization', 'v1.0', 'Entitas hukum dalam grup holding beserta profil pajak dan mata uang fungsional.', '["code","name","entity_type","currency","npwp"]', '["Consolidate","LockPeriod"]');
      insertOnt.run('ONT-02', 'Budget', 'Budget Allocation & Control', 'Budget Management', 'v1.2', 'Alokasi anggaran per cost center dengan kontrol komitmen dan realisasi.', '["budget_code","category","approved_amount","committed_amount","actual_amount"]', '["CheckAvailability","ApproveTransfer"]');
      insertOnt.run('ONT-03', 'PurchaseOrder', 'Purchase Order (PO)', 'Procurement Control', 'v1.4', 'Pesanan pembelian resmi yang mengikat komitmen anggaran dan pemasok.', '["po_number","supplier_id","total_amount","match_status"]', '["ThreeWayMatch","ReleasePO"]');
      insertOnt.run('ONT-04', 'FixedAsset', 'Fixed Asset & Equipment', 'Fixed Asset Management', 'v1.3', 'Aset tetap produktif dengan multi-book depresiasi akuntansi dan fiskal.', '["asset_tag","acquisition_cost","useful_life_years","depreciation_method","condition_status"]', '["RunDepreciation","CreateMaintenance","DisposeAsset"]');
      insertOnt.run('ONT-05', 'LeaseContract', 'Lease Contract (PSAK 116)', 'Lease Accounting', 'v1.1', 'Kontrak sewa dengan kalkulasi PV Liabilitas Sewa dan Aset Hak Guna (ROU).', '["contract_code","lease_term_months","annual_ibr_pct","initial_lease_liability","initial_rou_asset"]', '["RecalculateSchedule","ModifyLease"]');
      insertOnt.run('ONT-06', 'JournalEntry', 'General Ledger Journal', 'Financial Control', 'v1.0', 'Entri jurnal double-entry tervalidasi yang membentuk laporan keuangan.', '["journal_no","period_code","total_debit","total_credit","status"]', '["PostJournal","ReverseJournal"]');
      insertOnt.run('ONT-07', 'EnterpriseRisk', 'Enterprise Risk & Control', 'Enterprise Risk', 'v1.2', 'Register risiko lintas domain yang terhubung dengan kontrol internal dan KRI.', '["risk_code","likelihood","impact","control_effectiveness_pct","kri_value"]', '["AssessRisk","TestControl"]');
      insertOnt.run('ONT-08', 'ExecutiveDecision', 'Executive Decision & Action', 'Executive Intelligence', 'v1.0', 'Keputusan strategis manajemen beserta bukti, skenario, dan rencana aksi.', '["decision_code","chosen_option","financial_impact_idr","status"]', '["ApproveDecision","TrackOutcome"]');
    }

    // 7. Business Rules Registry
    const ruleCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM business_rules`).get() as { cnt: number }).cnt;
    if (ruleCnt === 0) {
      const insertRule = db.prepare(`INSERT INTO business_rules (id, rule_code, name, domain, trigger_event, condition_desc, action_desc, version, effective_date, owner_role, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      insertRule.run('RUL-01', 'RULE-FIN-001', 'Strict Double-Entry Balance Enforcement', 'Financial Control', 'ON_JOURNAL_POST', 'SUM(debit) !== SUM(credit) OR lines.length < 2', 'Tolak posting dan catat exception ke audit log', 'v1.0', '2026-01-01', 'Controller', 'ACTIVE');
      insertRule.run('RUL-02', 'RULE-FIN-002', 'Accounting Period Lock Guard', 'Financial Control', 'ON_JOURNAL_POST', 'accounting_periods.is_locked === 1', 'Blokir posting biasa pada periode terkunci', 'v1.0', '2026-01-01', 'Controller', 'ACTIVE');
      insertRule.run('RUL-03', 'RULE-BUD-001', 'Pre-Approval Budget Availability Gate', 'Budget Management', 'ON_PR_SUBMIT', 'estimated_amount > (approved - actual - committed - obligation)', 'Tandai budget_check_passed = 0 dan wajibkan Budget Override CFO', 'v1.2', '2026-03-01', 'CFO', 'ACTIVE');
      insertRule.run('RUL-04', 'RULE-PROC-001', 'Three-Way Matching Price Tolerance (5%)', 'Procurement Control', 'ON_INVOICE_MATCH', 'ABS(invoice_price - po_price) / po_price > 0.05', 'Kunci pembayaran & buat exception PRICE_VARIANCE_FLAG', 'v1.1', '2026-02-01', 'Procurement Manager', 'ACTIVE');
      insertRule.run('RUL-05', 'RULE-SEC-001', 'Segregation of Duties (SoD) Approval Guard', 'Security & Governance', 'ON_WORKFLOW_APPROVE', 'active_role === workflow.requester_role', 'Blokir persetujuan mandiri dan minta otorisasi peran lain', 'v1.0', '2026-01-01', 'Internal Auditor', 'ACTIVE');
    }

    // 8. Calculation Registry & Test Harness
    const calcCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM calculation_definitions`).get() as { cnt: number }).cnt;
    if (calcCnt === 0) {
      const leaseSampleCalc = calculateLeaseSchedule({ leaseTermMonths: 60, paymentFrequency: 'ANNUAL', periodicPayment: 2800000000, annualIbrPct: 7.5, initialDirectCost: 150000000, restorationObligation: 250000000 });
      const insertCalc = db.prepare(`INSERT INTO calculation_definitions (id, formula_code, name, domain, expression, unit, rounding_rule, version, effective_date, test_input_json, expected_output, owner_role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      insertCalc.run('CLC-01', 'CALC-FIN-001', 'Current Ratio', 'Financial Control', 'Current Assets / Current Liabilities', 'x', '2 Decimal Half-Up', 'v1.0', '2026-01-01', JSON.stringify({ currentAssets: 75000000000, currentLiabilities: 30000000000 }), 2.5, 'Controller');
      insertCalc.run('CLC-02', 'CALC-FIN-002', 'Working Capital', 'Financial Control', 'Current Assets - Current Liabilities', 'IDR', 'Integer IDR', 'v1.0', '2026-01-01', JSON.stringify({ currentAssets: 75000000000, currentLiabilities: 30000000000 }), 45000000000, 'CFO');
      insertCalc.run('CLC-03', 'CALC-COST-001', 'ABC Activity Cost Rate', 'Cost Intelligence', 'Total Activity Pool Cost / Total Activity Driver Volume', 'IDR/Unit', 'Integer IDR', 'v1.1', '2026-01-01', JSON.stringify({ totalPoolCost: 3420000000, totalDriverVolume: 12000 }), 285000, 'Cost Analyst');
      insertCalc.run('CLC-04', 'CALC-COST-002', 'Break-Even Point (Units)', 'Cost Intelligence', 'CEIL(Fixed Cost / (Selling Price - Variable Unit Cost))', 'Unit', 'Ceiling Integer', 'v1.0', '2026-01-01', JSON.stringify({ fixedCost: 2700000000, sellingPrice: 6200000, variableUnitCost: 4194444 }), 1347, 'Cost Analyst');
      insertCalc.run('CLC-05', 'CALC-BUD-001', 'Available Budget', 'Budget Management', 'Approved Budget - Actual - Committed - Obligation', 'IDR', 'Integer IDR', 'v1.0', '2026-01-01', JSON.stringify({ approved: 9500000000, actual: 2200000000, committed: 1150000000, obligation: 0 }), 6150000000, 'Budget Manager');
      insertCalc.run('CLC-06', 'CALC-PROC-001', 'Purchase Price Variance (PPV)', 'Procurement Control', '(Actual Price - Standard Price) * Actual Quantity', 'IDR', 'Integer IDR', 'v1.0', '2026-01-01', JSON.stringify({ actualPrice: 23100000, standardPrice: 20550000, quantity: 200 }), 510000000, 'Procurement Manager');
      insertCalc.run('CLC-07', 'CALC-ASSET-001', 'Straight-Line Annual Depreciation', 'Fixed Asset', '(Acquisition Cost - Residual Value) / Useful Life', 'IDR/Year', 'Integer IDR', 'v1.0', '2026-01-01', JSON.stringify({ cost: 5200000000, residual: 400000000, usefulLife: 10 }), 480000000, 'Asset Manager');
      insertCalc.run('CLC-08', 'CALC-LEASE-001', 'PSAK 116 Initial Lease Liability (PV)', 'Lease Accounting', 'SUM(Payment_t / (1 + r)^t)', 'IDR', 'Integer IDR', 'v1.2', '2026-01-01', JSON.stringify({ months: 60, frequency: 'ANNUAL', payment: 2800000000, ibrPct: 7.5 }), leaseSampleCalc.initialLeaseLiability, 'Lease Accountant');
      insertCalc.run('CLC-09', 'CALC-TREAS-001', 'Cash Conversion Cycle (CCC)', 'Treasury & Liquidity', 'DSO + DIO - DPO', 'Days', '1 Decimal', 'v1.0', '2026-01-01', JSON.stringify({ dso: 42.5, dio: 38.0, dpo: 34.2 }), 46.3, 'Treasury Manager');
      insertCalc.run('CLC-10', 'CALC-TAX-001', 'Corporate Current Tax Provision (PPh Badan)', 'Tax Compliance', 'MAX(0, (AccountingProfit + PermDiff + TempDiff - LossCF)) * Rate', 'IDR', 'Integer IDR', 'v2.0', '2026-01-01', JSON.stringify({ accountingProfit: 13420000000, permanentDifferences: 640000000, temporaryDifferences: -480000000, taxLossCarryforward: 0, taxRatePct: 22 }), 2987600000, 'Tax Manager');
      insertCalc.run('CLC-11', 'CALC-RISK-001', 'Inherent Risk Score', 'Enterprise Risk', 'Likelihood * Impact', 'Score', 'Integer', 'v1.0', '2026-01-01', JSON.stringify({ likelihood: 5, impact: 4 }), 20, 'Risk Manager');
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  // Ensure initial workspace starts clean (do NOT show sample template directly on first run)
  const modeRow = db.prepare(`SELECT value FROM workspace_meta WHERE key = 'workspace_mode'`).get() as { value: string } | undefined;
  if (!modeRow) {
    clearOperationalData();
  }
}

/**
 * Explicitly loads the sample demonstration template dataset ONLY when requested by the user.
 */
export function seedSampleTemplateData() {
  seedSystemMetadata();
  clearOperationalData();

  db.exec('BEGIN');
  try {
    const now = '2026-12-06T09:00:00.000Z';

    const insertEntity = db.prepare(`INSERT INTO legal_entities (id, code, name, entity_type, currency, npwp, status) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    insertEntity.run('ENT-HOLD', 'NSH-00', 'PT Nusantara Holding Tbk', 'HOLDING', 'IDR', '01.304.882.1-091.000', 'ACTIVE');
    insertEntity.run('ENT-MFG', 'NSM-01', 'PT Nusantara Manufaktur', 'SUBSIDIARY', 'IDR', '01.482.119.4-054.000', 'ACTIVE');
    insertEntity.run('ENT-LOG', 'NSL-02', 'PT Nusantara Logistik', 'SUBSIDIARY', 'IDR', '01.519.220.8-062.000', 'ACTIVE');
    insertEntity.run('ENT-ENR', 'NSE-03', 'PT Nusantara Energi', 'SUBSIDIARY', 'IDR', '02.118.440.3-073.000', 'ACTIVE');

    const insertDept = db.prepare(`INSERT INTO departments (id, code, name, entity_id, head_role) VALUES (?, ?, ?, ?, ?)`);
    insertDept.run('DEP-CORP-FIN', 'FIN-HQ', 'Corporate Finance & Treasury', 'ENT-HOLD', 'CFO');
    insertDept.run('DEP-MFG-PROD', 'MFG-PR', 'Produksi & Rekayasa Pabrik', 'ENT-MFG', 'COO');
    insertDept.run('DEP-MFG-PROC', 'MFG-SC', 'Supply Chain & Pengadaan', 'ENT-MFG', 'Procurement Manager');
    insertDept.run('DEP-LOG-OPS', 'LOG-OP', 'Operasional Armada & Gudang', 'ENT-LOG', 'COO');
    insertDept.run('DEP-ENR-OPS', 'ENR-OP', 'Operasional Pembangkit & Layanan', 'ENT-ENR', 'Department Manager');

    const insertCC = db.prepare(`INSERT INTO cost_centers (id, code, name, entity_id, department_id, cost_behavior) VALUES (?, ?, ?, ?, ?, ?)`);
    insertCC.run('CC-HQ-FIN', 'CC-101', 'Holding Finance & Risk Control', 'ENT-HOLD', 'DEP-CORP-FIN', 'FIXED');
    insertCC.run('CC-MFG-LINE1', 'CC-201', 'Lini Produksi Presisi Cikarang', 'ENT-MFG', 'DEP-MFG-PROD', 'VARIABLE');
    insertCC.run('CC-MFG-MAINT', 'CC-202', 'Pemeliharaan Mesin & Utilitas', 'ENT-MFG', 'DEP-MFG-PROD', 'SEMI_VARIABLE');
    insertCC.run('CC-MFG-PROC', 'CC-203', 'Pengadaan Material Strategis', 'ENT-MFG', 'DEP-MFG-PROC', 'VARIABLE');
    insertCC.run('CC-LOG-FLEET', 'CC-301', 'Operasional Truk & Distribusi', 'ENT-LOG', 'DEP-LOG-OPS', 'SEMI_VARIABLE');
    insertCC.run('CC-ENR-PLANT', 'CC-401', 'Operasional Turbin & Energi', 'ENT-ENR', 'DEP-ENR-OPS', 'FIXED');

    const insertJE = db.prepare(`
      INSERT INTO journal_entries (id, journal_no, entity_id, period_code, entry_date, journal_type, description, currency, total_debit, total_credit, status, source_module, source_object_id, created_by_role, approved_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertJL = db.prepare(`INSERT INTO journal_lines (id, journal_id, account_id, cost_center_id, debit, credit, memo) VALUES (?, ?, ?, ?, ?, ?, ?)`);

    insertJE.run('JE-001', 'JRN-2026-12-001', 'ENT-MFG', '2026-12', '2026-12-01', 'AUTO_SUBLEDGER', 'Saldo Awal & Pengakuan Kas/Aset PT Nusantara Manufaktur', 'IDR', 142500000000, 142500000000, 'POSTED', 'FINANCIAL_CONTROL', 'OB-MFG-2026', 'Accountant', 'Controller', now);
    insertJL.run('JL-001A', 'JE-001', 'COA-1110', 'CC-MFG-LINE1', 34500000000, 0, 'Kas Bank Mandiri & BCA Manufaktur');
    insertJL.run('JL-001B', 'JE-001', 'COA-1120', 'CC-MFG-LINE1', 21800000000, 0, 'Piutang Pelanggan Industri');
    insertJL.run('JL-001C', 'JE-001', 'COA-1130', 'CC-MFG-LINE1', 18400000000, 0, 'Persediaan Baja & Komponen');
    insertJL.run('JL-001D', 'JE-001', 'COA-1210', 'CC-MFG-MAINT', 54000000000, 0, 'Mesin Produksi & Fasilitas Pabrik');
    insertJL.run('JL-001E', 'JE-001', 'COA-1220', 'CC-MFG-LINE1', 13800000000, 0, 'ROU Asset Gudang & Mesin Sewa');
    insertJL.run('JL-001F', 'JE-001', 'COA-1219', 'CC-MFG-MAINT', 0, 16200000000, 'Akumulasi Penyusutan');
    insertJL.run('JL-001G', 'JE-001', 'COA-2110', 'CC-MFG-PROC', 0, 14900000000, 'Utang Supplier Bahan Baku');
    insertJL.run('JL-001H', 'JE-001', 'COA-2120', 'CC-MFG-LINE1', 0, 3850000000, 'Utang PPN & PPh Badan');
    insertJL.run('JL-001I', 'JE-001', 'COA-2210', 'CC-MFG-LINE1', 0, 32000000000, 'Fasilitas Kredit Investasi Bank');
    insertJL.run('JL-001J', 'JE-001', 'COA-2220', 'CC-MFG-LINE1', 0, 12150000000, 'Liabilitas Sewa PSAK 116');
    insertJL.run('JL-001K', 'JE-001', 'COA-3100', 'CC-MFG-LINE1', 0, 63400000000, 'Ekuitas & Saldo Laba');

    insertJE.run('JE-002', 'JRN-2026-12-002', 'ENT-MFG', '2026-12', '2026-12-03', 'AUTO_REVENUE', 'Pengakuan Pendapatan & COGS Q4 Manufaktur', 'IDR', 64200000000, 64200000000, 'POSTED', 'FINANCIAL_CONTROL', 'INV-BATCH-12', 'Accountant', 'Controller', now);
    insertJL.run('JL-002A', 'JE-002', 'COA-1120', 'CC-MFG-LINE1', 42800000000, 0, 'Piutang Penjualan Produk Katup & Pipa');
    insertJL.run('JL-002B', 'JE-002', 'COA-4100', 'CC-MFG-LINE1', 0, 42800000000, 'Pendapatan Penjualan Industri');
    insertJL.run('JL-002C', 'JE-002', 'COA-5100', 'CC-MFG-LINE1', 21400000000, 0, 'COGS Material & Tenaga Kerja Langsung');
    insertJL.run('JL-002D', 'JE-002', 'COA-1130', 'CC-MFG-LINE1', 0, 21400000000, 'Pemakaian Persediaan Bahan Baku');

    insertJE.run('JE-003', 'JRN-2026-12-003', 'ENT-MFG', '2026-12', '2026-12-05', 'ACCRUAL', 'Beban Pemeliharaan Mesin CNC, Penyusutan & Bunga', 'IDR', 9450000000, 9450000000, 'POSTED', 'COST_INTELLIGENCE', 'AST-CNC-04', 'Cost Analyst', 'Controller', now);
    insertJL.run('JL-003A', 'JE-003', 'COA-6100', 'CC-MFG-MAINT', 4850000000, 0, 'Beban Pemeliharaan Korektif & Operasional');
    insertJL.run('JL-003B', 'JE-003', 'COA-6200', 'CC-MFG-MAINT', 2150000000, 0, 'Penyusutan Aset Tetap & ROU');
    insertJL.run('JL-003C', 'JE-003', 'COA-6300', 'CC-MFG-LINE1', 980000000, 0, 'Beban Bunga Pinjaman & Akresi Sewa');
    insertJL.run('JL-003D', 'JE-003', 'COA-7100', 'CC-MFG-LINE1', 1470000000, 0, 'Provisi Pajak Penghasilan Kini');
    insertJL.run('JL-003E', 'JE-003', 'COA-2110', 'CC-MFG-MAINT', 0, 4850000000, 'Utang Vendor Pemeliharaan');
    insertJL.run('JL-003F', 'JE-003', 'COA-1219', 'CC-MFG-MAINT', 0, 2150000000, 'Akumulasi Penyusutan Periode Berjalan');
    insertJL.run('JL-003G', 'JE-003', 'COA-2130', 'CC-MFG-LINE1', 0, 980000000, 'Akrual Bunga & Sewa');
    insertJL.run('JL-003H', 'JE-003', 'COA-2120', 'CC-MFG-LINE1', 0, 1470000000, 'Utang PPh Badan');

    insertJE.run('JE-004', 'JRN-2026-12-004', 'ENT-LOG', '2026-12', '2026-12-04', 'AUTO_SUBLEDGER', 'Operasional & Pendapatan PT Nusantara Logistik', 'IDR', 52400000000, 52400000000, 'POSTED', 'FINANCIAL_CONTROL', 'LOG-Q4', 'Accountant', 'Controller', now);
    insertJL.run('JL-004A', 'JE-004', 'COA-1110', 'CC-LOG-FLEET', 18200000000, 0, 'Kas Operasional Logistik');
    insertJL.run('JL-004B', 'JE-004', 'COA-1120', 'CC-LOG-FLEET', 11400000000, 0, 'Piutang Jasa Pengiriman');
    insertJL.run('JL-004C', 'JE-004', 'COA-4100', 'CC-LOG-FLEET', 0, 24600000000, 'Pendapatan Logistik & Pergudangan');
    insertJL.run('JL-004D', 'JE-004', 'COA-5100', 'CC-LOG-FLEET', 14200000000, 0, 'Beban BBM, Tol & Armada');
    insertJL.run('JL-004E', 'JE-004', 'COA-6100', 'CC-LOG-FLEET', 4600000000, 0, 'Beban Operasional Gudang');
    insertJL.run('JL-004F', 'JE-004', 'COA-6200', 'CC-LOG-FLEET', 4000000000, 0, 'Depresiasi Truk & ROU');
    insertJL.run('JL-004G', 'JE-004', 'COA-2110', 'CC-LOG-FLEET', 0, 7900000000, 'Utang Vendor BBM & Bengkel');
    insertJL.run('JL-004H', 'JE-004', 'COA-3100', 'CC-LOG-FLEET', 0, 19900000000, 'Ekuitas Logistik');

    insertJE.run('JE-005', 'JRN-2026-12-005', 'ENT-ENR', '2026-12', '2026-12-04', 'AUTO_SUBLEDGER', 'Operasional & Pendapatan PT Nusantara Energi', 'IDR', 61000000000, 61000000000, 'POSTED', 'FINANCIAL_CONTROL', 'ENR-Q4', 'Accountant', 'Controller', now);
    insertJL.run('JL-005A', 'JE-005', 'COA-1110', 'CC-ENR-PLANT', 26500000000, 0, 'Kas & Deposito Energi');
    insertJL.run('JL-005B', 'JE-005', 'COA-1120', 'CC-ENR-PLANT', 9500000000, 0, 'Piutang Listrik & Uap Industri');
    insertJL.run('JL-005C', 'JE-005', 'COA-4100', 'CC-ENR-PLANT', 0, 31500000000, 'Pendapatan Layanan Energi');
    insertJL.run('JL-005D', 'JE-005', 'COA-5100', 'CC-ENR-PLANT', 16800000000, 0, 'COGS Gas & Pemeliharaan Turbin');
    insertJL.run('JL-005E', 'JE-005', 'COA-6100', 'CC-ENR-PLANT', 5200000000, 0, 'OPEX Teknik & Kepatuhan');
    insertJL.run('JL-005F', 'JE-005', 'COA-7100', 'CC-ENR-PLANT', 3000000000, 0, 'Beban Pajak Energi');
    insertJL.run('JL-005G', 'JE-005', 'COA-2110', 'CC-ENR-PLANT', 0, 6400000000, 'Utang Pemasok Gas');
    insertJL.run('JL-005H', 'JE-005', 'COA-3100', 'CC-ENR-PLANT', 0, 23100000000, 'Ekuitas Energi');

    insertJE.run('JE-006', 'JRN-2026-12-006', 'ENT-HOLD', '2026-12', '2026-12-05', 'CORPORATE_OVERHEAD', 'Kas Holding & Biaya Manajemen Korporat', 'IDR', 24500000000, 24500000000, 'POSTED', 'FINANCIAL_CONTROL', 'HQ-Q4', 'Accountant', 'CFO', now);
    insertJL.run('JL-006A', 'JE-006', 'COA-1110', 'CC-HQ-FIN', 21000000000, 0, 'Kas Treasury Holding');
    insertJL.run('JL-006B', 'JE-006', 'COA-6100', 'CC-HQ-FIN', 3500000000, 0, 'Beban Tata Kelola & Audit Holding');
    insertJL.run('JL-006C', 'JE-006', 'COA-4100', 'CC-HQ-FIN', 0, 4500000000, 'Management Fee Anak Usaha');
    insertJL.run('JL-006D', 'JE-006', 'COA-3100', 'CC-HQ-FIN', 0, 20000000000, 'Ekuitas Holding');

    const insertInv = db.prepare(`INSERT INTO ap_ar_invoices (id, invoice_no, invoice_type, entity_id, counterparty_name, po_id, invoice_date, due_date, amount_idr, paid_idr, match_status, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertInv.run('INV-AP-01', 'VINV-2026-8841', 'AP', 'ENT-MFG', 'PT Baja Mandiri Utama', 'PO-001', '2026-11-20', '2026-12-20', 4620000000, 0, 'PRICE_VARIANCE_FLAG', 'EXCEPTION');
    insertInv.run('INV-AP-02', 'VINV-2026-8892', 'AP', 'ENT-MFG', 'PT Presisi Mesin Asia', 'PO-002', '2026-11-28', '2026-12-28', 1150000000, 500000000, 'THREE_WAY_MATCHED', 'PARTIAL');
    insertInv.run('INV-AP-03', 'VINV-2026-8910', 'AP', 'ENT-LOG', 'PT Pertamina Patra Niaga', 'PO-003', '2026-12-01', '2026-12-31', 2840000000, 0, 'THREE_WAY_MATCHED', 'OPEN');
    insertInv.run('INV-AR-01', 'CINV-2026-4410', 'AR', 'ENT-MFG', 'PT Petrokimia Gresik', null, '2026-11-05', '2026-12-05', 8400000000, 3200000000, 'MATCHED', 'PARTIAL');
    insertInv.run('INV-AR-02', 'CINV-2026-4455', 'AR', 'ENT-ENR', 'PT Kawasan Industri Jababeka', null, '2026-11-25', '2026-12-25', 6250000000, 0, 'MATCHED', 'OPEN');

    const insertClose = db.prepare(`INSERT INTO closing_checklist (id, entity_id, period_code, task_name, module_area, owner_role, status) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    insertClose.run('CLS-01', 'ENT-MFG', '2026-12', 'Rekonsiliasi Bank Mandiri & BCA', 'Treasury & Bank', 'Treasury Manager', 'COMPLETED');
    insertClose.run('CLS-02', 'ENT-MFG', '2026-12', 'Review 3-Way Match Exception (VINV-2026-8841)', 'Accounts Payable', 'Controller', 'IN_REVIEW');
    insertClose.run('CLS-03', 'ENT-MFG', '2026-12', 'Posting Penyusutan Multi-Book Aset Tetap', 'Fixed Assets', 'Asset Manager', 'COMPLETED');
    insertClose.run('CLS-04', 'ENT-MFG', '2026-12', 'Akresi Bunga & Amortisasi ROU PSAK 116', 'Lease Accounting', 'Lease Accountant', 'COMPLETED');
    insertClose.run('CLS-05', 'ENT-MFG', '2026-12', 'Rekonsiliasi PPN Masukan vs e-Faktur DJP', 'Tax Compliance', 'Tax Manager', 'PENDING');
    insertClose.run('CLS-06', 'ENT-HOLD', '2026-12', 'Eliminasi Intercompany & Konsolidasi Grup', 'Consolidation', 'CFO', 'PENDING');

    const insertAbc = db.prepare(`INSERT INTO cost_drivers_abc (id, activity_code, activity_name, entity_id, cost_center_id, driver_name, total_pool_cost_idr, total_driver_volume, unit_label) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertAbc.run('ABC-01', 'ACT-CNC-RUN', 'Operasi Mesin CNC & Milling', 'ENT-MFG', 'CC-MFG-LINE1', 'Jam Mesin (Machine Hours)', 3420000000, 12000, 'Jam Mesin');
    insertAbc.run('ABC-02', 'ACT-MAINT', 'Pemeliharaan Korektif & Perbaikan', 'ENT-MFG', 'CC-MFG-MAINT', 'Work Order Hours', 1480000000, 1850, 'Jam Teknisi');
    insertAbc.run('ABC-03', 'ACT-PROC', 'Pemrosesan PO & Inspeksi Material', 'ENT-MFG', 'CC-MFG-PROC', 'Jumlah PO & Receiving', 640000000, 320, 'Dokumen PO');
    insertAbc.run('ABC-04', 'ACT-FLEET', 'Distribusi Armada Truk Berat', 'ENT-LOG', 'CC-LOG-FLEET', 'Kilometer Tempuh', 4250000000, 425000, 'Km');

    const insertProd = db.prepare(`INSERT INTO product_costing (id, product_code, product_name, entity_id, units_produced, selling_price_per_unit, direct_material_total, direct_labor_total, variable_overhead_total, fixed_overhead_total, standard_unit_cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertProd.run('PRD-01', 'VLV-IND-X1', 'Katup Tekanan Tinggi X1 (Industrial Valve)', 'ENT-MFG', 4500, 6200000, 12800000000, 3150000000, 2925000000, 2700000000, 4350000);
    insertProd.run('PRD-02', 'PIP-STL-P4', 'Pipa Seamless Alloy P4', 'ENT-MFG', 8200, 2150000, 8100000000, 1950000000, 1476000000, 1640000000, 1580000);
    insertProd.run('PRD-03', 'LOG-COLD-R2', 'Layanan Rantai Dingin Jawa-Bali (per Rit)', 'ENT-LOG', 1800, 14500000, 8900000000, 3200000000, 2340000000, 2880000000, 9400000);
    insertProd.run('PRD-04', 'ENR-STM-MW', 'Suplai Uap & Daya Cogeneration (per MWh)', 'ENT-ENR', 24000, 1320000, 11400000000, 1800000000, 2160000000, 3600000000, 775000);

    const insertBud = db.prepare(`INSERT INTO budgets (id, budget_code, name, entity_id, cost_center_id, category, fiscal_year, version, owner_role, approved_amount, committed_amount, obligation_amount, actual_amount, forecast_eac, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertBud.run('BUD-MFG-COGS', 'BUD-2026-201', 'Anggaran Material & Produksi Lini 1', 'ENT-MFG', 'CC-MFG-LINE1', 'COGS', 2026, 'v2.1-REV', 'COO', 26000000000, 4620000000, 0, 21400000000, 27800000000, 'APPROVED');
    insertBud.run('BUD-MFG-MAINT', 'BUD-2026-202', 'Anggaran Pemeliharaan Mesin & Utilitas', 'ENT-MFG', 'CC-MFG-MAINT', 'OPEX', 2026, 'v1.0', 'Department Manager', 4200000000, 450000000, 0, 4850000000, 5450000000, 'APPROVED');
    insertBud.run('BUD-MFG-CAPEX', 'BUD-2026-203', 'Anggaran CAPEX Peremajaan Mesin Pabrik', 'ENT-MFG', 'CC-MFG-LINE1', 'CAPEX', 2026, 'v1.0', 'CFO', 9500000000, 1150000000, 0, 2200000000, 8150000000, 'APPROVED');
    insertBud.run('BUD-LOG-OPS', 'BUD-2026-301', 'Anggaran Operasional Armada Logistik', 'ENT-LOG', 'CC-LOG-FLEET', 'OPEX', 2026, 'v1.0', 'COO', 20500000000, 2840000000, 0, 14200000000, 19400000000, 'APPROVED');
    insertBud.run('BUD-ENR-OPS', 'BUD-2026-401', 'Anggaran Bahan Bakar Gas & Turbin', 'ENT-ENR', 'CC-ENR-PLANT', 'COGS', 2026, 'v1.0', 'Department Manager', 22000000000, 1900000000, 0, 16800000000, 20900000000, 'APPROVED');
    insertBud.run('BUD-HQ-FIN', 'BUD-2026-101', 'Anggaran Tata Kelola & Sistem Korporat', 'ENT-HOLD', 'CC-HQ-FIN', 'OPEX', 2026, 'v1.0', 'CFO', 4500000000, 250000000, 0, 3500000000, 4100000000, 'APPROVED');

    const insertSup = db.prepare(`INSERT INTO suppliers (id, supplier_code, name, category, npwp, risk_rating, on_time_delivery_pct, contract_value_idr, total_spend_ytd_idr, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertSup.run('SUP-01', 'SUP-RAW-01', 'PT Baja Mandiri Utama', 'Bahan Baku Logam & Alloy', '01.224.991.2-054.000', 'HIGH', 86.4, 18000000000, 14820000000, 'ACTIVE');
    insertSup.run('SUP-02', 'SUP-MCH-02', 'PT Presisi Mesin Asia', 'Mesin Industri & Suku Cadang', '01.778.320.5-011.000', 'LOW', 96.2, 8500000000, 4950000000, 'ACTIVE');
    insertSup.run('SUP-03', 'SUP-ENE-03', 'PT Pertamina Patra Niaga', 'Energi & Bahan Bakar Armada', '01.001.664.9-093.000', 'LOW', 98.5, 12000000000, 7640000000, 'ACTIVE');
    insertSup.run('SUP-04', 'SUP-IT-04', 'PT Solusi Otomasi Nusantara', 'Kontrol Otomasi & Sensor IoT', '02.661.102.7-021.000', 'MEDIUM', 91.0, 3200000000, 1980000000, 'ACTIVE');

    const insertPR = db.prepare(`INSERT INTO purchase_requisitions (id, pr_number, entity_id, cost_center_id, budget_id, requester_role, description, estimated_amount, budget_check_passed, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertPR.run('PR-001', 'PR-2026-0412', 'ENT-MFG', 'CC-MFG-LINE1', 'BUD-MFG-CAPEX', 'Department Manager', 'Penggantian Mesin CNC Milling 5-Axis Baru (Unit Pengganti AST-CNC-04)', 4800000000, 1, 'PENDING_APPROVAL', now);
    insertPR.run('PR-002', 'PR-2026-0398', 'ENT-MFG', 'CC-MFG-MAINT', 'BUD-MFG-MAINT', 'Department Manager', 'Suku Cadang Spindle Darurat Mesin CNC #04', 450000000, 0, 'PENDING_APPROVAL', now);
    insertPR.run('PR-003', 'PR-2026-0375', 'ENT-MFG', 'CC-MFG-PROC', 'BUD-MFG-COGS', 'Procurement Manager', 'Pengadaan Billet Baja Khusus Batch Q4', 4110000000, 1, 'CONVERTED_TO_PO', '2026-11-12T10:00:00Z');

    const insertPO = db.prepare(`INSERT INTO purchase_orders (id, po_number, pr_id, supplier_id, entity_id, cost_center_id, budget_id, description, standard_unit_price, actual_unit_price, quantity, total_amount, po_date, expected_delivery_date, gr_received_qty, invoiced_amount, match_status, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertPO.run('PO-001', 'PO-2026-089', 'PR-003', 'SUP-01', 'ENT-MFG', 'CC-MFG-PROC', 'BUD-MFG-COGS', 'Billet Baja Khusus SUS-316L (Ton)', 20550000, 23100000, 200, 4620000000, '2026-11-14', '2026-11-28', 200, 4620000000, 'PRICE_VARIANCE_FLAG', 'INVOICED');
    insertPO.run('PO-002', 'PO-2026-090', null, 'SUP-02', 'ENT-MFG', 'CC-MFG-MAINT', 'BUD-MFG-CAPEX', 'Paket Overhaul & Kalibrasi Presisi', 230000000, 230000000, 5, 1150000000, '2026-11-18', '2026-12-01', 5, 1150000000, 'THREE_WAY_MATCHED', 'INVOICED');
    insertPO.run('PO-003', 'PO-2026-091', null, 'SUP-03', 'ENT-LOG', 'CC-LOG-FLEET', 'BUD-LOG-OPS', 'Kontrak BBM Solar Industri B35 (KL)', 14200000, 14200000, 200, 2840000000, '2026-11-25', '2026-12-05', 200, 2840000000, 'THREE_WAY_MATCHED', 'RECEIVED');

    const insertAsset = db.prepare(`INSERT INTO fixed_assets (id, asset_tag, qr_code, name, category, entity_id, cost_center_id, acquisition_date, acquisition_cost, residual_value, useful_life_years, tax_useful_life_years, depreciation_method, accumulated_depreciation, tax_accumulated_depreciation, impairment_loss, maintenance_cost_ytd, downtime_hours_ytd, condition_status, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertAsset.run('AST-CNC-04', 'FA-MFG-004', 'QR:EIOS:FA-MFG-004', 'Mesin CNC Milling Mori Seiki #04', 'Mesin Produksi', 'ENT-MFG', 'CC-MFG-MAINT', '2018-03-15', 5200000000, 400000000, 10, 8, 'STRAIGHT_LINE', 3960000000, 4550000000, 0, 680000000, 214, 'CRITICAL', 'ACTIVE');
    insertAsset.run('AST-LSR-02', 'FA-MFG-011', 'QR:EIOS:FA-MFG-011', 'Laser Cutter Fiber Trumpf 6kW #02', 'Mesin Produksi', 'ENT-MFG', 'CC-MFG-LINE1', '2023-06-01', 7800000000, 600000000, 12, 8, 'DOUBLE_DECLINING', 2840000000, 3210000000, 0, 145000000, 18, 'GOOD', 'ACTIVE');
    insertAsset.run('AST-TRK-18', 'FA-LOG-018', 'QR:EIOS:FA-LOG-018', 'Armada Cold-Chain Wingbox (12 Unit)', 'Kendaraan Logistik', 'ENT-LOG', 'CC-LOG-FLEET', '2022-01-10', 14400000000, 1800000000, 8, 8, 'STRAIGHT_LINE', 7875000000, 7875000000, 0, 410000000, 64, 'FAIR', 'ACTIVE');
    insertAsset.run('AST-TUR-01', 'FA-ENR-001', 'QR:EIOS:FA-ENR-001', 'Gas Turbine Cogeneration Unit 15MW', 'Pembangkit Energi', 'ENT-ENR', 'CC-ENR-PLANT', '2021-04-20', 38500000000, 3500000000, 15, 16, 'STRAIGHT_LINE', 13220000000, 12450000000, 0, 590000000, 28, 'GOOD', 'ACTIVE');

    const insertMaint = db.prepare(`INSERT INTO asset_maintenance_orders (id, order_code, asset_id, maintenance_type, description, cost_idr, downtime_hours, order_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertMaint.run('MNT-01', 'WO-2026-1104', 'AST-CNC-04', 'CORRECTIVE', 'Penggantian Bearing Spindle & Servo Drive Axis-Z', 310000000, 96, '2026-10-14', 'COMPLETED');
    insertMaint.run('MNT-02', 'WO-2026-1189', 'AST-CNC-04', 'CORRECTIVE', 'Perbaikan Kebocoran Hidrolik & Kalibrasi Ulang', 245000000, 82, '2026-11-19', 'COMPLETED');
    insertMaint.run('MNT-03', 'WO-2026-1203', 'AST-CNC-04', 'CORRECTIVE', 'Anomali Getaran Gearbox Utama (Menunggu Penggantian)', 125000000, 36, '2026-12-02', 'OPEN');

    const insertLease = db.prepare(`INSERT INTO lease_contracts (id, contract_code, lessor_name, asset_description, lease_category, entity_id, commencement_date, lease_term_months, payment_frequency, periodic_payment, annual_ibr_pct, initial_direct_cost, lease_incentive, restoration_obligation, prepayment, initial_lease_liability, initial_rou_asset, elapsed_periods, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const l1 = calculateLeaseSchedule({ leaseTermMonths: 60, paymentFrequency: 'ANNUAL', periodicPayment: 2800000000, annualIbrPct: 7.5, initialDirectCost: 150000000, restorationObligation: 250000000 });
    insertLease.run('LSE-01', 'LSE-2026-001', 'PT Kawasan Industri Cikarang Tbk', 'Gudang Distribusi & Perakitan Cikarang Blok B (12.000 m2)', 'Properti & Gudang', 'ENT-MFG', '2025-01-01', 60, 'ANNUAL', 2800000000, 7.5, 150000000, 0, 250000000, 0, l1.initialLeaseLiability, l1.initialRouAsset, 1, 'ACTIVE');
    const l2 = calculateLeaseSchedule({ leaseTermMonths: 36, paymentFrequency: 'QUARTERLY', periodicPayment: 480000000, annualIbrPct: 8.0, initialDirectCost: 45000000 });
    insertLease.run('LSE-02', 'LSE-2026-002', 'PT Astra Sedaya Finance', '10 Unit Truk Logistik Euro-4 Batch IV', 'Kendaraan Operasional', 'ENT-LOG', '2026-01-01', 36, 'QUARTERLY', 480000000, 8.0, 45000000, 0, 0, 0, l2.initialLeaseLiability, l2.initialRouAsset, 3, 'ACTIVE');

    const insertBank = db.prepare(`INSERT INTO bank_accounts (id, account_code, bank_name, account_number_masked, entity_id, currency, balance, restricted_balance, account_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertBank.run('BNK-01', 'MDR-HOLD-01', 'Bank Mandiri (Persero) Tbk', '122-00-XXXX-8812', 'ENT-HOLD', 'IDR', 21000000000, 2000000000, 'CASH_POOL_MASTER');
    insertBank.run('BNK-02', 'BCA-MFG-01', 'Bank Central Asia Tbk', '540-50-XXXX-1920', 'ENT-MFG', 'IDR', 26500000000, 1500000000, 'OPERATING');
    insertBank.run('BNK-03', 'BNI-MFG-USD', 'Bank Negara Indonesia (USD)', '088-11-XXXX-3304', 'ENT-MFG', 'USD', 504731.86, 0, 'FX_SETTLEMENT');
    insertBank.run('BNK-04', 'MDR-LOG-01', 'Bank Mandiri (Persero) Tbk', '122-00-XXXX-4419', 'ENT-LOG', 'IDR', 18200000000, 500000000, 'OPERATING');
    insertBank.run('BNK-05', 'CIMB-ENR-01', 'Bank CIMB Niaga Tbk', '800-01-XXXX-7721', 'ENT-ENR', 'IDR', 26500000000, 3000000000, 'ESCROW_PROJECT');

    const insertCF = db.prepare(`INSERT INTO cash_forecasts (id, period_label, entity_id, projected_inflow, projected_outflow, debt_service, capex_outflow) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    insertCF.run('CF-01', 'Des 2026', 'ENT-HOLD', 32500000000, 24100000000, 1850000000, 2200000000);
    insertCF.run('CF-02', 'Jan 2027', 'ENT-HOLD', 29800000000, 23400000000, 1850000000, 4800000000);
    insertCF.run('CF-03', 'Feb 2027', 'ENT-HOLD', 34200000000, 24900000000, 1850000000, 1200000000);
    insertCF.run('CF-04', 'Mar 2027', 'ENT-HOLD', 36800000000, 25600000000, 2100000000, 1500000000);

    const insertDebt = db.prepare(`INSERT INTO debt_facilities (id, facility_code, lender, entity_id, principal_idr, interest_rate_pct, maturity_date, covenant_dscr_min, current_dscr, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertDebt.run('DBT-01', 'KI-MDR-2024', 'Bank Mandiri Sindikasi', 'ENT-MFG', 32000000000, 8.25, '2029-06-30', 1.25, 1.82, 'COMPLIANT');
    insertDebt.run('DBT-02', 'KMK-BCA-2025', 'Bank Central Asia', 'ENT-LOG', 12000000000, 7.90, '2027-12-31', 1.20, 1.64, 'COMPLIANT');

    const insertFiling = db.prepare(`INSERT INTO tax_filings (id, filing_code, entity_id, tax_type, period_code, tax_base_idr, tax_amount_idr, gl_reconciled_idr, rule_version, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertFiling.run('TXF-01', 'SPT-PPN-MFG-202611', 'ENT-MFG', 'PPN', '2026-11', 21400000000, 2354000000, 2354000000, 'v2.1', '2026-12-31', 'VALIDATED');
    insertFiling.run('TXF-02', 'SPT-PPH23-MFG-202612', 'ENT-MFG', 'PPH_23', '2026-12', 1150000000, 23000000, 23000000, 'v1.0', '2027-01-20', 'PREPARED');
    insertFiling.run('TXF-03', 'SPT-PPH42-MFG-202612', 'ENT-MFG', 'PPH_4_2', '2026-12', 2800000000, 280000000, 280000000, 'v1.0', '2027-01-20', 'APPROVED');
    insertFiling.run('TXF-04', 'SPT-PPN-ENR-202611', 'ENT-ENR', 'PPN', '2026-11', 15200000000, 1672000000, 1650000000, 'v2.1', '2026-12-31', 'PREPARED');

    const insertFiscal = db.prepare(`INSERT INTO fiscal_reconciliations (id, entity_id, period_code, accounting_profit, permanent_differences, temporary_differences, tax_loss_carryforward, tax_rate_pct) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    insertFiscal.run('FSC-MFG', 'ENT-MFG', '2026-12', 13420000000, 640000000, -480000000, 0, 22.0);
    insertFiscal.run('FSC-LOG', 'ENT-LOG', '2026-12', 1800000000, 185000000, 120000000, 0, 22.0);
    insertFiscal.run('FSC-ENR', 'ENT-ENR', '2026-12', 9500000000, 310000000, -220000000, 0, 22.0);

    const insertRisk = db.prepare(`INSERT INTO enterprise_risks (id, risk_code, title, category, entity_id, owner_role, likelihood, impact, control_effectiveness_pct, kri_name, kri_value, kri_threshold, mitigation_plan, linked_object_type, linked_object_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertRisk.run('RSK-01', 'RSK-OP-01', 'Kegagalan Operasional Mesin CNC Milling #04 & Lonjakan Downtime', 'Operational & Asset Risk', 'ENT-MFG', 'COO', 5, 4, 42, 'Downtime Jam/Kuartal', '214 Jam', '< 60 Jam', 'Evaluasi keputusan penggantian mesin CNC baru melalui PR-2026-0412 dan optimasi stok komponen cadangan.', 'FixedAsset', 'AST-CNC-04', 'OPEN');
    insertRisk.run('RSK-02', 'RSK-SUP-02', 'Konsentrasi Belanja & Varians Harga Pemasok Baja Tunggal (48.7%)', 'Procurement & Supply Risk', 'ENT-MFG', 'Procurement Manager', 4, 4, 58, 'Supplier Concentration %', '48.7%', '< 35.0%', 'Dual-sourcing pemasok baja alloy & kontrak harga tetap jangka menengah.', 'Supplier', 'SUP-01', 'MITIGATING');
    insertRisk.run('RSK-03', 'RSK-TAX-03', 'Selisih Rekonsiliasi e-Faktur PPN vs General Ledger Energi', 'Tax Compliance Risk', 'ENT-ENR', 'Tax Manager', 2, 4, 85, 'Selisih PPN Unreconciled', 'Rp 22 Jt', 'Rp 0', 'Audit faktur pajak tertunda sebelum batas pelaporan SPT Masa.', 'TaxFiling', 'TXF-04', 'MITIGATING');
    insertRisk.run('RSK-04', 'RSK-FIN-04', 'Overrun Anggaran Pemeliharaan Lini Produksi (+15.5%)', 'Financial & Budget Risk', 'ENT-MFG', 'CFO', 4, 3, 65, 'Budget Utilization %', '126.2%', '<= 100%', 'Budget freeze pemeliharaan korektif non-darurat dan pengalihan ke evaluasi CAPEX.', 'Budget', 'BUD-MFG-MAINT', 'MONITORED');

    const insertCtrl = db.prepare(`INSERT INTO internal_controls (id, control_code, risk_id, objective, control_type, frequency, last_tested_date, test_result) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    insertCtrl.run('CTL-01', 'IC-PROC-3WAY', 'RSK-02', 'Memblokir pembayaran otomatis jika varians harga PO vs Invoice > 5%', 'PREVENTIVE', 'PER_TRANSACTION', '2026-12-01', 'EFFECTIVE');
    insertCtrl.run('CTL-02', 'IC-BUD-CHK', 'RSK-04', 'Validasi ketersediaan anggaran sebelum PR disetujui', 'PREVENTIVE', 'PER_TRANSACTION', '2026-12-02', 'EFFECTIVE');
    insertCtrl.run('CTL-03', 'IC-AST-PM', 'RSK-01', 'Inspeksi getaran & preventif mesin kritis setiap 500 jam operasi', 'DETECTIVE', 'MONTHLY', '2026-11-28', 'DEFICIENT');
    insertCtrl.run('CTL-04', 'IC-TAX-REC', 'RSK-03', 'Rekonsiliasi silang GL PPN Masukan/Keluaran vs e-Faktur sebelum tutup buku', 'DETECTIVE', 'MONTHLY', '2026-11-30', 'EFFECTIVE');

    const insertInsight = db.prepare(`INSERT INTO executive_insights (id, insight_code, title, domain, entity_id, period_code, severity, summary, root_cause_hypothesis, supporting_evidence_json, financial_impact_idr, operational_impact, risk_impact, recommendation, confidence_pct, data_completeness_pct, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertInsight.run(
      'INS-01',
      'EIC-INS-2026-01',
      'Keputusan Penggantian Mesin CNC Milling #04 vs Overhaul Lanjutan',
      'Cross-Domain (Asset · Cost · Budget · Procurement · Treasury · Tax · Risk)',
      'ENT-MFG',
      '2026-12',
      'CRITICAL',
      'Mesin CNC #04 (AST-CNC-04) mengalami 214 jam downtime dan biaya perbaikan korektif Rp 680 Jt YTD (menyebabkan budget CC-MFG-MAINT overrun +26.2%). CAPEX penggantian baru senilai Rp 4,8 M masih tersedia dalam BUD-MFG-CAPEX (sisa Rp 6,15 M) dan kas tersedia PT Nusantara Manufaktur mencukupi (Rp 26,5 M).',
      'Hipotesis terverifikasi: Usia efektif mesin memasuki tahun ke-9 dengan keausan spindle & servo drive yang memicu kegagalan berulang serta hilangnya kapasitas produksi Katup Tekanan Tinggi X1.',
      JSON.stringify([
        { objectType: 'FixedAsset', objectId: 'AST-CNC-04', fact: 'NBV Rp 1,24 M | Maintenance YTD Rp 680 Jt | Downtime 214 Jam' },
        { objectType: 'Budget', objectId: 'BUD-MFG-CAPEX', fact: 'Sisa CAPEX tersedia Rp 6,15 M (Cukup untuk PR-2026-0412 Rp 4,8 M)' },
        { objectType: 'BankAccount', objectId: 'BCA-MFG-01', fact: 'Kas bebas operasional Rp 25,0 M (Liquidity Coverage 1.8x)' },
        { objectType: 'Risk', objectId: 'RSK-01', fact: 'Skor Risiko Inheren 20/25 (Critical) pada kontinuitas produksi' }
      ]),
      1420000000,
      'Menghilangkan potensi kehilangan output ~480 unit Katup X1 per kuartal akibat downtime tak terencana.',
      'Menurunkan skor risiko operasional AST-CNC-04 dari Critical (20) ke Low (4) setelah komisioning.',
      'Setujui PR-2026-0412 pengadaan mesin CNC 5-Axis baru (Rp 4,8 M), hentikan overhaul korektif darurat (PR-2026-0398), dan rencanakan pelepasan/scrap AST-CNC-04 pada Q1 2027.',
      94,
      98,
      'NEW'
    );

    insertInsight.run(
      'INS-02',
      'EIC-INS-2026-02',
      'Anomali Varians Harga Material Baja (+12.4%) & Konsentrasi Pemasok Tunggal',
      'Cross-Domain (Procurement · Cost · Financial · Risk)',
      'ENT-MFG',
      '2026-12',
      'HIGH',
      'PO-2026-089 kepada PT Baja Mandiri Utama (48.7% total spend) memicu Price Variance Flag (+Rp 510 Jt di atas harga standar), menekan Contribution Margin Katup Tekanan Tinggi X1 menjadi 30.8%.',
      'Ketergantungan pemasok tunggal untuk billet SUS-316L tanpa klausul price cap memungkinkan pass-through fluktuasi harga pasar baja langsung ke COGS.',
      JSON.stringify([
        { objectType: 'PurchaseOrder', objectId: 'PO-001', fact: 'Actual Rp 23,1 Jt/ton vs Standard Rp 20,55 Jt/ton (+12.4%)' },
        { objectType: 'Supplier', objectId: 'SUP-01', fact: 'Konsentrasi Spend 48.7% | OTD 86.4% | Risk HIGH' },
        { objectType: 'Invoice', objectId: 'INV-AP-01', fact: 'Status Exception pada 3-Way Matching menunggu otorisasi Controller' }
      ]),
      -510000000,
      'Kenaikan biaya material langsung sebesar Rp 113.333 per unit pada lini produksi VLV-IND-X1.',
      'Risiko disrupsi pasokan & tekanan margin apabila pemasok utama menaikkan harga lebih lanjut.',
      'Lakukan negosiasi kontrak payung multi-pemasok untuk menurunkan konsentrasi PT Baja Mandiri Utama di bawah 35% dan terapkan lindung harga kuartalan.',
      91,
      96,
      'UNDER_REVIEW'
    );

    const insertDec = db.prepare(`INSERT INTO decisions (id, decision_code, insight_id, title, problem_statement, affected_domains, entity_id, owner_role, chosen_option, financial_impact_idr, expected_outcome, actual_outcome, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertDec.run('DEC-01', 'DEC-2026-001', 'INS-02', 'Restrukturisasi Kontrak Baja & Kualifikasi Pemasok Sekunder', 'Konsentrasi 48.7% pada satu pemasok menyebabkan varians harga material +12.4% pada PO-2026-089.', 'Procurement, Cost, Budget, Risk', 'ENT-MFG', 'CFO', 'Opsi B: Alokasi 30% volume ke pemasok terverifikasi kedua & penguncian indeks harga 6 bulan', 680000000, 'Penurunan Purchase Price Variance <= 3% pada Q1 2027 dan konsentrasi supplier utama < 35%.', 'RFQ ke 2 pemasok alternatif sedang dievaluasi secara komersial.', 'IN_EXECUTION', now);

    const insertAct = db.prepare(`INSERT INTO action_plans (id, action_code, decision_id, title, domain, owner_role, priority, due_date, progress_pct, evidence_note, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertAct.run('ACT-01', 'ACT-2026-101', 'DEC-01', 'Finalisasi Tender Pemasok Baja Sekunder & Uji Kualitas Billet', 'Procurement Control', 'Procurement Manager', 'HIGH', '2026-12-22', 65, '2 penawaran RFQ diterima; sampel uji lab metalurgi selesai.', 'IN_PROGRESS');
    insertAct.run('ACT-02', 'ACT-2026-102', 'DEC-01', 'Review Exception Faktur VINV-2026-8841 & Penyesuaian Standar Biaya', 'Financial Control', 'Controller', 'HIGH', '2026-12-15', 40, 'Menunggu berita acara negosiasi harga dengan PT Baja Mandiri Utama.', 'IN_PROGRESS');

    const insertRel = db.prepare(`INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertRel.run('REL-01', 'LegalEntity', 'ENT-HOLD', 'PT Nusantara Holding Tbk', 'LegalEntity', 'ENT-MFG', 'PT Nusantara Manufaktur', 'OWNS_SUBSIDIARY', '1:N', 'Organization -> Consolidation', 'Master Data Registry', now);
    insertRel.run('REL-02', 'LegalEntity', 'ENT-MFG', 'PT Nusantara Manufaktur', 'CostCenter', 'CC-MFG-MAINT', 'CC-202 Pemeliharaan Mesin', 'CONTAINS_COST_CENTER', '1:N', 'Organization -> Cost', 'SAP Cost Center Sync', now);
    insertRel.run('REL-03', 'CostCenter', 'CC-MFG-MAINT', 'CC-202 Pemeliharaan Mesin', 'FixedAsset', 'AST-CNC-04', 'Mesin CNC Milling #04', 'OPERATES_ASSET', '1:N', 'Cost -> Fixed Asset', 'Asset Tag QR:EIOS:FA-MFG-004', now);
    insertRel.run('REL-04', 'FixedAsset', 'AST-CNC-04', 'Mesin CNC Milling #04', 'EnterpriseRisk', 'RSK-01', 'RSK-OP-01 Kegagalan Mesin CNC', 'EXPOSES_TO_RISK', '1:N', 'Fixed Asset -> Risk', 'IoT Downtime 214h Trigger', now);
    insertRel.run('REL-05', 'FixedAsset', 'AST-CNC-04', 'Mesin CNC Milling #04', 'ExecutiveInsight', 'INS-01', 'EIC-INS-2026-01 Ganti vs Overhaul', 'GENERATES_INSIGHT', '1:1', 'Fixed Asset -> Executive', 'EIC Root Cause Engine', now);
    insertRel.run('REL-06', 'LegalEntity', 'ENT-MFG', 'PT Nusantara Manufaktur', 'Budget', 'BUD-MFG-CAPEX', 'BUD-2026-203 CAPEX Mesin', 'ALLOCATES_BUDGET', '1:N', 'Organization -> Budget', 'Budget Master v1.0', now);
    insertRel.run('REL-07', 'Budget', 'BUD-MFG-CAPEX', 'BUD-2026-203 CAPEX Mesin', 'PurchaseRequisition', 'PR-001', 'PR-2026-0412 CNC 5-Axis Baru', 'VALIDATES_BUDGET', '1:N', 'Budget -> Procurement', 'Budget Availability Check', now);
    insertRel.run('REL-08', 'Budget', 'BUD-MFG-COGS', 'BUD-2026-201 Material Produksi', 'PurchaseOrder', 'PO-001', 'PO-2026-089 Billet Baja', 'COMMITS_BUDGET', '1:N', 'Budget -> Procurement', 'PO Commitment Engine', now);
    insertRel.run('REL-09', 'PurchaseOrder', 'PO-001', 'PO-2026-089 Billet Baja', 'Supplier', 'SUP-01', 'PT Baja Mandiri Utama', 'AWARDED_TO_SUPPLIER', 'N:1', 'Procurement -> Supplier', 'PO Header Match', now);
    insertRel.run('REL-10', 'Supplier', 'SUP-01', 'PT Baja Mandiri Utama', 'EnterpriseRisk', 'RSK-02', 'RSK-SUP-02 Konsentrasi 48.7%', 'TRIGGERS_RISK', '1:1', 'Procurement -> Risk', 'Spend Concentration Rule', now);
    insertRel.run('REL-11', 'PurchaseOrder', 'PO-001', 'PO-2026-089 Billet Baja', 'Invoice', 'INV-AP-01', 'VINV-2026-8841 (Price Variance)', 'BILLED_BY_INVOICE', '1:N', 'Procurement -> Financial AP', '3-Way Matching Engine', now);
    insertRel.run('REL-12', 'Invoice', 'INV-AP-01', 'VINV-2026-8841 (Price Variance)', 'JournalEntry', 'JE-002', 'JRN-2026-12-002 COGS & AP', 'POSTS_TO_JOURNAL', 'N:1', 'Financial AP -> GL', 'Auto-Subledger Posting', now);
    insertRel.run('REL-13', 'LegalEntity', 'ENT-MFG', 'PT Nusantara Manufaktur', 'LeaseContract', 'LSE-01', 'LSE-2026-001 Gudang Cikarang', 'HOLDS_LEASE', '1:N', 'Organization -> Lease PSAK 116', 'Lease Registry', now);
    insertRel.run('REL-14', 'LegalEntity', 'ENT-MFG', 'PT Nusantara Manufaktur', 'BankAccount', 'BNK-02', 'BCA Operating Manufaktur', 'MAINTAINS_BANK', '1:N', 'Organization -> Treasury', 'Host-to-Host Bank Sync', now);
    insertRel.run('REL-15', 'LegalEntity', 'ENT-MFG', 'PT Nusantara Manufaktur', 'TaxFiling', 'TXF-01', 'SPT-PPN-MFG-202611', 'FILES_TAX', '1:N', 'Organization -> Tax Indonesia', 'Tax Compliance Engine', now);
    insertRel.run('REL-16', 'ExecutiveInsight', 'INS-02', 'EIC-INS-2026-02 Varians Harga Baja', 'ExecutiveDecision', 'DEC-01', 'DEC-2026-001 Dual-Sourcing Baja', 'CONVERTS_TO_DECISION', '1:1', 'Executive -> Action', 'Decision Register', now);

    const insertWF = db.prepare(`INSERT INTO workflow_approvals (id, workflow_code, object_type, object_id, object_label, domain, entity_id, requester_role, required_approver_role, amount_idr, sod_status, status, decision_note, decided_by_role, decided_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertWF.run('WF-01', 'APPR-2026-091', 'PurchaseRequisition', 'PR-001', 'PR-2026-0412 Penggantian Mesin CNC 5-Axis', 'Procurement & CAPEX', 'ENT-MFG', 'Department Manager', 'CFO', 4800000000, 'COMPLIANT', 'PENDING', null, null, null, now);
    insertWF.run('WF-02', 'APPR-2026-092', 'PurchaseRequisition', 'PR-002', 'PR-2026-0398 Suku Cadang Darurat CNC #04 (Overrun Budget)', 'Budget & Procurement', 'ENT-MFG', 'Department Manager', 'CFO', 450000000, 'COMPLIANT', 'PENDING', null, null, null, now);
    insertWF.run('WF-03', 'APPR-2026-093', 'TaxFiling', 'TXF-04', 'SPT-PPN-ENR-202611 Koreksi Rekonsiliasi e-Faktur', 'Tax Compliance', 'ENT-ENR', 'Tax Manager', 'Controller', 1672000000, 'COMPLIANT', 'PENDING', null, null, null, now);
    insertWF.run('WF-04', 'APPR-2026-088', 'ExecutiveDecision', 'DEC-01', 'DEC-2026-001 Restrukturisasi Kontrak Baja', 'Executive Intelligence', 'ENT-MFG', 'Procurement Manager', 'CFO', 680000000, 'COMPLIANT', 'APPROVED', 'Disetujui untuk menurunkan konsentrasi pemasok di bawah 35%.', 'CFO', now, '2026-12-04T14:00:00Z');

    const insertAudit = db.prepare(`INSERT INTO audit_logs (id, actor_role, action, object_type, object_id, previous_value, new_value, reason, correlation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertAudit.run('AUD-INIT-01', 'Controller', 'LOCK_PERIOD', 'AccountingPeriod', '2026-11', '{"is_locked":0}', '{"is_locked":1}', 'Penutupan buku bulanan November 2026 tervalidasi', 'CORR-INIT-01', '2026-12-01T17:00:00Z');
    insertAudit.run('AUD-INIT-02', 'CFO', 'APPROVE_DECISION', 'ExecutiveDecision', 'DEC-01', '{"status":"PROPOSED"}', '{"status":"IN_EXECUTION"}', 'Otorisasi eksekusi dual-sourcing material baja', 'CORR-INIT-02', '2026-12-04T14:00:00Z');
    insertAudit.run('AUD-INIT-03', 'SYSTEM_ENGINE', 'FLAG_PRICE_VARIANCE', 'Invoice', 'INV-AP-01', '{"match_status":"OPEN"}', '{"match_status":"PRICE_VARIANCE_FLAG"}', 'Varians harga +12.4% melebihi toleransi RULE-PROC-001 (5%)', 'CORR-INIT-03', now);

    db.prepare(`INSERT OR REPLACE INTO workspace_meta (key, value) VALUES ('workspace_mode', 'template')`).run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
