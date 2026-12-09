import { db } from './db.ts';

export const SENSITIVITY_ECONOMIC_INPUTS = [
  {
    id: 'SINV-ECON-INF',
    variable_code: 'INFLATION',
    variable_name: 'Inflation (IHK / Input)',
    dimension_type: 'ECONOMIC',
    category: 'Price Stability',
    unit: '%',
    baseline_value: 2.85,
    default_shock_pct: 1.0,
    min_shock_pct: -3.0,
    max_shock_pct: 5.0,
    step_pct: 1.0,
    std_dev: 0.95,
    nonlinearity_beta: 0.14,
    formula_role: 'COST_AND_PRICING_PASS_THROUGH',
    linked_indicator_code: 'IDN_CPI_YOY',
    description: 'Perubahan tingkat inflasi IHK/produsen (pp shock) yang menggerakkan biaya input, OPEX, dan daya beli.',
    sort_order: 1,
  },
  {
    id: 'SINV-ECON-IR',
    variable_code: 'INTEREST_RATE',
    variable_name: 'Interest Rate (BI Rate)',
    dimension_type: 'ECONOMIC',
    category: 'Monetary Policy',
    unit: '%',
    baseline_value: 6.00,
    default_shock_pct: 1.0,
    min_shock_pct: -2.0,
    max_shock_pct: 4.0,
    step_pct: 0.5,
    std_dev: 0.65,
    nonlinearity_beta: 0.11,
    formula_role: 'FINANCING_AND_DISCOUNT_RATE',
    linked_indicator_code: 'IDN_BI_RATE',
    description: 'Perubahan suku bunga acuan (persentase poin) yang memengaruhi beban bunga utang mengambang & WACC.',
    sort_order: 2,
  },
  {
    id: 'SINV-ECON-FX',
    variable_code: 'FX_USD_IDR',
    variable_name: 'USD/IDR (FX)',
    dimension_type: 'ECONOMIC',
    category: 'Exchange Rate',
    unit: 'IDR/USD',
    baseline_value: 15800,
    default_shock_pct: 5.0,
    min_shock_pct: -10.0,
    max_shock_pct: 15.0,
    step_pct: 5.0,
    std_dev: 4.2,
    nonlinearity_beta: 0.18,
    formula_role: 'IMPORT_COST_AND_FX_REVALUATION',
    linked_indicator_code: 'FX_USD_IDR',
    description: 'Depresiasi/apresiasi nilai tukar USD/IDR (% Δ) yang berdampak pada bahan baku impor, ekspor, & utang valas.',
    sort_order: 3,
  },
  {
    id: 'SINV-ECON-GDP',
    variable_code: 'GDP_GROWTH',
    variable_name: 'GDP Growth',
    dimension_type: 'ECONOMIC',
    category: 'Macro Demand',
    unit: '%',
    baseline_value: 5.05,
    default_shock_pct: 1.0,
    min_shock_pct: -4.0,
    max_shock_pct: 3.0,
    step_pct: 1.0,
    std_dev: 1.1,
    nonlinearity_beta: 0.09,
    formula_role: 'AGGREGATE_DEMAND_ELASTICITY',
    linked_indicator_code: 'IDN_GDP_YOY',
    description: 'Perubahan pertumbuhan PDB riil (pp) sebagai penggerak volume permintaan dan utilitas kapasitas.',
    sort_order: 4,
  },
  {
    id: 'SINV-ECON-CMD',
    variable_code: 'COMMODITY_PRICE',
    variable_name: 'Commodity Price',
    dimension_type: 'ECONOMIC',
    category: 'Commodity Input',
    unit: 'USD/t',
    baseline_value: 700,
    default_shock_pct: 10.0,
    min_shock_pct: -20.0,
    max_shock_pct: 20.0,
    step_pct: 10.0,
    std_dev: 11.5,
    nonlinearity_beta: 0.16,
    formula_role: 'PRIMARY_RAW_MATERIAL_COST',
    linked_indicator_code: 'COAL_NEWCASTLE',
    description: 'Perubahan indeks harga komoditas global (% Δ) dengan efek interaksi kurs terhadap biaya bahan baku.',
    sort_order: 5,
  },
  {
    id: 'SINV-ECON-LBR',
    variable_code: 'LABOR_COST',
    variable_name: 'Labor Cost (Wage Index)',
    dimension_type: 'ECONOMIC',
    category: 'Labor Market',
    unit: 'Idx',
    baseline_value: 100,
    default_shock_pct: 5.0,
    min_shock_pct: -5.0,
    max_shock_pct: 15.0,
    step_pct: 5.0,
    std_dev: 3.5,
    nonlinearity_beta: 0.06,
    formula_role: 'PAYROLL_AND_DIRECT_LABOR',
    linked_indicator_code: 'IDN_UMP_GROWTH',
    description: 'Kenaikan indeks upah minimum/tenaga kerja (% Δ) terhadap direct labor COGS & payroll OPEX.',
    sort_order: 6,
  },
  {
    id: 'SINV-ECON-FRT',
    variable_code: 'FREIGHT_RATE',
    variable_name: 'Freight Rate',
    dimension_type: 'ECONOMIC',
    category: 'Trade & Logistics',
    unit: 'USD/FEU',
    baseline_value: 2150,
    default_shock_pct: 10.0,
    min_shock_pct: -20.0,
    max_shock_pct: 30.0,
    step_pct: 10.0,
    std_dev: 14.0,
    nonlinearity_beta: 0.12,
    formula_role: 'DISTRIBUTION_AND_LANDED_COST',
    linked_indicator_code: 'BDI_FREIGHT',
    description: 'Tarif pengapalan & logistik peti kemas (% Δ) terhadap biaya distribusi dan landed cost impor.',
    sort_order: 7,
  },
  {
    id: 'SINV-ECON-DMD',
    variable_code: 'DEMAND_GROWTH',
    variable_name: 'Demand Growth',
    dimension_type: 'ECONOMIC',
    category: 'Market Demand',
    unit: '%',
    baseline_value: 4.80,
    default_shock_pct: 2.0,
    min_shock_pct: -12.0,
    max_shock_pct: 12.0,
    step_pct: 3.0,
    std_dev: 4.0,
    nonlinearity_beta: 0.11,
    formula_role: 'ORDER_BOOK_VOLUME_DRIVER',
    linked_indicator_code: 'IDN_PMI_MFG',
    description: 'Pertumbuhan permintaan industri (% Δ) yang mengatur utilisasi pabrik dan operating leverage.',
    sort_order: 8,
  },
  {
    id: 'SINV-ECON-CS',
    variable_code: 'CREDIT_SPREAD',
    variable_name: 'Credit Spread',
    dimension_type: 'ECONOMIC',
    category: 'Credit Conditions',
    unit: 'bps',
    baseline_value: 210,
    default_shock_pct: 50,
    min_shock_pct: -100,
    max_shock_pct: 250,
    step_pct: 50,
    std_dev: 65,
    nonlinearity_beta: 0.15,
    formula_role: 'REFINANCING_SPREAD_PREMIUM',
    linked_indicator_code: 'IDN_10Y_YIELD',
    description: 'Pelebaran credit spread korporasi (bps) atas fasilitas utang baru/refinancing dan bunga efektif.',
    sort_order: 9,
  },
  {
    id: 'SINV-ECON-ENG',
    variable_code: 'ENERGY_COST',
    variable_name: 'Energy Cost (Brent/Fuel)',
    dimension_type: 'ECONOMIC',
    category: 'Energy & Utilities',
    unit: 'USD/bbl',
    baseline_value: 78.5,
    default_shock_pct: 10.0,
    min_shock_pct: -25.0,
    max_shock_pct: 30.0,
    step_pct: 10.0,
    std_dev: 12.0,
    nonlinearity_beta: 0.13,
    formula_role: 'UTILITY_AND_TRANSPORT_ENERGY',
    linked_indicator_code: 'BRENT_OIL',
    description: 'Perubahan harga energi/minyak mentah (% Δ) yang menekan biaya utilitas produksi & armada distribusi.',
    sort_order: 10,
  },
];

export const SENSITIVITY_BUSINESS_INPUTS = [
  { id: 'SINV-BIZ-PRC', variable_code: 'SELLING_PRICE', variable_name: 'Selling Price', dimension_type: 'BUSINESS', category: 'Commercial', unit: '% Δ', baseline_value: 100, default_shock_pct: 3.0, min_shock_pct: -10, max_shock_pct: 10, step_pct: 2.5, std_dev: 2.5, nonlinearity_beta: 0.12, formula_role: 'REVENUE_PRICE_REALIZATION', linked_indicator_code: null, description: 'Penyesuaian harga jual rata-rata dengan efek elastisitas permintaan terhadap volume.', sort_order: 11 },
  { id: 'SINV-BIZ-VOL', variable_code: 'SALES_VOLUME', variable_name: 'Sales Volume', dimension_type: 'BUSINESS', category: 'Commercial', unit: '% Δ', baseline_value: 100, default_shock_pct: 5.0, min_shock_pct: -15, max_shock_pct: 15, step_pct: 5.0, std_dev: 4.5, nonlinearity_beta: 0.08, formula_role: 'UNIT_VOLUME_SCALE', linked_indicator_code: null, description: 'Perubahan volume penjualan unit yang menggerakkan revenue sekaligus biaya variabel COGS.', sort_order: 12 },
  { id: 'SINV-BIZ-RGR', variable_code: 'REVENUE_GROWTH', variable_name: 'Revenue Growth', dimension_type: 'BUSINESS', category: 'Top Line', unit: '%', baseline_value: 7.5, default_shock_pct: 2.5, min_shock_pct: -10, max_shock_pct: 10, step_pct: 2.5, std_dev: 3.2, nonlinearity_beta: 0.06, formula_role: 'COMPOUND_REVENUE_EXPANSION', linked_indicator_code: null, description: 'Pertumbuhan pendapatan periode berjalan terhadap kapasitas operasional.', sort_order: 13 },
  { id: 'SINV-BIZ-MAT', variable_code: 'RAW_MATERIAL_COST', variable_name: 'Raw Material Cost', dimension_type: 'BUSINESS', category: 'Cost of Goods', unit: '% Δ', baseline_value: 100, default_shock_pct: 5.0, min_shock_pct: -15, max_shock_pct: 20, step_pct: 5.0, std_dev: 5.0, nonlinearity_beta: 0.10, formula_role: 'DIRECT_MATERIAL_POOL', linked_indicator_code: null, description: 'Perubahan harga pokok material langsung pada struktur COGS.', sort_order: 14 },
  { id: 'SINV-BIZ-DLB', variable_code: 'DIRECT_LABOR_COST', variable_name: 'Direct Labor Cost', dimension_type: 'BUSINESS', category: 'Cost of Goods', unit: '% Δ', baseline_value: 100, default_shock_pct: 5.0, min_shock_pct: -10, max_shock_pct: 15, step_pct: 5.0, std_dev: 3.0, nonlinearity_beta: 0.04, formula_role: 'DIRECT_PRODUCTION_LABOR', linked_indicator_code: null, description: 'Biaya tenaga kerja langsung produksi dalam komponen COGS.', sort_order: 15 },
  { id: 'SINV-BIZ-OVH', variable_code: 'MANUFACTURING_OVERHEAD', variable_name: 'Manufacturing Overhead', dimension_type: 'BUSINESS', category: 'Cost of Goods', unit: '% Δ', baseline_value: 100, default_shock_pct: 5.0, min_shock_pct: -10, max_shock_pct: 15, step_pct: 5.0, std_dev: 3.4, nonlinearity_beta: 0.07, formula_role: 'FACTORY_OVERHEAD_ABSORPTION', linked_indicator_code: null, description: 'Biaya overhead pabrik (utilitas, pemeliharaan, depresiasi manufaktur).', sort_order: 16 },
  { id: 'SINV-BIZ-DST', variable_code: 'DISTRIBUTION_COST', variable_name: 'Distribution Cost', dimension_type: 'BUSINESS', category: 'Operating Expense', unit: '% Δ', baseline_value: 100, default_shock_pct: 5.0, min_shock_pct: -10, max_shock_pct: 20, step_pct: 5.0, std_dev: 4.5, nonlinearity_beta: 0.09, formula_role: 'LOGISTICS_OPEX_CHANNEL', linked_indicator_code: null, description: 'Biaya distribusi & pengiriman barang jadi ke pelanggan.', sort_order: 17 },
  { id: 'SINV-BIZ-PAY', variable_code: 'PAYROLL', variable_name: 'Payroll (G&A OPEX)', dimension_type: 'BUSINESS', category: 'Operating Expense', unit: '% Δ', baseline_value: 100, default_shock_pct: 5.0, min_shock_pct: -5, max_shock_pct: 15, step_pct: 5.0, std_dev: 2.8, nonlinearity_beta: 0.03, formula_role: 'SGNA_PAYROLL_BASE', linked_indicator_code: null, description: 'Total beban gaji tetap administrasi dan komersial dalam OPEX.', sort_order: 18 },
  { id: 'SINV-BIZ-INV', variable_code: 'INVENTORY', variable_name: 'Inventory (DIO / Stock)', dimension_type: 'BUSINESS', category: 'Working Capital', unit: '% Δ', baseline_value: 100, default_shock_pct: 10.0, min_shock_pct: -20, max_shock_pct: 25, step_pct: 10.0, std_dev: 7.5, nonlinearity_beta: 0.05, formula_role: 'WORKING_CAPITAL_INVENTORY', linked_indicator_code: null, description: 'Nilai persediaan bahan baku & barang jadi yang mengikat kas modal kerja.', sort_order: 19 },
  { id: 'SINV-BIZ-AR', variable_code: 'ACCOUNTS_RECEIVABLE', variable_name: 'Accounts Receivable (DSO)', dimension_type: 'BUSINESS', category: 'Working Capital', unit: '% Δ', baseline_value: 100, default_shock_pct: 10.0, min_shock_pct: -20, max_shock_pct: 25, step_pct: 10.0, std_dev: 6.5, nonlinearity_beta: 0.05, formula_role: 'WORKING_CAPITAL_RECEIVABLES', linked_indicator_code: null, description: 'Saldo piutang usaha; keterlambatan penagihan menekan operating cash flow.', sort_order: 20 },
  { id: 'SINV-BIZ-AP', variable_code: 'ACCOUNTS_PAYABLE', variable_name: 'Accounts Payable (DPO)', dimension_type: 'BUSINESS', category: 'Working Capital', unit: '% Δ', baseline_value: 100, default_shock_pct: 10.0, min_shock_pct: -20, max_shock_pct: 20, step_pct: 10.0, std_dev: 5.5, nonlinearity_beta: 0.04, formula_role: 'WORKING_CAPITAL_PAYABLES', linked_indicator_code: null, description: 'Saldo utang pemasok; memperpanjang DPO meredam tekanan modal kerja.', sort_order: 21 },
  { id: 'SINV-BIZ-DBT', variable_code: 'DEBT', variable_name: 'Debt Principal', dimension_type: 'BUSINESS', category: 'Capital Structure', unit: '% Δ', baseline_value: 100, default_shock_pct: 10.0, min_shock_pct: -25, max_shock_pct: 30, step_pct: 10.0, std_dev: 8.0, nonlinearity_beta: 0.08, formula_role: 'LEVERAGE_INTEREST_BASE', linked_indicator_code: null, description: 'Total pokok fasilitas pinjaman bank & obligasi yang menentukan beban bunga.', sort_order: 22 },
  { id: 'SINV-BIZ-LSE', variable_code: 'LEASE_LIABILITY', variable_name: 'Lease Liability (PSAK 116)', dimension_type: 'BUSINESS', category: 'Capital Structure', unit: '% Δ', baseline_value: 100, default_shock_pct: 10.0, min_shock_pct: -20, max_shock_pct: 25, step_pct: 10.0, std_dev: 5.0, nonlinearity_beta: 0.04, formula_role: 'LEASE_INTEREST_AND_SERVICE', linked_indicator_code: null, description: 'Liabilitas sewa jangka panjang sesuai kontrak PSAK 116 aktif.', sort_order: 23 },
];

export const SENSITIVITY_FINANCIAL_OUTPUTS = [
  { id: 'SOUT-EBITDA', output_code: 'EBITDA', output_name: 'EBITDA', category: 'Profitability', unit: 'IDR', formula_expression: 'EBITDA = Revenue - COGS - OPEX', description: 'Laba sebelum bunga, pajak, depresiasi, dan amortisasi.', higher_is_better: 1, sort_order: 1 },
  { id: 'SOUT-REV', output_code: 'REVENUE', output_name: 'Revenue', category: 'Top Line', unit: 'IDR', formula_expression: 'Revenue = Base_Rev * (1 + Price_Δ) * (1 + Volume_Δ)', description: 'Total pendapatan usaha setelah transmisi harga & permintaan.', higher_is_better: 1, sort_order: 2 },
  { id: 'SOUT-COGS', output_code: 'COGS', output_name: 'COGS', category: 'Cost Structure', unit: 'IDR', formula_expression: 'COGS = Raw_Material + Direct_Labor + Mfg_Overhead', description: 'Beban pokok penjualan termasuk efek kurs impor dan komoditas.', higher_is_better: 0, sort_order: 3 },
  { id: 'SOUT-GP', output_code: 'GROSS_PROFIT', output_name: 'Gross Profit', category: 'Profitability', unit: 'IDR', formula_expression: 'Gross Profit = Revenue - COGS', description: 'Laba kotor operasional sebelum beban usaha.', higher_is_better: 1, sort_order: 4 },
  { id: 'SOUT-GM', output_code: 'GROSS_MARGIN', output_name: 'Gross Margin %', category: 'Margin Ratio', unit: '%', formula_expression: 'Gross Margin = (Revenue - COGS) / Revenue * 100', description: 'Persentase margin kotor terhadap pendapatan.', higher_is_better: 1, sort_order: 5 },
  { id: 'SOUT-OPEX', output_code: 'OPEX', output_name: 'OPEX', category: 'Cost Structure', unit: 'IDR', formula_expression: 'OPEX = Payroll + Distribution + G&A_Inflation', description: 'Total beban operasional tetap & distribusi.', higher_is_better: 0, sort_order: 6 },
  { id: 'SOUT-EBIT', output_code: 'EBIT', output_name: 'EBIT', category: 'Profitability', unit: 'IDR', formula_expression: 'EBIT = EBITDA - Depreciation_Amortization', description: 'Laba operasi sebelum bunga dan pajak.', higher_is_better: 1, sort_order: 7 },
  { id: 'SOUT-EBT', output_code: 'EBT', output_name: 'EBT', category: 'Profitability', unit: 'IDR', formula_expression: 'EBT = EBIT - Interest_Expense + FX_Cash_Gain', description: 'Laba sebelum pajak setelah beban bunga & translasi valas.', higher_is_better: 1, sort_order: 8 },
  { id: 'SOUT-NI', output_code: 'NET_INCOME', output_name: 'Net Income', category: 'Profitability', unit: 'IDR', formula_expression: 'Net Income = EBT * (1 - Tax_Rate_22%)', description: 'Laba bersih setelah provisi PPh Badan efektif.', higher_is_better: 1, sort_order: 9 },
  { id: 'SOUT-OCF', output_code: 'OPERATING_CASH_FLOW', output_name: 'Operating Cash Flow', category: 'Cash Flow', unit: 'IDR', formula_expression: 'OCF = Net Income + D&A - ΔWorking_Capital', description: 'Arus kas operasi bersih setelah kebutuhan modal kerja.', higher_is_better: 1, sort_order: 10 },
  { id: 'SOUT-FCF', output_code: 'FREE_CASH_FLOW', output_name: 'Free Cash Flow', category: 'Cash Flow', unit: 'IDR', formula_expression: 'FCF = Operating Cash Flow - Maintenance_CAPEX', description: 'Arus kas bebas setelah belanja modal pemeliharaan.', higher_is_better: 1, sort_order: 11 },
  { id: 'SOUT-WC', output_code: 'WORKING_CAPITAL', output_name: 'Working Capital', category: 'Liquidity', unit: 'IDR', formula_expression: 'Working Capital = Inventory + Accounts_Receivable - Accounts_Payable', description: 'Modal kerja bersih yang terikat pada siklus operasional.', higher_is_better: 1, sort_order: 12 },
  { id: 'SOUT-CR', output_code: 'CURRENT_RATIO', output_name: 'Current Ratio', category: 'Liquidity', unit: 'x', formula_expression: 'Current Ratio = Adjusted_Current_Assets / Adjusted_Current_Liabilities', description: 'Rasio likuiditas jangka pendek aset lancar terhadap utang lancar.', higher_is_better: 1, sort_order: 13 },
  { id: 'SOUT-ICR', output_code: 'INTEREST_COVERAGE', output_name: 'Interest Coverage', category: 'Solvency', unit: 'x', formula_expression: 'Interest Coverage = EBIT / Total_Interest_Expense', description: 'Kemampuan laba operasi menutup beban bunga tahunan.', higher_is_better: 1, sort_order: 14 },
  { id: 'SOUT-DSCR', output_code: 'DEBT_SERVICE_COVERAGE', output_name: 'Debt Service Coverage', category: 'Solvency', unit: 'x', formula_expression: 'DSCR = Operating Cash Flow / (Debt_Principal_Due + Interest + Lease)', description: 'Rasio kecukupan arus kas operasi terhadap kewajiban utang & sewa.', higher_is_better: 1, sort_order: 15 },
];

export function seedSensitivityMetadata() {
  const now = new Date().toISOString();

  // 1. Seed Default Versioned Sensitivity Model
  db.prepare(`
    INSERT OR IGNORE INTO sensitivity_models (
      id, model_code, name, description, industry_code, entity_id,
      active_version, baseline_source, nonlinear_enabled, interaction_enabled,
      monte_carlo_runs, status, created_by_role, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 10000, 'ACTIVE', 'CFO', ?, ?)
  `).run(
    'MOD-SENS-MAIN',
    'MOD-SENS-2026',
    'Model Sensitivitas Korporasi Multi-Variabel Nonlinear',
    'Model kuantitatif terkalibrasi dengan efek non-linear (convexity) & interaksi silang FX x Komoditas serta elastisitas industri.',
    'MANUFACTURING',
    'ALL',
    'v2.3.0',
    'LIVE_ENTERPRISE_LEDGER',
    now,
    now
  );

  db.prepare(`
    INSERT OR IGNORE INTO sensitivity_model_versions (
      id, model_id, version_tag, change_note, parameters_snapshot_json,
      assumptions_json, validation_status, created_by_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'PASSED', 'CHIEF_ECONOMIST', ?)
  `).run(
    'SMV-230',
    'MOD-SENS-MAIN',
    'v2.3.0',
    'Kalibrasi koefisien non-linear FX x Commodity & ambang batas kebijakan likuiditas korporasi.',
    JSON.stringify({ nonlinear: true, interactionEffects: true, monteCarloRuns: 10000 }),
    JSON.stringify({ pricingPassThroughLag: '1 Quarter', corporateTaxRatePct: 22, avoidDoubleCounting: true }),
    now
  );

  // 2. Seed all 23 inputs (10 Economic + 13 Business)
  const insertInput = db.prepare(`
    INSERT OR IGNORE INTO sensitivity_inputs (
      id, variable_code, variable_name, dimension_type, category, unit,
      baseline_value, default_shock_pct, min_shock_pct, max_shock_pct, step_pct,
      std_dev, nonlinearity_beta, formula_role, linked_indicator_code, description, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const v of [...SENSITIVITY_ECONOMIC_INPUTS, ...SENSITIVITY_BUSINESS_INPUTS]) {
    insertInput.run(
      v.id, v.variable_code, v.variable_name, v.dimension_type, v.category, v.unit,
      v.baseline_value, v.default_shock_pct, v.min_shock_pct, v.max_shock_pct, v.step_pct,
      v.std_dev, v.nonlinearity_beta, v.formula_role, v.linked_indicator_code, v.description, v.sort_order
    );
  }

  // 3. Seed all 15 Financial Outputs
  const insertOutput = db.prepare(`
    INSERT OR IGNORE INTO sensitivity_outputs (
      id, output_code, output_name, category, unit, formula_expression, description, higher_is_better, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const o of SENSITIVITY_FINANCIAL_OUTPUTS) {
    insertOutput.run(
      o.id, o.output_code, o.output_name, o.category, o.unit, o.formula_expression, o.description, o.higher_is_better, o.sort_order
    );
  }

  // 4. Seed Industry-Differentiated Reusable Sensitivity Parameters (avoiding static single-company formulas)
  const industryProfiles = [
    { industry: 'MANUFACTURING', fxElast: -1.35, cmdElast: -1.12, infElast: -0.68, irElast: -0.42, gdpElast: 0.92, lbrElast: -0.58, frtElast: -0.34, engElast: -0.41, fxCmdInteract: 0.24, passThrough: 0.55 },
    { industry: 'RETAIL', fxElast: -0.95, cmdElast: -0.65, infElast: -0.82, irElast: -0.35, gdpElast: 1.28, lbrElast: -0.62, frtElast: -0.48, engElast: -0.25, fxCmdInteract: 0.14, passThrough: 0.62 },
    { industry: 'ENERGY', fxElast: 0.42, cmdElast: 1.45, infElast: -0.32, irElast: -0.55, gdpElast: 0.75, lbrElast: -0.28, frtElast: -0.30, engElast: 1.38, fxCmdInteract: 0.18, passThrough: 0.78 },
    { industry: 'BANKING', fxElast: -0.38, cmdElast: -0.18, infElast: -0.44, irElast: 0.85, gdpElast: 1.05, lbrElast: -0.35, frtElast: -0.08, engElast: -0.10, fxCmdInteract: 0.04, passThrough: 0.82 },
    { industry: 'LOGISTICS', fxElast: -0.88, cmdElast: -0.74, infElast: -0.54, irElast: -0.48, gdpElast: 1.15, lbrElast: -0.52, frtElast: 0.95, engElast: -0.92, fxCmdInteract: 0.19, passThrough: 0.68 },
  ];

  const insParam = db.prepare(`
    INSERT OR IGNORE INTO sensitivity_parameters (
      id, model_id, industry_code, entity_id, variable_code, output_code,
      linear_elasticity, convexity_factor, fx_interaction_coeff, pass_through_ratio,
      lag_quarters, confidence_pct, is_custom, updated_by_role, updated_at
    ) VALUES (?, 'MOD-SENS-MAIN', ?, 'ALL', ?, 'EBITDA', ?, ?, ?, ?, ?, ?, 0, 'CHIEF_ECONOMIST', ?)
  `);

  for (const p of industryProfiles) {
    const entries: Array<[string, number, number, number, number]> = [
      ['FX_USD_IDR', p.fxElast, 0.18, p.fxCmdInteract, p.passThrough],
      ['COMMODITY_PRICE', p.cmdElast, 0.16, p.fxCmdInteract, p.passThrough * 0.9],
      ['INFLATION', p.infElast, 0.14, 0.06, p.passThrough],
      ['INTEREST_RATE', p.irElast, 0.11, 0.02, 0.30],
      ['GDP_GROWTH', p.gdpElast, 0.09, 0.05, 0.85],
      ['LABOR_COST', p.lbrElast, 0.06, 0.00, 0.45],
      ['FREIGHT_RATE', p.frtElast, 0.12, 0.08, 0.55],
      ['ENERGY_COST', p.engElast, 0.13, 0.10, 0.60],
      ['DEMAND_GROWTH', p.gdpElast * 1.12, 0.10, 0.04, 0.90],
      ['CREDIT_SPREAD', p.irElast * 0.65, 0.15, 0.01, 0.25],
    ];
    for (const [varCode, elast, conv, interact, pt] of entries) {
      insParam.run(
        `SPAR-${p.industry}-${varCode}`,
        p.industry,
        varCode,
        elast,
        conv,
        interact,
        pt,
        varCode === 'INTEREST_RATE' ? 2 : 1,
        92,
        now
      );
    }
  }

  // 5. Seed Policy-Configurable Financial Thresholds (Never hardcoded)
  const insThreshold = db.prepare(`
    INSERT OR IGNORE INTO sensitivity_thresholds (
      id, model_id, entity_id, metric_code, metric_label, operator,
      threshold_value, unit, driver_variable_code, policy_note,
      is_active, updated_by_role, updated_at
    ) VALUES (?, 'MOD-SENS-MAIN', 'ALL', ?, ?, ?, ?, ?, ?, ?, 1, 'CFO', ?)
  `);

  const defaultThresholds = [
    ['STHR-EBITDA', 'EBITDA', 'EBITDA > 0', '>', 0, 'IDR', 'FX_USD_IDR', 'Batas dasar profitabilitas operasi sebelum penyusutan'],
    ['STHR-GM', 'GROSS_MARGIN', 'Gross Margin > 30%', '>', 30, '%', 'COMMODITY_PRICE', 'Batas proteksi margin kotor kebijakan korporasi'],
    ['STHR-OCF', 'OPERATING_CASH_FLOW', 'Cash Flow > 0', '>', 0, 'IDR', 'FX_USD_IDR', 'Batas kecukupan arus kas operasional positif'],
    ['STHR-CR', 'CURRENT_RATIO', 'Current Ratio > 1.0x', '>', 1.0, 'x', 'FX_USD_IDR', 'Kovenan likuiditas jangka pendek perbankan'],
    ['STHR-ICR', 'INTEREST_COVERAGE', 'Interest Coverage > 2.0x', '>', 2.0, 'x', 'INTEREST_RATE', 'Kovenan kemampuan bayar bunga atas fasilitas utang'],
    ['STHR-DSCR', 'DEBT_SERVICE_COVERAGE', 'DSCR > 1.25x', '>', 1.25, 'x', 'INTEREST_RATE', 'Kovenan Debt Service Coverage Ratio fasilitas sindikasi'],
  ] as const;

  for (const [id, code, label, op, val, unit, driver, note] of defaultThresholds) {
    insThreshold.run(id, code, label, op, val, unit, driver, note, now);
  }
}
