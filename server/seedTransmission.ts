import { db } from './db.ts';

export function seedTransmissionMetadata() {
  const now = new Date().toISOString();

  // 1. Ensure all macro/monetary/currency/commodity/trade indicators exist in shared economic_indicators dictionary
  const insInd = db.prepare(`
    INSERT OR IGNORE INTO economic_indicators (code, name, domain, subdomain, unit, currency, frequency, methodology, formula_code, seasonal_adjusted, source_code, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const extraIndicators: Array<[string, string, string, string, string, string, string, string, string | null, number, string, string]> = [
    ['PPI_INFLATION_YOY', 'Producer Price Index / PPI (YoY)', 'Inflation', 'Producer Prices', '%', 'NONE', 'QUARTERLY', 'BPS Indeks Harga Produsen (IHP)', 'ECON-INF-004', 0, 'BPS_RI', 'Perubahan harga di tingkat produsen untuk sektor pertanian, pertambangan, dan manufaktur.'],
    ['M2_GROWTH_YOY', 'Pertumbuhan Uang Beredar Luas (M2 YoY)', 'Monetary', 'Money Supply', '%', 'NONE', 'MONTHLY', 'Bank Indonesia M2 Broad Money Supply YoY', 'ECON-MON-003', 0, 'BANK_INDONESIA', 'Laju ekspansi likuiditas uang beredar luas (M1 + uang kuasi).'],
    ['WAGE_GROWTH_YOY', 'Pertumbuhan Upah Nominal Industri (YoY)', 'Labor', 'Wages & Compensation', '%', 'NONE', 'YEARLY', 'Kemenaker / BPS UMP & Survei Upah', 'ECON-LAB-003', 0, 'BPS_RI', 'Rata-rata kenaikan upah minimum dan kompensasi tenaga kerja formal.'],
    ['PURCHASING_POWER_INDEX', 'Indeks Daya Beli & Keyakinan Konsumen (IKK)', 'Macroeconomic', 'Household Demand', 'Index (100=Neutral)', 'NONE', 'MONTHLY', 'Bank Indonesia Survei Konsumen', null, 0, 'BANK_INDONESIA', 'Mengukur optimisme konsumsi rumah tangga dan daya beli riil masyarakat.'],
    ['FED_FUNDS_RATE', 'Federal Funds Target Rate (Mid)', 'Monetary', 'Global Monetary Policy', '%', 'NONE', 'MONTHLY', 'FOMC Upper/Lower Target Midpoint', 'ECON-MON-004', 0, 'FRED_ST_LOUIS', 'Suku bunga acuan bank sentral AS yang memengaruhi arus modal dan USD global.'],
    ['DEPOSIT_RATE_1M', 'Suku Bunga Deposito Berjangka 1-3 Bulan', 'Monetary', 'Funding Cost', '%', 'NONE', 'MONTHLY', 'BI / OJK Statistik Perbankan Indonesia', 'ECON-MON-005', 0, 'BANK_INDONESIA', 'Biaya dana perbankan komersial dari simpanan pihak ketiga.'],
    ['LENDING_RATE_WC', 'Suku Bunga Kredit Modal Kerja (KMK)', 'Monetary', 'Corporate Borrowing Cost', '%', 'NONE', 'MONTHLY', 'BI / OJK Suku Bunga Dasar Kredit', 'ECON-MON-006', 0, 'BANK_INDONESIA', 'Rata-rata suku bunga pinjaman modal kerja perbankan kepada korporasi.'],
    ['CREDIT_GROWTH_YOY', 'Pertumbuhan Kredit Perbankan (YoY)', 'Monetary', 'Credit Liquidity', '%', 'NONE', 'MONTHLY', 'OJK / Bank Indonesia Credit Growth', 'ECON-MON-007', 0, 'BANK_INDONESIA', 'Ekspansi penyaluran kredit modal kerja, investasi, dan konsumsi perbankan.'],
    ['BANK_LIQUIDITY_LDR', 'Loan-to-Deposit Ratio (LDR) Perbankan', 'Monetary', 'Banking Liquidity', '%', 'NONE', 'MONTHLY', 'OJK Rasio Intermediasi Perbankan', 'ECON-MON-008', 0, 'BANK_INDONESIA', 'Indikator keketatan likuiditas sistem perbankan nasional.'],
    ['FX_VOLATILITY_30D', 'Volatilitas Nilai Tukar USD/IDR (Annualized 30D)', 'FX & External', 'FX Risk', '%', 'NONE', 'DAILY', 'EWMA / Annualized StdDev Log Return', 'ECON-FX-002', 0, 'FRANKFURTER_ECB', 'Mengukur intensitas fluktuasi harian nilai tukar terhadap Rupiah.'],
    ['NEER_INDEX', 'Nominal Effective Exchange Rate (NEER)', 'FX & External', 'Trade-Weighted FX', 'Index (2020=100)', 'NONE', 'MONTHLY', 'BIS Effective Exchange Rate Basket', 'ECON-FX-004', 0, 'IMF_DATA', 'Nilai tukar tertimbang perdagangan terhadap mitra dagang utama.'],
    ['COMM_NATURAL_GAS', 'Harga Gas Alam / LNG Benchmark', 'Commodities', 'Energy', 'USD/MMBtu', 'USD', 'MONTHLY', 'Henry Hub / JKM LNG Benchmark', null, 0, 'EIA_COMTRADE', 'Harga gas alam untuk pembangkit listrik, industri kimia, dan pupuk.'],
    ['COMM_COPPER', 'Harga Tembaga LME', 'Commodities', 'Industrial Metals', 'USD/MT', 'USD', 'MONTHLY', 'LME Copper Grade A Benchmark', null, 0, 'EIA_COMTRADE', 'Indikator utama siklus manufaktur, kabel listrik, konstruksi, dan teknologi.'],
    ['EXPORT_GROWTH_YOY', 'Pertumbuhan Nilai Ekspor Barang & Jasa (YoY)', 'Global Trade', 'External Demand', '%', 'NONE', 'MONTHLY', 'BPS Statistik Perdagangan Luar Negeri', 'ECON-TRD-002', 0, 'BPS_RI', 'Laju pertumbuhan nilai ekspor migas dan non-migas.'],
    ['IMPORT_GROWTH_YOY', 'Pertumbuhan Nilai Impor Bahan Baku & Modal (YoY)', 'Global Trade', 'Supply Dependency', '%', 'NONE', 'MONTHLY', 'BPS Statistik Impor Menurut Penggunaan', 'ECON-TRD-003', 0, 'BPS_RI', 'Laju pertumbuhan impor bahan baku penolong, barang modal, dan barang konsumsi.'],
    ['TRADE_BALANCE_USD_BN', 'Neraca Perdagangan Barang (USD Miliar)', 'Global Trade', 'External Balance', 'USD Bn', 'USD', 'MONTHLY', 'Ekspor FOB - Impor CIF', 'ECON-TRD-004', 0, 'BPS_RI', 'Surplus atau defisit neraca perdagangan yang menopang stabilitas kurs.'],
    ['FREIGHT_RATE_INDEX', 'Indeks Tarif Angkutan Kontainer & Maritim Global', 'Global Trade', 'Logistics Cost', 'Index / USD FEU', 'USD', 'MONTHLY', 'Baltic Dry / WCI Freight Proxy', 'ECON-TRD-005', 0, 'EIA_COMTRADE', 'Biaya pengapalan maritim global yang memengaruhi landed cost logistik.'],
    ['IMPORT_DEPENDENCY_RATIO', 'Rasio Ketergantungan Impor Bahan Baku Industri', 'Global Trade', 'Supply Chain Vulnerability', '%', 'NONE', 'QUARTERLY', 'Impor Bahan Baku / Total Input Industri', 'ECON-TRD-006', 0, 'BPS_RI', 'Mengukur kerentanan struktur biaya industri terhadap disrupsi impor dan kurs.'],
  ];
  extraIndicators.forEach((row) => insInd.run(...row));

  // 2. Seed Transmission Variables Registry (5 groups, synced dynamically against shared economic_observations at read time)
  const insVar = db.prepare(`
    INSERT OR IGNORE INTO transmission_variables
    (id, variable_code, indicator_code, name, variable_group, unit, frequency, source, country, baseline_value, latest_value, baseline_period, publication_date, data_quality_status, historical_series_json, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const vars: Array<[string, string, string, string, string, string, string, string, string, number, number, string, string, string, string, string]> = [
    // Group 1: Macroeconomic Variables
    ['TVAR-GDP', 'VAR_GDP_GROWTH', 'GDP_GROWTH_YOY', 'Pertumbuhan PDB Riil (GDP Growth)', 'Macroeconomic', '%', 'QUARTERLY', 'World Bank / BPS', 'IDN', 5.05, 5.11, '2025-Q4', '2026-11-05', 'VERIFIED_LIVE', JSON.stringify([{ period: '2023', value: 5.05 }, { period: '2024', value: 5.03 }, { period: '2025', value: 5.08 }, { period: '2026-Q3', value: 5.11 }]), 'Indikator ekspansi permintaan agregat domestik.'],
    ['TVAR-INF', 'VAR_INFLATION', 'CPI_INFLATION_YOY', 'Inflasi Tahunan (Headline Inflation)', 'Macroeconomic', '%', 'MONTHLY', 'World Bank / BPS', 'IDN', 2.65, 2.82, '2026-10', '2026-11-01', 'VERIFIED_LIVE', JSON.stringify([{ period: '2023', value: 3.67 }, { period: '2024', value: 2.30 }, { period: '2025', value: 2.65 }, { period: '2026-10', value: 2.82 }]), 'Tekanan harga konsumen umum yang diteruskan ke upah dan kontrak jasa.'],
    ['TVAR-CPI', 'VAR_CPI_INDEX', 'CPI_INFLATION_MONTHLY', 'Indeks Harga Konsumen (CPI)', 'Macroeconomic', '% MoM/YoY', 'MONTHLY', 'BPS RI', 'IDN', 2.40, 2.58, '2026-10', '2026-11-01', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-07', value: 2.13 }, { period: '2026-08', value: 2.28 }, { period: '2026-09', value: 2.45 }, { period: '2026-10', value: 2.58 }]), 'Inflasi IHK bulanan nasional & regional.'],
    ['TVAR-PPI', 'VAR_PPI', 'PPI_INFLATION_YOY', 'Indeks Harga Produsen (PPI)', 'Macroeconomic', '% YoY', 'QUARTERLY', 'BPS IHP', 'IDN', 3.10, 3.45, '2026-Q3', '2026-10-15', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2025-Q4', value: 2.85 }, { period: '2026-Q1', value: 3.05 }, { period: '2026-Q2', value: 3.22 }, { period: '2026-Q3', value: 3.45 }]), 'Indikator dini tekanan biaya input pabrik sebelum diteruskan ke ritel.'],
    ['TVAR-RATE', 'VAR_INTEREST_RATE', 'REAL_INTEREST_RATE', 'Suku Bunga Riil (Fisher Real Rate)', 'Macroeconomic', '%', 'YEARLY', 'World Bank / BI', 'IDN', 3.50, 3.40, '2025', '2026-06-30', 'VERIFIED_LIVE', JSON.stringify([{ period: '2023', value: 3.12 }, { period: '2024', value: 3.65 }, { period: '2025', value: 3.40 }]), 'Suku bunga nominal dikurangi ekspektasi inflasi.'],
    ['TVAR-M2', 'VAR_MONEY_SUPPLY', 'M2_GROWTH_YOY', 'Uang Beredar Luas (M2 Growth)', 'Macroeconomic', '% YoY', 'MONTHLY', 'Bank Indonesia', 'IDN', 7.10, 7.45, '2026-10', '2026-11-22', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-07', value: 6.9 }, { period: '2026-08', value: 7.1 }, { period: '2026-09', value: 7.3 }, { period: '2026-10', value: 7.45 }]), 'Ketersediaan uang beredar dalam ekonomi riil.'],
    ['TVAR-UNEMP', 'VAR_UNEMPLOYMENT', 'UNEMPLOYMENT_RATE', 'Tingkat Pengangguran Terbuka (TPT)', 'Macroeconomic', '%', 'YEARLY', 'World Bank / BPS Sakernas', 'IDN', 4.91, 4.82, '2025', '2026-11-05', 'VERIFIED_LIVE', JSON.stringify([{ period: '2023', value: 5.32 }, { period: '2024', value: 4.91 }, { period: '2025', value: 4.82 }]), 'Kekuatan penyerapan tenaga kerja & ketatnya pasar buruh.'],
    ['TVAR-WAGE', 'VAR_WAGE_GROWTH', 'WAGE_GROWTH_YOY', 'Pertumbuhan Upah (Wage Growth)', 'Macroeconomic', '% YoY', 'YEARLY', 'Kemenaker / BPS', 'IDN', 5.20, 5.80, '2026', '2026-11-20', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2024', value: 4.8 }, { period: '2025', value: 5.2 }, { period: '2026', value: 5.8 }]), 'Penyesuaian UMP/UMK dan kompensasi tenaga kerja tahunan.'],
    ['TVAR-PPWR', 'VAR_PURCHASING_POWER', 'PURCHASING_POWER_INDEX', 'Daya Beli & Keyakinan Konsumen (IKK)', 'Macroeconomic', 'Index', 'MONTHLY', 'Bank Indonesia', 'IDN', 121.5, 119.8, '2026-10', '2026-11-10', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-07', value: 123.1 }, { period: '2026-08', value: 122.4 }, { period: '2026-09', value: 121.5 }, { period: '2026-10', value: 119.8 }]), 'Kesehatan daya beli rumah tangga terhadap produk ritel & jasa.'],

    // Group 2: Monetary Variables
    ['TVAR-BI', 'VAR_BI_RATE', 'POLICY_RATE', 'BI Rate (Suku Bunga Kebijakan)', 'Monetary', '%', 'MONTHLY', 'Bank Indonesia', 'IDN', 6.00, 6.00, '2026-11', '2026-11-20', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-07', value: 6.25 }, { period: '2026-08', value: 6.25 }, { period: '2026-09', value: 6.00 }, { period: '2026-11', value: 6.00 }]), 'Suku bunga acuan Bank Indonesia yang menggerakkan biaya bunga floating & IBR.'],
    ['TVAR-FED', 'VAR_FED_RATE', 'FED_FUNDS_RATE', 'Fed Funds Rate (US Policy Rate)', 'Monetary', '%', 'MONTHLY', 'Federal Reserve (FRED)', 'USA', 4.75, 4.50, '2026-11', '2026-11-08', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-07', value: 5.25 }, { period: '2026-09', value: 4.75 }, { period: '2026-11', value: 4.50 }]), 'Anchor biaya dolar global & arah capital flow ke pasar berkembang.'],
    ['TVAR-DEP', 'VAR_DEPOSIT_RATE', 'DEPOSIT_RATE_1M', 'Suku Bunga Deposito (Deposit Rate)', 'Monetary', '%', 'MONTHLY', 'OJK / BI', 'IDN', 4.45, 4.40, '2026-10', '2026-11-18', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 4.55 }, { period: '2026-09', value: 4.45 }, { period: '2026-10', value: 4.40 }]), 'Cost of Funds (CoF) perbankan atas dana pihak ketiga.'],
    ['TVAR-LEND', 'VAR_LENDING_RATE', 'LENDING_RATE_WC', 'Suku Bunga Kredit (Lending Rate KMK)', 'Monetary', '%', 'MONTHLY', 'OJK / BI', 'IDN', 8.85, 8.75, '2026-10', '2026-11-18', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 8.95 }, { period: '2026-09', value: 8.85 }, { period: '2026-10', value: 8.75 }]), 'Biaya bunga kredit modal kerja & investasi perusahaan.'],
    ['TVAR-SBN10Y', 'VAR_BOND_YIELD', 'GOVT_BOND_10Y', 'Government Bond Yield 10Y (SBN 10Y)', 'Monetary', '%', 'MONTHLY', 'Kemenkeu DJPPR / PHEI', 'IDN', 6.82, 6.88, '2026-11', '2026-11-25', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 6.72 }, { period: '2026-09', value: 6.78 }, { period: '2026-11', value: 6.88 }]), 'Imbal hasil obligasi pemerintah acuan biaya modal & WACC jangka panjang.'],
    ['TVAR-CRED', 'VAR_CREDIT_GROWTH', 'CREDIT_GROWTH_YOY', 'Pertumbuhan Kredit (Credit Growth)', 'Monetary', '% YoY', 'MONTHLY', 'OJK / BI', 'IDN', 10.8, 10.4, '2026-10', '2026-11-20', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 11.4 }, { period: '2026-09', value: 10.8 }, { period: '2026-10', value: 10.4 }]), 'Laju ekspansi kredit korporasi, KPR, dan pembiayaan konsumen.'],
    ['TVAR-LIQ', 'VAR_LIQUIDITY_LDR', 'BANK_LIQUIDITY_LDR', 'Likuiditas Perbankan (LDR)', 'Monetary', '%', 'MONTHLY', 'OJK Statistik Perbankan', 'IDN', 86.2, 87.1, '2026-10', '2026-11-18', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 85.4 }, { period: '2026-09', value: 86.2 }, { period: '2026-10', value: 87.1 }]), 'Rasio likuiditas intermediasi; kenaikan LDR memicu persaingan dana mahal.'],

    // Group 3: Currency Variables
    ['TVAR-USDIDR', 'VAR_USD_IDR', 'FX_USD_IDR', 'Kurs Spot USD/IDR', 'Currency', 'IDR/USD', 'DAILY', 'ECB / Frankfurter', 'IDN', 15850, 15920, '2026-11', '2026-12-01', 'VERIFIED_LIVE', JSON.stringify([{ period: '2026-08', value: 15620 }, { period: '2026-09', value: 15710 }, { period: '2026-10', value: 15850 }, { period: '2026-11', value: 15920 }]), 'Penggerak utama biaya impor bahan baku, pendapatan ekspor USD, dan utang valas.'],
    ['TVAR-EURUSD', 'VAR_EUR_IDR', 'FX_EUR_IDR', 'Kurs Spot EUR/IDR (dan Cross EUR/USD)', 'Currency', 'IDR/EUR', 'DAILY', 'ECB / Frankfurter', 'DEU', 16920, 16890, '2026-11', '2026-12-01', 'VERIFIED_LIVE', JSON.stringify([{ period: '2026-09', value: 17120 }, { period: '2026-10', value: 16920 }, { period: '2026-11', value: 16890 }]), 'Eksposur impor mesin Eropa & pembayaran pemasok zona Euro.'],
    ['TVAR-USDJPY', 'VAR_JPY_IDR', 'FX_JPY_IDR', 'Kurs Spot JPY/IDR (Proxy USD/JPY)', 'Currency', 'IDR/JPY', 'DAILY', 'ECB / Frankfurter', 'JPN', 103.5, 104.2, '2026-11', '2026-12-01', 'VERIFIED_LIVE', JSON.stringify([{ period: '2026-09', value: 107.1 }, { period: '2026-10', value: 103.5 }, { period: '2026-11', value: 104.2 }]), 'Penggerak biaya komponen CKD otomotif, mesin industri, dan pinjaman Yen.'],
    ['TVAR-FXVOL', 'VAR_FX_VOLATILITY', 'FX_VOLATILITY_30D', 'Volatilitas Kurs (Exchange Rate Volatility)', 'Currency', '% ann.', 'DAILY', 'EIOS EWMA Analytics', 'IDN', 6.8, 7.9, '2026-11', '2026-12-01', 'ESTIMATED', JSON.stringify([{ period: '2026-09', value: 6.2 }, { period: '2026-10', value: 6.8 }, { period: '2026-11', value: 7.9 }]), 'Mengukur premi lindung nilai (hedging) dan risiko translation neraca.'],
    ['TVAR-NEER', 'VAR_EFFECTIVE_FX', 'NEER_INDEX', 'Effective Exchange Rate (NEER)', 'Currency', 'Index', 'MONTHLY', 'BIS / IMF', 'IDN', 97.4, 96.8, '2026-10', '2026-11-15', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 98.1 }, { period: '2026-09', value: 97.4 }, { period: '2026-10', value: 96.8 }]), 'Daya saing nilai tukar riil tertimbang mitra dagang utama.'],

    // Group 4: Commodity Variables
    ['TVAR-OIL', 'VAR_CRUDE_OIL', 'COMM_BRENT_OIL', 'Minyak Mentah Brent (Crude Oil)', 'Commodity', 'USD/bbl', 'MONTHLY', 'ICE / EIA', 'USA', 74.5, 76.8, '2026-11', '2026-11-28', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 78.2 }, { period: '2026-09', value: 73.9 }, { period: '2026-10', value: 74.5 }, { period: '2026-11', value: 76.8 }]), 'Penggerak biaya BBM industri, transportasi, petrokimia, dan subsidi energi.'],
    ['TVAR-COAL', 'VAR_COAL', 'COMM_COAL', 'Batu Bara Termal (Newcastle / HBA)', 'Commodity', 'USD/MT', 'MONTHLY', 'ESDM / Newcastle Proxy', 'IDN', 132.0, 128.5, '2026-11', '2026-11-25', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 138.0 }, { period: '2026-09', value: 134.5 }, { period: '2026-10', value: 132.0 }, { period: '2026-11', value: 128.5 }]), 'Komoditas utama pendapatan sektor tambang & biaya energi pembangkit/smelter.'],
    ['TVAR-CPO', 'VAR_CPO', 'COMM_CPO', 'Minyak Sawit Mentah (CPO)', 'Commodity', 'USD/MT', 'MONTHLY', 'KPBN / Bursa Malaysia', 'IDN', 945.0, 982.0, '2026-11', '2026-11-25', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 890.0 }, { period: '2026-09', value: 915.0 }, { period: '2026-10', value: 945.0 }, { period: '2026-11', value: 982.0 }]), 'Penggerak pendapatan perkebunan sawit & biaya bahan baku FMCG minyak goreng.'],
    ['TVAR-GAS', 'VAR_NATURAL_GAS', 'COMM_NATURAL_GAS', 'Gas Alam & LNG Industri', 'Commodity', 'USD/MMBtu', 'MONTHLY', 'EIA / JKM', 'IDN', 11.4, 12.1, '2026-11', '2026-11-25', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-09', value: 10.9 }, { period: '2026-10', value: 11.4 }, { period: '2026-11', value: 12.1 }]), 'Input energi pembangkit listrik, keramik, kaca, petrokimia, dan pupuk.'],
    ['TVAR-NICKEL', 'VAR_NICKEL', 'COMM_NICKEL', 'Nikel LME (Nickel)', 'Commodity', 'USD/MT', 'MONTHLY', 'LME Benchmark', 'IDN', 16200, 15850, '2026-11', '2026-11-25', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-09', value: 16450 }, { period: '2026-10', value: 16200 }, { period: '2026-11', value: 15850 }]), 'Harga referensi bijih nikel, ferronickel, dan rantai pasok baterai EV.'],
    ['TVAR-COPPER', 'VAR_COPPER', 'COMM_COPPER', 'Tembaga LME (Copper)', 'Commodity', 'USD/MT', 'MONTHLY', 'LME Benchmark', 'USA', 9350, 9180, '2026-11', '2026-11-25', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-09', value: 9410 }, { period: '2026-10', value: 9350 }, { period: '2026-11', value: 9180 }]), 'Input utama kabel, konstruksi, pembangkitan, dan manufaktur elektronika.'],
    ['TVAR-GOLD', 'VAR_GOLD', 'COMM_GOLD', 'Emas Dunia (Gold Spot)', 'Commodity', 'USD/oz', 'MONTHLY', 'LBMA', 'USA', 2640, 2685, '2026-11', '2026-11-25', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-09', value: 2590 }, { period: '2026-10', value: 2640 }, { period: '2026-11', value: 2685 }]), 'Aset lindung nilai inflasi dan komoditas tambang emas.'],
    ['TVAR-AGRI', 'VAR_AGRI_RICE', 'COMM_RICE', 'Komoditas Pangan & Agrikultur (Beras/Pangan)', 'Commodity', 'IDR/kg', 'MONTHLY', 'BPS Panel Pangan', 'IDN', 13800, 14050, '2026-11', '2026-11-20', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-09', value: 13650 }, { period: '2026-10', value: 13800 }, { period: '2026-11', value: 14050 }]), 'Penggerak inflasi pangan bergejolak & biaya sektor pertanian/FMCG.'],

    // Group 5: Trade Variables
    ['TVAR-EXP', 'VAR_EXPORT_GROWTH', 'EXPORT_GROWTH_YOY', 'Pertumbuhan Ekspor (Export Growth)', 'Trade', '% YoY', 'MONTHLY', 'BPS Ekspor Impor', 'IDN', 7.4, 8.1, '2026-10', '2026-11-15', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 6.8 }, { period: '2026-09', value: 7.4 }, { period: '2026-10', value: 8.1 }]), 'Daya serap permintaan luar negeri untuk komoditas & manufaktur ekspor.'],
    ['TVAR-IMP', 'VAR_IMPORT_GROWTH', 'IMPORT_GROWTH_YOY', 'Pertumbuhan Impor (Import Growth)', 'Trade', '% YoY', 'MONTHLY', 'BPS Ekspor Impor', 'IDN', 6.2, 6.9, '2026-10', '2026-11-15', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 5.9 }, { period: '2026-09', value: 6.2 }, { period: '2026-10', value: 6.9 }]), 'Ekspansi impor bahan baku/penolong industri & barang modal CAPEX.'],
    ['TVAR-TBAL', 'VAR_TRADE_BALANCE', 'TRADE_BALANCE_USD_BN', 'Neraca Perdagangan (Trade Balance)', 'Trade', 'USD Bn', 'MONTHLY', 'BPS', 'IDN', 2.95, 2.48, '2026-10', '2026-11-15', 'VERIFIED_OFFICIAL', JSON.stringify([{ period: '2026-08', value: 3.12 }, { period: '2026-09', value: 2.95 }, { period: '2026-10', value: 2.48 }]), 'Surplus devisa perdagangan yang menyangga likuiditas USD domestik.'],
    ['TVAR-FRT', 'VAR_FREIGHT_RATES', 'FREIGHT_RATE_INDEX', 'Tarif Angkutan Laut & Kontainer (Freight Rates)', 'Trade', 'Index', 'MONTHLY', 'WCI / Baltic Proxy', 'USA', 2480, 2690, '2026-11', '2026-11-22', 'ESTIMATED', JSON.stringify([{ period: '2026-08', value: 2350 }, { period: '2026-09', value: 2420 }, { period: '2026-10', value: 2480 }, { period: '2026-11', value: 2690 }]), 'Biaya pengangkutan laut kontainer & curah antarwilayah/internasional.'],
    ['TVAR-IMPDEP', 'VAR_IMPORT_DEPENDENCY', 'IMPORT_DEPENDENCY_RATIO', 'Ketergantungan Impor Industri (Import Dependency)', 'Trade', '%', 'QUARTERLY', 'BPS Input-Output', 'IDN', 32.5, 33.1, '2026-Q3', '2026-10-30', 'ESTIMATED', JSON.stringify([{ period: '2026-Q1', value: 31.8 }, { period: '2026-Q2', value: 32.5 }, { period: '2026-Q3', value: 33.1 }]), 'Proporsi bahan baku impor dalam rantai pasok produksi.'],
  ];
  vars.forEach((v) => insVar.run(...v));

  // 3. Seed 7 Transmission Channels (+ secondary pathways)
  const insChan = db.prepare(`
    INSERT OR IGNORE INTO transmission_channels
    (id, code, name, channel_group, pathway_label, primary_or_secondary, steps_json, mechanism_summary, default_lag_months, epistemic_classification)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const channels: Array<[string, string, string, string, string, string, string, string, number, string]> = [
    ['CHN-INF-MAT', 'CH_INFLATION_INPUT', 'Inflation -> Input Price -> COGS -> EBITDA & Cash Flow', 'INFLATION', 'Inflation -> Input Price -> Material Cost -> COGS -> Gross Profit -> EBITDA -> Cash Flow', 'PRIMARY', JSON.stringify(['Inflation', 'Input Price', 'Material Cost', 'COGS', 'Gross Profit', 'EBITDA', 'Cash Flow']), 'Kenaikan inflasi produsen dan konsumen mendorong eskalasi harga bahan baku pemasok sehingga menekan margin kotor dan arus kas operasi.', 1, 'TRANSMISSION_PASS_THROUGH'],
    ['CHN-INF-WAGE', 'CH_INFLATION_WAGE', 'Inflation -> Wage Growth -> Labor Cost -> OPEX', 'INFLATION', 'Inflation -> Wage Growth -> Labor Cost -> OPEX -> EBITDA', 'SECONDARY', JSON.stringify(['Inflation', 'Wage Growth', 'Labor Cost', 'OPEX', 'EBITDA']), 'Inflasi IHK mendorong penyesuaian upah minimum (UMP) dan tunjangan karyawan, menaikkan beban operasional tetap dengan jeda waktu 3-6 bulan.', 3, 'TRANSMISSION_PASS_THROUGH'],
    ['CHN-RATE-DEBT', 'CH_RATE_DEBT', 'Interest Rate -> Borrowing Cost -> Interest Expense -> Net Profit', 'INTEREST_RATE', 'Interest Rate -> Borrowing Cost -> Debt Service -> Interest Expense -> Net Profit -> Cash Flow', 'PRIMARY', JSON.stringify(['Interest Rate', 'Borrowing Cost', 'Debt Service', 'Interest Expense', 'Net Profit', 'Cash Flow']), 'Kenaikan BI Rate dan suku bunga kredit meningkatkan beban bunga fasilitas utang floating serta diskonto IBR sewa baru (PSAK 116).', 2, 'TRANSMISSION_PASS_THROUGH'],
    ['CHN-RATE-DEMAND', 'CH_RATE_DEMAND', 'Interest Rate -> Consumer Credit -> Demand -> Revenue', 'INTEREST_RATE', 'Interest Rate -> Consumer Credit -> Demand -> Sales Volume -> Revenue', 'SECONDARY', JSON.stringify(['Interest Rate', 'Consumer Credit', 'Demand', 'Sales Volume', 'Revenue']), 'Pengetatan moneter memperlambat penyaluran kredit konsumsi, KPR, dan kredit investasi sehingga menekan pertumbuhan pendapatan sektor siklikal.', 4, 'MODEL_ESTIMATE'],
    ['CHN-FX-COST', 'CH_FX_IMPORT_COST', 'USD/IDR -> Import Cost -> Material Cost -> COGS -> Margin', 'EXCHANGE_RATE', 'USD/IDR -> Import Cost -> Material Cost -> COGS -> Profit Margin', 'PRIMARY', JSON.stringify(['USD/IDR', 'Import Cost', 'Material Cost', 'COGS', 'Profit Margin']), 'Depresiasi Rupiah langsung meningkatkan landed cost pembelian bahan baku, komponen CKD, dan lisensi perangkat lunak berbasis USD.', 0, 'TRANSMISSION_PASS_THROUGH'],
    ['CHN-FX-DEBT', 'CH_FX_BALANCE_SHEET', 'USD/IDR -> Foreign Debt -> FX Gain/Loss -> Cash Flow', 'EXCHANGE_RATE', 'USD/IDR -> Foreign Currency Debt -> FX Gain/Loss -> Cash Flow & Leverage', 'SECONDARY', JSON.stringify(['USD/IDR', 'Foreign Currency Debt', 'FX Gain/Loss', 'Cash Flow']), 'Selisih kurs translasi dan transaksi atas pinjaman valas memperbesar kewajiban pelunasan dalam ekuivalen Rupiah jika tidak di-hedging.', 0, 'CAUSAL'],
    ['CHN-COMM-COST', 'CH_COMMODITY_COST', 'Commodity Price -> Fuel/Logistics/Raw Material -> COGS & OPEX', 'COMMODITY', 'Commodity Price -> Fuel/Energy Cost -> Logistics Cost -> COGS & OPEX -> EBITDA', 'PRIMARY', JSON.stringify(['Commodity Price', 'Fuel & Energy Cost', 'Logistics Cost', 'COGS & OPEX', 'EBITDA']), 'Fluktuasi minyak mentah, gas, dan logam menaikkan surcharge energi serta ongkos distribusi armada darat dan maritim.', 1, 'TRANSMISSION_PASS_THROUGH'],
    ['CHN-COMM-REV', 'CH_COMMODITY_REVENUE', 'Commodity Price -> Realized Selling Price -> Revenue (Producers)', 'COMMODITY', 'Commodity Price -> Export Benchmark Price -> Revenue & Royalty -> EBITDA', 'SECONDARY', JSON.stringify(['Commodity Price', 'Realized Selling Price', 'Revenue', 'EBITDA']), 'Bagi produsen pertambangan dan perkebunan, kenaikan harga batu bara, CPO, atau nikel memperbesar pendapatan ekspor bersih setelah royalti.', 0, 'TRANSMISSION_PASS_THROUGH'],
    ['CHN-DEMAND-REV', 'CH_DEMAND_REVENUE', 'GDP & Purchasing Power -> Customer Demand -> Sales Volume -> Revenue', 'DEMAND', 'GDP Growth & Purchasing Power -> Customer Demand -> Sales Volume -> Revenue -> Working Capital', 'PRIMARY', JSON.stringify(['GDP & Purchasing Power', 'Customer Demand', 'Sales Volume', 'Revenue', 'Working Capital']), 'Perubahan pertumbuhan PDB dan daya beli masyarakat menentukan volume penjualan ritel, perputaran piutang, serta kebutuhan modal kerja.', 2, 'STATISTICAL_CORRELATION'],
    ['CHN-CRED-LIQ', 'CH_CREDIT_LIQUIDITY', 'Credit Growth & Liquidity -> Financing Access -> Working Capital & CAPEX', 'CREDIT_LIQUIDITY', 'Credit Growth -> Working Capital Financing -> Liquidity -> CAPEX & Expansion', 'PRIMARY', JSON.stringify(['Credit Growth', 'Financing Access', 'Working Capital', 'Liquidity', 'CAPEX']), 'Keketatan likuiditas perbankan (LDR tinggi) membatasi plafon kredit modal kerja dan menunda ekspansi belanja modal perusahaan.', 2, 'MODEL_ESTIMATE'],
    ['CHN-TRADE-SC', 'CH_TRADE_SUPPLY_CHAIN', 'Export/Import & Freight -> Supply Chain -> Inventory & Lead Time', 'TRADE_SUPPLY_CHAIN', 'Freight Rates & Import Dependency -> Supply Chain Lead Time -> Inventory Buffer -> Working Capital', 'PRIMARY', JSON.stringify(['Freight Rates', 'Import Dependency', 'Supply Chain Lead Time', 'Inventory Buffer', 'Working Capital']), 'Kenaikan tarif kontainer dan gangguan impor memperpanjang lead time pengiriman, memaksa perusahaan menahan persediaan lebih besar (DIO naik).', 1, 'TRANSMISSION_PASS_THROUGH'],
  ];
  channels.forEach((c) => insChan.run(...c));

  // 4. Seed ALL 14 Required Industry Exposures & Distinct Coefficients (Never one universal coefficient)
  const insIndExp = db.prepare(`
    INSERT OR IGNORE INTO industry_exposures
    (id, industry_code, industry_name, sector_category, revenue_exposure_score, input_cost_exposure_score, labor_cost_exposure_score, fx_exposure_score, interest_rate_exposure_score, commodity_exposure_score, demand_exposure_score, regulatory_exposure_score, overall_vulnerability_score, primary_transmission_channel, key_drivers_json, risks_json, opportunities_json, mitigation_options_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insCoeff = db.prepare(`
    INSERT OR IGNORE INTO transmission_coefficients
    (id, industry_code, entity_id, fx_import_share, fx_pass_through, inflation_cost_pass_through, wage_pass_through, wage_share_of_opex, material_share_of_cogs, energy_share_of_cogs, logistics_share_of_cogs, commodity_pass_through, rate_debt_pass_through, floating_debt_share, demand_elasticity, price_elasticity, credit_demand_sensitivity, freight_pass_through, lag_t0_weight, lag_t1_weight, lag_t3_weight, lag_t6_weight, lag_t12_weight, model_version, effective_period, calibration_note)
    VALUES (?, ?, 'ALL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TMAP-V1.0', '2026-Q4', ?)
  `);

  const industryCatalog: Array<{
    id: string; code: string; name: string; cat: string;
    scores: [number, number, number, number, number, number, number, number, number];
    primaryCh: string; drivers: string[]; risks: string[]; opps: string[]; mitigs: string[];
    coeff: [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, string];
  }> = [
    {
      id: 'INDEXP-MFG', code: 'MANUFACTURING', name: 'Manufacturing', cat: 'Industrial & Processing',
      scores: [74, 88, 66, 84, 72, 76, 70, 58, 79], primaryCh: 'CH_FX_IMPORT_COST',
      drivers: ['USD/IDR bahan baku impor', 'PPI manufaktur', 'Tarif logistik', 'BI Rate CAPEX'],
      risks: ['Kompresi gross margin akibat bahan baku impor', 'Kenaikan beban bunga fasilitas modal kerja'],
      opps: ['Substitusi komponen lokal (TKDN)', 'Ekspor produk bernilai tambah saat kurs melemah'],
      mitigs: ['Forward FX hedging 50% kebutuhan impor 6 bulan', 'Kontrak harga indeks berjenjang dengan vendor'],
      coeff: [0.54, 0.72, 0.68, 0.64, 0.42, 0.62, 0.14, 0.12, 0.48, 0.78, 0.58, 1.05, -0.75, 0.42, 0.35, 0.25, 0.30, 0.25, 0.15, 0.05, 'Manufaktur padat modal dengan porsi bahan baku impor 54% dan pass-through 0.72.'],
    },
    {
      id: 'INDEXP-MIN', code: 'MINING', name: 'Mining', cat: 'Extractive & Resources',
      scores: [92, 68, 48, 88, 56, 95, 64, 82, 74], primaryCh: 'CH_COMMODITY_REVENUE',
      drivers: ['Harga Batu Bara/Nikel global', 'USD/IDR ekspor', 'Harga solar & alat berat', 'Tarif royalti'],
      risks: ['Penurunan tajam harga komoditas global', 'Kenaikan biaya bahan bakar alat berat & DMO'],
      opps: ['Natural FX hedge dari pendapatan ekspor USD', 'Efisiensi hauling saat harga energi turun'],
      mitigs: ['Kontrak lindung nilai komoditas (coal/nickel swap)', 'Optimasi stripping ratio & kontrak BBM tahunan'],
      coeff: [0.22, 0.45, 0.52, 0.48, 0.36, 0.26, 0.38, 0.24, 0.86, 0.65, 0.42, 0.85, -0.35, 0.25, 0.45, 0.30, 0.25, 0.25, 0.15, 0.05, 'Pertambangan sensitif positif terhadap harga komoditas global & USD/IDR (natural hedge).'],
    },
    {
      id: 'INDEXP-AGR', code: 'AGRICULTURE', name: 'Agriculture', cat: 'Food & Primary Agribusiness',
      scores: [64, 72, 70, 44, 52, 78, 54, 68, 65], primaryCh: 'CH_INFLATION_INPUT',
      drivers: ['Harga pupuk & benih', 'Inflasi pangan', 'Biaya distribusi rantai dingin', 'Curah hujan'],
      risks: ['Kenaikan harga pupuk & logistik antarpulau', 'Penurunan daya beli segmen sensitif harga'],
      opps: ['Kenaikan harga jual saat suplai pangan ketat', 'Program pembiayaan ketahanan pangan'],
      mitigs: ['Kontrak serapan offtaker & gudang penyangga', 'Diversifikasi pemasok pupuk organik/anorganik'],
      coeff: [0.18, 0.40, 0.62, 0.55, 0.50, 0.48, 0.18, 0.22, 0.58, 0.55, 0.35, 0.55, -0.45, 0.20, 0.30, 0.15, 0.25, 0.35, 0.20, 0.05, 'Pertanian memiliki elastisitas permintaan pangan rendah (0.55) namun rentan biaya pupuk & logistik.'],
    },
    {
      id: 'INDEXP-PLT', code: 'PLANTATION', name: 'Plantation', cat: 'Agribusiness & CPO',
      scores: [86, 62, 68, 82, 54, 92, 58, 78, 72], primaryCh: 'CH_COMMODITY_REVENUE',
      drivers: ['Harga CPO global', 'USD/IDR', 'UMP pekerja kebun', 'Harga pupuk & pungutan ekspor'],
      risks: ['Bea keluar & pungutan ekspor progresif', 'Kenaikan upah minimum sektor padat karya'],
      opps: ['Mandatori biodiesel domestik menopang harga CPO', 'Pendapatan ekspor USD mengompensasi biaya Rupiah'],
      mitigs: ['Kunci kontrak penjualan CPO forward 3-6 bulan', 'Mekanisasi pemupukan & panen'],
      coeff: [0.20, 0.42, 0.56, 0.68, 0.58, 0.44, 0.16, 0.24, 0.82, 0.60, 0.38, 0.72, -0.40, 0.22, 0.40, 0.25, 0.30, 0.25, 0.15, 0.05, 'Perkebunan sawit didorong harga CPO & kurs ekspor dengan intensitas tenaga kerja tinggi.'],
    },
    {
      id: 'INDEXP-CON', code: 'CONSTRUCTION', name: 'Construction', cat: 'Infrastructure & Engineering',
      scores: [78, 82, 64, 48, 86, 70, 74, 72, 77], primaryCh: 'CH_RATE_DEBT',
      drivers: ['Suku bunga kredit modal kerja', 'Harga baja/semen', 'Belanja modal pemerintah', 'Termin pembayaran'],
      risks: ['Keterlambatan piutang proyek menekan modal kerja', 'Beban bunga utang proyek yang tinggi'],
      opps: ['Proyek infrastruktur strategis dengan klausul eskalasi', 'Penurunan suku bunga menurunkan biaya pembiayaan'],
      mitigs: ['Klausul eskalasi harga material di kontrak EPC', 'Pembiayaan anjak piutang berjamin kontrak'],
      coeff: [0.24, 0.48, 0.74, 0.58, 0.44, 0.64, 0.14, 0.14, 0.52, 0.88, 0.72, 1.25, -0.60, 0.75, 0.28, 0.10, 0.20, 0.30, 0.25, 0.15, 'Konstruksi memiliki sensitivitas bunga & modal kerja sangat tinggi (floating debt 72%).'],
    },
    {
      id: 'INDEXP-TRN', code: 'TRANSPORTATION', name: 'Transportation', cat: 'Mobility & Fleet',
      scores: [76, 86, 62, 72, 74, 90, 78, 66, 80], primaryCh: 'CH_COMMODITY_COST',
      drivers: ['Harga solar/avtur/Brent oil', 'USD/IDR sewa armada', 'Mobilitas penumpang & barang', 'BI Rate'],
      risks: ['Lonjakan harga bahan bakar langsung menggerus margin operasi', 'Beban tetap sewa & pemeliharaan armada'],
      opps: ['Fuel surcharge dinamis pada kontrak korporasi', 'Pertumbuhan perdagangan antar-pulau'],
      mitigs: ['Mekanisme penyesuaian tarif otomatis (fuel surcharge)', 'Peremajaan armada hemat bahan bakar'],
      coeff: [0.36, 0.62, 0.70, 0.54, 0.46, 0.24, 0.48, 0.18, 0.78, 0.76, 0.60, 1.10, -0.70, 0.45, 0.55, 0.35, 0.30, 0.20, 0.10, 0.05, 'Transportasi didominasi komponen energi/BBM 48% dari COGS dengan efek cepat T+0..T+1.'],
    },
    {
      id: 'INDEXP-LOG', code: 'LOGISTICS', name: 'Logistics', cat: 'Supply Chain & Maritime',
      scores: [74, 80, 60, 74, 68, 84, 76, 56, 75], primaryCh: 'CH_TRADE_SUPPLY_CHAIN',
      drivers: ['Tarif freight global', 'Harga BBM kapal & truk', 'Volume ekspor-impor', 'USD/IDR'],
      risks: ['Volatilitas biaya bahan bakar dan kemacetan pelabuhan', 'Penurunan volume perdagangan global'],
      opps: ['Kenaikan freight rate meningkatkan margin forwarder saat kapasitas ketat', 'Integrasi pergudangan berpendingin'],
      mitigs: ['Back-to-back pass-through freight clause', 'Optimalisasi rute & utilisasi muatan balik'],
      coeff: [0.38, 0.64, 0.66, 0.56, 0.44, 0.26, 0.40, 0.24, 0.72, 0.72, 0.54, 1.18, -0.65, 0.38, 0.78, 0.30, 0.30, 0.25, 0.10, 0.05, 'Logistik terhubung langsung ke volume perdagangan, freight rate, dan biaya energi.'],
    },
    {
      id: 'INDEXP-RET', code: 'RETAIL', name: 'Retail', cat: 'Consumer Discretionary & Staples',
      scores: [88, 66, 74, 42, 62, 46, 92, 44, 71], primaryCh: 'CH_DEMAND_REVENUE',
      drivers: ['Daya beli & IKK konsumen', 'Inflasi IHK & pangan', 'UMP karyawan toko', 'Kredit konsumsi'],
      risks: ['Erosi daya beli rumah tangga menurunkan same-store sales growth', 'Kenaikan biaya upah minimum & sewa gerai'],
      opps: ['Produk private label bermargin lebih tinggi saat konsumen berhemat', 'Pertumbuhan omnichannel'],
      mitigs: ['Dynamic pricing & optimasi campuran SKU margin tinggi', 'Pengendalian rasio persediaan (DIO)'],
      coeff: [0.22, 0.46, 0.76, 0.72, 0.56, 0.72, 0.08, 0.14, 0.32, 0.62, 0.45, 1.32, -1.15, 0.68, 0.25, 0.20, 0.30, 0.30, 0.15, 0.05, 'Ritel sangat digerakkan oleh daya beli konsumen (elastisitas 1.32) dan beban upah toko.'],
    },
    {
      id: 'INDEXP-WHS', code: 'WHOLESALE', name: 'Wholesale', cat: 'Distribution & Trading',
      scores: [76, 74, 52, 64, 70, 58, 80, 46, 69], primaryCh: 'CH_INFLATION_INPUT',
      drivers: ['Harga beli prinsipal/PPI', 'Kredit modal kerja distributor', 'USD/IDR barang dagang impor', 'Permintaan ritel'],
      risks: ['Spread distribusi tipis tertekan bunga pinjaman modal kerja', 'Piutang macet dari jaringan peritel'],
      opps: ['Konsolidasi pemasok & diskon pembelian volume besar', 'Ekspansi distribusi B2B regional'],
      mitigs: ['Pengetatan batas kredit & tenor piutang (DSO)', 'Pass-through harga prinsipal dalam 14-30 hari'],
      coeff: [0.34, 0.78, 0.80, 0.48, 0.36, 0.74, 0.08, 0.12, 0.38, 0.76, 0.64, 1.12, -0.85, 0.55, 0.32, 0.35, 0.30, 0.20, 0.10, 0.05, 'Perdagangan grosir sensitif pada margin working capital, bunga KMK, dan kelancaran perputaran piutang.'],
    },
    {
      id: 'INDEXP-ENG', code: 'ENERGY', name: 'Energy', cat: 'Oil, Gas & Power Utilities',
      scores: [82, 80, 44, 76, 78, 94, 62, 86, 79], primaryCh: 'CH_COMMODITY_COST',
      drivers: ['Harga Brent, Gas & Batu Bara', 'USD/IDR utang & kontrak PPA', 'BI Rate pembiayaan infrastruktur', 'Regulasi tarif'],
      risks: ['Ketidakcocokan antara kenaikan biaya bahan bakar dan tarif tetap', 'Utang CAPEX valas berdurasi panjang'],
      opps: ['Kontrak jual beli energi (PPA) berindeks inflasi/kurs', 'Investasi transisi energi terbarukan'],
      mitigs: ['Klausul pass-through biaya energi dalam kontrak', 'Interest rate swap untuk utang proyek jangka panjang'],
      coeff: [0.42, 0.56, 0.60, 0.42, 0.32, 0.22, 0.58, 0.12, 0.88, 0.82, 0.66, 0.70, -0.30, 0.25, 0.30, 0.25, 0.25, 0.25, 0.15, 0.10, 'Sektor energi sangat intensif komoditas bahan bakar (58% COGS) dan pembiayaan utang jangka panjang.'],
    },
    {
      id: 'INDEXP-BNK', code: 'BANKING', name: 'Banking', cat: 'Financial Services',
      scores: [78, 36, 68, 46, 95, 28, 76, 84, 70], primaryCh: 'CH_RATE_DEBT',
      drivers: ['BI Rate & SBN Yield 10Y', 'Pertumbuhan kredit & LDR', 'Suku bunga deposito (CoF)', 'Risiko kredit NPL'],
      risks: ['Kenaikan cepat suku bunga deposito menekan Net Interest Margin (NIM)', 'Peningkatan NPL saat ekonomi melambat'],
      opps: ['Repricing suku bunga kredit korporasi menaikkan imbal hasil aset', 'Pendapatan jasa transaksi & FX'],
      mitigs: ['Peningkatan porsi dana murah (CASA) & penyesuaian pricing kredit', 'Pengetatan underwriting sektor berisiko tinggi'],
      coeff: [0.10, 0.25, 0.45, 0.65, 0.62, 0.10, 0.05, 0.05, 0.15, 0.92, 0.78, 0.95, -0.50, 0.90, 0.10, 0.30, 0.25, 0.25, 0.15, 0.05, 'Perbankan dipengaruhi langsung oleh BI Rate, Cost of Funds, likuiditas LDR, dan permintaan kredit.'],
    },
    {
      id: 'INDEXP-RES', code: 'REAL_ESTATE', name: 'Real Estate', cat: 'Property & Industrial Estates',
      scores: [84, 62, 48, 44, 94, 52, 86, 70, 76], primaryCh: 'CH_RATE_DEMAND',
      drivers: ['Suku bunga KPR & kredit konstruksi', 'Pertumbuhan PDB & daya beli', 'Harga baja/material bangunan', 'FDI kawasan industri'],
      risks: ['Kenaikan bunga KPR memperlambat pre-sales properti residensial', 'Beban bunga persediaan tanah (landbank)'],
      opps: ['Permintaan kawasan industri & gudang logistik dari relokasi manufaktur', 'Pelonggaran suku bunga memicu lonjakan KPR'],
      mitigs: ['Fokus proyek recurring income & kawasan industri', 'Skema pembayaran bertahap & kerja sama KPR bank'],
      coeff: [0.16, 0.38, 0.58, 0.46, 0.38, 0.56, 0.08, 0.08, 0.44, 0.90, 0.76, 1.48, -0.95, 0.92, 0.15, 0.05, 0.15, 0.30, 0.30, 0.20, 'Real estate memiliki elastisitas suku bunga & kredit konsumen tertinggi dengan lag transmisi 6-12 bulan.'],
    },
    {
      id: 'INDEXP-HLT', code: 'HEALTHCARE', name: 'Healthcare', cat: 'Hospitals & Pharmaceuticals',
      scores: [52, 78, 76, 86, 48, 34, 42, 74, 63], primaryCh: 'CH_FX_IMPORT_COST',
      drivers: ['USD/IDR bahan baku farmasi & alkes', 'Upah tenaga medis spesialis', 'Inflasi medis', 'Tarif JKN/asuransi'],
      risks: ['Ketergantungan impor bahan baku obat tinggi tertekan depresiasi USD/IDR', 'Keterbatasan penyesuaian tarif layanan publik'],
      opps: ['Permintaan layanan kesehatan non-siklikal bertahan saat resesi', 'Lokalisasi bahan baku farmasi'],
      mitigs: ['Kontrak pengadaan konsolidasi multi-rumah sakit & lindung nilai valas', 'Ekspansi layanan poliklinik premium'],
      coeff: [0.68, 0.62, 0.58, 0.70, 0.54, 0.58, 0.08, 0.08, 0.22, 0.50, 0.32, 0.42, -0.25, 0.15, 0.22, 0.20, 0.30, 0.30, 0.15, 0.05, 'Kesehatan berketahanan permintaan tinggi (elastisitas 0.42) tetapi sangat rentan kurs bahan baku impor (68%).'],
    },
    {
      id: 'INDEXP-TEC', code: 'TECHNOLOGY', name: 'Technology', cat: 'Software, Cloud & Digital Services',
      scores: [68, 52, 82, 66, 78, 24, 72, 54, 64], primaryCh: 'CH_INFLATION_WAGE',
      drivers: ['Gaji talenta rekayasa perangkat lunak', 'USD/IDR biaya cloud & lisensi SaaS', 'BI Rate / cost of capital', 'Belanja IT korporasi'],
      risks: ['Inflasi upah talenta digital menekan OPEX', 'Kenaikan suku bunga menekan valuasi & anggaran belanja IT klien'],
      opps: ['Permintaan otomasi & efisiensi biaya klien meningkat saat ekonomi ketat', 'Kontrak langganan berulang (ARR)'],
      mitigs: ['Kontrak tahunan multi-year dengan indeksasi inflasi', 'Optimasi beban infrastruktur cloud & reserved instances'],
      coeff: [0.44, 0.68, 0.54, 0.78, 0.68, 0.24, 0.12, 0.04, 0.18, 0.74, 0.34, 0.96, -0.55, 0.48, 0.12, 0.25, 0.30, 0.25, 0.15, 0.05, 'Teknologi didominasi beban gaji (68% OPEX) serta langganan infrastruktur cloud berdenominasi USD.'],
    },
  ];

  for (const ind of industryCatalog) {
    insIndExp.run(
      ind.id, ind.code, ind.name, ind.cat,
      ...ind.scores, ind.primaryCh,
      JSON.stringify(ind.drivers), JSON.stringify(ind.risks), JSON.stringify(ind.opps), JSON.stringify(ind.mitigs)
    );
    insCoeff.run(
      `COEFF-${ind.code}`, ind.code,
      ...ind.coeff
    );
  }

  // 5. Seed Directed Transmission Relationships (11 Node Types x 8 Edge Types)
  // STRICT RULE: edge_type='CAUSES' is ONLY set with causal_supported=1 when true accounting/structural causality holds!
  const insRel = db.prepare(`
    INSERT OR IGNORE INTO transmission_relationships
    (id, source_node_id, source_node_type, source_label, target_node_id, target_node_type, target_label, edge_type, mechanism, coefficient, direction, lag_period_months, confidence_score, epistemic_classification, causal_supported, evidence, model_version, effective_period, industry_scope, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TMAP-V1.0', '2026-Q4', ?, 1)
  `);

  const relationships: Array<[string, string, string, string, string, string, string, string, string, number, string, number, number, string, number, string, string]> = [
    // Economic Variables -> Transmission Channels / Drivers
    ['TREL-01', 'TVAR-INF', 'EconomicVariable', 'Inflation (CPI/PPI)', 'CHN-INF-MAT', 'TransmissionChannel', 'Inflation Input Cost Channel', 'TRANSMITS_THROUGH', 'Kenaikan harga produsen dan barang antara diteruskan ke kontrak pasokan material', 0.68, 'POSITIVE', 1, 0.91, 'TRANSMISSION_PASS_THROUGH', 0, 'BPS PPI-CPI Pass-Through Panel 2018-2026', 'ALL'],
    ['TREL-02', 'TVAR-INF', 'EconomicVariable', 'Inflation (CPI)', 'TVAR-WAGE', 'EconomicVariable', 'Wage Growth (UMP)', 'INFLUENCES', 'Inflasi konsumen menjadi acuan formula penyesuaian upah minimum tahunan', 0.64, 'POSITIVE', 3, 0.87, 'TRANSMISSION_PASS_THROUGH', 0, 'PP Pengupahan & Survei Upah BPS', 'ALL'],
    ['TREL-03', 'TVAR-WAGE', 'EconomicVariable', 'Wage Growth', 'DRV-LABOR', 'CostDriver', 'Direct & Indirect Labor Cost', 'AFFECTS', 'Kenaikan upah menaikkan beban gaji pabrik, tenaga penjualan, dan tunjangan', 0.82, 'POSITIVE', 3, 0.94, 'TRANSMISSION_PASS_THROUGH', 0, 'Laporan Beban Tenaga Kerja Korporat', 'ALL'],
    ['TREL-04', 'TVAR-BI', 'EconomicVariable', 'BI Rate', 'TVAR-LEND', 'EconomicVariable', 'Corporate Lending Rate (KMK)', 'INFLUENCES', 'Suku bunga acuan ditransmisikan perbankan ke suku bunga kredit modal kerja dalam 1-2 kuartal', 0.85, 'POSITIVE', 2, 0.93, 'TRANSMISSION_PASS_THROUGH', 0, 'Statistik Transmisi Kebijakan Moneter BI', 'ALL'],
    ['TREL-05', 'TVAR-LEND', 'EconomicVariable', 'Lending Rate', 'CHN-RATE-DEBT', 'TransmissionChannel', 'Debt Financing Channel', 'TRANSMITS_THROUGH', 'Kenaikan bunga kredit menaikkan biaya bunga utang floating dan sewa PSAK 116', 0.78, 'POSITIVE', 2, 0.92, 'TRANSMISSION_PASS_THROUGH', 0, 'Data Fasilitas Kredit & SBDK Perbankan', 'ALL'],
    ['TREL-06', 'TVAR-BI', 'EconomicVariable', 'BI Rate', 'CHN-RATE-DEMAND', 'TransmissionChannel', 'Consumer Credit Demand Channel', 'TRANSMITS_THROUGH', 'Bunga kredit konsumsi & KPR yang lebih tinggi mengerem permintaan barang tahan lama & properti', -0.62, 'NEGATIVE', 4, 0.82, 'MODEL_ESTIMATE', 0, 'Model Ekonometrika Permintaan Kredit BI', 'ALL'],
    ['TREL-07', 'TVAR-USDIDR', 'EconomicVariable', 'USD/IDR Exchange Rate', 'CHN-FX-COST', 'TransmissionChannel', 'FX Import Cost Channel', 'TRANSMITS_THROUGH', 'Pelemahan Rupiah langsung mengerek nilai Rupiah pembelian bahan baku impor', 0.74, 'POSITIVE', 0, 0.95, 'TRANSMISSION_PASS_THROUGH', 0, 'Kontrak Impor & Kurs Transaksi Spot', 'ALL'],
    ['TREL-08', 'TVAR-USDIDR', 'EconomicVariable', 'USD/IDR Exchange Rate', 'CHN-FX-DEBT', 'TransmissionChannel', 'FX Balance Sheet Debt Channel', 'AMPLIFIED_BY', 'Kewajiban utang valas tanpa lindung nilai memperbesar rugi kurs saat USD/IDR melonjak', 0.88, 'POSITIVE', 0, 0.96, 'CAUSAL', 1, 'Identitas Akuntansi Translasi Valas PSAK 10', 'ALL'],
    ['TREL-09', 'TVAR-OIL', 'EconomicVariable', 'Crude Oil (Brent)', 'DRV-ENERGY', 'CostDriver', 'Fuel, Energy & Fleet Cost', 'AFFECTS', 'Kenaikan minyak mentah mengerek harga solar industri, avtur, dan tarif angkut logistik', 0.72, 'POSITIVE', 1, 0.89, 'TRANSMISSION_PASS_THROUGH', 0, 'Indeks Harga BBM Industri & Logistik', 'ALL'],
    ['TREL-10', 'TVAR-FRT', 'EconomicVariable', 'Global Freight Rates', 'DRV-LOGISTICS', 'CostDriver', 'Inbound/Outbound Freight Cost', 'AFFECTS', 'Tarif kontainer menaikkan landed cost impor dan distribusi antarpulau', 0.66, 'POSITIVE', 1, 0.84, 'TRANSMISSION_PASS_THROUGH', 0, 'World Container Index & Kontrak Pelayaran', 'ALL'],
    ['TREL-11', 'TVAR-GDP', 'EconomicVariable', 'GDP Growth', 'DRV-VOLUME', 'RevenueDriver', 'Sales Volume & Capacity Utilization', 'CORRELATES_WITH', 'Pertumbuhan ekonomi berkorelasi positif dengan ekspansi volume pesanan industri dan konsumsi', 1.05, 'POSITIVE', 2, 0.81, 'STATISTICAL_CORRELATION', 0, 'Regresi Pertumbuhan Penjualan vs PDB BPS (Korelasi Historis)', 'ALL'],
    ['TREL-12', 'TVAR-PPWR', 'EconomicVariable', 'Purchasing Power (IKK)', 'SEG-RETAIL', 'CustomerSegment', 'Household & Retail Demand', 'INFLUENCES', 'Penurunan daya beli menggeser konsumsi ke barang pokok dan menekan volume ritel', 0.88, 'POSITIVE', 1, 0.83, 'MODEL_ESTIMATE', 0, 'Survei Konsumen BI & Penjualan Ritel', 'RETAIL'],
    ['TREL-13', 'TVAR-COAL', 'EconomicVariable', 'Coal Price', 'INDEXP-MIN', 'Industry', 'Mining Industry', 'INFLUENCES', 'Harga batu bara global menjadi penggerak utama margin dan pendapatan sektor pertambangan', 0.86, 'POSITIVE', 0, 0.93, 'TRANSMISSION_PASS_THROUGH', 0, 'Realisasi Harga Jual ASP Sektor Tambang', 'MINING'],
    ['TREL-14', 'TVAR-CPO', 'EconomicVariable', 'CPO Price', 'INDEXP-PLT', 'Industry', 'Plantation Industry', 'INFLUENCES', 'Harga CPO referensi mendikte pendapatan ekspor perkebunan dan biaya minyak nabati FMCG', 0.82, 'POSITIVE', 0, 0.92, 'TRANSMISSION_PASS_THROUGH', 0, 'KPBN CPO Benchmark & Ekspor CPO', 'PLANTATION'],
    ['TREL-15', 'TVAR-FED', 'EconomicVariable', 'Fed Funds Rate', 'TVAR-USDIDR', 'EconomicVariable', 'USD/IDR Exchange Rate', 'INFLUENCES', 'Selisih suku bunga AS-Indonesia memicu arus modal portofolio dan tekanan pada Rupiah', 0.52, 'POSITIVE', 1, 0.79, 'MODEL_ESTIMATE', 0, 'Covered/Uncovered Interest Parity Empiris', 'ALL'],
    ['TREL-16', 'TVAR-CRED', 'EconomicVariable', 'Credit Growth', 'DRV-WC-FIN', 'CostDriver', 'Working Capital Financing Access', 'AFFECTS', 'Perlambatan kredit mengurangi plafon modal kerja bagi konstruksi dan distributor', 0.70, 'POSITIVE', 2, 0.80, 'MODEL_ESTIMATE', 0, 'OJK Statistik Kredit Modal Kerja', 'CONSTRUCTION'],

    // Channels & Drivers -> Suppliers, Industries, Risks, Opportunities, Financial Accounts
    ['TREL-17', 'CHN-FX-COST', 'TransmissionChannel', 'FX Import Cost Channel', 'SUP-IMPORT', 'Supplier', 'Imported Raw Material Suppliers', 'EXPOSED_TO', 'Pemasok bahan baku dan komponen impor menagih dalam USD atau indeks kurs berjalan', 0.84, 'POSITIVE', 0, 0.94, 'TRANSMISSION_PASS_THROUGH', 0, 'Struktur Kontrak Procurement Impor EIOS', 'MANUFACTURING'],
    ['TREL-18', 'SUP-IMPORT', 'Supplier', 'Imported Raw Material Suppliers', 'DRV-MATERIAL', 'CostDriver', 'Material Input Price', 'AFFECTS', 'Kenaikan tagihan vendor impor langsung menaikkan biaya perolehan material', 0.78, 'POSITIVE', 1, 0.93, 'TRANSMISSION_PASS_THROUGH', 0, 'Purchase Order & Price Variance Ledger', 'MANUFACTURING'],
    ['TREL-19', 'DRV-MATERIAL', 'CostDriver', 'Material Input Price', 'ACC-COGS', 'FinancialAccount', 'COGS (Harga Pokok Penjualan)', 'CAUSES', 'Secara akuntansi biaya, peningkatan harga perolehan material langsung meningkatkan COGS', 1.00, 'POSITIVE', 0, 1.00, 'CAUSAL', 1, 'Identitas Akuntansi Biaya COGS = Bahan + TK Langsung + Overhead', 'ALL'],
    ['TREL-20', 'DRV-ENERGY', 'CostDriver', 'Fuel, Energy & Fleet Cost', 'ACC-COGS', 'FinancialAccount', 'COGS (Harga Pokok Penjualan)', 'CAUSES', 'Kenaikan tarif energi produksi dan BBM armada langsung menambah beban pokok produksi/jasa', 1.00, 'POSITIVE', 0, 1.00, 'CAUSAL', 1, 'Alokasi Biaya Energi & Armada pada COGS', 'ALL'],
    ['TREL-21', 'DRV-LOGISTICS', 'CostDriver', 'Inbound/Outbound Freight Cost', 'ACC-OPEX', 'FinancialAccount', 'OPEX (Biaya Distribusi & Penjualan)', 'CAUSES', 'Kenaikan ongkos angkut distribusi keluar meningkatkan pos biaya penjualan/OPEX', 1.00, 'POSITIVE', 0, 1.00, 'CAUSAL', 1, 'Beban Angkut Distribusi PSAK', 'ALL'],
    ['TREL-22', 'DRV-LABOR', 'CostDriver', 'Labor Cost', 'ACC-OPEX', 'FinancialAccount', 'OPEX (Biaya Karyawan & Umum)', 'CAUSES', 'Kenaikan upah periodik langsung meningkatkan beban kepegawaian operasional', 1.00, 'POSITIVE', 0, 1.00, 'CAUSAL', 1, 'Payroll Ledger & PSAK 24', 'ALL'],
    ['TREL-23', 'CHN-RATE-DEBT', 'TransmissionChannel', 'Debt Financing Channel', 'ACC-INTEREST', 'FinancialAccount', 'Interest Expense', 'CAUSES', 'Interest Expense = Avg Interest-Bearing Debt * Effective Interest Rate (perubahan suku bunga floating)', 1.00, 'POSITIVE', 1, 1.00, 'CAUSAL', 1, 'Formula Bunga Kontraktual Fasilitas Utang', 'ALL'],
    ['TREL-24', 'DRV-VOLUME', 'RevenueDriver', 'Sales Volume & Pricing', 'ACC-REVENUE', 'FinancialAccount', 'Revenue (Pendapatan Usaha)', 'CAUSES', 'Perubahan volume unit terjual * harga jual bersih secara langsung menentukan Revenue', 1.00, 'POSITIVE', 0, 1.00, 'CAUSAL', 1, 'Identitas Akuntansi Pendapatan PSAK 72', 'ALL'],
    ['TREL-25', 'ACC-REVENUE', 'FinancialAccount', 'Revenue', 'ACC-GROSS-PROFIT', 'FinancialAccount', 'Gross Profit', 'CAUSES', 'Identitas laporan laba rugi: Gross Profit = Revenue - COGS', 1.00, 'POSITIVE', 0, 1.00, 'CAUSAL', 1, 'Laporan Laba Rugi Standar', 'ALL'],
    ['TREL-26', 'ACC-COGS', 'FinancialAccount', 'COGS', 'ACC-GROSS-PROFIT', 'FinancialAccount', 'Gross Profit', 'CAUSES', 'Identitas laporan laba rugi: Kenaikan COGS mengurangi Gross Profit', -1.00, 'NEGATIVE', 0, 1.00, 'CAUSAL', 1, 'Laporan Laba Rugi Standar', 'ALL'],
    ['TREL-27', 'ACC-GROSS-PROFIT', 'FinancialAccount', 'Gross Profit', 'ACC-EBITDA', 'FinancialAccount', 'EBITDA', 'CAUSES', 'Identitas laba operasi: EBITDA = Gross Profit - Cash OPEX', 1.00, 'POSITIVE', 0, 1.00, 'CAUSAL', 1, 'Definisi EBITDA Operasional', 'ALL'],
    ['TREL-28', 'ACC-OPEX', 'FinancialAccount', 'OPEX', 'ACC-EBITDA', 'FinancialAccount', 'EBITDA', 'CAUSES', 'Kenaikan OPEX secara langsung menekan EBITDA sebelum pajak & bunga', -1.00, 'NEGATIVE', 0, 1.00, 'CAUSAL', 1, 'Definisi EBITDA Operasional', 'ALL'],
    ['TREL-29', 'ACC-EBITDA', 'FinancialAccount', 'EBITDA', 'ACC-CASHFLOW', 'FinancialAccount', 'Operating Cash Flow', 'CAUSES', 'Arus kas operasi bersumber dari EBITDA dikurangi perubahan modal kerja, bunga, dan pajak', 0.82, 'POSITIVE', 0, 1.00, 'CAUSAL', 1, 'Rekonsiliasi Arus Kas Tidak Langsung', 'ALL'],
    ['TREL-30', 'ACC-INTEREST', 'FinancialAccount', 'Interest Expense', 'ACC-CASHFLOW', 'FinancialAccount', 'Operating Cash Flow', 'CAUSES', 'Pembayaran beban bunga mengurangi arus kas bersih perusahaan', -1.00, 'NEGATIVE', 0, 1.00, 'CAUSAL', 1, 'Arus Kas Pendanaan & Operasi', 'ALL'],
    ['TREL-31', 'DRV-WC-FIN', 'CostDriver', 'Working Capital Cycle (DIO/DSO)', 'ACC-WC', 'FinancialAccount', 'Working Capital', 'AFFECTS', 'Perpanjangan lead time impor dan piutang pelanggan meningkatkan kebutuhan dana modal kerja', 0.75, 'POSITIVE', 1, 0.90, 'TRANSMISSION_PASS_THROUGH', 0, 'Cash Conversion Cycle Telemetry', 'ALL'],
    ['TREL-32', 'ACC-WC', 'FinancialAccount', 'Working Capital', 'ACC-CASHFLOW', 'FinancialAccount', 'Operating Cash Flow', 'CAUSES', 'Kenaikan modal kerja bersih menyerap likuiditas kas operasi', -1.00, 'NEGATIVE', 0, 1.00, 'CAUSAL', 1, 'Identitas Perubahan Modal Kerja pada Cash Flow', 'ALL'],

    // Company, Risks & Opportunities
    ['TREL-33', 'COMP-GROUP', 'Company', 'EIOS Consolidated Enterprise Group', 'INDEXP-MFG', 'Industry', 'Manufacturing Exposure', 'EXPOSED_TO', 'Entitas inti manufaktur & operasional memiliki eksposur bahan baku impor dan bunga kredit', 0.79, 'POSITIVE', 1, 0.90, 'TRANSMISSION_PASS_THROUGH', 0, 'Mapping Entitas Legal EIOS', 'ALL'],
    ['TREL-34', 'ACC-EBITDA', 'FinancialAccount', 'EBITDA', 'RSK-MARGIN', 'Risk', 'Risiko Kompresi Margin & Covenant Utang', 'EXPOSED_TO', 'Penurunan EBITDA akibat inflasi input & suku bunga meningkatkan risiko pelanggaran rasio DSCR', -0.85, 'NEGATIVE', 2, 0.89, 'MODEL_ESTIMATE', 0, 'Debt Covenant & Risk Register EIOS', 'ALL'],
    ['TREL-35', 'RSK-MARGIN', 'Risk', 'Risiko Kompresi Margin & FX', 'OPP-HEDGE', 'Opportunity', 'FX Forward Hedging & TKDN Substitution', 'MITIGATED_BY', 'Lindung nilai kurs dan substitusi pemasok lokal meredam transmisi guncangan FX hingga 45%', -0.45, 'NEGATIVE', 1, 0.85, 'MODEL_ESTIMATE', 0, 'Treasury Hedging & Procurement Strategy', 'ALL'],
    ['TREL-36', 'TVAR-USDIDR', 'EconomicVariable', 'USD/IDR Depreciation', 'OPP-EXPORT', 'Opportunity', 'Export Margin Windfall & Pricing Power', 'INFLUENCES', 'Bagi unit berorientasi ekspor, pelemahan Rupiah memperlebar margin konversi pendapatan USD', 0.58, 'POSITIVE', 0, 0.86, 'TRANSMISSION_PASS_THROUGH', 0, 'Simulasi Neraca Ekspor-Impor EIOS', 'MINING'],
  ];
  relationships.forEach((r) => insRel.run(...r));

  // 6. Seed Default Company Exposures mapped to existing EIOS legal_entities
  const existingEntities = db.prepare(`SELECT id, code, name, entity_type FROM legal_entities`).all() as Array<{ id: string; code: string; name: string; entity_type: string }>;
  const existingCompCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM company_exposures`).get() as { cnt: number }).cnt;
  if (existingCompCnt === 0) {
    const insComp = db.prepare(`
      INSERT OR IGNORE INTO company_exposures
      (id, entity_id, cost_center_id, industry_code, exposure_scope, exposure_name, driver_category, base_exposure_idr, fx_share_pct, floating_debt_share_pct, import_dependency_pct, hedge_ratio_pct, lag_months, notes, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const costCenters = db.prepare(`SELECT id, entity_id, code, name FROM cost_centers`).all() as Array<{ id: string; entity_id: string; code: string; name: string }>;
    const ccByEnt = new Map<string, string>();
    costCenters.forEach((cc) => {
      if (!ccByEnt.has(cc.entity_id)) ccByEnt.set(cc.entity_id, cc.id);
    });

    const primaryEnt = existingEntities[0]?.id || 'ENT-MFG';
    const secondEnt = existingEntities[1]?.id || primaryEnt;
    const thirdEnt = existingEntities[2]?.id || primaryEnt;

    const compRows: Array<[string, string, string | null, string, string, string, string, number, number, number, number, number, number, string]> = [
      ['CEXP-01', primaryEnt, ccByEnt.get(primaryEnt) || null, 'MANUFACTURING', 'COMPANY', 'Bahan Baku Komponen & Resin Impor (USD)', 'Import Material COGS', 24_500_000_000, 62, 0, 58, 25, 1, 'Eksposur pengadaan impor berbasis USD dengan proteksi forward 25%.'],
      ['CEXP-02', primaryEnt, ccByEnt.get(primaryEnt) || null, 'MANUFACTURING', 'DEBT', 'Fasilitas Kredit Modal Kerja & Term Loan Floating', 'Interest-Bearing Debt', 42_000_000_000, 15, 68, 0, 20, 2, 'Pinjaman berbunga mengambang acuan JIBOR/BI Rate + spread 2.5%.'],
      ['CEXP-03', secondEnt, ccByEnt.get(secondEnt) || null, 'LOGISTICS', 'BUSINESS_UNIT', 'Distribusi Armada & Pengapalan Antar-Pulau', 'Fuel & Freight OPEX', 11_800_000_000, 22, 30, 18, 10, 1, 'Biaya solar industri, surcharge pelabuhan, dan pemeliharaan armada.'],
      ['CEXP-04', thirdEnt, ccByEnt.get(thirdEnt) || null, 'TECHNOLOGY', 'SUBSIDIARY', 'Lisensi Enterprise Cloud & Tim Rekayasa Digital', 'FX SaaS & Tech Payroll', 8_900_000_000, 48, 10, 44, 0, 0, 'Tagihan cloud USD bulanan dan kompensasi SDM teknis.'],
      ['CEXP-05', primaryEnt, null, 'MANUFACTURING', 'SUPPLIER', 'Pemasok Tier-1 Komponen Logam & Kemasan', 'Supplier Price Pass-Through', 16_400_000_000, 38, 0, 42, 15, 1, 'Vendor utama dengan klausul eskalasi kurs dan PPI kuartalan.'],
      ['CEXP-06', primaryEnt, null, 'RETAIL', 'CUSTOMER', 'Segmen Konsumen Domestik & Distributor Regional', 'Demand Elasticity & AR', 68_000_000_000, 5, 0, 0, 0, 2, 'Basis pendapatan penjualan domestik yang dipengaruhi daya beli IKK.'],
    ];
    compRows.forEach((r) => insComp.run(...r, now));
  }

  // 7. Seed Transmission Models & Versions
  db.prepare(`
    INSERT OR IGNORE INTO transmission_models (id, code, name, formula_summary, methodology, scope, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    'MOD-TMAP-MAIN',
    'TMAP-ENGINE-V1',
    'Universal Multi-Stage Economic Transmission Model',
    'ImportCost = FX_Purch * Rate; InputPrice = Base*(1 + dP*PT); Interest = AvgDebt*EffRate; Labor = Emp*Wage*Per; RevImpact = BaseRev*Elast*dD; GP=Rev-COGS; EBITDA=GP-OPEX',
    'Kombinasi identitas akuntansi PSAK/IFRS, koefisien pass-through sektoral terkalibrasi, elastisitas permintaan, dan kurva distributed-lag (T+0 hingga T+12M).',
    '14 Industries & Consolidated/Entity Accounting',
    now
  );

  db.prepare(`
    INSERT OR IGNORE INTO transmission_model_versions (id, model_id, version_tag, effective_period, calibration_sample_size, r_squared, rmse, parameters_json, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    'MVER-TMAP-10',
    'MOD-TMAP-MAIN',
    'v1.0-2026Q4',
    '2026-Q4',
    168,
    0.84,
    0.032,
    JSON.stringify({ horizons: ['T+0', 'T+1M', 'T+3M', 'T+6M', 'T+12M'], taxRateIndonesia: 0.22, secondRoundMultiplier: 0.18 }),
    now
  );

  // 8. Seed Evidence & Methodology Records
  const insEv = db.prepare(`
    INSERT OR IGNORE INTO transmission_evidence
    (id, relationship_or_channel, title, source_institution, publication_year, effective_period, epistemic_classification, methodology_note, empirical_range, source_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const evidences: Array<[string, string, string, string, number, string, string, string, string, string]> = [
    ['TEV-01', 'CH_FX_IMPORT_COST', 'Exchange Rate Pass-Through to Producer & Import Costs', 'Bank Indonesia & BIS Working Papers', 2025, '2026-Q4', 'TRANSMISSION_PASS_THROUGH', 'Estimasi elastisitas biaya impor terhadap pergerakan USD/IDR menggunakan struktur input-output industri Indonesia.', '0.42 - 0.78 per 1% FX shock', 'https://www.bi.go.id'],
    ['TEV-02', 'CH_RATE_DEBT', 'Monetary Policy Interest Rate Transmission to Corporate Lending', 'Bank Indonesia / OJK SPI', 2025, '2026-Q4', 'TRANSMISSION_PASS_THROUGH', 'Jeda penyesuaian suku bunga kredit modal kerja (KMK) setelah perubahan BI Rate rata-rata 1-3 bulan.', '0.50 - 0.92 pass-through', 'https://www.bi.go.id'],
    ['TEV-03', 'CH_INFLATION_WAGE', 'Inflation Expectations & Minimum Wage Adjustment Pass-Through', 'BPS & Kementerian Ketenagakerjaan RI', 2025, '2026-Q4', 'MODEL_ESTIMATE', 'Formula pertumbuhan UMP mempertimbangkan inflasi berjalan dan pertumbuhan ekonomi regional dengan lag tahunan/kuartalan.', '0.42 - 0.72 wage elasticity', 'https://www.bps.go.id'],
    ['TEV-04', 'CH_DEMAND_REVENUE', 'Aggregate Demand & Household Purchasing Power Correlation', 'EIOS Econometrics & BPS GDP Sectoral Series', 2026, '2026-Q4', 'STATISTICAL_CORRELATION', 'Korelasi pertumbuhan pendapatan sektoral terhadap PDB riil; dipisahkan secara ketat dari klaim kausalitas langsung.', 'Elastisitas permintaan 0.42 - 1.48', 'https://www.bps.go.id'],
    ['TEV-05', 'ACC-IDENTITIES', 'Accounting Financial Statement Propagation Rules (PSAK/IFRS)', 'IAI / IFRS Foundation', 2025, '2026-Q4', 'CAUSAL', 'Hubungan kausal deterministik antar pos laporan keuangan: Gross Profit = Revenue - COGS; EBITDA = GP - OPEX; Cash Flow = Operating Income +/- Working Capital.', 'Eksak (1.00 deterministik)', 'https://web.iaiglobal.or.id'],
  ];
  evidences.forEach((e) => insEv.run(...e));
}
