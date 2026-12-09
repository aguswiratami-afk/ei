import { db } from './db.ts';

export function normalizeCanonicalName(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\b(pt|tbk|cv|inc|ltd|corp|llc|group|holding|persero)\b\.?/gi, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export const ONTOLOGY_ENTITY_TYPES_CATALOG = [
  // 1. Geographic
  ['GEOGRAPHIC', 'WORLD', 'World / Global', '#0284c7', 'Ekonomi global dan koridor perdagangan internasional.'],
  ['GEOGRAPHIC', 'REGION', 'Region', '#0369a1', 'Kawasan ekonomi makro seperti ASEAN dan Asia Pasifik.'],
  ['GEOGRAPHIC', 'COUNTRY', 'Country', '#0ea5e9', 'Negara berdaulat dengan kebijakan moneter dan fiskal sendiri.'],
  ['GEOGRAPHIC', 'PROVINCE', 'Province', '#38bdf8', 'Entitas administratif tingkat provinsi (mis. Kalimantan Selatan 6300).'],
  ['GEOGRAPHIC', 'REGENCY', 'Regency', '#0284c7', 'Kabupaten dengan basis produksi komoditas dan PDRB regional.'],
  ['GEOGRAPHIC', 'CITY', 'City', '#0369a1', 'Kota pusat distribusi, tenaga kerja, dan konsumsi (mis. Banjarbaru 6372).'],
  ['GEOGRAPHIC', 'ECONOMIC_ZONE', 'Economic Zone', '#06b6d4', 'Kawasan Ekonomi Khusus (KEK) & klaster industri.'],
  ['GEOGRAPHIC', 'TRADE_ZONE', 'Trade Zone', '#0891b2', 'Zona perdagangan bebas, pelabuhan ekspor, dan perjanjian dagang.'],
  // 2. Economic
  ['ECONOMIC', 'GDP', 'GDP / Output', '#6366f1', 'Produk Domestik Bruto dan pertumbuhan output agregat.'],
  ['ECONOMIC', 'INFLATION', 'Inflation / CPI', '#8b5cf6', 'Indeks Harga Konsumen dan tekanan biaya umum.'],
  ['ECONOMIC', 'INTEREST_RATE', 'Interest Rate', '#7c3aed', 'Suku bunga acuan bank sentral dan biaya dana.'],
  ['ECONOMIC', 'FX', 'Exchange Rate (FX)', '#4f46e5', 'Kurs valuta asing terhadap Rupiah.'],
  ['ECONOMIC', 'TRADE_BALANCE', 'Trade Balance', '#4338ca', 'Neraca perdagangan ekspor-impor.'],
  ['ECONOMIC', 'MONEY_SUPPLY', 'Money Supply (M2)', '#6366f1', 'Likuiditas uang beredar dalam sistem perbankan.'],
  ['ECONOMIC', 'EMPLOYMENT', 'Employment / Labor', '#8b5cf6', 'Serapan tenaga kerja dan indeks upah.'],
  ['ECONOMIC', 'PURCHASING_POWER', 'Purchasing Power', '#7c3aed', 'Daya beli riil rumah tangga dan konsumsi.'],
  ['ECONOMIC', 'PRODUCTIVITY', 'Productivity', '#4f46e5', 'Output per tenaga kerja dan unit labor cost.'],
  // 3. Industry
  ['INDUSTRY', 'INDUSTRY', 'Industry', '#0d9488', 'Klasifikasi industri utama operasional perusahaan.'],
  ['INDUSTRY', 'SUB_INDUSTRY', 'Sub-Industry', '#14b8a6', 'Segmen turunan spesifik industri.'],
  ['INDUSTRY', 'SECTOR', 'Sector', '#0f766e', 'Sektor ekonomi makro (Primer, Sekunder, Tersier).'],
  ['INDUSTRY', 'MARKET', 'Market', '#10b981', 'Pasar tujuan penjualan dan dinamika permintaan.'],
  ['INDUSTRY', 'VALUE_CHAIN', 'Value Chain', '#059669', 'Rantai nilai hulu ke hilir dari bahan baku ke pelanggan.'],
  ['INDUSTRY', 'BUSINESS_MODEL', 'Business Model', '#047857', 'Struktur monetisasi, margin, dan perputaran modal.'],
  // 4. Commodity
  ['COMMODITY', 'ENERGY', 'Energy Commodity', '#d97706', 'Minyak mentah, gas alam, batu bara, dan kelistrikan.'],
  ['COMMODITY', 'METALS', 'Industrial Metals', '#b45309', 'Nikel, tembaga, baja, dan aluminium industri.'],
  ['COMMODITY', 'AGRICULTURE', 'Agriculture', '#ca8a04', 'Komoditas pangan strategis dan bahan baku agrikultur.'],
  ['COMMODITY', 'PLANTATION', 'Plantation', '#eab308', 'CPO sawit, karet, dan hasil perkebunan ekspor.'],
  ['COMMODITY', 'PRECIOUS_METALS', 'Precious Metals', '#f59e0b', 'Emas dan aset lindung nilai.'],
  ['COMMODITY', 'INDUSTRIAL_MATERIALS', 'Industrial Materials', '#ea580c', 'Resin, petrokimia, semen, dan kemasan industri.'],
  // 5. Corporate
  ['CORPORATE', 'HOLDING', 'Holding Company', '#2563eb', 'Entitas induk grup usaha terhubung ke EIOS.'],
  ['CORPORATE', 'COMPANY', 'Company / Legal Entity', '#1d4ed8', 'Entitas hukum operasional.'],
  ['CORPORATE', 'SUBSIDIARY', 'Subsidiary', '#3b82f6', 'Anak perusahaan terkonsolidasi.'],
  ['CORPORATE', 'BUSINESS_UNIT', 'Business Unit', '#60a5fa', 'Unit lini bisnis dan pusat laba.'],
  ['CORPORATE', 'BRANCH', 'Branch / Plant', '#2563eb', 'Pabrik atau cabang regional.'],
  ['CORPORATE', 'SUPPLIER', 'Supplier / Vendor', '#db2777', 'Pemasok bahan baku, energi, dan logistik.'],
  ['CORPORATE', 'CUSTOMER', 'Customer Segment', '#ec4899', 'Segmen pembeli B2B maupun ritel.'],
  ['CORPORATE', 'COMPETITOR', 'Competitor', '#f43f5e', 'Pesaing pasar langsung.'],
  ['CORPORATE', 'INVESTOR', 'Investor / Lender', '#be185d', 'Pemegang saham, kreditur perbankan, dan investor institusional.'],
  // 6. Financial
  ['FINANCIAL', 'REVENUE', 'Revenue', '#16a34a', 'Pendapatan usaha kotor & bersih.'],
  ['FINANCIAL', 'COGS', 'COGS', '#15803d', 'Harga pokok penjualan dan biaya produksi langsung.'],
  ['FINANCIAL', 'OPEX', 'OPEX', '#22c55e', 'Beban operasional distribusi, gaji, dan administrasi.'],
  ['FINANCIAL', 'EBITDA', 'EBITDA', '#10b981', 'Laba operasi sebelum bunga, pajak, dan amortisasi.'],
  ['FINANCIAL', 'CASH_FLOW', 'Cash Flow', '#059669', 'Arus kas operasional dan arus kas bebas.'],
  ['FINANCIAL', 'DEBT', 'Debt Facility', '#dc2626', 'Fasilitas kredit modal kerja dan investasi.'],
  ['FINANCIAL', 'ASSET', 'Fixed / ROU Asset', '#0284c7', 'Aset tetap dan aset hak guna PSAK 116.'],
  ['FINANCIAL', 'LIABILITY', 'Liability', '#ef4444', 'Kewajiban jangka pendek dan panjang.'],
  ['FINANCIAL', 'EQUITY', 'Equity', '#0d9488', 'Ekuitas pemegang saham dan saldo laba.'],
  ['FINANCIAL', 'BUDGET', 'Budget Envelope', '#2563eb', 'Pagu anggaran terotorisasi per cost center.'],
  // 7. Event
  ['EVENT', 'MONETARY_POLICY_EVENT', 'Monetary Policy Event', '#dc2626', 'Keputusan RDG BI Rate dan Federal Reserve FOMC.'],
  ['EVENT', 'FISCAL_POLICY_EVENT', 'Fiscal Policy Event', '#e11d48', 'Perubahan tarif pajak, subsidi energi, atau belanja negara.'],
  ['EVENT', 'GEOPOLITICAL_EVENT', 'Geopolitical Event', '#be123c', 'Konflik geopolitik, sanksi dagang, dan disrupsi rute laut.'],
  ['EVENT', 'COMMODITY_SHOCK', 'Commodity Shock', '#ea580c', 'Lonjakan tajam atau kejatuhan pasokan komoditas global.'],
  ['EVENT', 'FINANCIAL_CRISIS', 'Financial Crisis', '#9f1239', 'Tekanan likuiditas perbankan dan krisis kredit sistemik.'],
  ['EVENT', 'NATURAL_DISASTER', 'Natural Disaster', '#b91c1c', 'Bencana alam yang mengganggu tambang, kebun, atau logistik.'],
  ['EVENT', 'REGULATORY_CHANGE', 'Regulatory Change', '#c026d3', 'Regulasi TKDN, DMO, karbon, atau standar PSAK baru.'],
  ['EVENT', 'SUPPLY_CHAIN_DISRUPTION', 'Supply Chain Disruption', '#f97316', 'Kemacetan pelabuhan, kelangkaan kontainer, atau kegagalan vendor.'],
  // 8. Data
  ['DATA', 'DATASET', 'Dataset', '#475569', 'Kumpulan data terstruktur ekonomi dan operasional.'],
  ['DATA', 'INDICATOR', 'Indicator', '#64748b', 'Indikator deret waktu resmi (World Bank, BPS, BI).'],
  ['DATA', 'OBSERVATION', 'Observation', '#94a3b8', 'Titik amatan historis terverifikasi.'],
  ['DATA', 'SOURCE', 'Data Source', '#334155', 'Sumber otoritatif eksternal maupun internal.'],
  ['DATA', 'RESEARCH_REPORT', 'Research Report', '#475569', 'Laporan riset dan analisis kuantitatif.'],
  ['DATA', 'MODEL', 'Quantitative Model', '#0ea5e9', 'Model ekonometrika, transmisi, atau sensitivitas.'],
  ['DATA', 'FORECAST', 'Forecast Series', '#38bdf8', 'Proyeksi out-of-sample berinterval kepercayaan.'],
  ['DATA', 'SCENARIO', 'Economic Scenario', '#8b5cf6', 'Skenario simulasi makro dari Scenario Lab.'],
  ['DATA', 'CALCULATION', 'Calculation Engine', '#06b6d4', 'Rumus perhitungan teraudit EIOS.'],
] as const;

export const CONTROLLED_RELATIONSHIP_TYPES = [
  ['LOCATED_IN', 'Located In', 'SPATIAL', 0, 1, 'Menunjukkan lokasi geografis entitas berada di wilayah tertentu.'],
  ['BELONGS_TO', 'Belongs To', 'OWNERSHIP', 0, 1, 'Keanggotaan hierarki dalam grup, sektor, atau klaster.'],
  ['PART_OF', 'Part Of', 'SPATIAL', 0, 1, 'Hubungan bagian-ke-keseluruhan struktural.'],
  ['PRODUCES', 'Produces', 'SUPPLY_CHAIN', 0, 1, 'Entitas atau industri memproduksi barang/komoditas tertentu.'],
  ['CONSUMES', 'Consumes', 'SUPPLY_CHAIN', 0, 1, 'Entitas atau industri mengonsumsi input produksi/energi.'],
  ['IMPORTS', 'Imports', 'SUPPLY_CHAIN', 0, 1, 'Ketergantungan pengadaan barang/komoditas impor lintas negara.'],
  ['EXPORTS', 'Exports', 'MARKET', 0, 1, 'Aliran penjualan ekspor ke negara atau zona perdagangan.'],
  ['SUPPLIES', 'Supplies', 'SUPPLY_CHAIN', 0, 1, 'Pemasok menyalurkan bahan baku atau jasa ke perusahaan.'],
  ['PURCHASES_FROM', 'Purchases From', 'SUPPLY_CHAIN', 0, 1, 'Hubungan pembelian kontraktual atau PO aktif ke pemasok.'],
  ['SELLS_TO', 'Sells To', 'MARKET', 0, 1, 'Penjualan produk/jasa kepada segmen pelanggan atau pasar.'],
  ['COMPETES_WITH', 'Competes With', 'MARKET', 0, 0, 'Persaingan pangsa pasar antar pelaku industri.'],
  ['DEPENDS_ON', 'Depends On', 'SUPPLY_CHAIN', 0, 1, 'Ketergantungan operasional atau struktural kritis.'],
  ['EXPOSED_TO', 'Exposed To', 'FINANCIAL', 0, 1, 'Eksposur risiko langsung terhadap kurs, komoditas, atau negara.'],
  ['INFLUENCES', 'Influences', 'MARKET', 0, 1, 'Pengaruh arah kebijakan atau kondisi makro terhadap variabel lain.'],
  ['CORRELATES_WITH', 'Correlates With', 'MEASUREMENT', 0, 0, 'Asosiasi statistik terukur tanpa klaim kausalitas langsung.'],
  ['TRANSMITS_THROUGH', 'Transmits Through', 'FINANCIAL', 0, 1, 'Menyalurkan guncangan melalui jalur transmisi spesifik.'],
  ['MEASURED_BY', 'Measured By', 'MEASUREMENT', 0, 1, 'Konsep ekonomi atau kinerja diukur oleh indikator/metrik resmi.'],
  ['DERIVED_FROM', 'Derived From', 'MEASUREMENT', 0, 1, 'Metrik atau proyeksi diturunkan dari dataset/model tertentu.'],
  ['PREDICTED_BY', 'Predicted By', 'MEASUREMENT', 0, 1, 'Variabel diproyeksikan oleh model atau skenario spesifik.'],
  ['AFFECTED_BY', 'Affected By', 'FINANCIAL', 0, 1, 'Akun keuangan terpengaruh perubahan variabel atau peristiwa.'],
  ['REGULATED_BY', 'Regulated By', 'REGULATORY', 1, 1, 'Aktivitas diatur oleh otoritas, regulasi, atau kebijakan resmi.'],
  ['OWNS', 'Owns', 'OWNERSHIP', 0, 1, 'Kepemilikan ekuitas induk atas anak perusahaan atau aset.'],
  ['FINANCES', 'Finances', 'FINANCIAL', 0, 1, 'Kreditur atau fasilitas utang membiayai entitas atau CAPEX.'],
  ['INVESTS_IN', 'Invests In', 'OWNERSHIP', 0, 1, 'Alokasi investasi modal pada aset, proyek, atau perusahaan.'],
  ['CAUSES', 'Causes (Evidenced)', 'CAUSAL_EVIDENCED', 1, 1, 'Hubungan kausal wajib disertai metodologi & bukti empiris.'],
] as const;

export function seedOntologyGraphMetadata() {
  const now = new Date().toISOString();

  // 1. Seed 8-Domain Entity Types
  const insType = db.prepare(`
    INSERT OR IGNORE INTO ontology_entity_types (id, domain_category, subtype_code, subtype_name, color_hex, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const [dom, code, name, hex, desc] of ONTOLOGY_ENTITY_TYPES_CATALOG) {
    insType.run(`OET-${code}`, dom, code, name, hex, desc);
  }

  // 2. Seed Controlled Relationship Registry
  const insRelType = db.prepare(`
    INSERT OR IGNORE INTO ontology_relationship_types (type_code, label, category, requires_evidence, is_directed, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const [code, label, cat, reqEv, dir, desc] of CONTROLLED_RELATIONSHIP_TYPES) {
    insRelType.run(code, label, cat, reqEv, dir, desc);
  }

  // 3. Seed Sources & Evidences
  const insSrc = db.prepare(`
    INSERT OR IGNORE INTO ontology_sources (id, source_code, name, authority_type, reliability_score, url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insSrc.run('OSRC-BI', 'BANK_INDONESIA', 'Bank Indonesia Monetary & FX Registry', 'Central Bank', 0.98, 'https://www.bi.go.id', now);
  insSrc.run('OSRC-BPS', 'BPS_STATISTICS', 'Badan Pusat Statistik (BPS)', 'National Statistics Agency', 0.97, 'https://webapi.bps.go.id', now);
  insSrc.run('OSRC-WB', 'WORLD_BANK_V2', 'World Bank Open Data API v2', 'Multilateral Institution', 0.96, 'https://api.worldbank.org', now);
  insSrc.run('OSRC-ERP', 'EIOS_INTERNAL_ERP', 'EIOS General Ledger, Procurement & Treasury', 'Enterprise Ledger', 0.99, 'internal://eios/ledger', now);
  insSrc.run('OSRC-TRADE', 'TRADE_COMMODITY', 'Global Commodity & Maritime Trade Desk', 'Market Intelligence', 0.91, 'https://www.worldbank.org/commodities', now);

  const insEv = db.prepare(`
    INSERT OR IGNORE INTO ontology_evidence (id, evidence_code, title, methodology, statistical_summary, source_id, confidence_score, valid_date, created_by_role, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CHIEF_ECONOMIST', ?)
  `);
  insEv.run(
    'OEV-MONETARY-PASS',
    'EVID-BI-RATE-TX',
    'Transmisi Kenaikan BI Rate ke Suku Bunga Kredit Modal Kerja',
    'Panel Vector Autoregression (PVAR) & Treasury Debt Schedule Audit',
    'Beta pass-through = 0.72x dengan lag 1-2 kuartal pada fasilitas utang floating.',
    'OSRC-BI',
    0.92,
    '2026-10-01',
    now
  );
  insEv.run(
    'OEV-FX-IMPORT',
    'EVID-FX-COGS-TX',
    'Dampak Depresiasi USD/IDR terhadap Landed Cost Bahan Baku Impor',
    'ERP Purchase Order Invoice Audit & OLS Elasticities',
    '35% komponen bahan baku manufaktur berkorelasi USD dengan r = 0.89 (p < 0.01).',
    'OSRC-ERP',
    0.94,
    '2026-11-15',
    now
  );
  insEv.run(
    'OEV-SUP-CONC',
    'EVID-PROC-CONC',
    'Audit Konsentrasi Pemasok Strategis (>40% Spend Share)',
    'Procurement YTD Spend Concentration Matrix & SLA Review',
    'Top-2 pemasok menguasai 58% pasokan energi & baja/resin.',
    'OSRC-ERP',
    0.95,
    '2026-12-01',
    now
  );

  // 4. Seed Canonical Knowledge Graph Entities across ALL 8 Domains
  const insEnt = db.prepare(`
    INSERT OR IGNORE INTO ontology_entities (
      id, canonical_id, entity_code, name, normalized_name, domain_category,
      subtype_code, country_iso3, region_code, source_table, source_record_id,
      confidence, status, metadata_json, created_by_role, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, 'SYSTEM', ?, ?)
  `);

  const insAlias = db.prepare(`
    INSERT OR IGNORE INTO ontology_entity_aliases (
      id, canonical_entity_id, alias_name, normalized_alias, match_method, confidence, created_by_role, created_at
    ) VALUES (?, ?, ?, ?, 'SEED_CANONICAL', 1.0, 'SYSTEM', ?)
  `);

  const seedEntities: Array<{
    id: string;
    code: string;
    name: string;
    domain: string;
    subtype: string;
    country?: string;
    region?: string;
    srcTable?: string;
    srcId?: string;
    meta?: Record<string, any>;
    aliases?: string[];
  }> = [
    // Geographic
    { id: 'GEO-WORLD', code: 'GEO-GLOBAL', name: 'Global Economy', domain: 'GEOGRAPHIC', subtype: 'WORLD', aliases: ['World Economy'] },
    { id: 'GEO-ASEAN', code: 'GEO-ASEAN', name: 'ASEAN Trade Bloc', domain: 'GEOGRAPHIC', subtype: 'REGION', region: 'ASEAN', aliases: ['Southeast Asia'] },
    { id: 'GEO-IDN', code: 'GEO-IDN', name: 'Indonesia', domain: 'GEOGRAPHIC', subtype: 'COUNTRY', country: 'IDN', region: 'IDN-NAT', srcTable: 'economic_countries', srcId: 'IDN', aliases: ['Republik Indonesia', 'NKRI'] },
    { id: 'GEO-CHN', code: 'GEO-CHN', name: 'China', domain: 'GEOGRAPHIC', subtype: 'COUNTRY', country: 'CHN', srcTable: 'economic_countries', srcId: 'CHN', aliases: ['PRC', 'Tiongkok'] },
    { id: 'GEO-USA', code: 'GEO-USA', name: 'United States', domain: 'GEOGRAPHIC', subtype: 'COUNTRY', country: 'USA', srcTable: 'economic_countries', srcId: 'USA', aliases: ['Amerika Serikat', 'US'] },
    { id: 'GEO-IDN-KS', code: 'GEO-6300', name: 'Kalimantan Selatan', domain: 'GEOGRAPHIC', subtype: 'PROVINCE', country: 'IDN', region: 'IDN-KS', srcTable: 'economic_regions', srcId: 'IDN-KS', aliases: ['Kalsel', 'Provinsi Kalimantan Selatan'] },
    { id: 'GEO-IDN-BJB', code: 'GEO-6372', name: 'Kota Banjarbaru', domain: 'GEOGRAPHIC', subtype: 'CITY', country: 'IDN', region: 'IDN-KS-BJB', srcTable: 'economic_regions', srcId: 'IDN-KS-BJB', aliases: ['Banjarbaru', 'BPS 6372'] },
    { id: 'GEO-ZONE-SEA', code: 'GEO-PORT-SG', name: 'Selat Malaka & Asia Trade Corridor', domain: 'GEOGRAPHIC', subtype: 'TRADE_ZONE', region: 'ASEAN' },

    // Economic
    { id: 'ECON-GDP-IDN', code: 'ECON-GDP', name: 'GDP Growth (Indonesia)', domain: 'ECONOMIC', subtype: 'GDP', country: 'IDN', srcTable: 'economic_indicators', srcId: 'IDN_GDP_YOY', aliases: ['Pertumbuhan PDB'] },
    { id: 'ECON-CPI-IDN', code: 'ECON-INF', name: 'Inflation (CPI YoY)', domain: 'ECONOMIC', subtype: 'INFLATION', country: 'IDN', srcTable: 'economic_indicators', srcId: 'IDN_CPI_YOY', aliases: ['Inflasi IHK', 'IHK'] },
    { id: 'ECON-IR-BI', code: 'ECON-BIRATE', name: 'BI Rate (Policy Rate)', domain: 'ECONOMIC', subtype: 'INTEREST_RATE', country: 'IDN', srcTable: 'economic_indicators', srcId: 'IDN_BI_RATE', aliases: ['BI7DRR', 'Suku Bunga BI'] },
    { id: 'ECON-FX-USDIDR', code: 'ECON-USDIDR', name: 'USD/IDR Exchange Rate', domain: 'ECONOMIC', subtype: 'FX', country: 'IDN', srcTable: 'economic_indicators', srcId: 'FX_USD_IDR', aliases: ['Kurs Rupiah', 'USDIDR'] },
    { id: 'ECON-LBR-UMP', code: 'ECON-LABOR', name: 'Industrial Wage & Employment', domain: 'ECONOMIC', subtype: 'EMPLOYMENT', country: 'IDN', srcTable: 'economic_indicators', srcId: 'IDN_UMP_GROWTH', aliases: ['Upah Minimum', 'UMP'] },
    { id: 'ECON-PPWR', code: 'ECON-PPWR', name: 'Domestic Purchasing Power', domain: 'ECONOMIC', subtype: 'PURCHASING_POWER', country: 'IDN' },

    // Industry
    { id: 'IND-MFG', code: 'IND-MFG', name: 'Manufacturing Sector', domain: 'INDUSTRY', subtype: 'INDUSTRY', srcTable: 'industry_exposures', srcId: 'MANUFACTURING', aliases: ['Manufaktur Industri'] },
    { id: 'IND-ENE', code: 'IND-ENERGY', name: 'Energy & Power Sector', domain: 'INDUSTRY', subtype: 'SECTOR', srcTable: 'industry_exposures', srcId: 'ENERGY' },
    { id: 'IND-LOG', code: 'IND-LOGISTICS', name: 'Maritime Freight & Logistics', domain: 'INDUSTRY', subtype: 'VALUE_CHAIN', srcTable: 'industry_exposures', srcId: 'LOGISTICS' },
    { id: 'IND-RTL', code: 'IND-RETAIL', name: 'Consumer & Retail Market', domain: 'INDUSTRY', subtype: 'MARKET', srcTable: 'industry_exposures', srcId: 'RETAIL' },

    // Commodity
    { id: 'CMD-OIL', code: 'CMD-BRENT', name: 'Crude Oil (Brent)', domain: 'COMMODITY', subtype: 'ENERGY', srcTable: 'economic_indicators', srcId: 'BRENT_OIL', aliases: ['Minyak Mentah', 'Brent Oil'] },
    { id: 'CMD-COAL', code: 'CMD-COAL', name: 'Thermal Coal (Newcastle / Kalimantan)', domain: 'COMMODITY', subtype: 'ENERGY', country: 'IDN', srcTable: 'economic_indicators', srcId: 'COAL_NEWCASTLE', aliases: ['Batu Bara'] },
    { id: 'CMD-NICKEL', code: 'CMD-NICKEL', name: 'Industrial Nickel & Metals', domain: 'COMMODITY', subtype: 'METALS', country: 'IDN' },
    { id: 'CMD-CPO', code: 'CMD-CPO', name: 'Crude Palm Oil (CPO)', domain: 'COMMODITY', subtype: 'PLANTATION', country: 'IDN', aliases: ['Sawit CPO'] },
    { id: 'CMD-RESIN', code: 'CMD-PETRO', name: 'Imported Petrochemical Resin & Steel', domain: 'COMMODITY', subtype: 'INDUSTRIAL_MATERIALS' },

    // Corporate (Linked to EIOS legal_entities & suppliers)
    { id: 'CORP-HLD', code: 'ENT-HOLDING', name: 'PT Nusantara Holding Industri Tbk', domain: 'CORPORATE', subtype: 'HOLDING', country: 'IDN', srcTable: 'legal_entities', srcId: 'ENT-HLD', aliases: ['Nusantara Holding', 'Nusantara Group'] },
    { id: 'CORP-MFG', code: 'ENT-MFG', name: 'PT Nusantara Manufaktur Presisi', domain: 'CORPORATE', subtype: 'SUBSIDIARY', country: 'IDN', region: 'IDN-KS-BJB', srcTable: 'legal_entities', srcId: 'ENT-MFG', aliases: ['Nusantara Manufaktur'] },
    { id: 'CORP-LOG', code: 'ENT-LOG', name: 'PT Nusantara Logistik Maritim', domain: 'CORPORATE', subtype: 'SUBSIDIARY', country: 'IDN', srcTable: 'legal_entities', srcId: 'ENT-LOG', aliases: ['Nusantara Logistik'] },
    { id: 'CORP-SUP-CHM', code: 'SUP-CHEM-01', name: 'Sinopec / Regional Petrochem Import', domain: 'CORPORATE', subtype: 'SUPPLIER', country: 'CHN', meta: { spendSharePct: 34 } },
    { id: 'CORP-SUP-ENE', code: 'SUP-COAL-01', name: 'PT Kaltim Borneo Energi', domain: 'CORPORATE', subtype: 'SUPPLIER', country: 'IDN', region: 'IDN-KS', meta: { spendSharePct: 24 }, aliases: ['Kaltim Borneo Energi'] },
    { id: 'CORP-SUP-HIST', code: 'SUP-HIST-01', name: 'Legacy Coal & Packaging Vendor (2022-2024)', domain: 'CORPORATE', subtype: 'SUPPLIER', country: 'IDN' },
    { id: 'CORP-CUST-DOM', code: 'CUST-B2B-IDN', name: 'Domestic Industrial & FMCG Buyers', domain: 'CORPORATE', subtype: 'CUSTOMER', country: 'IDN' },
    { id: 'CORP-LEND-SYND', code: 'INV-BANK-SYND', name: 'Bank Mandiri & Sindikasi Kredit Korporasi', domain: 'CORPORATE', subtype: 'INVESTOR', country: 'IDN' },

    // Financial Entities
    { id: 'FIN-REV', code: 'FIN-REVENUE', name: 'Consolidated Revenue', domain: 'FINANCIAL', subtype: 'REVENUE', srcTable: 'sensitivity_outputs', srcId: 'SOUT-REV' },
    { id: 'FIN-COGS', code: 'FIN-COGS', name: 'Cost of Goods Sold (COGS)', domain: 'FINANCIAL', subtype: 'COGS', srcTable: 'sensitivity_outputs', srcId: 'SOUT-COGS' },
    { id: 'FIN-OPEX', code: 'FIN-OPEX', name: 'Operating Expenses (OPEX)', domain: 'FINANCIAL', subtype: 'OPEX', srcTable: 'sensitivity_outputs', srcId: 'SOUT-OPEX' },
    { id: 'FIN-EBITDA', code: 'FIN-EBITDA', name: 'Consolidated EBITDA', domain: 'FINANCIAL', subtype: 'EBITDA', srcTable: 'sensitivity_outputs', srcId: 'SOUT-EBITDA' },
    { id: 'FIN-OCF', code: 'FIN-OCF', name: 'Operating Cash Flow & Liquidity', domain: 'FINANCIAL', subtype: 'CASH_FLOW', srcTable: 'sensitivity_outputs', srcId: 'SOUT-OCF' },
    { id: 'FIN-DEBT', code: 'FIN-DEBT', name: 'Floating-Rate Debt Facilities', domain: 'FINANCIAL', subtype: 'DEBT', srcTable: 'debt_facilities', srcId: 'DEBT-01' },
    { id: 'FIN-BUD', code: 'FIN-BUDGET', name: 'Annual OPEX & COGS Budgets', domain: 'FINANCIAL', subtype: 'BUDGET', srcTable: 'budgets', srcId: 'ALL' },

    // Event Entities
    { id: 'EVT-FED-BI', code: 'EVT-MON-2026', name: 'Tightening Rate Cycle & Higher-for-Longer', domain: 'EVENT', subtype: 'MONETARY_POLICY_EVENT' },
    { id: 'EVT-RED-SEA', code: 'EVT-GEO-SHIP', name: 'Maritime Route & Freight Disruption', domain: 'EVENT', subtype: 'SUPPLY_CHAIN_DISRUPTION' },
    { id: 'EVT-REG-TKDN', code: 'EVT-REG-IDN', name: 'Regulasi TKDN & Pajak Karbon Industri', domain: 'EVENT', subtype: 'REGULATORY_CHANGE', country: 'IDN' },

    // Data & Model Entities
    { id: 'DATA-IND-FX', code: 'DATA-OBS-FX', name: 'ECB & BI Daily FX Time-Series', domain: 'DATA', subtype: 'INDICATOR', srcTable: 'economic_indicators', srcId: 'FX_USD_IDR' },
    { id: 'DATA-MOD-TMAP', code: 'MOD-TRANSMAP', name: 'Macro Transmission Map Model', domain: 'DATA', subtype: 'MODEL', srcTable: 'transmission_models', srcId: 'TMOD-MAIN' },
    { id: 'DATA-MOD-SENS', code: 'MOD-SENSITIVITY', name: 'Sensitivity Matrix Engine v2.3.0', domain: 'DATA', subtype: 'MODEL', srcTable: 'sensitivity_models', srcId: 'MOD-SENS-MAIN' },
    { id: 'DATA-SCN-STAG', code: 'SCN-STAGFLATION', name: 'Scenario: Stagflation Stress Test', domain: 'DATA', subtype: 'SCENARIO', srcTable: 'scenarios', srcId: 'SCN-LAB-STAGFL' },
  ];

  for (const e of seedEntities) {
    const norm = normalizeCanonicalName(e.name);
    insEnt.run(
      e.id,
      e.code,
      e.code,
      e.name,
      norm,
      e.domain,
      e.subtype,
      e.country || null,
      e.region || null,
      e.srcTable || null,
      e.srcId || null,
      0.96,
      JSON.stringify(e.meta || {}),
      now,
      now
    );
    insAlias.run(`OAL-${e.id}-PRIMARY`, e.id, e.name, norm, now);
    for (const al of e.aliases || []) {
      const nAl = normalizeCanonicalName(al);
      if (nAl) {
        insAlias.run(`OAL-${e.id}-${nAl.replace(/\s+/g, '_')}`, e.id, al, nAl, now);
      }
    }
  }

  // Also dynamically sync existing EIOS `legal_entities` & `suppliers` into canonical registry without creating duplicates
  const existingEntities = db.prepare(`SELECT id, code, name, entity_type FROM legal_entities`).all() as any[];
  for (const le of existingEntities) {
    const norm = normalizeCanonicalName(le.name);
    const dup = db.prepare(`SELECT id FROM ontology_entities WHERE source_table = 'legal_entities' AND source_record_id = ?`).get(le.id);
    if (!dup) {
      insEnt.run(
        `CORP-LE-${le.id}`,
        `LE-${le.code}`,
        `LE-${le.code}`,
        le.name,
        norm,
        'CORPORATE',
        le.entity_type === 'HOLDING' ? 'HOLDING' : 'SUBSIDIARY',
        'IDN',
        null,
        'legal_entities',
        le.id,
        0.99,
        JSON.stringify({ code: le.code }),
        now,
        now
      );
    }
  }

  // 5. Seed Rich Temporal Relationships (Active + Historical) across all 8 domains
  const insRel = db.prepare(`
    INSERT OR IGNORE INTO ontology_relationships (
      id, edge_code, source_entity_id, target_entity_id, relationship_type,
      weight, polarity, lag_months, valid_from, valid_to, observed_at,
      source_id, confidence, evidence_id, relationship_status, version_tag,
      methodology_note, metadata_json, created_by_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'v2.0.0', ?, ?, 'SYSTEM', ?)
  `);

  const seedEdges: Array<{
    id: string;
    src: string;
    tgt: string;
    rel: string;
    w: number;
    pol: string;
    lag: number;
    from: string;
    to?: string | null;
    srcOrg: string;
    conf: number;
    ev?: string | null;
    status: 'ACTIVE' | 'HISTORICAL';
    note: string;
  }> = [
    // Geographic hierarchy
    { id: 'ORED-01', src: 'GEO-IDN-BJB', tgt: 'GEO-IDN-KS', rel: 'LOCATED_IN', w: 1.0, pol: 'NEUTRAL', lag: 0, from: '2020-01-01', srcOrg: 'OSRC-BPS', conf: 1.0, status: 'ACTIVE', note: 'Kode Wilayah BPS 6372 bagian dari Provinsi 6300' },
    { id: 'ORED-02', src: 'GEO-IDN-KS', tgt: 'GEO-IDN', rel: 'PART_OF', w: 1.0, pol: 'NEUTRAL', lag: 0, from: '2020-01-01', srcOrg: 'OSRC-BPS', conf: 1.0, status: 'ACTIVE', note: 'Provinsi Kalimantan Selatan bagian dari Indonesia' },
    { id: 'ORED-03', src: 'GEO-IDN', tgt: 'GEO-ASEAN', rel: 'BELONGS_TO', w: 1.0, pol: 'NEUTRAL', lag: 0, from: '2020-01-01', srcOrg: 'OSRC-WB', conf: 1.0, status: 'ACTIVE', note: 'Keanggotaan blok ekonomi ASEAN' },
    { id: 'ORED-04', src: 'GEO-ASEAN', tgt: 'GEO-WORLD', rel: 'PART_OF', w: 1.0, pol: 'NEUTRAL', lag: 0, from: '2020-01-01', srcOrg: 'OSRC-WB', conf: 1.0, status: 'ACTIVE', note: 'Sub-kawasan ekonomi dunia' },

    // Corporate Ownership & Geography
    { id: 'ORED-05', src: 'CORP-HLD', tgt: 'CORP-MFG', rel: 'OWNS', w: 0.98, pol: 'POSITIVE', lag: 0, from: '2021-01-01', srcOrg: 'OSRC-ERP', conf: 0.99, status: 'ACTIVE', note: 'Kepemilikan mayoritas induk atas anak usaha manufaktur' },
    { id: 'ORED-06', src: 'CORP-HLD', tgt: 'CORP-LOG', rel: 'OWNS', w: 0.95, pol: 'POSITIVE', lag: 0, from: '2021-01-01', srcOrg: 'OSRC-ERP', conf: 0.99, status: 'ACTIVE', note: 'Kepemilikan anak usaha logistik maritim' },
    { id: 'ORED-07', src: 'CORP-MFG', tgt: 'GEO-IDN-BJB', rel: 'LOCATED_IN', w: 0.9, pol: 'NEUTRAL', lag: 0, from: '2022-01-01', srcOrg: 'OSRC-ERP', conf: 0.97, status: 'ACTIVE', note: 'Fasilitas operasi regional di Kalimantan Selatan' },
    { id: 'ORED-08', src: 'CORP-MFG', tgt: 'IND-MFG', rel: 'BELONGS_TO', w: 1.0, pol: 'NEUTRAL', lag: 0, from: '2021-01-01', srcOrg: 'OSRC-ERP', conf: 0.98, status: 'ACTIVE', note: 'Klasifikasi industri utama perusahaan' },
    { id: 'ORED-09', src: 'CORP-LOG', tgt: 'IND-LOG', rel: 'BELONGS_TO', w: 1.0, pol: 'NEUTRAL', lag: 0, from: '2021-01-01', srcOrg: 'OSRC-ERP', conf: 0.98, status: 'ACTIVE', note: 'Klasifikasi sektor logistik & angkutan laut' },

    // Supply Chain & Temporal Supplier Transitions (Historical vs Active!)
    { id: 'ORED-10', src: 'CORP-SUP-CHM', tgt: 'CMD-RESIN', rel: 'PRODUCES', w: 0.92, pol: 'POSITIVE', lag: 0, from: '2023-01-01', srcOrg: 'OSRC-TRADE', conf: 0.93, status: 'ACTIVE', note: 'Produsen resin petrokimia impor utama' },
    { id: 'ORED-11', src: 'CORP-SUP-CHM', tgt: 'CORP-MFG', rel: 'SUPPLIES', w: 0.88, pol: 'NEUTRAL', lag: 1, from: '2024-01-01', srcOrg: 'OSRC-ERP', conf: 0.95, ev: 'OEV-SUP-CONC', status: 'ACTIVE', note: 'Kontrak pasokan bahan baku utama aktif (34% spend share)' },
    { id: 'ORED-12', src: 'CORP-MFG', tgt: 'CORP-SUP-CHM', rel: 'PURCHASES_FROM', w: 0.88, pol: 'NEUTRAL', lag: 0, from: '2024-01-01', srcOrg: 'OSRC-ERP', conf: 0.95, status: 'ACTIVE', note: 'PO berulang jangka panjang bahan baku impor' },
    { id: 'ORED-13', src: 'CORP-SUP-ENE', tgt: 'CORP-MFG', rel: 'SUPPLIES', w: 0.78, pol: 'NEUTRAL', lag: 0, from: '2025-01-01', srcOrg: 'OSRC-ERP', conf: 0.94, ev: 'OEV-SUP-CONC', status: 'ACTIVE', note: 'Kontrak pasokan energi batu bara domestik terkini' },
    { id: 'ORED-14', src: 'CORP-SUP-HIST', tgt: 'CORP-MFG', rel: 'SUPPLIES', w: 0.65, pol: 'NEUTRAL', lag: 0, from: '2021-01-01', to: '2024-12-31', srcOrg: 'OSRC-ERP', conf: 0.91, status: 'HISTORICAL', note: 'Hubungan pemasok lama yang telah digantikan pada 2025' },
    { id: 'ORED-15', src: 'CORP-MFG', tgt: 'CMD-RESIN', rel: 'IMPORTS', w: 0.84, pol: 'NEGATIVE', lag: 1, from: '2023-01-01', srcOrg: 'OSRC-ERP', conf: 0.94, ev: 'OEV-FX-IMPORT', status: 'ACTIVE', note: 'Impor material berbasis USD melalui jalur perdagangan China-ASEAN' },
    { id: 'ORED-16', src: 'CORP-MFG', tgt: 'CORP-CUST-DOM', rel: 'SELLS_TO', w: 0.9, pol: 'POSITIVE', lag: 0, from: '2022-01-01', srcOrg: 'OSRC-ERP', conf: 0.96, status: 'ACTIVE', note: 'Penjualan produk industri ke pasar B2B & ritel domestik' },
    { id: 'ORED-17', src: 'GEO-IDN-KS', tgt: 'CMD-COAL', rel: 'EXPORTS', w: 0.93, pol: 'POSITIVE', lag: 0, from: '2021-01-01', srcOrg: 'OSRC-BPS', conf: 0.96, status: 'ACTIVE', note: 'Basis ekspor komoditas energi regional Kalimantan Selatan' },
    { id: 'ORED-18', src: 'IND-MFG', tgt: 'CMD-OIL', rel: 'CONSUMES', w: 0.75, pol: 'NEGATIVE', lag: 1, from: '2021-01-01', srcOrg: 'OSRC-TRADE', conf: 0.90, status: 'ACTIVE', note: 'Konsumsi BBM/energi untuk manufaktur & distribusi' },

    // Economic & Monetary Transmission + Evidenced CAUSES
    { id: 'ORED-19', src: 'EVT-FED-BI', tgt: 'ECON-IR-BI', rel: 'CAUSES', w: 0.91, pol: 'POSITIVE', lag: 1, from: '2023-01-01', srcOrg: 'OSRC-BI', conf: 0.93, ev: 'OEV-MONETARY-PASS', status: 'ACTIVE', note: 'Pengetatan RDG Bank Indonesia menaikkan suku bunga acuan' },
    { id: 'ORED-20', src: 'ECON-IR-BI', tgt: 'FIN-DEBT', rel: 'CAUSES', w: 0.86, pol: 'NEGATIVE', lag: 2, from: '2022-01-01', srcOrg: 'OSRC-BI', conf: 0.92, ev: 'OEV-MONETARY-PASS', status: 'ACTIVE', note: 'Repricing bunga pinjaman mengambang (lag 1-2 kuartal)' },
    { id: 'ORED-21', src: 'ECON-FX-USDIDR', tgt: 'FIN-COGS', rel: 'CAUSES', w: 0.89, pol: 'NEGATIVE', lag: 1, from: '2022-01-01', srcOrg: 'OSRC-ERP', conf: 0.94, ev: 'OEV-FX-IMPORT', status: 'ACTIVE', note: 'Pelemahan IDR langsung menaikkan biaya landed cost material impor' },
    { id: 'ORED-22', src: 'CORP-MFG', tgt: 'ECON-FX-USDIDR', rel: 'EXPOSED_TO', w: 0.87, pol: 'NEGATIVE', lag: 1, from: '2022-01-01', srcOrg: 'OSRC-ERP', conf: 0.94, status: 'ACTIVE', note: 'Eksposur valas impor bahan baku dan kewajiban USD' },
    { id: 'ORED-23', src: 'CORP-MFG', tgt: 'CORP-SUP-CHM', rel: 'DEPENDS_ON', w: 0.82, pol: 'NEUTRAL', lag: 0, from: '2024-01-01', srcOrg: 'OSRC-ERP', conf: 0.95, ev: 'OEV-SUP-CONC', status: 'ACTIVE', note: 'Ketergantungan pasokan tunggal untuk resin grade khusus' },
    { id: 'ORED-24', src: 'ECON-CPI-IDN', tgt: 'ECON-PPWR', rel: 'INFLUENCES', w: 0.78, pol: 'NEGATIVE', lag: 1, from: '2021-01-01', srcOrg: 'OSRC-BPS', conf: 0.89, status: 'ACTIVE', note: 'Inflasi tinggi mengikis daya beli riil konsumen' },
    { id: 'ORED-25', src: 'ECON-PPWR', tgt: 'IND-RTL', rel: 'INFLUENCES', w: 0.82, pol: 'POSITIVE', lag: 1, from: '2021-01-01', srcOrg: 'OSRC-BPS', conf: 0.88, status: 'ACTIVE', note: 'Permintaan pasar ritel mengikuti daya beli rumah tangga' },
    { id: 'ORED-26', src: 'ECON-GDP-IDN', tgt: 'FIN-REV', rel: 'TRANSMITS_THROUGH', w: 0.85, pol: 'POSITIVE', lag: 1, from: '2022-01-01', srcOrg: 'OSRC-WB', conf: 0.90, status: 'ACTIVE', note: 'Pertumbuhan PDB mendorong volume penjualan & pendapatan' },
    { id: 'ORED-27', src: 'CMD-OIL', tgt: 'ECON-CPI-IDN', rel: 'CORRELATES_WITH', w: 0.74, pol: 'POSITIVE', lag: 2, from: '2021-01-01', srcOrg: 'OSRC-TRADE', conf: 0.86, status: 'ACTIVE', note: 'Korelasi statistik historis harga minyak dengan inflasi energi/transportasi' },
    { id: 'ORED-28', src: 'EVT-RED-SEA', tgt: 'IND-LOG', rel: 'AFFECTED_BY', w: 0.83, pol: 'NEGATIVE', lag: 1, from: '2024-01-01', srcOrg: 'OSRC-TRADE', conf: 0.87, status: 'ACTIVE', note: 'Disrupsi rute laut menaikkan tarif kontainer & waktu tunggu impor' },
    { id: 'ORED-29', src: 'CORP-LEND-SYND', tgt: 'CORP-HLD', rel: 'FINANCES', w: 0.91, pol: 'NEUTRAL', lag: 0, from: '2022-01-01', srcOrg: 'OSRC-ERP', conf: 0.97, status: 'ACTIVE', note: 'Fasilitas kredit sindikasi dan modal kerja grup' },
    { id: 'ORED-30', src: 'CORP-HLD', tgt: 'CORP-MFG', rel: 'INVESTS_IN', w: 0.85, pol: 'POSITIVE', lag: 0, from: '2023-01-01', srcOrg: 'OSRC-ERP', conf: 0.96, status: 'ACTIVE', note: 'Belanja modal ekspansi mesin CNC & otomasi' },
    { id: 'ORED-31', src: 'FIN-COGS', tgt: 'FIN-EBITDA', rel: 'AFFECTED_BY', w: 0.94, pol: 'NEGATIVE', lag: 0, from: '2021-01-01', srcOrg: 'OSRC-ERP', conf: 0.99, status: 'ACTIVE', note: 'Kenaikan COGS langsung menekan margin EBITDA' },
    { id: 'ORED-32', src: 'FIN-EBITDA', tgt: 'FIN-OCF', rel: 'TRANSMITS_THROUGH', w: 0.92, pol: 'POSITIVE', lag: 0, from: '2021-01-01', srcOrg: 'OSRC-ERP', conf: 0.98, status: 'ACTIVE', note: 'Konversi EBITDA dikurangi pajak & modal kerja membentuk Operating Cash Flow' },
    { id: 'ORED-33', src: 'CORP-MFG', tgt: 'EVT-REG-TKDN', rel: 'REGULATED_BY', w: 0.77, pol: 'NEUTRAL', lag: 0, from: '2024-01-01', srcOrg: 'OSRC-ERP', conf: 0.92, ev: 'OEV-SUP-CONC', status: 'ACTIVE', note: 'Kepatuhan ambang TKDN minimum & pelaporan emisi' },
    { id: 'ORED-34', src: 'ECON-FX-USDIDR', tgt: 'DATA-IND-FX', rel: 'MEASURED_BY', w: 1.0, pol: 'NEUTRAL', lag: 0, from: '2020-01-01', srcOrg: 'OSRC-BI', conf: 0.99, status: 'ACTIVE', note: 'Diukur harian melalui feed kurs ECB Frankfurter & BI' },
    { id: 'ORED-35', src: 'DATA-MOD-SENS', tgt: 'DATA-IND-FX', rel: 'DERIVED_FROM', w: 0.95, pol: 'NEUTRAL', lag: 0, from: '2025-01-01', srcOrg: 'OSRC-ERP', conf: 0.96, status: 'ACTIVE', note: 'Matriks sensitivitas mengonsumsi deret waktu kurs terverifikasi' },
    { id: 'ORED-36', src: 'FIN-EBITDA', tgt: 'DATA-SCN-STAG', rel: 'PREDICTED_BY', w: 0.89, pol: 'NON_LINEAR', lag: 3, from: '2026-01-01', srcOrg: 'OSRC-ERP', conf: 0.90, status: 'ACTIVE', note: 'Simulasi skenario Stagflasi memproyeksikan tekanan margin 12-36 bulan' },
  ];

  for (const e of seedEdges) {
    insRel.run(
      e.id,
      `EDGE-${e.id}`,
      e.src,
      e.tgt,
      e.rel,
      e.w,
      e.pol,
      e.lag,
      e.from,
      e.to || null,
      now,
      e.srcOrg,
      e.conf,
      e.ev || null,
      e.status,
      e.note,
      JSON.stringify({ seeded: true }),
      now
    );
  }

  // 6. Seed Entity Attributes & Versions
  const insAttr = db.prepare(`
    INSERT OR IGNORE INTO ontology_attributes (id, entity_id, attr_key, attr_value, unit, as_of_date, source_id)
    VALUES (?, ?, ?, ?, ?, '2026-12-01', 'OSRC-ERP')
  `);
  insAttr.run('OATR-1', 'CORP-MFG', 'import_content_pct', '35', '%');
  insAttr.run('OATR-2', 'CORP-MFG', 'floating_debt_ratio', '60', '%');
  insAttr.run('OATR-3', 'GEO-IDN-BJB', 'bps_region_code', '6372', 'BPS Code');
  insAttr.run('OATR-4', 'CORP-SUP-CHM', 'supplier_concentration_share', '34', '%');

  db.prepare(`
    INSERT OR IGNORE INTO ontology_graph_versions (id, version_tag, description, node_count, edge_count, created_by_role, created_at)
    VALUES ('OGV-100', 'v1.0.0', 'Baseline Graph 2021-2024 (termasuk pemasok historis)', 41, 30, 'SYSTEM', '2025-01-15T00:00:00.000Z')
  `).run();
  db.prepare(`
    INSERT OR IGNORE INTO ontology_graph_versions (id, version_tag, description, node_count, edge_count, created_by_role, created_at)
    VALUES ('OGV-200', 'v2.0.0', 'Unified Temporal Economic Knowledge Graph (8 Domains + Cross-Module Bridge)', 45, 36, 'CFO', ?)
  `).run(now);
}
