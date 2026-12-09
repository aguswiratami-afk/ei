import { db } from './db.ts';

export interface IndustryProfile {
  code: string;
  name: string;
  sectorGroup: string;
  keyMacroDrivers: string[];
  costStructure: { materialPct: number; laborPct: number; energyPct: number; logisticsPct: number; financingPct: number; overheadPct: number };
  fxSensitivity: 'HIGH' | 'MEDIUM' | 'LOW';
  rateSensitivity: 'HIGH' | 'MEDIUM' | 'LOW';
  commodityDependency: string[];
  typicalGrossMarginBand: string;
  primaryRisks: string[];
}

export const INDUSTRY_PROFILES: IndustryProfile[] = [
  { code: 'IND-COAL', name: 'Pertambangan Batu Bara & Energi Primer', sectorGroup: 'Mining & Energy', keyMacroDrivers: ['Newcastle/ICI Coal Price', 'USD/IDR', 'China Thermal Demand', 'ROYALTIES'], costStructure: { materialPct: 18, laborPct: 14, energyPct: 28, logisticsPct: 24, financingPct: 6, overheadPct: 10 }, fxSensitivity: 'HIGH', rateSensitivity: 'MEDIUM', commodityDependency: ['COAL', 'DIESEL_FUEL'], typicalGrossMarginBand: '28% - 46%', primaryRisks: ['Koreksi harga batu bara global', 'DMO & tarif royalti', 'Curah hujan Kalimantan'] },
  { code: 'IND-PALM', name: 'Perkebunan & Pengolahan Kelapa Sawit (CPO)', sectorGroup: 'Agribusiness', keyMacroDrivers: ['CPO Global Price', 'USD/IDR', 'Mandatori B35/B40', 'Pupuk'], costStructure: { materialPct: 32, laborPct: 22, energyPct: 12, logisticsPct: 18, financingPct: 6, overheadPct: 10 }, fxSensitivity: 'HIGH', rateSensitivity: 'MEDIUM', commodityDependency: ['CPO', 'FERTILIZER', 'DIESEL_FUEL'], typicalGrossMarginBand: '22% - 38%', primaryRisks: ['El Nino / cuaca ekstrem', 'Pungutan ekspor & bea keluar', 'Regulasi EUDR'] },
  { code: 'IND-NICKEL', name: 'Hilirisasi Nikel & Smelter Logam', sectorGroup: 'Metals & Processing', keyMacroDrivers: ['LME Nickel', 'EV Battery Demand', 'USD/IDR', 'Tarif Listrik/Batu Bara'], costStructure: { materialPct: 44, laborPct: 10, energyPct: 26, logisticsPct: 8, financingPct: 7, overheadPct: 5 }, fxSensitivity: 'HIGH', rateSensitivity: 'HIGH', commodityDependency: ['NICKEL', 'COAL'], typicalGrossMarginBand: '18% - 34%', primaryRisks: ['Oversupply NPI global', 'CAPEX leverage tinggi', 'Ketersediaan bijih kadar tinggi'] },
  { code: 'IND-MFG', name: 'Manufaktur Barang Modal & Mesin Presisi', sectorGroup: 'Manufacturing', keyMacroDrivers: ['PMI Manufaktur', 'Harga Baja/Komponen Impor', 'USD/IDR', 'BI Rate'], costStructure: { materialPct: 52, laborPct: 16, energyPct: 9, logisticsPct: 8, financingPct: 6, overheadPct: 9 }, fxSensitivity: 'HIGH', rateSensitivity: 'HIGH', commodityDependency: ['COPPER', 'STEEL', 'LNG'], typicalGrossMarginBand: '20% - 32%', primaryRisks: ['Ketergantungan bahan baku impor', 'Biaya pembiayaan CAPEX', 'Utilisasi mesin & downtime'] },
  { code: 'IND-FMCG', name: 'Barang Konsumsi Cepat (FMCG) & Pangan Olahan', sectorGroup: 'Consumer Staples', keyMacroDrivers: ['CPI Pangan', 'Gandum/Gula/CPO', 'UMP & Daya Beli', 'USD/IDR'], costStructure: { materialPct: 54, laborPct: 12, energyPct: 7, logisticsPct: 13, financingPct: 4, overheadPct: 10 }, fxSensitivity: 'MEDIUM', rateSensitivity: 'LOW', commodityDependency: ['WHEAT', 'CPO', 'RICE'], typicalGrossMarginBand: '26% - 40%', primaryRisks: ['Pass-through inflasi bahan baku', 'Kompetisi harga ritel', 'Distribusi antarpulau'] },
  { code: 'IND-RETAIL', name: 'Ritel Modern & E-Commerce', sectorGroup: 'Consumer Discretionary', keyMacroDrivers: ['Konsumsi Rumah Tangga', 'IHK Inti', 'UMP', 'Suku Bunga Kredit Konsumsi'], costStructure: { materialPct: 64, laborPct: 13, energyPct: 4, logisticsPct: 9, financingPct: 3, overheadPct: 7 }, fxSensitivity: 'LOW', rateSensitivity: 'MEDIUM', commodityDependency: ['FREIGHT_INDEX'], typicalGrossMarginBand: '18% - 28%', primaryRisks: ['Pelemahan daya beli kelas menengah', 'Beban sewa PSAK 73', 'Perputaran persediaan (DIO)'] },
  { code: 'IND-BANK', name: 'Perbankan & Jasa Keuangan', sectorGroup: 'Financials', keyMacroDrivers: ['BI Rate', 'Pertumbuhan Kredit', 'Yield SBN 10Y', 'NPL Industri'], costStructure: { materialPct: 0, laborPct: 34, energyPct: 4, logisticsPct: 2, financingPct: 42, overheadPct: 18 }, fxSensitivity: 'LOW', rateSensitivity: 'HIGH', commodityDependency: [], typicalGrossMarginBand: 'NIM 4.2% - 5.8%', primaryRisks: ['Kenaikan Cost of Funds (CoF)', 'Risiko kredit korporasi & UMKM', 'Likuiditas LDR'] },
  { code: 'IND-LOG', name: 'Logistik, Pelayaran & Rantai Pasok Maritim', sectorGroup: 'Transportation & Logistics', keyMacroDrivers: ['Harga BBM/Solar', 'Volume Perdagangan', 'BDI/Container Index', 'USD/IDR'], costStructure: { materialPct: 12, laborPct: 18, energyPct: 36, logisticsPct: 14, financingPct: 10, overheadPct: 10 }, fxSensitivity: 'HIGH', rateSensitivity: 'HIGH', commodityDependency: ['BRENT_OIL', 'DIESEL_FUEL'], typicalGrossMarginBand: '16% - 26%', primaryRisks: ['Lonjakan harga bunker/BBM', 'Kongesti pelabuhan', 'Utilisasi armada kosong'] },
  { code: 'IND-CONST', name: 'Konstruksi & Infrastruktur', sectorGroup: 'Construction & Engineering', keyMacroDrivers: ['Belanja Modal APBN', 'BI Rate', 'Harga Semen & Baja', 'Pembebasan Lahan'], costStructure: { materialPct: 48, laborPct: 18, energyPct: 8, logisticsPct: 9, financingPct: 9, overheadPct: 8 }, fxSensitivity: 'LOW', rateSensitivity: 'HIGH', commodityDependency: ['STEEL', 'COAL'], typicalGrossMarginBand: '10% - 17%', primaryRisks: ['Keterlambatan termin pembayaran', 'Leverage utang modal kerja', 'Eskalasi harga material'] },
  { code: 'IND-PROP', name: 'Properti, Kawasan Industri & Real Estate', sectorGroup: 'Real Estate', keyMacroDrivers: ['Suku Bunga KPR', 'Insentif PPN DTP', 'Investasi Asing (FDI)', 'Pertumbuhan PDB'], costStructure: { materialPct: 42, laborPct: 14, energyPct: 5, logisticsPct: 6, financingPct: 16, overheadPct: 17 }, fxSensitivity: 'LOW', rateSensitivity: 'HIGH', commodityDependency: ['STEEL'], typicalGrossMarginBand: '32% - 48%', primaryRisks: ['Kenaikan suku bunga KPR', 'Siklus pre-sales melambat', 'Beban bunga landbank'] },
  { code: 'IND-TELCO', name: 'Telekomunikasi & Infrastruktur Digital', sectorGroup: 'Technology & Telecom', keyMacroDrivers: ['Konsumsi Data', 'Kurs USD CAPEX BTS', 'BI Rate', 'Konsolidasi Tarif'], costStructure: { materialPct: 14, laborPct: 16, energyPct: 18, logisticsPct: 5, financingPct: 18, overheadPct: 29 }, fxSensitivity: 'MEDIUM', rateSensitivity: 'HIGH', commodityDependency: ['COPPER'], typicalGrossMarginBand: '45% - 58%', primaryRisks: ['Perang tarif ARPU', 'Intensitas CAPEX 5G/Fiber', 'Liabilitas sewa menara'] },
  { code: 'IND-AUTO', name: 'Otomotif & Komponen Kendaraan', sectorGroup: 'Automotive', keyMacroDrivers: ['Suku Bunga Kredit Otomotif', 'USD/JPY & USD/IDR', 'Konsumsi Rumah Tangga', 'Insentif EV'], costStructure: { materialPct: 60, laborPct: 12, energyPct: 5, logisticsPct: 8, financingPct: 6, overheadPct: 9 }, fxSensitivity: 'HIGH', rateSensitivity: 'HIGH', commodityDependency: ['STEEL', 'NICKEL', 'COPPER'], typicalGrossMarginBand: '14% - 22%', primaryRisks: ['Kenaikan DP/bunga multifinance', 'Disrupsi impor EV', 'Fluktuasi kurs komponen'] },
  { code: 'IND-HEALTH', name: 'Layanan Kesehatan, Rumah Sakit & Farmasi', sectorGroup: 'Healthcare', keyMacroDrivers: ['USD/IDR (Bahan Baku Obat)', 'Cakupan JKN/BPJS', 'Inflasi Medis', 'Demografi'], costStructure: { materialPct: 38, laborPct: 32, energyPct: 6, logisticsPct: 6, financingPct: 5, overheadPct: 13 }, fxSensitivity: 'HIGH', rateSensitivity: 'LOW', commodityDependency: [], typicalGrossMarginBand: '28% - 42%', primaryRisks: ['90% bahan baku farmasi impor', 'Tarif INA-CBGs vs biaya riil', 'Kelangkaan tenaga spesialis'] },
  { code: 'IND-POWER', name: 'Ketenagalistrikan & Utilitas Energi', sectorGroup: 'Utilities', keyMacroDrivers: ['Harga Batu Bara DMO & Gas', 'Konsumsi Listrik Industri', 'Kurs USD/IDR', 'Transisi EBT'], costStructure: { materialPct: 10, laborPct: 12, energyPct: 48, logisticsPct: 6, financingPct: 14, overheadPct: 10 }, fxSensitivity: 'MEDIUM', rateSensitivity: 'HIGH', commodityDependency: ['COAL', 'LNG'], typicalGrossMarginBand: '20% - 30%', primaryRisks: ['Selisih keekonomian tarif vs biaya', 'Komitmen pembiayaan hijau', 'Volatilitas beban puncak'] },
  { code: 'IND-CHEM', name: 'Industri Kimia Dasar, Petrokimia & Pupuk', sectorGroup: 'Chemicals', keyMacroDrivers: ['Brent Crude Oil & Naphtha', 'Harga Gas Industri', 'USD/IDR', 'Permintaan Agrikultur'], costStructure: { materialPct: 56, laborPct: 9, energyPct: 19, logisticsPct: 7, financingPct: 4, overheadPct: 5 }, fxSensitivity: 'HIGH', rateSensitivity: 'MEDIUM', commodityDependency: ['BRENT_OIL', 'LNG'], typicalGrossMarginBand: '16% - 27%', primaryRisks: ['Spread harga produk vs naphtha', 'Gangguan pasokan gas', 'Subsidi & piutang pemerintah'] },
  { code: 'IND-TEXTILE', name: 'Tekstil, Garmen & Alas Kaki Ekspor', sectorGroup: 'Light Manufacturing', keyMacroDrivers: ['Permintaan AS/Eropa', 'UMP Regional', 'USD/IDR', 'Harga Kapas/Polyester'], costStructure: { materialPct: 48, laborPct: 26, energyPct: 9, logisticsPct: 8, financingPct: 4, overheadPct: 5 }, fxSensitivity: 'HIGH', rateSensitivity: 'MEDIUM', commodityDependency: ['BRENT_OIL'], typicalGrossMarginBand: '12% - 20%', primaryRisks: ['Pelemahan order ekspor AS/UE', 'Tekanan upah minimum', 'Produk impor berbiaya rendah'] },
  { code: 'IND-AGRO', name: 'Pertanian Pangan, Beras & Hortikultura', sectorGroup: 'Agriculture', keyMacroDrivers: ['Curah Hujan/BMKG', 'Harga Beras/Pupuk', 'Subsidi Tani', 'Rantai Dingin'], costStructure: { materialPct: 36, laborPct: 28, energyPct: 9, logisticsPct: 16, financingPct: 4, overheadPct: 7 }, fxSensitivity: 'LOW', rateSensitivity: 'LOW', commodityDependency: ['RICE', 'WHEAT'], typicalGrossMarginBand: '18% - 30%', primaryRisks: ['Gagal panen akibat anomali iklim', 'Susut pascapanen tinggi', 'Volatilitas harga gabah'] },
  { code: 'IND-TOUR', name: 'Pariwisata, Perhotelan & Penerbangan', sectorGroup: 'Hospitality & Aviation', keyMacroDrivers: ['Avtur/Brent Oil', 'USD/IDR', 'Kedatangan Wisman & Mobilitas Domestik', 'Libur Nasional'], costStructure: { materialPct: 16, laborPct: 24, energyPct: 28, logisticsPct: 6, financingPct: 12, overheadPct: 14 }, fxSensitivity: 'HIGH', rateSensitivity: 'HIGH', commodityDependency: ['BRENT_OIL'], typicalGrossMarginBand: '22% - 38%', primaryRisks: ['Biaya avtur & sewa pesawat USD', 'Musiman okupansi rendah', 'Beban tetap tinggi'] },
  { code: 'IND-TECH', name: 'Teknologi Informasi, SaaS & Layanan Cloud', sectorGroup: 'Software & Services', keyMacroDrivers: ['Belanja IT Korporasi', 'BI Rate / Valuasi Diskonto', 'Kurs USD Server/Lisensi', 'Talenta Digital'], costStructure: { materialPct: 12, laborPct: 48, energyPct: 4, logisticsPct: 2, financingPct: 6, overheadPct: 28 }, fxSensitivity: 'MEDIUM', rateSensitivity: 'HIGH', commodityDependency: [], typicalGrossMarginBand: '58% - 78%', primaryRisks: ['Tagihan cloud berbasis USD', 'Churn klien enterprise saat resesi', 'Kenaikan gaji engineer'] },
  { code: 'IND-SME', name: 'UMKM & Perdagangan Jasa Regional', sectorGroup: 'Regional SMEs', keyMacroDrivers: ['Inflasi Daerah', 'KUR & Suku Bunga Mikro', 'Belanja APBD', 'Transportasi Darat'], costStructure: { materialPct: 45, laborPct: 22, energyPct: 10, logisticsPct: 11, financingPct: 5, overheadPct: 7 }, fxSensitivity: 'LOW', rateSensitivity: 'MEDIUM', commodityDependency: ['RICE', 'CPO'], typicalGrossMarginBand: '18% - 32%', primaryRisks: ['Arus kas modal kerja tipis', 'Kenaikan harga pangan & energi lokal', 'Akses pembiayaan formal'] },
];

export function seedEconomicMetadata() {
  const existingCountries = (db.prepare(`SELECT COUNT(*) as cnt FROM economic_countries`).get() as { cnt: number }).cnt;

  if (existingCountries === 0) {
    const insCountry = db.prepare(`
      INSERT OR IGNORE INTO economic_countries (iso3, iso2, name, region_group, currency_code, income_group, central_bank, is_focus)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const countries = [
      ['IDN', 'ID', 'Indonesia', 'ASEAN / Emerging Asia', 'IDR', 'Upper Middle Income', 'Bank Indonesia (BI)', 1],
      ['USA', 'US', 'United States', 'North America', 'USD', 'High Income', 'Federal Reserve (Fed)', 1],
      ['CHN', 'CN', 'China', 'East Asia', 'CNY', 'Upper Middle Income', "People's Bank of China (PBoC)", 1],
      ['SGP', 'SG', 'Singapore', 'ASEAN', 'SGD', 'High Income', 'Monetary Authority of Singapore (MAS)', 1],
      ['JPN', 'JP', 'Japan', 'East Asia', 'JPY', 'High Income', 'Bank of Japan (BoJ)', 1],
      ['DEU', 'DE', 'Germany (Eurozone Proxy)', 'European Union', 'EUR', 'High Income', 'European Central Bank (ECB)', 1],
      ['MYS', 'MY', 'Malaysia', 'ASEAN', 'MYR', 'Upper Middle Income', 'Bank Negara Malaysia (BNM)', 0],
      ['IND', 'IN', 'India', 'South Asia', 'INR', 'Lower Middle Income', 'Reserve Bank of India (RBI)', 0],
    ];
    countries.forEach((c) => insCountry.run(...c));
  }

  // Regions (National, Island Corridor, Provincial, Regency — explicitly including Kalimantan, Kalsel, Banjarbaru)
  const insRegion = db.prepare(`
    INSERT OR IGNORE INTO economic_regions (code, country_iso3, parent_code, level, name, bps_area_code, economic_profile, key_sectors_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const regions = [
    ['GLOBAL', 'USA', null, 'NATIONAL', 'Global / Referensi Internasional', 'WLD', 'Referensi indikator ekonomi global, suku bunga utama, dan harga komoditas internasional.', JSON.stringify(['Energy', 'Global Trade', 'Monetary Policy'])],
    ['IDN-NAT', 'IDN', null, 'NATIONAL', 'Indonesia (Nasional)', '0000', 'Perekonomian terbesar di Asia Tenggara dengan basis konsumsi domestik, komoditas primer, dan hilirisasi industri.', JSON.stringify(['Manufacturing', 'Trade', 'Mining', 'Agriculture', 'Financials'])],
    ['IDN-JAVA', 'IDN', 'IDN-NAT', 'ISLAND_CORRIDOR', 'Koridor Ekonomi Jawa', '3100-3500', 'Pusat manufaktur, jasa keuangan, perdagangan modern, dan konsumsi utama nasional (~57% PDB Indonesia).', JSON.stringify(['Manufacturing', 'Finance', 'ICT', 'Retail'])],
    ['IDN-KAL', 'IDN', 'IDN-NAT', 'ISLAND_CORRIDOR', 'Koridor Ekonomi Kalimantan', '6100-6500', 'Pusat energi primer (batu bara, migas), perkebunan CPO, kehutanan, serta pengembangan koridor IKN.', JSON.stringify(['Coal Mining', 'Palm Oil', 'Logistics', 'Construction'])],
    ['IDN-KS', 'IDN', 'IDN-KAL', 'PROVINCIAL', 'Provinsi Kalimantan Selatan', '6300', 'Ekonomi bertumpu pada pertambangan batu bara, perkebunan kelapa sawit, perdagangan pelabuhan Trisakti, dan jasa pemerintahan.', JSON.stringify(['Pertambangan & Penggalian', 'Pertanian & Perkebunan', 'Perdagangan', 'Transportasi & Pergudangan'])],
    ['IDN-KS-BJB', 'IDN', 'IDN-KS', 'REGENCY', 'Kota Banjarbaru (Kalimantan Selatan)', '6372', 'Pusat pemerintahan Provinsi Kalsel & gerbang Bandara Syamsudin Noor; didominasi sektor jasa, konstruksi, perdagangan ritel, dan properti.', JSON.stringify(['Administrasi Pemerintahan', 'Perdagangan Besar & Eceran', 'Konstruksi', 'Transportasi Udara & Pergudangan', 'Real Estate'])],
    ['IDN-KS-BJM', 'IDN', 'IDN-KS', 'REGENCY', 'Kota Banjarmasin (Kalimantan Selatan)', '6371', 'Pusat perdagangan sungai/maritim, distribusi logistik regional, dan jasa keuangan Kalimantan Selatan.', JSON.stringify(['Perdagangan', 'Logistik Pelabuhan', 'Jasa Keuangan', 'Industri Pengolahan'])],
    ['IDN-KI', 'IDN', 'IDN-KAL', 'PROVINCIAL', 'Provinsi Kalimantan Timur', '6400', 'Pusat energi migas/batu bara serta lokasi pembangunan Ibu Kota Nusantara (IKN).', JSON.stringify(['Oil & Gas', 'Coal', 'Construction', 'Public Investment'])],
    ['IDN-JKT', 'IDN', 'IDN-JAVA', 'PROVINCIAL', 'Provinsi DKI Jakarta', '3100', 'Pusat jasa korporasi, perbankan nasional, kantor pusat grup usaha, dan perdagangan internasional.', JSON.stringify(['Financial Services', 'Corporate HQ', 'ICT', 'Trade'])],
  ];
  regions.forEach((r) => insRegion.run(...r));

  // Official Data Sources & Connectors (Honest API vs Key vs Manual Status)
  const insSrc = db.prepare(`
    INSERT OR IGNORE INTO economic_data_sources (id, code, name, provider, category, base_url, api_status, auth_mode, license_note, reliability_score)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const sources = [
    ['SRC-WB', 'WORLD_BANK', 'World Bank Open Data API v2', 'The World Bank Group', 'Global Macroeconomic', 'https://api.worldbank.org/v2', 'LIVE_PUBLIC_API', 'No API Key Required (Public REST)', 'CC-BY 4.0 Open Data', 98],
    ['SRC-FX', 'FRANKFURTER_ECB', 'Frankfurter / European Central Bank FX API', 'European Central Bank / Frankfurter', 'FX & Monetary', 'https://api.frankfurter.app', 'LIVE_PUBLIC_API', 'No API Key Required (Public REST)', 'Public Reference Rates', 98],
    ['SRC-BPS', 'BPS_RI', 'Badan Pusat Statistik (BPS) WebAPI & Publikasi Resmi', 'BPS Republik Indonesia / BPS Kalsel / BPS Banjarbaru', 'National & Regional Statistics', 'https://webapi.bps.go.id', 'NEEDS_API_KEY', 'BPS WebAPI Key / CSV/Form Input Terverifikasi', 'Public Official Statistics RI', 99],
    ['SRC-BI', 'BANK_INDONESIA', 'Bank Indonesia (BI Rate, JISDOR, M2, Cadangan Devisa)', 'Bank Indonesia', 'Monetary & Banking', 'https://www.bi.go.id', 'MANUAL_IMPORT', 'Verifikasi Publikasi Resmi BI / CSV Import', 'Official Central Bank Publication', 99],
    ['SRC-KEMENKEU', 'KEMENKEU_APBN', 'Kementerian Keuangan (APBN KiTa, SBN Yield, Defisit Fiskal)', 'Kementerian Keuangan RI', 'Fiscal & Sovereign Debt', 'https://www.kemenkeu.go.id', 'MANUAL_IMPORT', 'Verifikasi Publikasi APBN & DJPPR', 'Official Government Publication', 98],
    ['SRC-FRED', 'FRED_ST_LOUIS', 'Federal Reserve Economic Data (FRED)', 'Federal Reserve Bank of St. Louis', 'US & Global Macro / Commodities', 'https://api.stlouisfed.org', 'NEEDS_API_KEY', 'FRED_API_KEY env var / Verified Import', 'FRED Terms of Use', 99],
    ['SRC-IMF', 'IMF_DATA', 'IMF International Financial Statistics & WEO', 'International Monetary Fund', 'Global Macro & BoP', 'https://dataservices.imf.org', 'NEEDS_API_KEY', 'SDMX JSON / Verified Import', 'IMF Open Data', 97],
    ['SRC-EIA', 'EIA_COMTRADE', 'EIA Energy & UN Comtrade Trade Flows', 'US EIA / United Nations', 'Energy & Global Trade', 'https://api.eia.gov', 'NEEDS_API_KEY', 'API Key / Verified Commodity Import', 'Public Official Data', 96],
  ];
  sources.forEach((s) => insSrc.run(...s));

  const insConn = db.prepare(`
    INSERT OR IGNORE INTO economic_data_connectors (id, source_id, code, name, endpoint_template, frequency, sync_interval_min, last_status, config_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const connectors = [
    ['CONN-WB-MACRO', 'SRC-WB', 'WB_MACRO_SYNC', 'World Bank Macro & Monetary Sync (IDN, USA, CHN, SGP, JPN, DEU)', 'https://api.worldbank.org/v2/country/{iso3}/indicator/{indicator}?format=json&per_page=25', 'YEARLY', 1440, 'IDLE', JSON.stringify({ countries: ['IDN', 'USA', 'CHN', 'SGP', 'JPN', 'DEU'], indicators: ['NY.GDP.MKTP.KD.ZG', 'NY.GDP.MKTP.CD', 'FP.CPI.TOTL.ZG', 'SL.UEM.TOTL.ZS', 'NE.TRD.GNFS.ZS', 'FI.RES.TOTL.CD', 'FR.INR.RINR'] })],
    ['CONN-FX-ECB', 'SRC-FX', 'ECB_FX_SYNC', 'Frankfurter / ECB Daily & Monthly FX Reference Sync (USD, EUR, SGD, JPY, CNY vs IDR)', 'https://api.frankfurter.app/{range}?from=USD&to=IDR,EUR,SGD,JPY,CNY', 'DAILY', 360, 'IDLE', JSON.stringify({ base: 'USD', targets: ['IDR', 'EUR', 'SGD', 'JPY', 'CNY'] })],
    ['CONN-BPS-REG', 'SRC-BPS', 'BPS_REGIONAL_BRIDGE', 'BPS Nasional, Kalimantan Selatan & Kota Banjarbaru Bridge', 'https://webapi.bps.go.id/v1/api/list/domain/{bps_area_code}', 'MONTHLY', 1440, 'NEEDS_CONFIG', JSON.stringify({ envKey: 'BPS_WEBAPI_KEY', supportsVerifiedManualInput: true, regions: ['0000', '6300', '6372'] })],
    ['CONN-BI-MON', 'SRC-BI', 'BI_MONETARY_MANUAL', 'Bank Indonesia Policy Rate, JISDOR & M2 Importer', 'manual://bank-indonesia-jisdor-birate', 'MONTHLY', 1440, 'NEEDS_CONFIG', JSON.stringify({ supportsVerifiedManualInput: true, indicators: ['BI_RATE', 'IDN_M2_GROWTH', 'IDN_FX_RESERVES_MANUAL'] })],
    ['CONN-COMM-TRADE', 'SRC-EIA', 'COMMODITY_TRADE_IMPORT', 'Commodity Benchmark & Trade Intelligence Importer (Oil, Coal, CPO, Nickel, Gold, Rice)', 'manual://commodity-benchmarks', 'MONTHLY', 720, 'NEEDS_CONFIG', JSON.stringify({ envKey: 'EIA_API_KEY', supportsVerifiedManualInput: true })],
  ];
  connectors.forEach((c) => insConn.run(...c));

  // Economic Indicator Dictionary (Taxonomy only — values come from verified connectors or verified user import!)
  const insInd = db.prepare(`
    INSERT OR IGNORE INTO economic_indicators (code, name, domain, subdomain, unit, currency, frequency, methodology, formula_code, seasonal_adjusted, source_code, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const indicators = [
    ['GDP_GROWTH_YOY', 'Pertumbuhan PDB Riil (YoY)', 'Macroeconomic', 'Output & Growth', '%', 'NONE', 'YEARLY', 'World Bank / BPS Constant Prices YoY', 'ECON-GDP-001', 0, 'WORLD_BANK', 'Laju pertumbuhan produk domestik bruto riil tahunan atas dasar harga konstan.'],
    ['GDP_NOMINAL_USD', 'PDB Nominal (USD)', 'Macroeconomic', 'Output & Size', 'USD', 'USD', 'YEARLY', 'Current US Dollars GDP', 'ECON-GDP-002', 0, 'WORLD_BANK', 'Nilai total output barang dan jasa akhir dalam USD berjalan.'],
    ['CPI_INFLATION_YOY', 'Inflasi Indeks Harga Konsumen / CPI (YoY)', 'Inflation', 'Headline Inflation', '%', 'NONE', 'YEARLY', 'Consumer Price Index YoY Change', 'ECON-INF-001', 0, 'WORLD_BANK', 'Persentase perubahan indeks harga konsumen secara tahunan (Year-over-Year).'],
    ['CPI_INFLATION_MONTHLY', 'Inflasi IHK Bulanan (MoM / YoY Terverifikasi)', 'Inflation', 'Regional & National CPI', '%', 'NONE', 'MONTHLY', 'BPS IHK MoM/YoY Resmi', 'ECON-INF-002', 0, 'BPS_RI', 'Inflasi bulanan/tahunan tingkat nasional, provinsi (mis. Kalsel), atau kota IHK (mis. Banjarbaru).'],
    ['CORE_INFLATION_YOY', 'Inflasi Inti (Core Inflation YoY)', 'Inflation', 'Underlying Price Pressure', '%', 'NONE', 'MONTHLY', 'IHK di luar harga bergejolak & harga diatur pemerintah', 'ECON-INF-003', 0, 'BPS_RI', 'Mengukur tekanan permintaan persisten tanpa komponen pangan bergejolak & energi subsidi.'],
    ['UNEMPLOYMENT_RATE', 'Tingkat Pengangguran Terbuka (TPT)', 'Labor', 'Employment', '%', 'NONE', 'YEARLY', 'ILO / World Bank / BPS Sakernas Labor Force Ratio', 'ECON-LAB-001', 0, 'WORLD_BANK', 'Persentase angkatan kerja yang belum bekerja terhadap total angkatan kerja.'],
    ['UMP_WAGE_MONTHLY', 'Upah Minimum Provinsi / Kota (UMP/UMK)', 'Labor', 'Wages & Cost', 'IDR/bulan', 'IDR', 'YEARLY', 'Penetapan Resmi Pemerintah Daerah / Kemenaker', 'ECON-LAB-002', 0, 'BPS_RI', 'Standar upah minimum bulanan resmi wilayah operasional (mis. UMP Kalsel / UMK Banjarbaru).'],
    ['TRADE_PCT_GDP', 'Rasio Perdagangan Barang & Jasa (% PDB)', 'Global Trade', 'Trade Openness', '% GDP', 'NONE', 'YEARLY', '(Ekspor + Impor) / PDB', 'ECON-TRD-001', 0, 'WORLD_BANK', 'Tingkat keterbukaan ekonomi terhadap perdagangan internasional.'],
    ['FX_RESERVES_USD', 'Total Cadangan Devisa (Termasuk Emas)', 'FX & External', 'External Buffer', 'USD', 'USD', 'YEARLY', 'Total Reserves International Liquidity', 'ECON-FX-003', 0, 'WORLD_BANK', 'Cadangan devisa resmi bank sentral untuk stabilitas nilai tukar dan kewajiban eksternal.'],
    ['REAL_INTEREST_RATE', 'Suku Bunga Riil', 'Monetary', 'Policy & Real Rate', '%', 'NONE', 'YEARLY', 'Fisher Equation: ((1 + i) / (1 + pi)) - 1', 'ECON-MON-001', 0, 'WORLD_BANK', 'Suku bunga pinjaman/kebijakan yang disesuaikan dengan inflasi berjalan.'],
    ['POLICY_RATE', 'Suku Bunga Kebijakan Bank Sentral (BI Rate / Fed Funds)', 'Monetary', 'Central Bank Policy', '%', 'NONE', 'MONTHLY', 'Official Monetary Policy Target Rate', 'ECON-MON-002', 0, 'BANK_INDONESIA', 'Suku bunga acuan bank sentral yang mengendalikan biaya dana dan transmisi kredit.'],
    ['GOVT_BOND_10Y', 'Imbal Hasil Obligasi Pemerintah 10 Tahun (SBN / UST)', 'Capital Markets', 'Sovereign Yield Curve', '%', 'NONE', 'MONTHLY', 'Benchmark 10Y Sovereign Yield', 'ECON-MKT-001', 0, 'KEMENKEU_APBN', 'Acuan biaya modal bebas risiko jangka panjang dan persepsi risiko fiskal.'],
    ['FX_USD_IDR', 'Nilai Tukar USD / IDR (Spot Referensi)', 'FX & External', 'Exchange Rate', 'IDR per USD', 'IDR', 'DAILY', 'ECB / Frankfurter Cross Reference Rate', 'ECON-FX-001', 0, 'FRANKFURTER_ECB', 'Kurs spot Dolar AS terhadap Rupiah Indonesia untuk valuasi biaya impor & utang valas.'],
    ['FX_EUR_IDR', 'Nilai Tukar EUR / IDR', 'FX & External', 'Exchange Rate', 'IDR per EUR', 'IDR', 'DAILY', 'ECB / Frankfurter Direct Reference Rate', 'ECON-FX-001', 0, 'FRANKFURTER_ECB', 'Kurs spot Euro terhadap Rupiah Indonesia.'],
    ['FX_SGD_IDR', 'Nilai Tukar SGD / IDR', 'FX & External', 'Exchange Rate', 'IDR per SGD', 'IDR', 'DAILY', 'ECB / Frankfurter Cross Reference Rate', 'ECON-FX-001', 0, 'FRANKFURTER_ECB', 'Kurs spot Dolar Singapura terhadap Rupiah Indonesia.'],
    ['FX_JPY_IDR', 'Nilai Tukar JPY / IDR', 'FX & External', 'Exchange Rate', 'IDR per JPY', 'IDR', 'DAILY', 'ECB / Frankfurter Cross Reference Rate', 'ECON-FX-001', 0, 'FRANKFURTER_ECB', 'Kurs spot Yen Jepang terhadap Rupiah Indonesia (penting untuk impor mesin/otomotif).'],
    ['FX_CNY_IDR', 'Nilai Tukar CNY / IDR', 'FX & External', 'Exchange Rate', 'IDR per CNY', 'IDR', 'DAILY', 'ECB / Frankfurter Cross Reference Rate', 'ECON-FX-001', 0, 'FRANKFURTER_ECB', 'Kurs spot Yuan Tiongkok terhadap Rupiah (mitra dagang & bahan baku industri terbesar).'],
    ['COMM_BRENT_OIL', 'Harga Minyak Mentah Brent', 'Commodities', 'Energy', 'USD/bbl', 'USD', 'MONTHLY', 'ICE Brent Benchmark (Impor/EIA/Manual Terverifikasi)', null, 0, 'EIA_COMTRADE', 'Acuan harga minyak global yang memengaruhi subsidi energi, logistik, dan bahan kimia.'],
    ['COMM_COAL', 'Harga Batu Bara Acuan / Newcastle', 'Commodities', 'Energy', 'USD/MT', 'USD', 'MONTHLY', 'Thermal Coal Benchmark (Impor Terverifikasi)', null, 0, 'EIA_COMTRADE', 'Komoditas ekspor utama Kalimantan Selatan & pembangkit listrik domestik.'],
    ['COMM_CPO', 'Harga Minyak Sawit Mentah (CPO)', 'Commodities', 'Agriculture', 'USD/MT', 'USD', 'MONTHLY', 'CPO FOB Malaysia/Indonesia Benchmark', null, 0, 'EIA_COMTRADE', 'Komoditas perkebunan utama Kalimantan & bahan baku biodiesel/pangan.'],
    ['COMM_NICKEL', 'Harga Nikel LME', 'Commodities', 'Industrial Metals', 'USD/MT', 'USD', 'MONTHLY', 'LME Nickel Cash/3M Benchmark', null, 0, 'EIA_COMTRADE', 'Komoditas kunci ekosistem baterai EV & hilirisasi mineral Indonesia.'],
    ['COMM_GOLD', 'Harga Emas Dunia', 'Commodities', 'Precious Metals', 'USD/oz', 'USD', 'MONTHLY', 'LBMA Gold Spot Benchmark', null, 0, 'EIA_COMTRADE', 'Aset safe-haven terhadap inflasi, risiko geopolitik, dan pelemahan mata uang.'],
    ['COMM_RICE', 'Harga Beras Referensi Nasional / Daerah', 'Commodities', 'Food Security', 'IDR/kg', 'IDR', 'MONTHLY', 'Panel Harga Pangan / BPS Terverifikasi', null, 0, 'BPS_RI', 'Penggerak utama inflasi kelompok makanan bergejolak dan biaya tenaga kerja riil.'],
    ['PMI_MANUFACTURING', 'PMI Manufaktur (Purchasing Managers Index)', 'Macroeconomic', 'Leading Activity', 'Index (50=Neutral)', 'NONE', 'MONTHLY', 'S&P Global / BI Prompt Manufacturing Index', null, 1, 'BANK_INDONESIA', 'Indikator dini ekspansi (>50) atau kontraksi (<50) sektor industri manufaktur.'],
    ['PDRB_GROWTH_YOY', 'Pertumbuhan PDRB Daerah (YoY)', 'Regional Economy', 'Sub-National Output', '%', 'NONE', 'YEARLY', 'BPS PDRB Atas Dasar Harga Konstan Daerah', 'ECON-GDP-001', 0, 'BPS_RI', 'Laju pertumbuhan ekonomi tingkat Provinsi (mis. Kalimantan Selatan) dan Kabupaten/Kota (mis. Banjarbaru).'],
  ];
  indicators.forEach((ind) => insInd.run(...ind));

  // Macro-to-Business Transmission Channels (Explicit classification separating Economic Relationship vs Correlation vs Assumption)
  const insChan = db.prepare(`
    INSERT OR IGNORE INTO economic_transmission_channels (code, macro_variable, enterprise_domain, target_metric, channel_mechanism, elasticity_coeff, lag_months, direction, classification)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const channels = [
    ['TRN-FX-COGS', 'USD/IDR Spot (+1%)', 'Procurement & Financial Accounting', 'COGS Bahan Baku Impor', 'Depresiasi Rupiah langsung menaikkan biaya landed cost bahan baku & suku cadang impor (pass-through kontrak valas).', 0.42, 1, 'POSITIVE', 'ECONOMIC_RELATIONSHIP'],
    ['TRN-FX-DEBT', 'USD/IDR Spot (+1%)', 'Treasury & Cash Liquidity', 'Beban Utang Valas & Saldo Kas USD', 'Revaluasi kewajiban valas (translation loss) vs kenaikan nilai kas USD di neraca.', 0.35, 0, 'POSITIVE', 'ECONOMIC_RELATIONSHIP'],
    ['TRN-RATE-DEBT', 'BI Rate / Suku Bunga (+100 bps)', 'Treasury & Leases (PSAK 73)', 'Beban Bunga Floating & IBR Sewa', 'Kenaikan BI Rate menaikkan biaya pinjaman bunga mengambang dan diskonto IBR kontrak sewa baru.', 0.85, 2, 'POSITIVE', 'ECONOMIC_RELATIONSHIP'],
    ['TRN-INF-OPEX', 'Inflasi IHK (+1% YoY)', 'Cost Accounting & Budget Control', 'Biaya Tenaga Kerja & Jasa Umum', 'Tekanan biaya hidup mendorong penyesuaian upah berkala, tarif utilitas, dan biaya kontrak vendor.', 0.65, 3, 'POSITIVE', 'MODEL_CAUSAL_ESTIMATE'],
    ['TRN-OIL-LOG', 'Harga Minyak Brent / Solar (+10%)', 'Procurement & Supply Chain', 'Biaya Angkut & Logistik Inbound/Outbound', 'Surcharge BBM pada kontrak pengiriman antar-pulau & operasional armada distribusi.', 0.28, 1, 'POSITIVE', 'ECONOMIC_RELATIONSHIP'],
    ['TRN-GDP-REV', 'Pertumbuhan PDB / Permintaan (+1%)', 'Executive & Revenue Operations', 'Volume Penjualan & Pendapatan', 'Ekspansi permintaan agregat korporat dan konsumsi domestik menaikkan utilisasi kapasitas.', 1.15, 2, 'POSITIVE', 'STATISTICAL_CORRELATION'],
    ['TRN-TAX-EBT', 'Efektivitas Laba Sebelum Pajak', 'Tax Compliance (Indonesia PPh 22%)', 'Kewajiban PPh Badan', 'Perubahan margin akibat guncangan makro secara otomatis menyesuaikan proyeksi PPh Badan Pasal 17 (22%).', 0.22, 0, 'POSITIVE', 'ECONOMIC_RELATIONSHIP'],
  ];
  channels.forEach((ch) => insChan.run(...ch));

  // Preset Economic Scenarios (Explicitly marked SCENARIO_ASSUMPTION — never presented as actuals)
  const insScen = db.prepare(`
    INSERT OR IGNORE INTO economic_scenarios (id, code, name, regime, description, shocks_json, classification, is_preset, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'SCENARIO_ASSUMPTION', 1, 'SYSTEM', ?)
  `);
  const now = new Date().toISOString();
  const scenarios = [
    ['SCN-BASE', 'ECON-BASE', 'Baseline Consensus (Stabilitas Terjaga)', 'BASE_CASE', 'Pertumbuhan moderat, inflasi dalam sasaran BI, kurs stabil tanpa guncangan eksternal.', JSON.stringify({ gdpGrowthDeltaPct: 0.0, cpiDeltaPct: 0.0, biRateDeltaBps: 0, usdIdrDeltaPct: 0.0, oilDeltaPct: 0.0, wageDeltaPct: 3.5 }), now],
    ['SCN-OPT', 'ECON-OPT', 'Optimistic Expansion (Pertumbuhan & Pelonggaran)', 'OPTIMISTIC', 'Permintaan domestik & ekspor kuat, penurunan suku bunga acuan 50 bps, penguatan tipis Rupiah.', JSON.stringify({ gdpGrowthDeltaPct: 1.2, cpiDeltaPct: -0.5, biRateDeltaBps: -50, usdIdrDeltaPct: -2.5, oilDeltaPct: -5.0, wageDeltaPct: 4.5 }), now],
    ['SCN-STAG', 'ECON-STAG', 'Stagflation & Supply Shock', 'STAGFLATION_SHOCK', 'Lonjakan harga energi +25%, inflasi naik +2.2%, suku bunga naik +100 bps, perlambatan permintaan -1.5%.', JSON.stringify({ gdpGrowthDeltaPct: -1.5, cpiDeltaPct: 2.2, biRateDeltaBps: 100, usdIdrDeltaPct: 6.5, oilDeltaPct: 25.0, wageDeltaPct: 6.0 }), now],
    ['SCN-FX', 'ECON-FX-CRISIS', 'Currency & Tight Liquidity Shock (Depresiasi Rupiah +12%)', 'CURRENCY_CRISIS', 'Arus modal keluar menekan USD/IDR +12%, BI menaikkan suku bunga +150 bps untuk stabilisasi.', JSON.stringify({ gdpGrowthDeltaPct: -1.0, cpiDeltaPct: 1.6, biRateDeltaBps: 150, usdIdrDeltaPct: 12.0, oilDeltaPct: 10.0, wageDeltaPct: 4.0 }), now],
    ['SCN-COMM', 'ECON-COMM-BOOM', 'Commodity Boom (Kalimantan Resource Upside)', 'COMMODITY_BOOM', 'Lonjakan permintaan komoditas energi & agribisnis (+18%) mengerek ekspor & PDRB wilayah Kalimantan.', JSON.stringify({ gdpGrowthDeltaPct: 1.5, cpiDeltaPct: 0.8, biRateDeltaBps: 25, usdIdrDeltaPct: -3.5, oilDeltaPct: 18.0, wageDeltaPct: 5.5 }), now],
  ];
  scenarios.forEach((s) => insScen.run(...s));

  // Economic Research Methodology Library (Verified Reference Catalog)
  const insDoc = db.prepare(`
    INSERT OR IGNORE INTO economic_research_docs (id, code, title, domain, author_org, publish_year, summary, methodology_note, source_url, is_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const docs = [
    ['DOC-01', 'RES-MON-FISHER', 'Transmisi Suku Bunga Kebijakan & Persamaan Fisher Riil', 'Monetary Policy', 'Bank Indonesia & BIS Research', 2024, 'Kerangka analisis bagaimana perubahan BI Rate memengaruhi suku bunga perbankan, biaya pinjaman korporasi, dan suku bunga riil.', 'Real Rate = ((1 + Nominal) / (1 + Inflation)) - 1; lag transmisi kredit 1-3 kuartal.', 'https://www.bi.go.id/id/fungsi-utama/moneter/transmisi-kebijakan-moneter/default.aspx'],
    ['DOC-02', 'RES-CPI-BPS', 'Metodologi Penghitungan Indeks Harga Konsumen (IHK) & Inflasi Daerah', 'Inflation & Regional', 'Badan Pusat Statistik (BPS)', 2024, 'Pedoman resmi pengumpulan harga konsumen di kota-kota IHK termasuk Kota Banjarbaru dan Kota Banjarmasin menggunakan formula Laspeyres termodifikasi.', 'Tahun dasar 2022=100; memisahkan Inflasi Inti, Harga Bergejolak, dan Administered Prices.', 'https://www.bps.go.id/subject/3/inflasi.html'],
    ['DOC-03', 'RES-FX-EXPOSURE', 'Manajemen Eksposur Nilai Tukar Korporasi (Transaction vs Translation)', 'FX & Treasury', 'IMF & IFRS IAS 21 Guidelines', 2025, 'Perbedaan dampak arus kas kontraktual valas jangka pendek (transaction) dan revaluasi posisi neraca (translation) atas USD/IDR.', 'Net FX Exposure = (Valas Asset + Valas Revenue) - (Valas Debt + Valas COGS).', 'https://data.imf.org'],
    ['DOC-04', 'RES-METRIC-CAUSAL', 'Korelasi vs Kausalitas dalam Ekonometrika Bisnis Terapan', 'Econometrics', 'EIOS Quantitative Methodology Standard', 2026, 'Standar pelaporan ketat untuk mencegah kesesatan logika (correlation ≠ causation) dalam regresi deret waktu makro-ke-korporasi.', 'Memisahkan uji Granger precedence, OLS multivariat, dan asumsi struktural skenario.', 'https://otexts.com/fpp3/'],
    ['DOC-05', 'RES-KALSEL-PDRB', 'Struktur Ekonomi Regional Kalimantan Selatan & Koridor Banjarbaru', 'Regional Intelligence', 'BPS Provinsi Kalimantan Selatan', 2025, 'Profil struktural PDRB Kalimantan Selatan menurut lapangan usaha (Pertambangan, Perkebunan, Perdagangan, Jasa Pemerintahan).', 'Observasi aktual hanya dimasukkan dari rilis BPS Kalsel/Banjarbaru atau impor pengguna terverifikasi.', 'https://kalsel.bps.go.id'],
  ];
  docs.forEach((d) => insDoc.run(...d));
}
