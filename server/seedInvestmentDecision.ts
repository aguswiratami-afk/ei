import { db } from './db.ts';
import {
  appraiseFullProject,
  calcValuationAndEvBridge,
  calcWaccAndCostOfCapital,
  optimizeCapitalAllocation,
  runInvestmentMonteCarlo,
  scoreInvestmentRisk,
} from './engines/investmentCalculationEngine.ts';
import {
  generateExecutiveBriefing,
  generateTypedIntelligenceReport,
} from './engines/executiveDecisionAndCopilotEngine.ts';
import { roundIdr } from './engines.ts';

export function seedInvestmentDecisionMetadata() {
  const projCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM investment_projects`).get() as { cnt: number }).cnt;
  const now = '2026-12-10T08:00:00.000Z';

  // 1. Formula Registry (always ensure up to date)
  const insFormula = db.prepare(`
    INSERT OR IGNORE INTO investment_formula_registry
    (formula_id, name, domain, definition, input_schema_json, unit, calculation_logic, validation_rule, test_input_json, expected_output, version)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const formulas: Array<[string, string, string, string, string, string, string, string, string, number, string]> = [
    ['INV-NPV-001', 'Net Present Value (NPV)', 'Investment Feasibility', 'Selisih nilai kini arus kas masa depan terhadap investasi awal pada tingkat diskonto r.', '{"cashflows":"number[]","discountRatePct":"number"}', 'IDR', 'SUM(FCF_t / (1 + r)^t) - InitialInvestment', 'r > -100%, cashflows.length >= 2', '{"cashflows":[-10000000000,3500000000,4200000000,4800000000,5000000000],"discountRatePct":10}', 3679393484, 'v1.0'],
    ['INV-IRR-001', 'Internal Rate of Return (Multi-Sign Aware)', 'Investment Feasibility', 'Tingkat diskonto saat NPV = 0, dengan deteksi perubahan tanda berganda (non-konvensional).', '{"cashflows":"number[]"}', '%', 'Root of SUM(FCF_t / (1 + IRR)^t) = 0', 'Memisahkan UNIQUE vs MULTIPLE_SIGN_CHANGES vs NO_REAL_IRR', '{"cashflows":[-100,230,-132]}', 10, 'v1.1'],
    ['INV-MIRR-001', 'Modified Internal Rate of Return (MIRR)', 'Investment Feasibility', 'Imbal hasil majemuk dengan tarif pembiayaan terpisah untuk kas keluar dan tarif reinvestasi untuk kas masuk.', '{"cashflows":"number[]","financeRatePct":"number","reinvestRatePct":"number"}', '%', '(FV_pos(r_reinvest) / PV_neg(r_finance))^(1/n) - 1', 'pvNeg > 0 && fvPos > 0', '{"financeRatePct":8.5,"reinvestRatePct":10}', 18.85, 'v1.0'],
    ['INV-PI-001', 'Profitability Index (PI)', 'Capital Allocation', 'Rasio nilai kini arus kas masuk masa depan terhadap investasi awal.', '{"pvFutureCashflows":"number","initialInvestment":"number"}', 'x', 'PV(Future FCF) / Initial Investment', 'Initial Investment > 0', '{"pv":13679393484,"initial":10000000000}', 1.368, 'v1.0'],
    ['INV-CAPM-001', 'Cost of Equity (CAPM + CRP)', 'WACC & Cost of Capital', 'Estimasi biaya ekuitas berbasis suku bunga bebas risiko, Beta, ERP, dan Country Risk Premium.', '{"rf":"number","beta":"number","erp":"number","crp":"number"}', '%', 'Rf + Beta * ERP + CRP', 'Beta >= 0', '{"rf":6.85,"beta":1.1,"erp":5.5,"crp":1.5}', 14.4, 'v1.0'],
    ['INV-WACC-001', 'Weighted Average Cost of Capital (WACC)', 'WACC & Cost of Capital', 'Biaya modal rata-rata tertimbang pasca-pajak (mendukung basis Nominal dan Real Fisher).', '{"we":"number","ke":"number","wd":"number","kdPre":"number","tax":"number"}', '%', '(E/V * Ke) + (D/V * Kd * (1 - Tax))', 'E/V + D/V = 100%', '{"we":0.6,"ke":14.4,"wd":0.4,"kdPre":9.0,"tax":22}', 11.45, 'v1.0'],
    ['INV-EV-001', 'Enterprise Value to Equity Value Bridge', 'Valuation Environment', 'Penurunan Nilai Ekuitas dari Nilai Perusahaan DCF/EV setelah memperhitungkan Utang Bersih.', '{"enterpriseValue":"number","totalDebt":"number","cash":"number"}', 'IDR', 'Equity Value = Enterprise Value - (Total Debt - Cash)', 'Hindari pencampuran metrik EV vs Equity', '{"ev":120000000000,"debt":32000000000,"cash":14000000000}', 102000000000, 'v1.0'],
    ['INV-RISK-001', 'Documented Residual Investment Risk Score', 'Investment Risk', 'Skor risiko inheren 5x5 yang direduksi oleh efektivitas kontrol internal.', '{"likelihood":"1..5","impact":"1..5","controlPct":"0..95"}', 'Score', 'Likelihood * Impact * (1 - ControlEffectiveness%)', 'Likelihood & Impact in [1,5]', '{"likelihood":4,"impact":4,"controlPct":40}', 9.6, 'v1.0'],
  ];
  formulas.forEach((f) => insFormula.run(...f));

  if (projCnt > 0) return;

  db.exec('BEGIN');
  try {
    // 2. Capital Market Outlook (Equity, SBN Yield Curve 2Y/5Y/10Y, Corp Bonds, Liquidity, Volatility)
    const insMkt = db.prepare(`
      INSERT OR IGNORE INTO market_outlook_observations
      (id, market_type, instrument_code, instrument_name, country_iso3, tenor_label, period_code, value, unit, pe_ratio, pbv_ratio, dividend_yield_pct, spread_bps, data_classification, regime_label, source_name, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const mktRows: Array<[string, string, string, string, string, string | null, string, number, string, number | null, number | null, number | null, number | null, string, string, string, string]> = [
      ['MKT-01', 'EQUITY', 'IDX_IHSG', 'Indeks Harga Saham Gabungan (IHSG)', 'IDN', null, '2026-Q1', 7340, 'Index', 14.8, 1.92, 4.1, null, 'HISTORICAL', 'CONSOLIDATION', 'IDX / BEI Market Summary', now],
      ['MKT-02', 'EQUITY', 'IDX_IHSG', 'Indeks Harga Saham Gabungan (IHSG)', 'IDN', null, '2026-Q2', 7485, 'Index', 15.1, 1.96, 4.0, null, 'HISTORICAL', 'EXPANSION', 'IDX / BEI Market Summary', now],
      ['MKT-03', 'EQUITY', 'IDX_IHSG', 'Indeks Harga Saham Gabungan (IHSG)', 'IDN', null, '2026-Q3', 7412, 'Index', 14.9, 1.94, 4.2, null, 'HISTORICAL', 'SELECTIVE_VALUE', 'IDX / BEI Market Summary', now],
      ['MKT-04', 'EQUITY', 'IDX_IHSG', 'Indeks Harga Saham Gabungan (IHSG)', 'IDN', null, '2026-Q4', 7560, 'Index', 15.3, 1.98, 4.1, null, 'ACTUAL', 'RISK_BALANCED', 'IDX / BEI Closing Feed', now],
      ['MKT-05', 'EQUITY', 'IDX_IHSG', 'Indeks Harga Saham Gabungan (IHSG)', 'IDN', null, '2027-F', 7980, 'Index', 15.8, 2.05, 4.0, null, 'FORECAST', 'MODERATE_BULL', 'EIOS Capital Market Model', now],
      ['MKT-06', 'GOVT_BOND', 'ID_SBN_2Y', 'SBN Pemerintah RI Tenor 2 Tahun', 'IDN', '2Y', '2026-Q4', 6.42, '%', null, null, null, null, 'ACTUAL', 'NORMAL_SLOPE', 'Kemenkeu DJPPR / PHEI', now],
      ['MKT-07', 'GOVT_BOND', 'ID_SBN_5Y', 'SBN Pemerintah RI Tenor 5 Tahun', 'IDN', '5Y', '2026-Q4', 6.64, '%', null, null, null, null, 'ACTUAL', 'NORMAL_SLOPE', 'Kemenkeu DJPPR / PHEI', now],
      ['MKT-08', 'GOVT_BOND', 'ID_SBN_10Y', 'SBN Pemerintah RI Tenor 10 Tahun (Risk-Free Anchor)', 'IDN', '10Y', '2026-Q4', 6.85, '%', null, null, null, null, 'ACTUAL', 'NORMAL_SLOPE', 'Kemenkeu DJPPR / PHEI', now],
      ['MKT-09', 'GOVT_BOND', 'ID_SBN_20Y', 'SBN Pemerintah RI Tenor 20 Tahun', 'IDN', '20Y', '2026-Q4', 7.06, '%', null, null, null, null, 'ACTUAL', 'NORMAL_SLOPE', 'Kemenkeu DJPPR / PHEI', now],
      ['MKT-10', 'GOVT_BOND', 'US_UST_10Y', 'US Treasury Yield 10 Tahun', 'USA', '10Y', '2026-Q4', 4.18, '%', null, null, null, null, 'ACTUAL', 'DISINFLATION_HOLD', 'US Treasury / FRED', now],
      ['MKT-11', 'CORP_BOND', 'ID_CORP_AAA_5Y', 'Obligasi Korporasi Peringkat idAAA 5Y', 'IDN', '5Y', '2026-Q4', 7.89, '%', null, null, null, 125, 'ACTUAL', 'TIGHT_SPREAD', 'PEFINDO / PHEI', now],
      ['MKT-12', 'CORP_BOND', 'ID_CORP_A_5Y', 'Obligasi Korporasi Peringkat idA 5Y', 'IDN', '5Y', '2026-Q4', 8.94, '%', null, null, null, 230, 'ACTUAL', 'MODERATE_CREDIT_SPREAD', 'PEFINDO / PHEI', now],
      ['MKT-13', 'LIQUIDITY', 'IDX_ADTV_IDR', 'Rata-Rata Nilai Transaksi Harian Bursa (ADTV)', 'IDN', null, '2026-Q4', 12.4, 'Rp T/Hari', null, null, null, null, 'ACTUAL', 'ADEQUATE_LIQUIDITY', 'IDX Market Statistics', now],
      ['MKT-14', 'VOLATILITY', 'VIX_GLOBAL', 'Implied Equity Volatility Index (VIX)', 'USA', null, '2026-Q4', 16.2, 'Index', null, null, null, null, 'DELAYED', 'LOW_TO_MODERATE_VOL', 'CBOE Delayed Feed', now],
    ];
    mktRows.forEach((r) => insMkt.run(...r));

    // 3. Investment Climate Scorecard (5 peers + Subnational Kalsel)
    const insClim = db.prepare(`
      INSERT OR IGNORE INTO investment_climate_scores
      (id, country_iso3, region_code, jurisdiction_name, period_year, regulatory_score, economic_stability_score, business_env_score, market_access_score, infrastructure_score, labor_availability_score, incentives_score, weights_json, composite_score, methodology_note, source_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const wJson = JSON.stringify({ regulatory: 0.18, economicStability: 0.2, businessEnv: 0.14, marketAccess: 0.15, infrastructure: 0.15, labor: 0.1, incentives: 0.08 });
    const climateRows: Array<[string, string, string, string, number, number, number, number, number, number, number, number, string, number, string, string]> = [
      ['CLM-SGP', 'SGP', 'NATIONAL', 'Singapura', 2026, 94.0, 91.5, 95.0, 92.0, 96.0, 82.0, 88.0, wJson, 91.9, 'Skor komposit tertimbang 7 pilar kelembagaan & efisiensi modal (0-100).', 'EIU / IMD / World Bank B-READY'],
      ['CLM-MYS', 'MYS', 'NATIONAL', 'Malaysia', 2026, 78.5, 81.0, 80.2, 79.0, 81.5, 76.0, 82.0, wJson, 79.8, 'Skor komposit tertimbang 7 pilar kelembagaan & efisiensi manufaktur.', 'MIDA / World Bank / IMD'],
      ['CLM-IDN', 'IDN', 'IDN-NAT', 'Indonesia (Nasional)', 2026, 72.0, 84.5, 74.0, 86.5, 71.5, 81.0, 79.5, wJson, 78.4, 'Basis OSS-RBA, stabilitas inflasi 2.8%, pasar domestik 281 jt jiwa, hilirisasi & tax holiday.', 'BKPM / Bappenas / World Bank'],
      ['CLM-VNM', 'VNM', 'NATIONAL', 'Vietnam', 2026, 70.0, 79.0, 75.5, 81.0, 72.0, 84.0, 85.0, wJson, 77.3, 'Kekuatan akses FTA, upah manufaktur kompetitif, dan insentif kawasan industri.', 'MPI Vietnam / World Bank'],
      ['CLM-KS', 'IDN', 'IDN-KS', 'Kalimantan Selatan (Koridor Logistik & Energi)', 2026, 71.0, 80.5, 73.5, 74.0, 73.0, 77.5, 81.0, wJson, 75.6, 'Koridor pelabuhan Trisakti, bandara Syamsudin Noor, dan kawasan industri Jorong/Batulicin.', 'DPMPTSP Kalsel / BPS 6300'],
    ];
    climateRows.forEach((c) => insClim.run(...c));

    // 4. FDI Intelligence (Explicit separation: ANNOUNCED vs COMMITTED vs REALIZED)
    const insFdi = db.prepare(`
      INSERT OR IGNORE INTO fdi_observations
      (id, flow_direction, stage, entry_mode, origin_country, destination_country, region_name, industry_name, period_year, amount_usd_million, jobs_projected, data_classification, source_name, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const fdiRows: Array<[string, string, string, string, string, string, string, string, number, number, number, string, string, string]> = [
      ['FDI-01', 'INFLOW', 'ANNOUNCED', 'GREENFIELD', 'CHN', 'IDN', 'Sulawesi & Maluku', 'Smelter & Ekosistem Baterai EV', 2026, 6850, 14200, 'ESTIMATED', 'MoU / Press Releases & BKPM Pipeline', 'Nilai pengumuman awal (ANNOUNCED) — BUKAN realisasi kas masuk.'],
      ['FDI-02', 'INFLOW', 'COMMITTED', 'GREENFIELD', 'SGP', 'IDN', 'Jawa Barat & Batam', 'Pusat Data, Cloud & Logistik Modern', 2026, 4120, 5600, 'ACTUAL', 'BKPM LKPM / Izin Prinsip Berkomitmen', 'Sudah memiliki komitmen lahan dan pembiayaan awal (COMMITTED).'],
      ['FDI-03', 'INFLOW', 'REALIZED', 'GREENFIELD', 'SGP', 'IDN', 'Jawa Barat & DKI Jakarta', 'Industri Kimia, Logistik & Jasa Digital', 2026, 3480, 9150, 'ACTUAL', 'BKPM Realisasi PMA 2026', 'Realisasi belanja modal terverifikasi LKPM (REALIZED).'],
      ['FDI-04', 'INFLOW', 'REALIZED', 'REINVESTED_EARNINGS', 'JPN', 'IDN', 'Jawa Barat (Cikarang/Karawang)', 'Manufaktur Otomotif & Mesin Presisi', 2026, 2290, 4800, 'ACTUAL', 'Bank Indonesia Neraca Pembayaran & BKPM', 'Reinvestasi laba perusahaan Jepang di klaster industri Jawa Barat.'],
      ['FDI-05', 'INFLOW', 'REALIZED', 'CROSS_BORDER_MA', 'KOR', 'IDN', 'Jawa Timur & Banten', 'Petrokimia & Baja Hilir', 2026, 1460, 2100, 'ACTUAL', 'BKPM / OJK Cross-Border M&A Ledger', 'Akuisisi saham pengendali fasilitas produksi domestik.'],
      ['FDI-06', 'INFLOW', 'REALIZED', 'GREENFIELD', 'CHN', 'IDN', 'Kalimantan Selatan', 'Hilirisasi Energi & Pelabuhan Industri', 2026, 615, 3200, 'ACTUAL', 'DPMPTSP Kalsel / BKPM PMA', 'Realisasi investasi PMA sektor pengolahan & logistik di Kalsel.'],
      ['FDI-07', 'OUTFLOW', 'REALIZED', 'CROSS_BORDER_MA', 'IDN', 'SGP', 'Singapore Regional Hub', 'Treasury & Perdagangan Energi ASEAN', 2026, 480, 140, 'ACTUAL', 'Bank Indonesia Capital Outflow Report', 'Ekspansi entitas perdagangan regional perusahaan Indonesia.'],
    ];
    fdiRows.forEach((r) => insFdi.run(...r));

    // 5. Domestic Investment (PMDN)
    const insDom = db.prepare(`
      INSERT OR IGNORE INTO domestic_investment_observations
      (id, stage, country_iso3, province_name, industry_name, period_year, amount_billion_idr, yoy_growth_pct, projects_count, data_classification, source_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const domRows: Array<[string, string, string, string, string, number, number, number, number, string, string]> = [
      ['PMDN-01', 'REALIZED', 'IDN', 'Jawa Barat', 'Manufaktur & Otomasi Industri', 2026, 124500, 11.4, 3420, 'ACTUAL', 'BKPM Realisasi PMDN'],
      ['PMDN-02', 'REALIZED', 'IDN', 'DKI Jakarta', 'Transportasi, Gudang & Telekomunikasi', 2026, 108200, 9.8, 2890, 'ACTUAL', 'BKPM Realisasi PMDN'],
      ['PMDN-03', 'REALIZED', 'IDN', 'Jawa Timur', 'Industri Makanan, Logam & Kawasan Industri', 2026, 89400, 12.1, 2310, 'ACTUAL', 'BKPM Realisasi PMDN'],
      ['PMDN-04', 'REALIZED', 'IDN', 'Kalimantan Selatan', 'Pertambangan Hilir, Perkebunan & Logistik', 2026, 26800, 15.6, 840, 'ACTUAL', 'DPMPTSP Provinsi Kalsel'],
      ['PMDN-05', 'REALIZED', 'IDN', 'Kalimantan Timur', 'Infrastruktur, Konstruksi & Energi', 2026, 44600, 18.9, 1120, 'ACTUAL', 'BKPM Realisasi PMDN'],
      ['PMDN-06', 'PIPELINE', 'IDN', 'Kalimantan Selatan', 'Pelabuhan & Cold Chain Banjarbaru-Batulicin', 2027, 19200, 14.0, 215, 'FORECAST', 'Rencana Investasi Daerah 2027'],
    ];
    domRows.forEach((r) => insDom.run(...r));

    // 6. Capital Formation (Strict separation: NATIONAL_GFCF vs CORPORATE_CAPEX)
    const insCf = db.prepare(`
      INSERT OR IGNORE INTO capital_formation_observations
      (id, scope, entity_id, country_iso3, sector_owner, asset_class, period_year, amount_billion_idr, share_of_gdp_or_rev_pct, yoy_growth_pct, data_classification, source_name, definition_note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const cfRows: Array<[string, string, string | null, string, string, string, number, number, number, number, string, string, string]> = [
      ['CF-NAT-01', 'NATIONAL_GFCF', null, 'IDN', 'PRIVATE', 'CONSTRUCTION', 2026, 4820000, 21.4, 4.9, 'ACTUAL', 'BPS PDB Pengeluaran (PMTB)', 'Pembentukan Modal Tetap Bruto (GFCF) bangunan & konstruksi nasional — statistik makro.'],
      ['CF-NAT-02', 'NATIONAL_GFCF', null, 'IDN', 'PRIVATE', 'MACHINERY_EQUIPMENT', 2026, 1340000, 5.9, 6.2, 'ACTUAL', 'BPS PDB Pengeluaran (PMTB)', 'PMTB mesin, peralatan industri, dan kendaraan niaga nasional.'],
      ['CF-NAT-03', 'NATIONAL_GFCF', null, 'IDN', 'PUBLIC', 'INFRASTRUCTURE_NETWORK', 2026, 785000, 3.5, 5.4, 'ACTUAL', 'Kemenkeu Belanja Modal APBN', 'Investasi infrastruktur publik (jalan tol, pelabuhan, jaringan listrik).'],
      ['CF-CORP-01', 'CORPORATE_CAPEX', 'ENT-MFG', 'IDN', 'CORPORATE_ENTITY', 'MACHINERY_EQUIPMENT', 2026, 48.5, 11.3, 14.2, 'ACTUAL', 'EIOS Fixed Assets & Capital Budget', 'Belanja modal perusahaan (Corporate CAPEX) PT Nusantara Manufaktur (Rp Miliar).'],
      ['CF-CORP-02', 'CORPORATE_CAPEX', 'ENT-LOG', 'IDN', 'CORPORATE_ENTITY', 'INFRASTRUCTURE_NETWORK', 2026, 36.2, 14.7, 18.0, 'ACTUAL', 'EIOS Fixed Assets & Capital Budget', 'Belanja modal armada & cold-storage PT Nusantara Logistik (Rp Miliar).'],
      ['CF-CORP-03', 'CORPORATE_CAPEX', 'ENT-ENR', 'IDN', 'CORPORATE_ENTITY', 'CONSTRUCTION', 2026, 54.0, 17.1, 12.5, 'ACTUAL', 'EIOS Fixed Assets & Capital Budget', 'Belanja modal pembangkit & utilitas uap PT Nusantara Energi (Rp Miliar).'],
    ];
    cfRows.forEach((r) => insCf.run(...r));

    // 7. Investment Policies & Profiles
    const insProf = db.prepare(`
      INSERT OR IGNORE INTO investment_profiles
      (id, entity_id, policy_code, hurdle_wacc_pct, min_irr_spread_pct, max_payback_years, target_debt_ratio_pct, tax_rate_pct, currency, approval_authority_matrix_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insProf.run(
      'IPROF-HOLD',
      'ENT-HOLD',
      'INV-POL-GROUP-2026',
      11.5,
      2.0,
      4.5,
      40.0,
      22.0,
      'IDR',
      JSON.stringify([
        { tier: 'Tier 1 (< Rp 15 M)', approver: 'CFO', sodRequired: true },
        { tier: 'Tier 2 (Rp 15 M – Rp 50 M)', approver: 'CEO & CFO', sodRequired: true },
        { tier: 'Tier 3 (> Rp 50 M)', approver: 'Dewan Direksi / Board', sodRequired: true },
      ]),
      now
    );

    // 8. 4 Enterprise Investment Projects + Versioned Assumptions + Cash Flow Schedules + Appraisals
    const projectSpecs = [
      {
        id: 'PRJ-CNC-AUTO',
        code: 'INV-PRJ-2026-01',
        entityId: 'ENT-MFG',
        name: 'Ekspansi Lini Otomasi CNC & Valve Presisi Cikarang',
        objective: 'Meningkatkan kapasitas produksi valve bertekanan tinggi sebesar 45% dan menekan biaya unit COGS.',
        scope: 'Pengadaan 6 unit mesin CNC 5-Axis, integrasi sensor IoT SCADA, dan otomasi lini perakitan.',
        industry: 'Manufaktur & Peralatan Industri',
        region: 'Jawa Barat (Cikarang)',
        years: 6,
        capex: 48_000_000_000,
        terminalVal: 8_500_000_000,
        strategicFit: 92,
        riskScore: 28,
        dependencyId: null,
        status: 'ACTIVE',
        discountRate: 11.45,
        revs: [28_000_000_000, 34_000_000_000, 38_500_000_000, 41_000_000_000, 43_500_000_000, 45_000_000_000],
        opexRatio: 0.56,
        unitPrice: 6_200_000,
      },
      {
        id: 'PRJ-KSL-PORT',
        code: 'INV-PRJ-2026-02',
        entityId: 'ENT-LOG',
        name: 'Hub Logistik Cold-Chain & Terminal Banjarbaru–Trisakti',
        objective: 'Menangkap pertumbuhan perdagangan regional Kalimantan Selatan dan menurunkan biaya keterlambatan distribusi.',
        scope: 'Gudang berpendingin 8.000 palet di Banjarbaru serta 24 unit truk kontainer berpendingin.',
        industry: 'Logistik & Pergudangan',
        region: 'Kalimantan Selatan (Banjarbaru)',
        years: 6,
        capex: 36_000_000_000,
        terminalVal: 6_200_000_000,
        strategicFit: 88,
        riskScore: 34,
        dependencyId: null,
        status: 'IN_REVIEW',
        discountRate: 11.8,
        revs: [20_000_000_000, 24_500_000_000, 27_800_000_000, 30_200_000_000, 32_100_000_000, 34_000_000_000],
        opexRatio: 0.54,
        unitPrice: 14_500_000,
      },
      {
        id: 'PRJ-ENR-SOLAR',
        code: 'INV-PRJ-2026-03',
        entityId: 'ENT-ENR',
        name: 'Pembangkit Cogeneration Gas & Solar Hybrid 18 MW',
        objective: 'Menurunkan ketergantungan listrik grid berbiaya tinggi dan menjual surplus uap ke kawasan industri.',
        scope: 'Instalasi turbin gas efisiensi tinggi, panel surya atap industri 6 MWp, dan sistem pemulihan panas.',
        industry: 'Energi & Utilitas Industri',
        region: 'Banten & Jawa Barat',
        years: 7,
        capex: 64_000_000_000,
        terminalVal: 12_000_000_000,
        strategicFit: 94,
        riskScore: 42,
        dependencyId: null,
        status: 'IN_REVIEW',
        discountRate: 11.2,
        revs: [31_000_000_000, 36_500_000_000, 39_000_000_000, 41_200_000_000, 42_800_000_000, 44_000_000_000, 45_200_000_000],
        opexRatio: 0.49,
        unitPrice: 1_320_000,
      },
      {
        id: 'PRJ-ERP-AI',
        code: 'INV-PRJ-2026-04',
        entityId: 'ENT-HOLD',
        name: 'Digitalisasi Predictive Maintenance & Supply Chain Twin',
        objective: 'Mengurangi unplanned downtime pabrik sebesar 35% dan mengoptimalkan safety stock bahan baku impor.',
        scope: 'Platform analitik sensor edge, integrasi ERP-procurement, dan pelatihan operator.',
        industry: 'Teknologi Industri & Otomasi',
        region: 'Jakarta & Cikarang',
        years: 5,
        capex: 16_000_000_000,
        terminalVal: 1_500_000_000,
        strategicFit: 84,
        riskScore: 24,
        dependencyId: 'PRJ-CNC-AUTO',
        status: 'DRAFT',
        discountRate: 12.1,
        revs: [9_500_000_000, 12_200_000_000, 14_000_000_000, 15_100_000_000, 15_800_000_000],
        opexRatio: 0.42,
        unitPrice: 5_000_000,
      },
    ];

    const insProj = db.prepare(`
      INSERT INTO investment_projects
      (id, project_code, entity_id, name, objective, scope, industry_name, country_iso3, region_name, lifecycle_years, initial_investment_idr, terminal_value_idr, depreciation_years, tax_rate_pct, working_capital_pct_rev, debt_financing_pct, debt_interest_pct, inflation_rate_pct, strategic_fit_score, risk_score, dependency_project_id, approval_status, model_version, owner_role, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'IDN', ?, ?, ?, ?, ?, 22.0, 8.0, 40.0, 8.75, 2.8, ?, ?, ?, ?, 'v1.0', 'CFO', ?, ?)
    `);
    const insOpp = db.prepare(`
      INSERT OR IGNORE INTO investment_opportunities
      (id, opportunity_code, entity_id, title, industry_name, country_iso3, region_name, estimated_capex_idr, expected_irr_pct, strategic_alignment_score, climate_attractiveness_score, stage, linked_project_id, created_at)
      VALUES (?, ?, ?, ?, ?, 'IDN', ?, ?, ?, ?, 78.4, 'FEASIBILITY', ?, ?)
    `);
    const insAssump = db.prepare(`
      INSERT INTO investment_assumptions
      (id, project_id, version_tag, cashflow_basis, tax_basis, leverage_basis, discount_rate_pct, finance_rate_pct, reinvest_rate_pct, revenue_growth_pct, opex_escalation_pct, fx_usd_idr, source_note, is_approved, approved_by_role, created_by_role, created_at)
      VALUES (?, ?, 'v1.0', 'NOMINAL', 'AFTER_TAX', 'UNLEVERED', ?, 8.75, 10.5, 8.5, 3.2, 15920, 'Baseline Asumsi WACC SBN 10Y (6.85%) + ERP 5.5% + CRP 1.5%', 1, 'CFO', 'CHIEF_ECONOMIST', ?)
    `);
    const insSched = db.prepare(`
      INSERT INTO project_cashflow_schedules
      (id, project_id, version_tag, period_year, capex_idr, revenue_idr, opex_idr, depreciation_idr, working_capital_delta_idr, interest_idr, tax_idr, unit_volume, unit_price_idr, variable_cost_per_unit_idr, fixed_cost_idr, free_cash_flow_idr)
      VALUES (?, ?, 'v1.0', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insAppraisal = db.prepare(`
      INSERT INTO investment_appraisals
      (id, project_id, assumption_version, cashflow_basis, tax_basis, leverage_basis, discount_rate_pct, npv_idr, irr_pct, irr_status, irr_note, mirr_pct, payback_years, discounted_payback_years, profitability_index, break_even_revenue_idr, break_even_units, formula_version, verified_pass, computed_at)
      VALUES (?, ?, 'v1.0', 'NOMINAL', 'AFTER_TAX', 'UNLEVERED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    const insScen = db.prepare(`
      INSERT INTO investment_scenarios
      (id, project_id, scenario_type, name, probability_pct, macro_gdp_delta_pct, macro_cpi_delta_pct, rate_delta_bps, fx_delta_pct, revenue_shock_pct, opex_shock_pct, effective_wacc_pct, npv_idr, irr_pct, payback_years, mc_iterations, mc_p5_npv_idr, mc_p50_npv_idr, mc_p95_npv_idr, mc_negative_npv_prob_pct, mc_histogram_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const candidatesForAlloc: any[] = [];

    for (const spec of projectSpecs) {
      insProj.run(
        spec.id, spec.code, spec.entityId, spec.name, spec.objective, spec.scope,
        spec.industry, spec.region, spec.years, spec.capex, spec.terminalVal, spec.years + 2,
        spec.strategicFit, spec.riskScore, spec.dependencyId, spec.status, now, now
      );
      insAssump.run(`ASM-${spec.id}-V1`, spec.id, spec.discountRate, now);

      const depPerYr = roundIdr(spec.capex / (spec.years + 2));
      const yearsInput = spec.revs.map((rev, idx) => {
        const prevRev = idx === 0 ? 0 : spec.revs[idx - 1];
        const dWc = roundIdr(Math.max(0, (rev - prevRev) * 0.08));
        const opx = roundIdr(rev * spec.opexRatio);
        const unitVol = Math.round(rev / spec.unitPrice);
        return {
          periodYear: idx + 1,
          capexIdr: idx === 1 ? roundIdr(spec.capex * 0.04) : 0, // minor sustaining capex yr 2
          revenueIdr: rev,
          opexIdr: opx,
          depreciationIdr: depPerYr,
          workingCapitalDeltaIdr: dWc,
          interestIdr: roundIdr(spec.capex * 0.4 * 0.0875 * (1 - idx / (spec.years + 1))),
          unitVolume: unitVol,
          unitPriceIdr: spec.unitPrice,
          variableCostPerUnitIdr: roundIdr(spec.unitPrice * spec.opexRatio * 0.62),
          fixedCostIdr: roundIdr(opx * 0.38),
        };
      });

      const appOut = appraiseFullProject({
        initialInvestmentIdr: spec.capex,
        years: yearsInput,
        discountRatePct: spec.discountRate,
        financeRatePct: 8.75,
        reinvestRatePct: 10.5,
        taxRatePct: 22,
        inflationRatePct: 2.8,
        cashflowBasis: 'NOMINAL',
        taxBasis: 'AFTER_TAX',
        leverageBasis: 'UNLEVERED',
        terminalValueIdr: spec.terminalVal,
      });

      // Year 0 CAPEX outflow row
      insSched.run(`SCH-${spec.id}-0`, spec.id, 0, spec.capex, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -spec.capex);
      for (const s of appOut.schedule) {
        insSched.run(
          `SCH-${spec.id}-${s.periodYear}`, spec.id, s.periodYear, s.capexIdr, s.revenueIdr, s.opexIdr,
          s.depreciationIdr, s.workingCapitalDeltaIdr, s.interestIdr, s.taxIdr,
          s.unitVolume || 0, s.unitPriceIdr || 0, s.variableCostPerUnitIdr || 0, s.fixedCostIdr || 0, s.freeCashFlowIdr
        );
      }

      insAppraisal.run(
        `APR-${spec.id}-V1`, spec.id, spec.discountRate, appOut.npvIdr, appOut.irrPct,
        appOut.irrStatus, appOut.irrNote, appOut.mirrPct, appOut.paybackYears,
        appOut.discountedPaybackYears, appOut.profitabilityIndex, appOut.breakEvenRevenueIdr,
        appOut.breakEvenUnits, appOut.formulaVersion, now
      );

      insOpp.run(
        `OPP-${spec.id}`, `OPP-${spec.code.slice(-2)}`, spec.entityId, spec.name,
        spec.industry, spec.region, spec.capex, appOut.irrPct || 15, spec.strategicFit, spec.id, now
      );

      candidatesForAlloc.push({
        id: spec.id,
        projectCode: spec.code,
        name: spec.name,
        entityId: spec.entityId,
        capexIdr: spec.capex,
        npvIdr: appOut.npvIdr,
        irrPct: appOut.irrPct,
        profitabilityIndex: appOut.profitabilityIndex,
        paybackYears: appOut.paybackYears,
        strategicFitScore: spec.strategicFit,
        riskScore: spec.riskScore,
        dependencyProjectId: spec.dependencyId,
      });

      // Seed 4 scenarios per project (Base, Optimistic, Pessimistic, Stress) + Monte Carlo
      const scenTemplates = [
        { type: 'BASE_CASE', name: 'Base Case (Makro Stabil)', prob: 50, gdp: 0, cpi: 0, rateBps: 0, fx: 0, revShock: 0, opxShock: 0 },
        { type: 'OPTIMISTIC', name: 'Optimistic Expansion (Demand +10%)', prob: 20, gdp: 1.0, cpi: -0.4, rateBps: -50, fx: -3, revShock: 10, opxShock: -2 },
        { type: 'PESSIMISTIC', name: 'Pessimistic Cost Pressure', prob: 20, gdp: -0.8, cpi: 1.5, rateBps: 75, fx: 5, revShock: -8, opxShock: 7 },
        { type: 'STRESS', name: 'Severe Stagflation Stress (+150 bps)', prob: 10, gdp: -1.8, cpi: 2.8, rateBps: 150, fx: 10, revShock: -15, opxShock: 13 },
      ];
      for (const sc of scenTemplates) {
        const effWacc = Math.max(4, spec.discountRate + sc.rateBps / 100);
        const shockedYears = yearsInput.map((y) => ({
          ...y,
          revenueIdr: roundIdr(y.revenueIdr * (1 + sc.revShock / 100)),
          opexIdr: roundIdr(y.opexIdr * (1 + sc.opxShock / 100)),
        }));
        const scApp = appraiseFullProject({
          initialInvestmentIdr: spec.capex,
          years: shockedYears,
          discountRatePct: effWacc,
          financeRatePct: 8.75 + sc.rateBps / 100,
          reinvestRatePct: 10.5,
          taxRatePct: 22,
          inflationRatePct: 2.8 + sc.cpi,
          cashflowBasis: 'NOMINAL',
          taxBasis: 'AFTER_TAX',
          leverageBasis: 'UNLEVERED',
          terminalValueIdr: spec.terminalVal,
        });
        const mc = runInvestmentMonteCarlo({
          initialInvestmentIdr: spec.capex,
          baseRevenuesIdr: yearsInput.map((y) => y.revenueIdr),
          baseOpexIdr: yearsInput.map((y) => y.opexIdr),
          baseDepIdr: yearsInput.map((y) => y.depreciationIdr),
          baseWaccPct: spec.discountRate,
          taxRatePct: 22,
          revenueShockPct: sc.revShock,
          opexShockPct: sc.opxShock,
          rateDeltaBps: sc.rateBps,
          iterations: 500,
          seed: 20261210 + sc.prob,
        });
        insScen.run(
          `ISCN-${spec.id}-${sc.type}`, spec.id, sc.type, sc.name, sc.prob,
          sc.gdp, sc.cpi, sc.rateBps, sc.fx, sc.revShock, sc.opxShock,
          effWacc, scApp.npvIdr, scApp.irrPct, scApp.paybackYears,
          mc.iterations, mc.p5NpvIdr, mc.p50NpvIdr, mc.p95NpvIdr, mc.negativeNpvProbPct,
          JSON.stringify(mc.histogram), now
        );
      }
    }

    // 9. Capital Budget & Initial Constrained Capital Allocation Optimization (Ceiling Rp 110 M)
    db.prepare(`
      INSERT OR IGNORE INTO capital_budgets (id, budget_code, entity_id, fiscal_year, total_ceiling_idr, committed_idr, target_hurdle_pi, notes)
      VALUES ('CBUD-2026', 'CAPBUD-GRP-2026', 'ENT-HOLD', 2026, 110000000000, 48000000000, 1.2, 'Pagu Modal Konsolidasi FY 2026 membatasi maksimum belanja investasi strategis pada Rp 110 Miliar.')
    `).run();

    const allocOut = optimizeCapitalAllocation({
      projects: candidatesForAlloc,
      capitalCeilingIdr: 110_000_000_000,
      objectiveMode: 'MAX_NPV_OPTIMIZATION',
    });
    db.prepare(`
      INSERT OR IGNORE INTO capital_allocations
      (id, allocation_code, entity_id, capital_ceiling_idr, objective_mode, selected_project_ids_json, rejected_project_ids_json, total_capex_allocated_idr, total_portfolio_npv_idr, weighted_pi, rationale_summary, comparison_json, created_by_role, created_at)
      VALUES (?, ?, 'ENT-HOLD', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CFO', ?)
    `).run(
      'CAL-2026-01',
      'ALLOC-2026-OPT',
      110_000_000_000,
      'MAX_NPV_OPTIMIZATION',
      JSON.stringify(allocOut.selectedProjects.map((p) => p.id)),
      JSON.stringify(allocOut.rejectedProjects.map((p) => p.id)),
      allocOut.totalCapexAllocatedIdr,
      allocOut.totalPortfolioNpvIdr,
      allocOut.weightedPi,
      allocOut.rationaleSummary,
      JSON.stringify(allocOut.strategyComparison),
      now
    );

    // 10. WACC Models (Group + Subsidiary CAPM & Build-Up)
    const waccGroup = calcWaccAndCostOfCapital({
      equityMethod: 'CAPM',
      cashflowBasis: 'NOMINAL',
      riskFreeRatePct: 6.85,
      equityRiskPremiumPct: 5.5,
      beta: 1.1,
      countryRiskPremiumPct: 1.5,
      pretaxCostOfDebtPct: 9.0,
      taxRatePct: 22,
      debtWeightPct: 40,
      inflationRatePct: 2.8,
    });
    const waccLog = calcWaccAndCostOfCapital({
      equityMethod: 'BUILD_UP',
      cashflowBasis: 'NOMINAL',
      riskFreeRatePct: 6.85,
      equityRiskPremiumPct: 5.5,
      beta: 1.05,
      countryRiskPremiumPct: 1.5,
      altEquityPremiumPct: 1.0,
      pretaxCostOfDebtPct: 9.25,
      taxRatePct: 22,
      debtWeightPct: 45,
      inflationRatePct: 2.8,
    });

    const insWacc = db.prepare(`
      INSERT OR IGNORE INTO wacc_models
      (id, model_code, entity_id, project_id, version_tag, equity_method, cashflow_basis, currency, risk_free_rate_pct, equity_risk_premium_pct, beta, country_risk_premium_pct, alt_equity_premium_pct, dividend_yield_pct, dividend_growth_pct, cost_of_equity_pct, pretax_cost_of_debt_pct, tax_rate_pct, aftertax_cost_of_debt_pct, debt_weight_pct, equity_weight_pct, wacc_pct, sensitivity_matrix_json, source_note, is_approved, created_by_role, created_at)
      VALUES (?, ?, ?, ?, 'v1.0', ?, 'NOMINAL', 'IDR', ?, ?, ?, ?, ?, 0, 0, ?, ?, 22, ?, ?, ?, ?, ?, ?, 1, 'CFO', ?)
    `);
    insWacc.run('WACC-GRP-01', 'WACC-HOLD-2026', 'ENT-HOLD', 'PRJ-CNC-AUTO', 'CAPM', 6.85, 5.5, 1.1, 1.5, 0, waccGroup.costOfEquityPct, 9.0, waccGroup.afterTaxCostOfDebtPct, 40, 60, waccGroup.waccPct, JSON.stringify(waccGroup.sensitivityMatrix), 'SBN 10Y (6.85%) + Damodaran Indonesia ERP/CRP + Treasury Debt Rate', now);
    insWacc.run('WACC-LOG-01', 'WACC-LOG-2026', 'ENT-LOG', 'PRJ-KSL-PORT', 'BUILD_UP', 6.85, 5.5, 1.05, 1.5, 1.0, waccLog.costOfEquityPct, 9.25, waccLog.afterTaxCostOfDebtPct, 45, 55, waccLog.waccPct, JSON.stringify(waccLog.sensitivityMatrix), 'CAPM + Regional Cold-Chain Execution Alpha 1.0%', now);

    // 11. Valuation Environment (DCF + EV-to-Equity Bridge + Comps + Precedents)
    const valOut = calcValuationAndEvBridge({
      annualFcfsIdr: [21_000_000_000, 24_200_000_000, 27_100_000_000, 29_800_000_000, 32_500_000_000],
      waccPct: waccGroup.waccPct,
      terminalGrowthPct: 3.5,
      totalDebtIdr: 58_000_000_000,
      cashAndEquivalentsIdr: 22_000_000_000,
      ebitdaIdr: 34_000_000_000,
      revenueIdr: 145_000_000_000,
      netIncomeIdr: 19_200_000_000,
      bookValueEquityIdr: 112_000_000_000,
    });
    const comps = [
      { peer: 'PT Industri Komponen Nusantara Tbk', country: 'IDN', evEbitda: 8.6, evRev: 1.85, pe: 13.4, pb: 1.9 },
      { peer: 'PT Logistik Maritim Sejahtera Tbk', country: 'IDN', evEbitda: 9.2, evRev: 2.1, pe: 14.8, pb: 2.1 },
      { peer: 'ASEAN Precision Industrial Peers (Median)', country: 'ASEAN', evEbitda: 9.8, evRev: 2.25, pe: 15.6, pb: 2.3 },
    ];
    const precedents = [
      { deal: 'Akuisisi Mayoritas Pabrik Valve Bekasi (2025)', evEbitda: 9.4, stakePct: 70, buyerType: 'Strategic Regional' },
      { deal: 'Transaksi Cold-Storage Jawa-Kalimantan (2026)', evEbitda: 10.1, stakePct: 51, buyerType: 'Infrastructure Fund' },
    ];
    db.prepare(`
      INSERT OR IGNORE INTO valuation_models
      (id, valuation_code, entity_id, project_id, target_name, currency, dcf_pv_fcf_idr, dcf_pv_terminal_idr, enterprise_value_idr, total_debt_idr, cash_and_equivalents_idr, net_debt_idr, equity_value_idr, wacc_pct, terminal_growth_pct, ev_ebitda_multiple, ev_revenue_multiple, pe_ratio, pb_ratio, comps_json, precedents_json, sensitivity_json, consistency_note, created_by_role, created_at)
      VALUES ('VAL-GRP-01', 'VAL-NSH-2026', 'ENT-HOLD', 'PRJ-CNC-AUTO', 'PT Nusantara Holding & Core Industrial Assets', 'IDR', ?, ?, ?, 58000000000, 22000000000, ?, ?, ?, 3.5, ?, ?, ?, ?, ?, ?, ?, ?, 'CFO', ?)
    `).run(
      valOut.dcfPvFcfIdr, valOut.dcfPvTerminalIdr, valOut.enterpriseValueIdr,
      valOut.netDebtIdr, valOut.equityValueIdr, waccGroup.waccPct,
      valOut.evEbitdaMultiple, valOut.evRevenueMultiple, valOut.peRatio, valOut.pbRatio,
      JSON.stringify(comps), JSON.stringify(precedents), JSON.stringify(valOut.sensitivityMatrix),
      valOut.consistencyNote, now
    );

    // 12. Investment Risks (11 categories represented with documented scoring)
    const insRisk = db.prepare(`
      INSERT OR IGNORE INTO investment_risks
      (id, risk_code, entity_id, project_id, risk_category, title, probability_pct, impact_score, likelihood_score, exposure_idr, inherent_risk_score, control_effectiveness_pct, residual_risk_score, scoring_methodology, mitigation_plan, stress_loss_idr, linked_enterprise_risk_id, owner_role, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
    `);
    const riskSeeds: Array<[string, string, string, string, string, string, number, number, number, number, number, string, number, string, string]> = [
      ['IRSK-01', 'IRSK-FX-01', 'ENT-MFG', 'PRJ-CNC-AUTO', 'CURRENCY', 'Depresiasi Kurs USD/IDR terhadap Belanja Mesin Impor CNC', 45, 4, 4, 22_000_000_000, 40, 'Forward FX hedging 60% kewajiban USD dan termin bertahap.', 3_300_000_000, 'Treasury Manager', 'MITIGATING'],
      ['IRSK-02', 'IRSK-INT-01', 'ENT-ENR', 'PRJ-ENR-SOLAR', 'INTEREST_RATE', 'Kenaikan Suku Bunga Mengambang Kredit Investasi (+150 bps)', 35, 4, 3, 25_600_000_000, 35, 'Konversi sebagian fasilitas ke fixed-rate 5 tahun.', 2_800_000_000, 'CFO', 'OPEN'],
      ['IRSK-03', 'IRSK-REG-01', 'ENT-ENR', 'PRJ-ENR-SOLAR', 'REGULATORY', 'Perubahan Regulasi Tarif Listrik Kawasan & TKDN', 30, 4, 3, 18_000_000_000, 45, 'Audit sertifikasi TKDN pra-pengadaan dan kontrak PPA bilateral.', 2_400_000_000, 'Risk Manager', 'MONITORED'],
      ['IRSK-04', 'IRSK-EXE-01', 'ENT-LOG', 'PRJ-KSL-PORT', 'EXECUTION', 'Keterlambatan Konstruksi Hub Cold-Chain Banjarbaru akibat Cuaca/Izin', 40, 3, 4, 14_000_000_000, 50, 'Penalti keterlambatan kontraktor EPC & milestone mingguan.', 1_950_000_000, 'COO', 'MITIGATING'],
      ['IRSK-05', 'IRSK-MKT-01', 'ENT-MFG', 'PRJ-CNC-AUTO', 'MARKET', 'Pelemahan Permintaan Ekspor Sektor Petrokimia & Migas', 25, 4, 2, 16_000_000_000, 40, 'Kontrak pasok jangka menengah dengan jaminan volume minimum.', 2_100_000_000, 'Chief Economist', 'MONITORED'],
      ['IRSK-06', 'IRSK-LIQ-01', 'ENT-HOLD', 'PRJ-ENR-SOLAR', 'LIQUIDITY', 'Tekanan Arus Kas Konstruksi Bersamaan pada Tahun Pertama', 30, 4, 3, 19_000_000_000, 55, 'Penahapan CAPEX (staged drawdown) dan fasilitas standby RCF.', 2_250_000_000, 'Treasury Manager', 'OPEN'],
      ['IRSK-07', 'IRSK-CNT-01', 'ENT-LOG', 'PRJ-KSL-PORT', 'COUNTERPARTY', 'Risiko Wanprestasi Kontraktor Pendingin & Armada', 20, 3, 2, 8_500_000_000, 60, 'Bank garansi pelaksanaan 10% dan pemisahan vendor.', 950_000_000, 'Procurement Manager', 'MONITORED'],
    ];
    for (const r of riskSeeds) {
      const scored = scoreInvestmentRisk({
        likelihoodScore: r[8],
        impactScore: r[7],
        probabilityPct: r[6],
        exposureIdr: r[9],
        controlEffectivenessPct: r[10],
      });
      insRisk.run(
        r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9],
        scored.inherentRiskScore, r[10], scored.residualRiskScore, scored.methodology,
        r[11], r[12], r[13], r[14], now
      );
    }

    // 13. Decision Memos (17-field governance + SoD + Board Presentations + Recommendations + Outcome Monitoring)
    const insMemo = db.prepare(`
      INSERT OR IGNORE INTO decision_memos
      (id, memo_code, entity_id, project_id, linked_decision_id, linked_workflow_id, decision_category, title, decision_owner, decision_context, problem_statement, strategic_objective, supporting_evidence_json, alternatives_json, financial_implications, economic_implications, risk_assessment, scenario_comparison, recommended_alternative, required_resources_idr, implementation_plan, approval_authority, approval_status, created_by_role, approved_by_role, approved_at, review_schedule, decision_history_json, version_no, created_at)
      VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insMemo.run(
      'MEMO-2026-01',
      'DM-INV-2026-001',
      'ENT-MFG',
      'PRJ-CNC-AUTO',
      'CAPITAL_ALLOCATION',
      'Persetujuan Investasi Ekspansi Lini Otomasi CNC & Valve Cikarang',
      'COO',
      'Permintaan sektor petrokimia tumbuh 8.4% sementara kapasitas lini CNC saat ini berada pada utilisasi 94% dengan downtime tinggi.',
      'Keterbatasan kapasitas manufaktur valve presisi menghambat pemenuhan pesanan bernilai tinggi dan mendorong lembur mahal.',
      'Menambah kapasitas otomasi presisi 45% dan mempertahankan posisi pemimpin biaya produksi.',
      JSON.stringify(['NPV Positif Rp 29+ M pada WACC 11.45%', 'PI > 1.5x dengan Payback < 2.8 tahun', 'Posisi teratas pada Knapsack Optimasi Modal Rp 110 M']),
      JSON.stringify([
        { option: 'Opsi A: Investasi penuh 6 unit CNC 5-Axis + SCADA', capexIdr: 48_000_000_000, pros: 'Skala ekonomi penuh & NPV tertinggi', cons: 'Eksposur impor kurs EUR/USD' },
        { option: 'Opsi B: Bertahap 3 unit dahulu', capexIdr: 26_000_000_000, pros: 'Risiko kas awal lebih rendah', cons: 'Kehilangan diskon volume vendor & NPV lebih rendah' },
        { option: 'Opsi C: Outsource ke subkontraktor', capexIdr: 0, pros: 'Tanpa belanja CAPEX', cons: 'Erosi margin 900 bps & risiko kualitas' },
      ]),
      'Memerlukan CAPEX Rp 48 Miliar (60% Ekuitas Internal, 40% Kredit Investasi 8.75%); kontribusi EBITDA tahunan rata-rata Rp 16 Miliar.',
      'Sensitif terhadap kurs USD/IDR (+5% menaikkan biaya mesin Rp 1.4 M) dan permintaan PDB industri.',
      'Risiko utama adalah kurs impor (IRSK-FX-01) yang dimitigasi melalui forward FX 60%.',
      'Tetap bernilai NPV positif bahkan di bawah skenario Pessimistic (-8% revenue, +75 bps suku bunga).',
      'Opsi A: Eksekusi penuh 6 unit CNC dengan hedging kurs 60% dan integrasi predictive maintenance.',
      48_000_000_000,
      'Q1 2027 Tender & Hedging -> Q2 Pengiriman Mesin -> Q3 Instalasi & Uji Produksi -> Q4 Operasi Penuh.',
      'CEO & CFO (Tier 2 > Rp 15 M)',
      'APPROVED',
      'COO',
      'CFO',
      now,
      'Review Kuartalan (T+90, T+180, T+365)',
      JSON.stringify([{ version: 1, action: 'APPROVED', actorRole: 'CFO', note: 'Disetujui dengan syarat hedging FX minimum 60%', timestamp: now }]),
      now
    );
    insMemo.run(
      'MEMO-2026-02',
      'DM-INV-2026-002',
      'ENT-LOG',
      'PRJ-KSL-PORT',
      'REGIONAL_EXPANSION',
      'Persetujuan Hub Logistik Cold-Chain Banjarbaru–Trisakti',
      'CHIEF_ECONOMIST',
      'PDRB Kalimantan Selatan tumbuh kuat dan koridor perdagangan Banjarbaru–Banjarmasin membutuhkan kapasitas rantai dingin modern.',
      'Keterbatasan kapasitas gudang berpendingin membatasi pangsa pasar logistik pangan & komoditas bernilai tinggi.',
      'Membangun hub distribusi terintegrasi 8.000 palet di Kota Banjarbaru yang masuk peringkat #1 Location Intelligence Kalsel.',
      JSON.stringify(['Peluang pertumbuhan PMDN Kalsel +15.6% YoY', 'NPV positif & PI kuat', 'Terpilih dalam portofolio Knapsack optimal pagu Rp 110 M']),
      JSON.stringify([
        { option: 'Opsi A: Bangun Hub Banjarbaru 8.000 Palet + 24 Truk', capexIdr: 36_000_000_000, pros: 'Menangkap pangsa pasar regional utama', cons: 'Risiko keterlambatan konstruksi EPC' },
        { option: 'Opsi B: Sewa gudang eksisting tanpa armada baru', capexIdr: 8_000_000_000, pros: 'Belanja modal minimal', cons: 'Biaya sewa jangka panjang lebih mahal' },
      ]),
      'Kebutuhan CAPEX Rp 36 Miliar berada dalam batas pagu optimal portofolio bersama proyek CNC.',
      'Didukung kenaikan konsumsi rumah tangga & arus perdagangan antarpulau Kalsel–Jawa.',
      'Risiko eksekusi EPC (IRSK-EXE-01) dan vendor pendingin (IRSK-CNT-01) dimitigasi dengan bank garansi.',
      'Skenario Base Case memberikan NPV solid; skenario Stress tetap mempertahankan Payback < 4.5 tahun.',
      'Opsi A: Pembangunan Hub Banjarbaru dengan kontrak EPC berbasis penalti SLA.',
      36_000_000_000,
      'Q1 2027 Izin Lahan OSS -> Q2 Konstruksi Sipil -> Q3 Instalasi Cold Room -> Q4 Komisioning.',
      'CEO & CFO',
      'SUBMITTED',
      'CHIEF_ECONOMIST',
      null,
      null,
      'Review Bulanan Komite Investasi',
      JSON.stringify([{ version: 1, action: 'SUBMITTED', actorRole: 'CHIEF_ECONOMIST', note: 'Menunggu persetujuan Direksi (SoD compliant)', timestamp: now }]),
      now
    );

    // 14. Board Presentation Deck (All 10 Mandated Slide Categories)
    const defaultSlides = [
      { category: 'Executive Summary', title: 'Ringkasan Eksekutif Portofolio Investasi FY 2026–2027', bullets: ['Total peluang terukur: 4 proyek strategis senilai Rp 164 Miliar di bawah pagu modal Rp 110 Miliar.', 'Optimasi 0/1 Knapsack merekomendasikan CNC Cikarang (Rp 48 M), Hub Kalsel (Rp 36 M), & AI Predictive Twin (Rp 16 M).'], kpiNote: 'Alokasi Optimal Rp 100 M / Pagu Rp 110 M' },
      { category: 'Economic Overview', title: 'Prospek Makroekonomi & Suku Bunga Indonesia', bullets: ['Pertumbuhan PDB solid 5.05–5.11%, Inflasi terkendali 2.82%, BI Rate 6.00%, SBN 10Y 6.85%.', 'Realisasi FDI & PMDN tumbuh selektif pada manufaktur hilir dan logistik regional Kalimantan Selatan.'], kpiNote: 'SBN 10Y 6.85% | USD/IDR 15.920' },
      { category: 'Financial Overview', title: 'Struktur Biaya Modal (WACC) & Valuasi Perusahaan', bullets: ['WACC Nominal Konsolidasi: 11.45% (CAPM Ke 14.40%, Kd pasca-pajak 7.02%, 40% Utang).', 'Enterprise Value DCF mendukung penciptaan nilai di atas kelipatan transaksi historis industri.'], kpiNote: 'WACC 11.45% | EV/EBITDA Terjaga' },
      { category: 'Industry Outlook', title: 'Prospek Sektor Manufaktur, Logistik & Energi', bullets: ['Manufaktur presisi dan rantai dingin Kalimantan Selatan menawarkan spread IRR tertinggi di atas WACC.', 'Sektor energi terbarukan memerlukan struktur pendanaan jangka panjang untuk menjaga DSCR.'], kpiNote: '3 Sektor Prioritas EIOS' },
      { category: 'Investment Opportunities', title: 'Perbandingan Kelayakan Proyek & Capital Rationing', bullets: ['Peringkat IRR murni dapat mendistorsi pilihan saat pagu modal terbatas Rp 110 M.', 'Optimasi NPV Knapsack + MCDA menyelaraskan skala NPV, PI, dan ketergantungan proyek digital.'], kpiNote: 'Knapsack vs IRR Benchmark' },
      { category: 'Business Impact', title: 'Dampak Terhadap P&L, Kas & Anggaran Entitas', bullets: ['Proyek terpilih mendongkrak kapasitas pendapatan manufaktur +45% dan menghemat biaya logistik.', 'Kebutuhan kas tahun pertama bertahap menjaga Current Ratio konsolidasi > 1.7x.'], kpiNote: 'Dampak Lintas Domain EIOS' },
      { category: 'Risk Assessment', title: 'Peta Risiko Investasi & Mitigasi', bullets: ['Eksposur kurs USD/IDR Rp 22 M dimitigasi dengan forward FX 60%.', 'Risiko suku bunga & keterlambatan EPC dimitigasi lewat fixed-rate debt & bank garansi 10%.'], kpiNote: '7 Risiko Aktif Terukur' },
      { category: 'Scenario Analysis', title: 'Simulasi Skenario & Monte Carlo (500 Iterasi)', bullets: ['Di bawah skenario Stress (+150 bps suku bunga, -15% pendapatan), proyek inti tetap bertahan.', 'Probabilitas NPV negatif dipantau ketat per proyek melalui simulasi probabilistik.'], kpiNote: 'P5 / P50 / P95 NPV Teruji' },
      { category: 'Strategic Recommendations', title: 'Rekomendasi Alokasi Modal & Tahapan Implementasi', bullets: ['Lanjutkan pencairan bertahap DM-INV-2026-001 (CNC Cikarang) dengan pengawasan hedge FX.', 'Setujui DM-INV-2026-002 (Hub Cold-Chain Banjarbaru) dengan klausul SLA EPC.'], kpiNote: 'Selaras Tata Kelola SoD' },
      { category: 'Decision Requests', title: 'Keputusan Direksi yang Diminta Hari Ini', bullets: ['Otorisasi pencairan CAPEX Hub Banjarbaru Rp 36 M (DM-INV-2026-002).', 'Penetapan batas pagu CAPEX Q1-Q4 2027 sebesar Rp 110 Miliar.'], kpiNote: 'Otoritas Manusia (CFO / CEO)' },
    ];
    db.prepare(`
      INSERT OR IGNORE INTO board_presentations (id, deck_code, entity_id, title, template_name, slides_json, source_dataset, model_version, owner_role, approval_status, created_at)
      VALUES ('DECK-2026-01', 'BRD-INV-2026-Q4', 'ENT-HOLD', 'Board Capital Allocation & Investment Review Q4 2026', 'Executive Board Standard (10 Slides)', ?, 'investment_appraisals + wacc_models + capital_allocations', 'EIOS-INV-V1.0', 'CFO', 'DRAFT', ?)
    `).run(JSON.stringify(defaultSlides), now);

    // 15. Recommendation Tracker & Outcome Monitoring
    const insRec = db.prepare(`
      INSERT OR IGNORE INTO recommendation_trackers
      (id, rec_code, memo_id, linked_decision_id, linked_action_id, entity_id, title, action_owner, implementation_plan, milestones_json, deadline, progress_pct, status, escalation_note, evidence_of_completion, updated_at)
      VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insRec.run(
      'REC-2026-01',
      'REC-CNC-HEDGE',
      'MEMO-2026-01',
      'ENT-MFG',
      'Eksekusi Kontrak Forward FX 60% & PO Mesin CNC 5-Axis',
      'Treasury Manager',
      'Mengunci kurs pembelian mesin impor EUR/USD dengan instrumen hedging berjangka dan merilis DP 20%.',
      JSON.stringify([
        { milestone: 'Konfirmasi kuota kredit investasi bank', done: true },
        { milestone: 'Eksekusi transaksi forward FX 60%', done: true },
        { milestone: 'Penerbitan PO mesin CNC & jadwal pengiriman', done: false },
      ]),
      '2027-02-15',
      65,
      'IN_PROGRESS',
      null,
      'Konfirmasi deal ticket FX #FX-2026-8812 tersimpan di Treasury.',
      now
    );
    insRec.run(
      'REC-2026-02',
      'REC-BJB-EPC',
      'MEMO-2026-02',
      'ENT-LOG',
      'Finalisasi Tender EPC Cold-Chain Banjarbaru & Bank Garansi 10%',
      'Procurement Manager',
      'Evaluasi 3 kontraktor EPC tersertifikasi dan pengikatan bank garansi pelaksanaan.',
      JSON.stringify([
        { milestone: 'RFP dokumen teknis selesai', done: true },
        { milestone: 'Klarifikasi penawaran & klausul penalti', done: false },
        { milestone: 'Penandatanganan kontrak pasca persetujuan CFO', done: false },
      ]),
      '2027-03-01',
      30,
      'OPEN',
      null,
      null,
      now
    );

    db.prepare(`
      INSERT OR IGNORE INTO outcome_monitoring
      (id, outcome_code, memo_id, project_id, entity_id, title, expected_outcome, actual_outcome, expected_financial_impact_idr, actual_financial_impact_idr, expected_timeline_days, actual_timeline_days, budget_idr, actual_spend_idr, forecast_variance_pct, risk_realization, strategic_target_pct, lessons_learned, assumption_review, review_date)
      VALUES (
        'OUT-2026-01', 'OUT-PRJ-2026-01', 'MEMO-2026-01', 'PRJ-CNC-AUTO', 'ENT-MFG',
        'Evaluasi Awal Tahap 1 Ekspansi Lini CNC Cikarang',
        'Pemasangan tahap persiapan & pengadaan komponen awal selesai dalam 90 hari dengan serapan anggaran Rp 12 M dan efisiensi awal Rp 2.4 M.',
        'Persiapan pondasi mesin & hedging FX selesai dalam 96 hari (+6 hari); biaya realisasi Rp 11.85 M dengan penghematan kurs Rp 2.65 M.',
        2400000000, 2650000000, 90, 96, 12000000000, 11850000000, 10.42,
        'Volatilitas kurs EUR/USD sempat naik +2.3%, namun berhasil dinetralkan oleh kontrak forward 60%.',
        92.0,
        'Penguncian kurs sebelum rilis PO terbukti melindungi anggaran CAPEX; izin kelistrikan pabrik perlu dimulai T-30 lebih awal.',
        'Asumsi WACC 11.45% tetap relevan; asumsi waktu izin teknis diperbarui +7 hari pada model proyek berikutnya.',
        '2026-12-08'
      )
    `).run();

    // 16. Automated Reporting Schedules
    const insSchedAuto = db.prepare(`
      INSERT OR IGNORE INTO automated_report_schedules
      (id, schedule_code, title, report_type, frequency, cron_or_rule, distribution_roles_json, auto_approve_allowed, last_run_at, next_run_at, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'ACTIVE')
    `);
    insSchedAuto.run('ASCH-01', 'SCH-DAILY-BRIEF', 'Daily Global & Domestic Economic Briefing', 'EXECUTIVE_BRIEFING', 'DAILY', '0 7 * * 1-5', '["CEO","CFO","CHIEF_ECONOMIST"]', now, '2026-12-11T07:00:00.000Z');
    insSchedAuto.run('ASCH-02', 'SCH-WEEKLY-IDN', 'Weekly Indonesia Macro & FX Update', 'ECONOMIC_OUTLOOK', 'WEEKLY', '0 8 * * 1', '["CEO","CFO","TREASURY_MANAGER"]', now, '2026-12-14T08:00:00.000Z');
    insSchedAuto.run('ASCH-03', 'SCH-MONTHLY-IND', 'Monthly Industry & Business Impact Review', 'BUSINESS_IMPACT', 'MONTHLY', '0 8 1 * *', '["CEO","CFO","COO","CONTROLLER"]', now, '2027-01-01T08:00:00.000Z');
    insSchedAuto.run('ASCH-04', 'SCH-QUARTER-INV', 'Quarterly Investment Portfolio & Outcome Review', 'INVESTMENT_ANALYSIS', 'QUARTERLY', '0 9 1 1,4,7,10 *', '["CEO","CFO","INTERNAL_AUDITOR"]', now, '2027-01-02T09:00:00.000Z');

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  // 17. Seed initial Executive Briefing & 6 Domain Reports outside transaction (each writes audit log)
  const brfCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM executive_briefings`).get() as { cnt: number }).cnt;
  if (brfCnt === 0) {
    generateExecutiveBriefing({ cadence: 'WEEKLY', entityId: 'ALL', actorRole: 'CHIEF_ECONOMIST' });
    generateExecutiveBriefing({ cadence: 'QUARTERLY', entityId: 'ALL', actorRole: 'CFO' });
  }
  const rptCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM intelligence_reports`).get() as { cnt: number }).cnt;
  if (rptCnt === 0) {
    generateTypedIntelligenceReport({ reportType: 'ECONOMIC_OUTLOOK', entityId: 'ALL', actorRole: 'CHIEF_ECONOMIST' });
    generateTypedIntelligenceReport({ reportType: 'INDUSTRY_OUTLOOK', entityId: 'ALL', actorRole: 'CHIEF_ECONOMIST' });
    generateTypedIntelligenceReport({ reportType: 'COUNTRY_RISK', entityId: 'IDN', actorRole: 'RISK_MANAGER' });
    generateTypedIntelligenceReport({ reportType: 'BUSINESS_IMPACT', entityId: 'ALL', actorRole: 'CFO' });
    generateTypedIntelligenceReport({ reportType: 'SCENARIO_REPORT', entityId: 'ALL', actorRole: 'CFO' });
  }
}
