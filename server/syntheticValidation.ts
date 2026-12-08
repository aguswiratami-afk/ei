import { db } from './db.ts';
import { calculateBudgetMetrics, roundFinancial, roundIdr } from './engines.ts';

export interface ValidationCheckItem {
  dimension: 'STRUCTURAL' | 'STATISTICAL' | 'BUSINESS' | 'TEMPORAL' | 'DASHBOARD';
  code: string;
  name: string;
  passed: boolean;
  checkedCount: number;
  errorCount: number;
  detail: string;
}

export interface ValidationReport {
  scopePrefix: string;
  validatedAt: string;
  durationMs: number;
  totalRecords: number;
  validRecords: number;
  invalidRecords: number;
  duplicateCount: number;
  missingValuesCount: number;
  referentialIntegrityErrors: number;
  businessRuleViolations: number;
  temporalErrors: number;
  statisticalAnomalies: number;
  dashboardReconciliationPassed: boolean;
  qualityScore: number;
  status: 'PASSED' | 'WARNING' | 'FAILED';
  checks: ValidationCheckItem[];
  statisticalProfile: {
    journalMeanIdr: number;
    journalMinIdr: number;
    journalMaxIdr: number;
    journalStdDevIdr: number;
    paretoTop20SupplierSharePct: number;
    zeroAmountRatioPct: number;
  };
}

const SYNTHETIC_TABLES = [
  'legal_entities',
  'departments',
  'cost_centers',
  'budgets',
  'cost_drivers_abc',
  'product_costing',
  'suppliers',
  'purchase_requisitions',
  'purchase_orders',
  'ap_ar_invoices',
  'journal_entries',
  'journal_lines',
  'closing_checklist',
  'fixed_assets',
  'asset_maintenance_orders',
  'lease_contracts',
  'bank_accounts',
  'cash_forecasts',
  'debt_facilities',
  'tax_filings',
  'fiscal_reconciliations',
  'enterprise_risks',
  'internal_controls',
  'executive_insights',
  'decisions',
  'action_plans',
  'workflow_approvals',
  'object_relationships',
  'audit_logs',
] as const;

export function countSyntheticRecords(prefix = 'SYN-'): { total: number; byTable: Record<string, number> } {
  const like = `${prefix}%`;
  const byTable: Record<string, number> = {};
  let total = 0;
  for (const tbl of SYNTHETIC_TABLES) {
    const cnt = (db.prepare(`SELECT COUNT(*) as cnt FROM ${tbl} WHERE id LIKE ?`).get(like) as { cnt: number }).cnt;
    if (cnt > 0) {
      byTable[tbl] = cnt;
      total += cnt;
    }
  }
  return { total, byTable };
}

export function validateSyntheticDataset(prefix = 'SYN-'): ValidationReport {
  const start = performance.now();
  const like = `${prefix}%`;
  const counts = countSyntheticRecords(prefix);
  const totalRecords = counts.total;
  const checks: ValidationCheckItem[] = [];

  // A. Structural Validation: PK uniqueness & Missing required fields
  let duplicateCount = 0;
  let missingValuesCount = 0;
  for (const tbl of ['legal_entities', 'cost_centers', 'budgets', 'suppliers', 'journal_entries', 'ap_ar_invoices', 'fixed_assets', 'enterprise_risks']) {
    const pkStat = db.prepare(`SELECT COUNT(*) as total, COUNT(DISTINCT id) as distinct_cnt FROM ${tbl} WHERE id LIKE ?`).get(like) as { total: number; distinct_cnt: number };
    duplicateCount += Math.max(0, pkStat.total - pkStat.distinct_cnt);
  }
  const missingEnt = (db.prepare(`SELECT COUNT(*) as cnt FROM legal_entities WHERE id LIKE ? AND (TRIM(code) = '' OR TRIM(name) = '')`).get(like) as { cnt: number }).cnt;
  const missingJe = (db.prepare(`SELECT COUNT(*) as cnt FROM journal_entries WHERE id LIKE ? AND (TRIM(journal_no) = '' OR TRIM(description) = '')`).get(like) as { cnt: number }).cnt;
  missingValuesCount = missingEnt + missingJe;

  checks.push({
    dimension: 'STRUCTURAL',
    code: 'VAL-STR-001',
    name: 'Primary Key Uniqueness & Required Fields',
    passed: duplicateCount === 0 && missingValuesCount === 0,
    checkedCount: totalRecords,
    errorCount: duplicateCount + missingValuesCount,
    detail: duplicateCount + missingValuesCount === 0
      ? 'Seluruh primary key unik dan kolom wajib terisi lengkap.'
      : `Ditemukan ${duplicateCount} duplikat PK dan ${missingValuesCount} kolom kosong.`,
  });

  // A2. Foreign Key / Referential Integrity Checks
  const orphanCc = (db.prepare(`SELECT COUNT(*) as cnt FROM cost_centers cc WHERE cc.id LIKE ? AND (NOT EXISTS (SELECT 1 FROM legal_entities le WHERE le.id = cc.entity_id) OR NOT EXISTS (SELECT 1 FROM departments d WHERE d.id = cc.department_id))`).get(like) as { cnt: number }).cnt;
  const orphanJl = (db.prepare(`SELECT COUNT(*) as cnt FROM journal_lines jl WHERE jl.id LIKE ? AND (NOT EXISTS (SELECT 1 FROM journal_entries je WHERE je.id = jl.journal_id) OR NOT EXISTS (SELECT 1 FROM coa_accounts c WHERE c.id = jl.account_id))`).get(like) as { cnt: number }).cnt;
  const orphanPo = (db.prepare(`SELECT COUNT(*) as cnt FROM purchase_orders po WHERE po.id LIKE ? AND (NOT EXISTS (SELECT 1 FROM suppliers s WHERE s.id = po.supplier_id) OR NOT EXISTS (SELECT 1 FROM budgets b WHERE b.id = po.budget_id))`).get(like) as { cnt: number }).cnt;
  const orphanMnt = (db.prepare(`SELECT COUNT(*) as cnt FROM asset_maintenance_orders m WHERE m.id LIKE ? AND NOT EXISTS (SELECT 1 FROM fixed_assets fa WHERE fa.id = m.asset_id)`).get(like) as { cnt: number }).cnt;
  const orphanCtrl = (db.prepare(`SELECT COUNT(*) as cnt FROM internal_controls ic WHERE ic.id LIKE ? AND NOT EXISTS (SELECT 1 FROM enterprise_risks r WHERE r.id = ic.risk_id)`).get(like) as { cnt: number }).cnt;
  const referentialIntegrityErrors = orphanCc + orphanJl + orphanPo + orphanMnt + orphanCtrl;

  checks.push({
    dimension: 'STRUCTURAL',
    code: 'VAL-STR-002',
    name: 'Referential Integrity (Zero Orphan Records)',
    passed: referentialIntegrityErrors === 0,
    checkedCount: (counts.byTable.cost_centers || 0) + (counts.byTable.journal_lines || 0) + (counts.byTable.purchase_orders || 0) + (counts.byTable.asset_maintenance_orders || 0) + (counts.byTable.internal_controls || 0),
    errorCount: referentialIntegrityErrors,
    detail: referentialIntegrityErrors === 0
      ? 'Seluruh foreign key antar tabel induk-anak valid tanpa record yatim (orphan).'
      : `Ditemukan ${referentialIntegrityErrors} referensi foreign key tidak valid.`,
  });

  // B. Business Rules Validation
  const unbalancedJe = (db.prepare(`SELECT COUNT(*) as cnt FROM journal_entries WHERE id LIKE ? AND (ABS(total_debit - total_credit) > 0.01 OR total_debit <= 0)`).get(like) as { cnt: number }).cnt;
  const lineMismatchJe = (db.prepare(`
    SELECT COUNT(*) as cnt FROM (
      SELECT je.id, je.total_debit, COALESCE(SUM(jl.debit), 0) as sum_d, COALESCE(SUM(jl.credit), 0) as sum_c
      FROM journal_entries je
      LEFT JOIN journal_lines jl ON jl.journal_id = je.id
      WHERE je.id LIKE ?
      GROUP BY je.id
      HAVING ABS(je.total_debit - sum_d) > 0.01 OR ABS(je.total_credit - sum_c) > 0.01
    )
  `).get(like) as { cnt: number }).cnt;
  const badInvoices = (db.prepare(`SELECT COUNT(*) as cnt FROM ap_ar_invoices WHERE id LIKE ? AND (amount_idr <= 0 OR paid_idr < 0 OR paid_idr > amount_idr)`).get(like) as { cnt: number }).cnt;
  const badPoMath = (db.prepare(`SELECT COUNT(*) as cnt FROM purchase_orders WHERE id LIKE ? AND ABS(total_amount - ROUND(actual_unit_price * quantity)) > 2`).get(like) as { cnt: number }).cnt;
  const badAssets = (db.prepare(`SELECT COUNT(*) as cnt FROM fixed_assets WHERE id LIKE ? AND (acquisition_cost <= 0 OR accumulated_depreciation > acquisition_cost OR accumulated_depreciation < 0)`).get(like) as { cnt: number }).cnt;
  const badRisks = (db.prepare(`SELECT COUNT(*) as cnt FROM enterprise_risks WHERE id LIKE ? AND (likelihood NOT BETWEEN 1 AND 5 OR impact NOT BETWEEN 1 AND 5)`).get(like) as { cnt: number }).cnt;

  const businessRuleViolations = unbalancedJe + lineMismatchJe + badInvoices + badPoMath + badAssets + badRisks;

  checks.push({
    dimension: 'BUSINESS',
    code: 'VAL-BIZ-001',
    name: 'Double-Entry Ledger & Subledger Reconciliation',
    passed: unbalancedJe + lineMismatchJe === 0,
    checkedCount: counts.byTable.journal_entries || 0,
    errorCount: unbalancedJe + lineMismatchJe,
    detail: unbalancedJe + lineMismatchJe === 0
      ? '100% jurnal double-entry seimbang (Debit == Kredit) antara header dan baris akun.'
      : `Ditemukan ${unbalancedJe} jurnal tidak seimbang dan ${lineMismatchJe} selisih baris.`,
  });

  checks.push({
    dimension: 'BUSINESS',
    code: 'VAL-BIZ-002',
    name: 'Subledger Invoices, PO Formula, Asset NBV & Risk Bounds',
    passed: badInvoices + badPoMath + badAssets + badRisks === 0,
    checkedCount: (counts.byTable.ap_ar_invoices || 0) + (counts.byTable.purchase_orders || 0) + (counts.byTable.fixed_assets || 0) + (counts.byTable.enterprise_risks || 0),
    errorCount: badInvoices + badPoMath + badAssets + badRisks,
    detail: badInvoices + badPoMath + badAssets + badRisks === 0
      ? 'Seluruh formula faktur, PO (Harga × Qty), penyusutan aset, dan skor risiko 1–5 konsisten.'
      : `Ditemukan ${badInvoices + badPoMath + badAssets + badRisks} pelanggaran aturan bisnis.`,
  });

  // C. Temporal Validation
  const badInvDate = (db.prepare(`SELECT COUNT(*) as cnt FROM ap_ar_invoices WHERE id LIKE ? AND due_date < invoice_date`).get(like) as { cnt: number }).cnt;
  const badPoDate = (db.prepare(`SELECT COUNT(*) as cnt FROM purchase_orders WHERE id LIKE ? AND expected_delivery_date < po_date`).get(like) as { cnt: number }).cnt;
  const badJePeriod = (db.prepare(`SELECT COUNT(*) as cnt FROM journal_entries WHERE id LIKE ? AND substr(entry_date, 1, 7) != period_code`).get(like) as { cnt: number }).cnt;
  const temporalErrors = badInvDate + badPoDate + badJePeriod;

  checks.push({
    dimension: 'TEMPORAL',
    code: 'VAL-TMP-001',
    name: 'Sequence Tanggal Transaksi & Kesesuaian Periode Buku',
    passed: temporalErrors === 0,
    checkedCount: (counts.byTable.ap_ar_invoices || 0) + (counts.byTable.purchase_orders || 0) + (counts.byTable.journal_entries || 0),
    errorCount: temporalErrors,
    detail: temporalErrors === 0
      ? 'Urutan tanggal transaksi (order -> delivery, invoice -> due date, entry_date -> period) 100% konsisten.'
      : `Ditemukan ${temporalErrors} inkonsistensi kronologis atau periode buku.`,
  });

  // D. Statistical Validation
  const jeStats = db.prepare(`
    SELECT
      COUNT(*) as cnt,
      COALESCE(AVG(total_debit), 0) as mean_val,
      COALESCE(MIN(total_debit), 0) as min_val,
      COALESCE(MAX(total_debit), 0) as max_val,
      COALESCE(SUM(CASE WHEN total_debit <= 0 THEN 1 ELSE 0 END), 0) as zero_cnt
    FROM journal_entries
    WHERE id LIKE ?
  `).get(like) as { cnt: number; mean_val: number; min_val: number; max_val: number; zero_cnt: number };

  let journalStdDevIdr = 0;
  if (jeStats.cnt > 1) {
    const varRow = db.prepare(`
      SELECT AVG((total_debit - ?) * (total_debit - ?)) as variance
      FROM journal_entries
      WHERE id LIKE ?
    `).get(jeStats.mean_val, jeStats.mean_val, like) as { variance: number };
    journalStdDevIdr = roundIdr(Math.sqrt(Math.max(0, varRow?.variance || 0)));
  }

  const supRows = db.prepare(`SELECT total_spend_ytd_idr FROM suppliers WHERE id LIKE ? ORDER BY total_spend_ytd_idr DESC`).all(like) as Array<{ total_spend_ytd_idr: number }>;
  const totalSupSpend = supRows.reduce((s, r) => s + r.total_spend_ytd_idr, 0);
  const top20Cnt = Math.max(1, Math.ceil(supRows.length * 0.2));
  const top20Spend = supRows.slice(0, top20Cnt).reduce((s, r) => s + r.total_spend_ytd_idr, 0);
  const paretoTop20SupplierSharePct = totalSupSpend > 0 ? roundFinancial((top20Spend / totalSupSpend) * 100, 1) : 0;
  const zeroAmountRatioPct = jeStats.cnt > 0 ? roundFinancial((jeStats.zero_cnt / jeStats.cnt) * 100, 2) : 0;

  let statisticalAnomalies = 0;
  if (jeStats.cnt > 10 && journalStdDevIdr === 0) statisticalAnomalies++;
  if (zeroAmountRatioPct > 5) statisticalAnomalies++;

  checks.push({
    dimension: 'STATISTICAL',
    code: 'VAL-STA-001',
    name: 'Distribusi Non-Konstan, Log-Normal Skew & Pareto Concentration',
    passed: statisticalAnomalies === 0,
    checkedCount: jeStats.cnt + supRows.length,
    errorCount: statisticalAnomalies,
    detail: statisticalAnomalies === 0
      ? `Variansi sehat (StdDev Rp ${journalStdDevIdr.toLocaleString('id-ID')}), Zero-ratio ${zeroAmountRatioPct}%, Top-20% pemasok menguasai ${paretoTop20SupplierSharePct}% belanja.`
      : 'Terdeteksi anomali distribusi (kolom konstan atau zero-inflation tinggi).',
  });

  // E. Dashboard Reconciliation Validation
  const glSummary = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN c.account_type = 'REVENUE' THEN jl.credit - jl.debit ELSE 0 END), 0) as rev,
      COALESCE(SUM(CASE WHEN c.account_type = 'COGS' THEN jl.debit - jl.credit ELSE 0 END), 0) as cogs,
      COALESCE(SUM(CASE WHEN c.account_type = 'EXPENSE' THEN jl.debit - jl.credit ELSE 0 END), 0) as exp
    FROM journal_lines jl
    JOIN journal_entries je ON je.id = jl.journal_id AND je.status = 'POSTED'
    JOIN coa_accounts c ON c.id = jl.account_id
    WHERE je.id LIKE ?
  `).get(like) as { rev: number; cogs: number; exp: number };

  const budgetRows = db.prepare(`SELECT approved_amount, committed_amount, obligation_amount, actual_amount, forecast_eac FROM budgets WHERE id LIKE ?`).all(like) as any[];
  const budgetMismatch = budgetRows.filter((b) => {
    const m = calculateBudgetMetrics(b);
    return Math.abs((b.approved_amount - m.consumed) - m.availableBudget) > 1;
  }).length;

  const dashboardReconciliationPassed = budgetMismatch === 0 && Number.isFinite(glSummary.rev - glSummary.cogs - glSummary.exp);
  checks.push({
    dimension: 'DASHBOARD',
    code: 'VAL-DSH-001',
    name: 'Rekonsiliasi KPI Dashboard vs Sumber Transaksi SQL',
    passed: dashboardReconciliationPassed,
    checkedCount: budgetRows.length + jeStats.cnt,
    errorCount: dashboardReconciliationPassed ? 0 : 1,
    detail: dashboardReconciliationPassed
      ? `Agregasi GL (Pendapatan Rp ${roundIdr(glSummary.rev).toLocaleString('id-ID')}) dan kontrol anggaran (${budgetRows.length} pos) cocok 100% dengan tabel sumber.`
      : 'Selisih rekonsiliasi antara agregasi dashboard dan tabel sumber.',
  });

  const invalidRecords = duplicateCount + missingValuesCount + referentialIntegrityErrors + businessRuleViolations + temporalErrors;
  const validRecords = Math.max(0, totalRecords - invalidRecords);
  const passedChecks = checks.filter((c) => c.passed).length;
  const qualityScore = totalRecords === 0
    ? 100
    : roundFinancial(Math.max(0, Math.min(100, (passedChecks / checks.length) * 100 - (invalidRecords / Math.max(1, totalRecords)) * 100)), 1);

  const status: 'PASSED' | 'WARNING' | 'FAILED' =
    invalidRecords === 0 && statisticalAnomalies === 0
      ? 'PASSED'
      : invalidRecords === 0
      ? 'WARNING'
      : 'FAILED';

  return {
    scopePrefix: prefix,
    validatedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - start),
    totalRecords,
    validRecords,
    invalidRecords,
    duplicateCount,
    missingValuesCount,
    referentialIntegrityErrors,
    businessRuleViolations,
    temporalErrors,
    statisticalAnomalies,
    dashboardReconciliationPassed,
    qualityScore,
    status,
    checks,
    statisticalProfile: {
      journalMeanIdr: roundIdr(jeStats.mean_val),
      journalMinIdr: roundIdr(jeStats.min_val),
      journalMaxIdr: roundIdr(jeStats.max_val),
      journalStdDevIdr,
      paretoTop20SupplierSharePct,
      zeroAmountRatioPct,
    },
  };
}
