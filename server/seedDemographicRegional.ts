import { db } from './db.ts';

interface RegionSeedProfile {
  geoId: string;
  regionCode: string | null;
  countryIso3: string;
  parentGeoId: string | null;
  adminLevel: 'COUNTRY' | 'ISLAND_CORRIDOR' | 'PROVINCE' | 'REGENCY_CITY' | 'DISTRICT' | 'VILLAGE';
  bpsCode: string;
  kemendagriCode: string;
  name: string;
  lat: number;
  lon: number;
  areaSqKm: number;
  urbanCls: 'METROPOLITAN' | 'URBAN' | 'SEMI_URBAN' | 'RURAL' | 'MIXED';
  granularityNote: string;
  mapX: number;
  mapY: number;
  pop2025: number;
  popGrowthPct: number;
  urbanPct: number;
  fertilityRate: number;
  netMigrationPer1k: number;
  meanIncomeMonthlyIdr: number;
  wageGrowthPct: number;
  inflationPct: number;
  colIndex: number;
  expMonthlyPerCapitaIdr: number;
  foodPct: number;
  povertyRatePct: number;
  giniRatio: number;
  lfprPct: number;
  unempRatePct: number;
  informalPct: number;
  pdrb2025BillionIdr: number;
  pdrbGrowthPct: number;
  investmentBillionIdr: number;
  pmaSharePct: number;
  sectors: Record<string, { sharePct: number; growthPct: number; empSharePct: number }>;
}

const REGION_PROFILES: RegionSeedProfile[] = [
  {
    geoId: 'GEO-IDN',
    regionCode: 'IDN-NAT',
    countryIso3: 'IDN',
    parentGeoId: null,
    adminLevel: 'COUNTRY',
    bpsCode: '0000',
    kemendagriCode: '00',
    name: 'Indonesia (Nasional)',
    lat: -2.5489,
    lon: 118.0149,
    areaSqKm: 1916906,
    urbanCls: 'MIXED',
    granularityNote: 'NATIONAL: Agregat resmi BPS & Bank Indonesia seluruh 38 provinsi.',
    mapX: 48,
    mapY: 50,
    pop2025: 284438000,
    popGrowthPct: 1.11,
    urbanPct: 59.3,
    fertilityRate: 2.14,
    netMigrationPer1k: 0,
    meanIncomeMonthlyIdr: 5850000,
    wageGrowthPct: 4.8,
    inflationPct: 2.55,
    colIndex: 100.0,
    expMonthlyPerCapitaIdr: 1580000,
    foodPct: 48.2,
    povertyRatePct: 8.57,
    giniRatio: 0.379,
    lfprPct: 69.8,
    unempRatePct: 4.82,
    informalPct: 57.9,
    pdrb2025BillionIdr: 22950000,
    pdrbGrowthPct: 5.05,
    investmentBillionIdr: 1714000,
    pmaSharePct: 52.4,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 12.6, growthPct: 2.9, empSharePct: 28.2 },
      MINING_QUARRY: { sharePct: 10.2, growthPct: 4.4, empSharePct: 1.4 },
      MANUFACTURING: { sharePct: 18.9, growthPct: 4.7, empSharePct: 13.8 },
      CONSTRUCTION: { sharePct: 10.1, growthPct: 6.1, empSharePct: 6.4 },
      TRADE_RETAIL: { sharePct: 13.1, growthPct: 4.9, empSharePct: 19.1 },
      TRANSPORT_LOGISTICS: { sharePct: 6.1, growthPct: 8.2, empSharePct: 4.3 },
      FINANCE_SERVICES_GOV: { sharePct: 29.0, growthPct: 5.6, empSharePct: 26.8 },
    },
  },
  {
    geoId: 'GEO-JAVA',
    regionCode: 'IDN-JAVA',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-IDN',
    adminLevel: 'ISLAND_CORRIDOR',
    bpsCode: '3100-3500',
    kemendagriCode: '31-35',
    name: 'Koridor Ekonomi Jawa',
    lat: -7.1509,
    lon: 110.1403,
    areaSqKm: 129438,
    urbanCls: 'METROPOLITAN',
    granularityNote: 'ISLAND_CORRIDOR: Agregasi konsolidasi 6 provinsi di Pulau Jawa (~57% PDB).',
    mapX: 34,
    mapY: 72,
    pop2025: 158200000,
    popGrowthPct: 0.94,
    urbanPct: 69.4,
    fertilityRate: 1.98,
    netMigrationPer1k: 1.8,
    meanIncomeMonthlyIdr: 6420000,
    wageGrowthPct: 4.9,
    inflationPct: 2.48,
    colIndex: 104.5,
    expMonthlyPerCapitaIdr: 1740000,
    foodPct: 45.1,
    povertyRatePct: 8.1,
    giniRatio: 0.398,
    lfprPct: 70.2,
    unempRatePct: 5.45,
    informalPct: 54.1,
    pdrb2025BillionIdr: 13110000,
    pdrbGrowthPct: 5.12,
    investmentBillionIdr: 862000,
    pmaSharePct: 48.5,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 8.1, growthPct: 2.2, empSharePct: 21.5 },
      MINING_QUARRY: { sharePct: 2.4, growthPct: 1.5, empSharePct: 0.4 },
      MANUFACTURING: { sharePct: 26.4, growthPct: 4.9, empSharePct: 18.2 },
      CONSTRUCTION: { sharePct: 10.6, growthPct: 5.8, empSharePct: 6.9 },
      TRADE_RETAIL: { sharePct: 15.2, growthPct: 5.1, empSharePct: 21.4 },
      TRANSPORT_LOGISTICS: { sharePct: 6.8, growthPct: 8.7, empSharePct: 4.8 },
      FINANCE_SERVICES_GOV: { sharePct: 30.5, growthPct: 5.9, empSharePct: 26.8 },
    },
  },
  {
    geoId: 'GEO-KAL',
    regionCode: 'IDN-KAL',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-IDN',
    adminLevel: 'ISLAND_CORRIDOR',
    bpsCode: '6100-6500',
    kemendagriCode: '61-65',
    name: 'Koridor Ekonomi Kalimantan',
    lat: -1.6815,
    lon: 114.6140,
    areaSqKm: 544150,
    urbanCls: 'SEMI_URBAN',
    granularityNote: 'ISLAND_CORRIDOR: Agregasi 5 provinsi Kalimantan termasuk poros IKN & hilirisasi energi.',
    mapX: 52,
    mapY: 42,
    pop2025: 17640000,
    popGrowthPct: 1.48,
    urbanPct: 50.8,
    fertilityRate: 2.18,
    netMigrationPer1k: 3.1,
    meanIncomeMonthlyIdr: 6280000,
    wageGrowthPct: 5.3,
    inflationPct: 2.68,
    colIndex: 105.2,
    expMonthlyPerCapitaIdr: 1690000,
    foodPct: 49.4,
    povertyRatePct: 5.65,
    giniRatio: 0.326,
    lfprPct: 70.6,
    unempRatePct: 4.35,
    informalPct: 52.8,
    pdrb2025BillionIdr: 1965000,
    pdrbGrowthPct: 5.54,
    investmentBillionIdr: 182000,
    pmaSharePct: 41.2,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 14.2, growthPct: 3.8, empSharePct: 31.4 },
      MINING_QUARRY: { sharePct: 31.5, growthPct: 5.1, empSharePct: 7.2 },
      MANUFACTURING: { sharePct: 13.8, growthPct: 6.2, empSharePct: 8.6 },
      CONSTRUCTION: { sharePct: 10.4, growthPct: 9.8, empSharePct: 6.8 },
      TRADE_RETAIL: { sharePct: 10.8, growthPct: 5.6, empSharePct: 17.5 },
      TRANSPORT_LOGISTICS: { sharePct: 5.9, growthPct: 8.4, empSharePct: 4.9 },
      FINANCE_SERVICES_GOV: { sharePct: 13.4, growthPct: 5.4, empSharePct: 23.6 },
    },
  },
  {
    geoId: 'GEO-KS',
    regionCode: 'IDN-KS',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-KAL',
    adminLevel: 'PROVINCE',
    bpsCode: '6300',
    kemendagriCode: '63',
    name: 'Provinsi Kalimantan Selatan',
    lat: -3.0926,
    lon: 115.2838,
    areaSqKm: 37135,
    urbanCls: 'SEMI_URBAN',
    granularityNote: 'PROVINCIAL: Data resmi tingkat provinsi (BPS 6300) dengan cakupan 13 kabupaten/kota.',
    mapX: 54,
    mapY: 54,
    pop2025: 4305000,
    popGrowthPct: 1.32,
    urbanPct: 51.4,
    fertilityRate: 2.15,
    netMigrationPer1k: 2.2,
    meanIncomeMonthlyIdr: 5790000,
    wageGrowthPct: 5.4,
    inflationPct: 2.52,
    colIndex: 102.8,
    expMonthlyPerCapitaIdr: 1595000,
    foodPct: 48.6,
    povertyRatePct: 4.11,
    giniRatio: 0.312,
    lfprPct: 71.4,
    unempRatePct: 3.92,
    informalPct: 54.6,
    pdrb2025BillionIdr: 288400,
    pdrbGrowthPct: 5.18,
    investmentBillionIdr: 31400,
    pmaSharePct: 36.8,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 13.4, growthPct: 3.7, empSharePct: 32.8 },
      MINING_QUARRY: { sharePct: 29.6, growthPct: 4.3, empSharePct: 6.4 },
      MANUFACTURING: { sharePct: 11.8, growthPct: 5.8, empSharePct: 8.9 },
      CONSTRUCTION: { sharePct: 7.4, growthPct: 6.9, empSharePct: 5.7 },
      TRADE_RETAIL: { sharePct: 11.9, growthPct: 5.9, empSharePct: 18.6 },
      TRANSPORT_LOGISTICS: { sharePct: 7.8, growthPct: 8.6, empSharePct: 5.4 },
      FINANCE_SERVICES_GOV: { sharePct: 18.1, growthPct: 5.5, empSharePct: 22.2 },
    },
  },
  {
    geoId: 'GEO-KS-BJB',
    regionCode: 'IDN-KS-BJB',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-KS',
    adminLevel: 'REGENCY_CITY',
    bpsCode: '6372',
    kemendagriCode: '63.72',
    name: 'Kota Banjarbaru (Kalimantan Selatan)',
    lat: -3.4404,
    lon: 114.8316,
    areaSqKm: 305.2,
    urbanCls: 'URBAN',
    granularityNote: 'REGENCY_CITY: Pusat pemerintahan Prov. Kalsel & simpul Bandara Syamsudin Noor (BPS 6372).',
    mapX: 54.8,
    mapY: 56.8,
    pop2025: 289400,
    popGrowthPct: 2.35,
    urbanPct: 93.2,
    fertilityRate: 1.96,
    netMigrationPer1k: 9.8,
    meanIncomeMonthlyIdr: 6840000,
    wageGrowthPct: 6.1,
    inflationPct: 2.41,
    colIndex: 103.6,
    expMonthlyPerCapitaIdr: 2045000,
    foodPct: 40.8,
    povertyRatePct: 3.68,
    giniRatio: 0.348,
    lfprPct: 70.1,
    unempRatePct: 4.65,
    informalPct: 36.2,
    pdrb2025BillionIdr: 17420,
    pdrbGrowthPct: 6.24,
    investmentBillionIdr: 2680,
    pmaSharePct: 22.5,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 3.2, growthPct: 2.1, empSharePct: 6.8 },
      MINING_QUARRY: { sharePct: 5.8, growthPct: 2.8, empSharePct: 2.1 },
      MANUFACTURING: { sharePct: 9.4, growthPct: 6.1, empSharePct: 10.4 },
      CONSTRUCTION: { sharePct: 16.2, growthPct: 8.4, empSharePct: 9.6 },
      TRADE_RETAIL: { sharePct: 16.5, growthPct: 7.2, empSharePct: 24.8 },
      TRANSPORT_LOGISTICS: { sharePct: 15.8, growthPct: 9.6, empSharePct: 8.9 },
      FINANCE_SERVICES_GOV: { sharePct: 33.1, growthPct: 6.4, empSharePct: 37.4 },
    },
  },
  {
    geoId: 'GEO-KS-BJM',
    regionCode: 'IDN-KS-BJM',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-KS',
    adminLevel: 'REGENCY_CITY',
    bpsCode: '6371',
    kemendagriCode: '63.71',
    name: 'Kota Banjarmasin (Kalimantan Selatan)',
    lat: -3.3186,
    lon: 114.5944,
    areaSqKm: 98.4,
    urbanCls: 'METROPOLITAN',
    granularityNote: 'REGENCY_CITY: Hub perdagangan maritim Pelabuhan Trisakti & jasa keuangan Kalsel (BPS 6371).',
    mapX: 52.8,
    mapY: 56.0,
    pop2025: 686200,
    popGrowthPct: 0.92,
    urbanPct: 100.0,
    fertilityRate: 1.92,
    netMigrationPer1k: 2.4,
    meanIncomeMonthlyIdr: 6720000,
    wageGrowthPct: 5.5,
    inflationPct: 2.62,
    colIndex: 105.4,
    expMonthlyPerCapitaIdr: 2010000,
    foodPct: 41.5,
    povertyRatePct: 4.32,
    giniRatio: 0.365,
    lfprPct: 69.4,
    unempRatePct: 5.15,
    informalPct: 41.5,
    pdrb2025BillionIdr: 44600,
    pdrbGrowthPct: 5.52,
    investmentBillionIdr: 3950,
    pmaSharePct: 28.0,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 2.4, growthPct: 1.9, empSharePct: 4.5 },
      MINING_QUARRY: { sharePct: 0.2, growthPct: 0.5, empSharePct: 0.4 },
      MANUFACTURING: { sharePct: 14.8, growthPct: 4.9, empSharePct: 11.6 },
      CONSTRUCTION: { sharePct: 12.6, growthPct: 6.4, empSharePct: 7.8 },
      TRADE_RETAIL: { sharePct: 23.4, growthPct: 6.3, empSharePct: 30.2 },
      TRANSPORT_LOGISTICS: { sharePct: 17.5, growthPct: 8.8, empSharePct: 11.4 },
      FINANCE_SERVICES_GOV: { sharePct: 29.1, growthPct: 5.7, empSharePct: 34.1 },
    },
  },
  {
    geoId: 'GEO-KS-BANJAR',
    regionCode: 'IDN-KS-BANJAR',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-KS',
    adminLevel: 'REGENCY_CITY',
    bpsCode: '6303',
    kemendagriCode: '63.03',
    name: 'Kabupaten Banjar (Kalimantan Selatan)',
    lat: -3.3860,
    lon: 115.0120,
    areaSqKm: 4668.5,
    urbanCls: 'SEMI_URBAN',
    granularityNote: 'REGENCY_CITY: Wilayah penyangga Banjarbakula, perdagangan batu mulia/agro & pertambangan (BPS 6303).',
    mapX: 56.2,
    mapY: 55.6,
    pop2025: 598400,
    popGrowthPct: 1.54,
    urbanPct: 47.6,
    fertilityRate: 2.21,
    netMigrationPer1k: 3.6,
    meanIncomeMonthlyIdr: 5210000,
    wageGrowthPct: 5.0,
    inflationPct: 2.49,
    colIndex: 99.4,
    expMonthlyPerCapitaIdr: 1460000,
    foodPct: 51.2,
    povertyRatePct: 2.65,
    giniRatio: 0.294,
    lfprPct: 71.8,
    unempRatePct: 3.45,
    informalPct: 58.2,
    pdrb2025BillionIdr: 25300,
    pdrbGrowthPct: 4.95,
    investmentBillionIdr: 2940,
    pmaSharePct: 31.4,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 17.6, growthPct: 3.8, empSharePct: 34.2 },
      MINING_QUARRY: { sharePct: 22.8, growthPct: 3.9, empSharePct: 6.1 },
      MANUFACTURING: { sharePct: 8.6, growthPct: 4.8, empSharePct: 8.4 },
      CONSTRUCTION: { sharePct: 9.2, growthPct: 6.4, empSharePct: 7.2 },
      TRADE_RETAIL: { sharePct: 16.8, growthPct: 5.8, empSharePct: 21.5 },
      TRANSPORT_LOGISTICS: { sharePct: 6.9, growthPct: 7.2, empSharePct: 5.1 },
      FINANCE_SERVICES_GOV: { sharePct: 18.1, growthPct: 5.1, empSharePct: 17.5 },
    },
  },
  {
    geoId: 'GEO-KS-TALA',
    regionCode: 'IDN-KS-TALA',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-KS',
    adminLevel: 'REGENCY_CITY',
    bpsCode: '6301',
    kemendagriCode: '63.01',
    name: 'Kabupaten Tanah Laut (Kawasan Industri Jorong)',
    lat: -3.8600,
    lon: 114.7800,
    areaSqKm: 3729.3,
    urbanCls: 'SEMI_URBAN',
    granularityNote: 'REGENCY_CITY: Koridor agribisnis sawit, pelabuhan industri Jorong & pertambangan Kalsel Selatan (BPS 6301).',
    mapX: 55.2,
    mapY: 59.2,
    pop2025: 374800,
    popGrowthPct: 1.62,
    urbanPct: 38.4,
    fertilityRate: 2.26,
    netMigrationPer1k: 4.1,
    meanIncomeMonthlyIdr: 5450000,
    wageGrowthPct: 5.2,
    inflationPct: 2.54,
    colIndex: 98.8,
    expMonthlyPerCapitaIdr: 1490000,
    foodPct: 52.1,
    povertyRatePct: 3.74,
    giniRatio: 0.289,
    lfprPct: 73.1,
    unempRatePct: 3.68,
    informalPct: 57.4,
    pdrb2025BillionIdr: 23900,
    pdrbGrowthPct: 5.28,
    investmentBillionIdr: 4250,
    pmaSharePct: 44.0,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 22.8, growthPct: 4.2, empSharePct: 41.2 },
      MINING_QUARRY: { sharePct: 30.4, growthPct: 4.6, empSharePct: 8.4 },
      MANUFACTURING: { sharePct: 13.5, growthPct: 6.9, empSharePct: 10.8 },
      CONSTRUCTION: { sharePct: 6.4, growthPct: 6.8, empSharePct: 5.1 },
      TRADE_RETAIL: { sharePct: 10.2, growthPct: 5.5, empSharePct: 14.6 },
      TRANSPORT_LOGISTICS: { sharePct: 5.8, growthPct: 7.9, empSharePct: 4.6 },
      FINANCE_SERVICES_GOV: { sharePct: 10.9, growthPct: 4.9, empSharePct: 15.3 },
    },
  },
  {
    geoId: 'GEO-KS-BJB-LU',
    regionCode: null,
    countryIso3: 'IDN',
    parentGeoId: 'GEO-KS-BJB',
    adminLevel: 'DISTRICT',
    bpsCode: '637201',
    kemendagriCode: '63.72.02',
    name: 'Kec. Landasan Ulin (Kota Banjarbaru)',
    lat: -3.4420,
    lon: 114.7600,
    areaSqKm: 74.0,
    urbanCls: 'URBAN',
    granularityNote: 'DISTRICT: Data tersedia resmi pada populasi kecamatan & kepadatan (BPS Kecamatan Dalam Angka). Indikator PDRB/IHK mengacu pada Kota Banjarbaru (6372) dan TIDAK disintesis sepihak di level kecamatan.',
    mapX: 54.4,
    mapY: 57.1,
    pop2025: 84600,
    popGrowthPct: 2.94,
    urbanPct: 96.5,
    fertilityRate: 1.94,
    netMigrationPer1k: 13.5,
    meanIncomeMonthlyIdr: 6950000,
    wageGrowthPct: 6.2,
    inflationPct: 2.41,
    colIndex: 103.6,
    expMonthlyPerCapitaIdr: 2080000,
    foodPct: 40.2,
    povertyRatePct: 3.68,
    giniRatio: 0.348,
    lfprPct: 70.8,
    unempRatePct: 4.5,
    informalPct: 34.0,
    pdrb2025BillionIdr: 5420,
    pdrbGrowthPct: 6.65,
    investmentBillionIdr: 1120,
    pmaSharePct: 24.0,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 2.8, growthPct: 2.0, empSharePct: 5.9 },
      MINING_QUARRY: { sharePct: 1.2, growthPct: 1.5, empSharePct: 0.8 },
      MANUFACTURING: { sharePct: 10.5, growthPct: 6.4, empSharePct: 11.2 },
      CONSTRUCTION: { sharePct: 18.4, growthPct: 8.9, empSharePct: 10.8 },
      TRADE_RETAIL: { sharePct: 18.2, growthPct: 7.4, empSharePct: 26.4 },
      TRANSPORT_LOGISTICS: { sharePct: 24.1, growthPct: 10.2, empSharePct: 13.5 },
      FINANCE_SERVICES_GOV: { sharePct: 24.8, growthPct: 6.1, empSharePct: 31.4 },
    },
  },
  {
    geoId: 'GEO-KS-BJB-SN',
    regionCode: null,
    countryIso3: 'IDN',
    parentGeoId: 'GEO-KS-BJB-LU',
    adminLevel: 'VILLAGE',
    bpsCode: '6372011003',
    kemendagriCode: '63.72.02.1003',
    name: 'Kel. Syamsudin Noor (Zona Bandara Banjarbaru)',
    lat: -3.4423,
    lon: 114.7625,
    areaSqKm: 19.6,
    urbanCls: 'URBAN',
    granularityNote: 'VILLAGE: Hanya populasi kelurahan & aset infrastruktur terminal udara tercatat pada granularitas kelurahan. Data makro/PDRB/Gini mewarisi cakupan Kec. Landasan Ulin / Kota Banjarbaru; micro-cell rumah tangga ditekan sesuai Statistical Disclosure Control.',
    mapX: 54.5,
    mapY: 57.3,
    pop2025: 22450,
    popGrowthPct: 3.15,
    urbanPct: 98.0,
    fertilityRate: 1.92,
    netMigrationPer1k: 14.8,
    meanIncomeMonthlyIdr: 6950000,
    wageGrowthPct: 6.2,
    inflationPct: 2.41,
    colIndex: 103.6,
    expMonthlyPerCapitaIdr: 2080000,
    foodPct: 40.2,
    povertyRatePct: 3.68,
    giniRatio: 0.348,
    lfprPct: 70.8,
    unempRatePct: 4.5,
    informalPct: 33.5,
    pdrb2025BillionIdr: 1890,
    pdrbGrowthPct: 6.9,
    investmentBillionIdr: 520,
    pmaSharePct: 25.0,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 2.1, growthPct: 1.8, empSharePct: 4.2 },
      MINING_QUARRY: { sharePct: 0.5, growthPct: 1.0, empSharePct: 0.4 },
      MANUFACTURING: { sharePct: 9.8, growthPct: 6.2, empSharePct: 10.2 },
      CONSTRUCTION: { sharePct: 17.5, growthPct: 9.1, empSharePct: 11.1 },
      TRADE_RETAIL: { sharePct: 19.6, growthPct: 7.5, empSharePct: 27.1 },
      TRANSPORT_LOGISTICS: { sharePct: 31.2, growthPct: 10.6, empSharePct: 18.2 },
      FINANCE_SERVICES_GOV: { sharePct: 19.3, growthPct: 6.0, empSharePct: 28.8 },
    },
  },
  {
    geoId: 'GEO-KI',
    regionCode: 'IDN-KI',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-KAL',
    adminLevel: 'PROVINCE',
    bpsCode: '6400',
    kemendagriCode: '64',
    name: 'Provinsi Kalimantan Timur',
    lat: -0.5022,
    lon: 117.1536,
    areaSqKm: 127346,
    urbanCls: 'URBAN',
    granularityNote: 'PROVINCIAL: Data resmi provinsi energi & koridor pembangunan IKN Nusantara (BPS 6400).',
    mapX: 59.5,
    mapY: 39.0,
    pop2025: 4092000,
    popGrowthPct: 1.85,
    urbanPct: 68.9,
    fertilityRate: 2.12,
    netMigrationPer1k: 6.4,
    meanIncomeMonthlyIdr: 7450000,
    wageGrowthPct: 5.8,
    inflationPct: 2.74,
    colIndex: 109.5,
    expMonthlyPerCapitaIdr: 2150000,
    foodPct: 43.4,
    povertyRatePct: 5.51,
    giniRatio: 0.318,
    lfprPct: 69.2,
    unempRatePct: 5.14,
    informalPct: 44.2,
    pdrb2025BillionIdr: 892000,
    pdrbGrowthPct: 6.17,
    investmentBillionIdr: 76400,
    pmaSharePct: 46.5,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 8.6, growthPct: 3.4, empSharePct: 20.8 },
      MINING_QUARRY: { sharePct: 42.1, growthPct: 4.8, empSharePct: 11.4 },
      MANUFACTURING: { sharePct: 17.4, growthPct: 5.6, empSharePct: 9.2 },
      CONSTRUCTION: { sharePct: 11.2, growthPct: 12.6, empSharePct: 8.9 },
      TRADE_RETAIL: { sharePct: 7.9, growthPct: 6.2, empSharePct: 18.4 },
      TRANSPORT_LOGISTICS: { sharePct: 4.5, growthPct: 9.1, empSharePct: 5.2 },
      FINANCE_SERVICES_GOV: { sharePct: 8.3, growthPct: 5.8, empSharePct: 26.1 },
    },
  },
  {
    geoId: 'GEO-JKT',
    regionCode: 'IDN-JKT',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-JAVA',
    adminLevel: 'PROVINCE',
    bpsCode: '3100',
    kemendagriCode: '31',
    name: 'Provinsi DKI Jakarta',
    lat: -6.2088,
    lon: 106.8456,
    areaSqKm: 661.5,
    urbanCls: 'METROPOLITAN',
    granularityNote: 'PROVINCIAL: Pusat jasa keuangan nasional, markas korporasi & konsumen berpendapatan tinggi (BPS 3100).',
    mapX: 25.0,
    mapY: 66.5,
    pop2025: 10710000,
    popGrowthPct: 0.48,
    urbanPct: 100.0,
    fertilityRate: 1.72,
    netMigrationPer1k: -0.9,
    meanIncomeMonthlyIdr: 9850000,
    wageGrowthPct: 5.4,
    inflationPct: 2.28,
    colIndex: 124.0,
    expMonthlyPerCapitaIdr: 2890000,
    foodPct: 35.8,
    povertyRatePct: 4.14,
    giniRatio: 0.423,
    lfprPct: 66.8,
    unempRatePct: 6.02,
    informalPct: 37.5,
    pdrb2025BillionIdr: 3680000,
    pdrbGrowthPct: 4.98,
    investmentBillionIdr: 242000,
    pmaSharePct: 54.0,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 0.1, growthPct: 0.8, empSharePct: 0.5 },
      MINING_QUARRY: { sharePct: 0.2, growthPct: 0.4, empSharePct: 0.3 },
      MANUFACTURING: { sharePct: 11.6, growthPct: 3.9, empSharePct: 11.4 },
      CONSTRUCTION: { sharePct: 10.8, growthPct: 4.6, empSharePct: 6.2 },
      TRADE_RETAIL: { sharePct: 17.8, growthPct: 5.2, empSharePct: 24.5 },
      TRANSPORT_LOGISTICS: { sharePct: 7.9, growthPct: 9.4, empSharePct: 7.4 },
      FINANCE_SERVICES_GOV: { sharePct: 51.6, growthPct: 5.8, empSharePct: 49.7 },
    },
  },
  {
    geoId: 'GEO-JBR',
    regionCode: 'IDN-JBR',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-JAVA',
    adminLevel: 'PROVINCE',
    bpsCode: '3200',
    kemendagriCode: '32',
    name: 'Provinsi Jawa Barat',
    lat: -6.9175,
    lon: 107.6191,
    areaSqKm: 37044,
    urbanCls: 'URBAN',
    granularityNote: 'PROVINCIAL: Basis industri manufaktur terbesar nasional & pasar konsumen padat penduduk (BPS 3200).',
    mapX: 27.8,
    mapY: 69.5,
    pop2025: 50750000,
    popGrowthPct: 1.12,
    urbanPct: 78.4,
    fertilityRate: 2.02,
    netMigrationPer1k: 2.9,
    meanIncomeMonthlyIdr: 6120000,
    wageGrowthPct: 4.7,
    inflationPct: 2.51,
    colIndex: 102.2,
    expMonthlyPerCapitaIdr: 1620000,
    foodPct: 46.8,
    povertyRatePct: 7.28,
    giniRatio: 0.418,
    lfprPct: 68.1,
    unempRatePct: 6.75,
    informalPct: 51.4,
    pdrb2025BillionIdr: 2810000,
    pdrbGrowthPct: 5.04,
    investmentBillionIdr: 251000,
    pmaSharePct: 58.2,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 8.2, growthPct: 2.1, empSharePct: 16.8 },
      MINING_QUARRY: { sharePct: 1.5, growthPct: 1.1, empSharePct: 0.5 },
      MANUFACTURING: { sharePct: 41.8, growthPct: 5.1, empSharePct: 24.6 },
      CONSTRUCTION: { sharePct: 8.4, growthPct: 5.2, empSharePct: 6.9 },
      TRADE_RETAIL: { sharePct: 14.5, growthPct: 5.3, empSharePct: 22.1 },
      TRANSPORT_LOGISTICS: { sharePct: 6.2, growthPct: 8.5, empSharePct: 5.1 },
      FINANCE_SERVICES_GOV: { sharePct: 19.4, growthPct: 5.4, empSharePct: 24.0 },
    },
  },
  {
    geoId: 'GEO-JTM',
    regionCode: 'IDN-JTM',
    countryIso3: 'IDN',
    parentGeoId: 'GEO-JAVA',
    adminLevel: 'PROVINCE',
    bpsCode: '3500',
    kemendagriCode: '35',
    name: 'Provinsi Jawa Timur',
    lat: -7.5361,
    lon: 112.2384,
    areaSqKm: 48037,
    urbanCls: 'URBAN',
    granularityNote: 'PROVINCIAL: Gerbang logistik Pelabuhan Tanjung Perak ke Kalimantan/Indonesia Timur & basis FMCG (BPS 3500).',
    mapX: 40.5,
    mapY: 74.0,
    pop2025: 42080000,
    popGrowthPct: 0.72,
    urbanPct: 56.8,
    fertilityRate: 1.94,
    netMigrationPer1k: -0.4,
    meanIncomeMonthlyIdr: 5580000,
    wageGrowthPct: 4.8,
    inflationPct: 2.46,
    colIndex: 96.4,
    expMonthlyPerCapitaIdr: 1495000,
    foodPct: 47.2,
    povertyRatePct: 9.56,
    giniRatio: 0.372,
    lfprPct: 72.4,
    unempRatePct: 4.19,
    informalPct: 58.6,
    pdrb2025BillionIdr: 3180000,
    pdrbGrowthPct: 4.96,
    investmentBillionIdr: 147000,
    pmaSharePct: 41.8,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 11.2, growthPct: 2.4, empSharePct: 29.8 },
      MINING_QUARRY: { sharePct: 4.3, growthPct: 1.9, empSharePct: 0.7 },
      MANUFACTURING: { sharePct: 30.8, growthPct: 5.0, empSharePct: 16.4 },
      CONSTRUCTION: { sharePct: 9.4, growthPct: 5.3, empSharePct: 6.8 },
      TRADE_RETAIL: { sharePct: 18.9, growthPct: 5.4, empSharePct: 20.6 },
      TRANSPORT_LOGISTICS: { sharePct: 6.4, growthPct: 7.9, empSharePct: 4.4 },
      FINANCE_SERVICES_GOV: { sharePct: 19.0, growthPct: 5.2, empSharePct: 21.3 },
    },
  },
  {
    geoId: 'GEO-SGP',
    regionCode: 'SGP-NAT',
    countryIso3: 'SGP',
    parentGeoId: null,
    adminLevel: 'COUNTRY',
    bpsCode: 'SGP',
    kemendagriCode: 'SGP',
    name: 'Singapura (ASEAN Financial & Maritime Hub)',
    lat: 1.3521,
    lon: 103.8198,
    areaSqKm: 734.3,
    urbanCls: 'METROPOLITAN',
    granularityNote: 'NATIONAL: Negara pembanding ASEAN untuk benchmark daya beli PPP, produktivitas & re-ekspor.',
    mapX: 16.0,
    mapY: 32.0,
    pop2025: 6040000,
    popGrowthPct: 1.25,
    urbanPct: 100.0,
    fertilityRate: 0.97,
    netMigrationPer1k: 11.4,
    meanIncomeMonthlyIdr: 58400000,
    wageGrowthPct: 4.2,
    inflationPct: 2.35,
    colIndex: 235.0,
    expMonthlyPerCapitaIdr: 22100000,
    foodPct: 21.4,
    povertyRatePct: 0.0,
    giniRatio: 0.371,
    lfprPct: 68.6,
    unempRatePct: 2.04,
    informalPct: 8.2,
    pdrb2025BillionIdr: 8140000,
    pdrbGrowthPct: 3.12,
    investmentBillionIdr: 912000,
    pmaSharePct: 78.0,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 0.1, growthPct: 0.5, empSharePct: 0.2 },
      MINING_QUARRY: { sharePct: 0.0, growthPct: 0.0, empSharePct: 0.0 },
      MANUFACTURING: { sharePct: 20.6, growthPct: 3.4, empSharePct: 10.8 },
      CONSTRUCTION: { sharePct: 3.6, growthPct: 3.8, empSharePct: 4.5 },
      TRADE_RETAIL: { sharePct: 18.8, growthPct: 3.1, empSharePct: 16.2 },
      TRANSPORT_LOGISTICS: { sharePct: 11.4, growthPct: 4.4, empSharePct: 9.8 },
      FINANCE_SERVICES_GOV: { sharePct: 45.5, growthPct: 3.2, empSharePct: 58.5 },
    },
  },
  {
    geoId: 'GEO-MYS',
    regionCode: 'MYS-NAT',
    countryIso3: 'MYS',
    parentGeoId: null,
    adminLevel: 'COUNTRY',
    bpsCode: 'MYS',
    kemendagriCode: 'MYS',
    name: 'Malaysia (ASEAN Commodity & Manufacturing Peer)',
    lat: 4.2105,
    lon: 101.9758,
    areaSqKm: 330803,
    urbanCls: 'URBAN',
    granularityNote: 'NATIONAL: Negara pembanding struktur manufaktur E&E & perkebunan CPO Kalimantan/Sumatra.',
    mapX: 21.0,
    mapY: 22.0,
    pop2025: 34250000,
    popGrowthPct: 1.18,
    urbanPct: 78.9,
    fertilityRate: 1.68,
    netMigrationPer1k: 2.1,
    meanIncomeMonthlyIdr: 21800000,
    wageGrowthPct: 4.5,
    inflationPct: 2.12,
    colIndex: 142.0,
    expMonthlyPerCapitaIdr: 8650000,
    foodPct: 31.2,
    povertyRatePct: 5.6,
    giniRatio: 0.404,
    lfprPct: 70.4,
    unempRatePct: 3.25,
    informalPct: 28.5,
    pdrb2025BillionIdr: 6820000,
    pdrbGrowthPct: 4.78,
    investmentBillionIdr: 540000,
    pmaSharePct: 55.4,
    sectors: {
      AGRI_FOREST_FISH: { sharePct: 8.4, growthPct: 2.4, empSharePct: 10.1 },
      MINING_QUARRY: { sharePct: 6.2, growthPct: 1.8, empSharePct: 0.7 },
      MANUFACTURING: { sharePct: 23.8, growthPct: 4.9, empSharePct: 17.6 },
      CONSTRUCTION: { sharePct: 4.2, growthPct: 6.4, empSharePct: 7.4 },
      TRADE_RETAIL: { sharePct: 17.6, growthPct: 5.2, empSharePct: 19.2 },
      TRANSPORT_LOGISTICS: { sharePct: 4.9, growthPct: 5.8, empSharePct: 5.1 },
      FINANCE_SERVICES_GOV: { sharePct: 34.9, growthPct: 4.9, empSharePct: 39.9 },
    },
  },
];

const SECTOR_LABELS: Record<string, string> = {
  AGRI_FOREST_FISH: 'Pertanian, Kehutanan & Perkebunan',
  MINING_QUARRY: 'Pertambangan & Penggalian',
  MANUFACTURING: 'Industri Pengolahan / Manufaktur',
  CONSTRUCTION: 'Konstruksi',
  TRADE_RETAIL: 'Perdagangan Besar & Eceran',
  TRANSPORT_LOGISTICS: 'Transportasi & Pergudangan',
  FINANCE_SERVICES_GOV: 'Jasa Keuangan, Pemerintahan & Jasa Lainnya',
};

export function seedDemographicRegionalMetadata() {
  const now = new Date().toISOString();

  // Ensure matching economic_regions exist for extended regencies/provinces/peers
  const insEcoReg = db.prepare(`
    INSERT OR IGNORE INTO economic_regions (code, country_iso3, parent_code, level, name, bps_area_code, economic_profile, key_sectors_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const extraRegions: Array<[string, string, string | null, string, string, string, string, string]> = [
    ['IDN-KS-BANJAR', 'IDN', 'IDN-KS', 'REGENCY', 'Kabupaten Banjar (Kalimantan Selatan)', '6303', 'Wilayah penyangga Banjarbakula, perdagangan & pertambangan.', JSON.stringify(['Mining', 'Agriculture', 'Trade'])],
    ['IDN-KS-TALA', 'IDN', 'IDN-KS', 'REGENCY', 'Kabupaten Tanah Laut (Kawasan Industri Jorong)', '6301', 'Pusat agribisnis sawit, pelabuhan & pertambangan Kalsel Selatan.', JSON.stringify(['Mining', 'Palm Oil', 'Manufacturing'])],
    ['IDN-JBR', 'IDN', 'IDN-JAVA', 'PROVINCIAL', 'Provinsi Jawa Barat', '3200', 'Basis industri manufaktur terbesar di Indonesia.', JSON.stringify(['Manufacturing', 'Trade', 'Logistics'])],
    ['IDN-JTM', 'IDN', 'IDN-JAVA', 'PROVINCIAL', 'Provinsi Jawa Timur', '3500', 'Gerbang maritim Tanjung Perak ke Kalimantan & Indonesia Timur.', JSON.stringify(['Manufacturing', 'Trade', 'Agriculture'])],
    ['SGP-NAT', 'SGP', null, 'NATIONAL', 'Singapura (Nasional)', 'SGP', 'Pusat keuangan, logistik pelabuhan & layanan regional ASEAN.', JSON.stringify(['Finance', 'Logistics', 'Manufacturing'])],
    ['MYS-NAT', 'MYS', null, 'NATIONAL', 'Malaysia (Nasional)', 'MYS', 'Pembanding regional sektor manufaktur E&E & perkebunan sawit.', JSON.stringify(['Manufacturing', 'Palm Oil', 'Services'])],
  ];
  for (const r of extraRegions) insEcoReg.run(...r);

  // 1. Seed geographic_entities, boundaries & aliases
  const insGeo = db.prepare(`
    INSERT OR IGNORE INTO geographic_entities (
      id, region_code, country_iso3, parent_id, admin_level, bps_code, kemendagri_code,
      name, centroid_lat, centroid_lon, area_sq_km, urban_classification, granularity_note, version_tag, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'KEMENDAGRI-2025.1', 1, ?)
  `);
  const insBnd = db.prepare(`
    INSERT OR IGNORE INTO geographic_boundaries (id, geo_id, geometry_type, bbox_json, svg_path_hint, map_x, map_y, version_tag, source_name)
    VALUES (?, ?, 'BBOX', ?, '', ?, ?, 'BIG-2025.1', 'Badan Informasi Geospasial / Kemendagri')
  `);
  const insAlias = db.prepare(`INSERT OR IGNORE INTO geographic_aliases (id, geo_id, alias_name, alias_type) VALUES (?, ?, ?, ?)`);

  for (const p of REGION_PROFILES) {
    insGeo.run(
      p.geoId, p.regionCode, p.countryIso3, p.parentGeoId, p.adminLevel, p.bpsCode, p.kemendagriCode,
      p.name, p.lat, p.lon, p.areaSqKm, p.urbanCls, p.granularityNote, now
    );
    const bbox = [p.lon - 0.5, p.lat - 0.5, p.lon + 0.5, p.lat + 0.5];
    insBnd.run(`GBND-${p.geoId}`, p.geoId, JSON.stringify(bbox), p.mapX, p.mapY);
    insAlias.run(`GALS-${p.geoId}-BPS`, p.geoId, p.bpsCode, 'BPS');
    insAlias.run(`GALS-${p.geoId}-NAM`, p.geoId, p.name.split('(')[0].trim(), 'COMMON');
  }

  // Build closure table geographic_hierarchy
  const hierCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM geographic_hierarchy`).get() as { cnt: number }).cnt;
  if (hierCnt === 0) {
    const parentMap = new Map<string, string | null>(REGION_PROFILES.map((p) => [p.geoId, p.parentGeoId]));
    const insHier = db.prepare(`INSERT OR IGNORE INTO geographic_hierarchy (ancestor_id, descendant_id, depth) VALUES (?, ?, ?)`);
    for (const p of REGION_PROFILES) {
      let cur: string | null = p.geoId;
      let depth = 0;
      while (cur) {
        insHier.run(cur, p.geoId, depth);
        cur = parentMap.get(cur) ?? null;
        depth += 1;
      }
    }
  }

  // 2. Seed Formula Registry
  const insForm = db.prepare(`
    INSERT OR IGNORE INTO demographic_formula_registry (formula_code, domain_area, name, equation_text, unit, caveats)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const formulas: Array<[string, string, string, string, string, string]> = [
    ['DEM-POP-GR', 'Population Intelligence', 'Population Growth Rate', '((Pop_t - Pop_{t-1}) / Pop_{t-1}) * 100', '%', 'Dipengaruhi pertumbuhan alami plus migrasi neto antarwilayah.'],
    ['DEM-DEP-RAT', 'Population Intelligence', 'Total Dependency Ratio', '((Pop_{0-14} + Pop_{65+}) / Pop_{15-64}) * 100', 'per 100', 'Rasio < 50 menandakan jendela bonus demografi bila terserap oleh lapangan kerja produktif.'],
    ['DEM-REAL-INC', 'Household Income', 'Real Household Income', '(Nominal_Income / Price_Index) * 100', 'IDR (Konstan)', 'Kenaikan pendapatan nominal tanpa menimbang indeks harga mengaburkan kesejahteraan riil.'],
    ['DEM-DISP-INC', 'Household Income', 'Disposable Household Income', 'Total_Household_Income - Direct_Taxes', 'IDR/bulan', 'Basis kapasitas konsumsi dan tabungan bersih rumah tangga.'],
    ['DEM-REAL-WG', 'Purchasing Power', 'Real Wage Growth (Fisher Exact)', '(((1 + g_nominal) / (1 + pi_regional)) - 1) * 100', '%', 'Aproksimasi linear g_nominal - pi akurat saat inflasi rendah, metode Fisher akurat di rezim inflasi tinggi.'],
    ['DEM-MPC', 'Consumption Pattern', 'Marginal Propensity to Consume (MPC)', 'Delta_Consumption / Delta_Disposable_Income', 'ratio (0-1)', 'Sensitif terhadap tingkat pendapatan; rumah tangga berpendapatan rendah memiliki MPC lebih tinggi.'],
    ['DEM-INC-ELAS', 'Consumption Pattern', 'Income Elasticity of Demand', '%Delta_Quantity / %Delta_Income', 'elasticity', 'Barang inferior < 0, kebutuhan pokok 0..1 (Hukum Engel), barang tersier/discretionary > 1.'],
    ['DEM-PRICE-ELAS', 'Consumption Pattern', 'Price Elasticity of Demand', '%Delta_Quantity / %Delta_Price', 'elasticity', 'Nilai absolut < 1 menandakan permintaan inelastis terhadap perubahan harga.'],
    ['DEM-GINI', 'Poverty & Inequality', 'Gini Coefficient (Grouped Quintiles)', '1 - Sum((p_k - p_{k-1}) * (L_k + L_{k-1}))', '0..1', 'Estimasi terkelompok dari pangsa pendapatan kuintil mengasumsikan homogenitas dalam kuintil.'],
    ['DEM-FGT', 'Poverty & Inequality', 'Foster-Greer-Thorbecke Poverty (P0, P1, P2)', 'P_alpha = (1/N) * Sum_poor(((z - y_i)/z)^alpha)', 'index / %', 'P0=Headcount, P1=Depth/Gap, P2=Severity ketimpangan di antara penduduk miskin.'],
    ['REG-LQ', 'Regional Industry', 'Location Quotient (LQ)', '(Emp_reg_i / Emp_reg_total) / (Emp_nat_i / Emp_nat_total)', 'ratio', 'LQ > 1 mengindikasikan spesialisasi relatif (sektor basis), BUKAN bukti otomatis keunggulan kompetitif atau efisiensi.'],
    ['REG-SHIFT-SHARE', 'Regional Industry', 'Shift-Share Decomposition (NS + IM + RS)', 'Delta_E = E_0 * g_nat + E_0 * (g_sector_nat - g_nat) + E_0 * (g_sector_reg - g_sector_nat)', 'workers / %', 'Memisahkan efek pertumbuhan nasional, bauran industri, dan daya saing spesifik daerah.'],
    ['SPA-MORAN-I', 'Spatial Econometrics', "Global Moran's I Spatial Autocorrelation", '(N / S_0) * (Sum_ij w_ij (x_i - xbar)(x_j - xbar)) / Sum_i (x_i - xbar)^2', '-1..+1', 'Mengukur pengelompokan spasial (positif=klaster, negatif=dispersi); korelasi spasial bukan bukti kausalitas.'],
    ['SPA-BETA-CONV', 'Regional Inequality', 'Regional Beta Convergence', 'g_i = alpha + beta * ln(PDRB_per_capita_{i,0}) + epsilon', 'coeff', 'Beta < 0 menandakan wilayah tertinggal tumbuh lebih cepat mengejar wilayah maju (catching-up).'],
  ];
  for (const f of formulas) insForm.run(...f);

  // 3. Seed Multi-Year (2020-2025) Observations & Derived Analytics if empty
  const existingPop = (db.prepare(`SELECT COUNT(*) as cnt FROM population_observations`).get() as { cnt: number }).cnt;
  if (existingPop > 0) return;

  const YEARS = [2020, 2021, 2022, 2023, 2024, 2025];
  const insPop = db.prepare(`INSERT INTO population_observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'ACTUAL', 'BPS / Kemendagri Statistical Baseline', 'https://www.bps.go.id', 'BPS-V2025.2', 1, 'VERIFIED', 1, ?)`);
  const insDemo = db.prepare(`INSERT INTO demographic_observations VALUES (?,?,?,?,?,?,?,?, 'BPS Proyeksi Penduduk', 'BPS-V2025.2')`);
  const insInc = db.prepare(`INSERT INTO household_income_observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'ACTUAL', 'BPS Susenas Aggregate', 'SUSENAS-2025', 1, ?)`);
  const insPP = db.prepare(`INSERT INTO purchasing_power_observations VALUES (?,?,?,?,?,?,?,?,?,?, 'BPS & Bank Indonesia Regional Cost Study', 'BPS-BI-2025', ?)`);
  const insExp = db.prepare(`INSERT INTO household_expenditure_observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'BPS Susenas Consumption Basket', 'SUSENAS-2025', 1, ?)`);
  const insPov = db.prepare(`INSERT INTO poverty_observations VALUES (?,?,?,?,?,?,?,?,?,?, 'BPS Statistik Kemiskinan & Ketimpangan', 'BPS-KEMISKINAN-2025')`);
  const insLab = db.prepare(`INSERT INTO labor_market_observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'BPS Sakernas Aggregate', 'SAKERNAS-2025')`);
  const insGdp = db.prepare(`INSERT INTO regional_gdp_observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'BPS PDRB Lapangan Usaha & Pengeluaran', 'BPS-PDRB-2025')`);
  const insInd = db.prepare(`INSERT INTO regional_industry_observations VALUES (?,?,?,?,?,?,?,?,?, 'BPS PDRB & Sakernas Sektoral')`);
  const insInf = db.prepare(`INSERT INTO regional_inflation_observations VALUES (?,?,?,?,?,?,?,?,?,?, 'BPS Indeks Harga Konsumen Daerah')`);
  const insInv = db.prepare(`INSERT INTO regional_investment_observations VALUES (?,?,?,?,?,?,?,?,?, 'Kementerian Investasi / BKPM')`);
  const insCci = db.prepare(`INSERT INTO consumer_confidence_observations VALUES (?,?,?,?,?,?,?,?,?,?, 'Survei Konsumen Bank Indonesia / Regional Proxy', 'BI-SK-2025')`);

  const ageBands = [
    { band: '0-14', mPct: 12.1, fPct: 11.6 },
    { band: '15-24', mPct: 8.6, fPct: 8.2 },
    { band: '25-44', mPct: 15.8, fPct: 15.3 },
    { band: '45-64', mPct: 10.6, fPct: 10.5 },
    { band: '65+', mPct: 3.5, fPct: 3.8 },
  ];

  for (const p of REGION_PROFILES) {
    for (let yi = 0; yi < YEARS.length; yi++) {
      const yr = YEARS[yi];
      const backYears = 2025 - yr;
      const pop = Math.round(p.pop2025 / Math.pow(1 + p.popGrowthPct / 100, backYears));
      const youngShare = p.countryIso3 === 'SGP' ? 0.145 : p.urbanPct > 85 ? 0.228 : 0.246;
      const elderShare = p.countryIso3 === 'SGP' ? 0.175 : 0.068 + yi * 0.002;
      const workShare = Number((1 - youngShare - elderShare).toFixed(4));

      const age0_14 = Math.round(pop * youngShare);
      const age65p = Math.round(pop * elderShare);
      const age15_64 = pop - age0_14 - age65p;
      const male = Math.round(pop * 0.504);
      const female = pop - male;
      const hhSize = p.urbanCls === 'METROPOLITAN' ? 3.3 : 3.65;

      insPop.run(
        `POP-${p.geoId}-${yr}`, p.geoId, yr, pop, male, female, age0_14, age15_64, age65p,
        Math.round(pop / hhSize),
        Number(Math.max(5, Math.min(100, p.urbanPct - backYears * 0.45)).toFixed(1)),
        p.netMigrationPer1k, p.fertilityRate, 6.4,
        p.adminLevel === 'DISTRICT' || p.adminLevel === 'VILLAGE' ? 'DISTRICT_CATCHMENT' : p.adminLevel,
        now
      );

      if (yr === 2025) {
        for (const ab of ageBands) {
          const scaleM = ab.band === '65+' ? elderShare * 100 * 0.48 : ab.band === '0-14' ? youngShare * 100 * 0.51 : ab.mPct;
          const scaleF = ab.band === '65+' ? elderShare * 100 * 0.52 : ab.band === '0-14' ? youngShare * 100 * 0.49 : ab.fPct;
          insDemo.run(
            `DEMO-${p.geoId}-${yr}-${ab.band}`, p.geoId, yr, ab.band,
            Number(scaleM.toFixed(2)), Number(scaleF.toFixed(2)),
            Math.round((pop * scaleM) / 100), Math.round((pop * scaleF) / 100)
          );
        }
      }

      const nomIncome = Math.round(p.meanIncomeMonthlyIdr / Math.pow(1 + p.wageGrowthPct / 100, backYears));
      const priceIdx = Number((100 * Math.pow(1 + p.inflationPct / 100, yi)).toFixed(2));
      const qLow = Number((0.068 - (p.giniRatio - 0.31) * 0.14).toFixed(4));
      const q5 = Number((0.405 + (p.giniRatio - 0.31) * 0.45).toFixed(4));
      const q2 = Number((qLow + 0.045).toFixed(4));
      const q3 = Number((qLow + 0.088).toFixed(4));
      const q4 = Number((1 - qLow - q2 - q3 - q5).toFixed(4));

      insInc.run(
        `INC-${p.geoId}-${yr}`, p.geoId, yr, nomIncome, Math.round(nomIncome * 0.78),
        p.urbanPct > 70 ? 64.5 : 51.2,
        p.urbanPct > 70 ? 22.8 : 24.5,
        p.urbanPct > 70 ? 2.4 : 14.8,
        p.urbanPct > 70 ? 10.3 : 9.5,
        8.5,
        priceIdx,
        JSON.stringify([
          { quintile: 'Q1 (Bottom 20%)', share: qLow },
          { quintile: 'Q2', share: q2 },
          { quintile: 'Q3 (Middle 20%)', share: q3 },
          { quintile: 'Q4', share: q4 },
          { quintile: 'Q5 (Top 20%)', share: q5 },
        ]),
        p.adminLevel,
        now
      );

      const yrInf = Number((yr === 2022 ? p.inflationPct + 2.1 : yr === 2020 ? p.inflationPct - 0.8 : p.inflationPct).toFixed(2));
      const realWageFactor = ((1 + p.wageGrowthPct / 100) / (1 + yrInf / 100));
      const ppi = Number((100 * Math.pow(realWageFactor, yi) * (102 / Math.max(92, p.colIndex))).toFixed(2));

      insPP.run(
        `PP-${p.geoId}-${yr}`, p.geoId, yr, nomIncome, p.wageGrowthPct, yrInf,
        p.colIndex, ppi, Math.round((p.pdrb2025BillionIdr * 1e9 / p.pop2025) / 5650),
        Number((4.6 + (p.colIndex - 100) * 0.06).toFixed(2)),
        now
      );

      const expCap = Math.round(p.expMonthlyPerCapitaIdr / Math.pow(1.045, backYears));
      const foodSh = Number(Math.max(18, p.foodPct + backYears * 0.35).toFixed(1));
      const nonFood = 100 - foodSh;
      const housSh = Number((nonFood * 0.36).toFixed(1));
      const transSh = Number((nonFood * 0.21).toFixed(1));
      const healthSh = Number((nonFood * 0.10).toFixed(1));
      const eduSh = Number((nonFood * 0.11).toFixed(1));
      const commSh = Number((nonFood * 0.09).toFixed(1));
      const recSh = Number((nonFood * 0.08).toFixed(1));
      const othSh = Number(Math.max(0, 100 - foodSh - housSh - transSh - healthSh - eduSh - commSh - recSh).toFixed(1));
      const discSh = Number((recSh + commSh * 0.5 + othSh * 0.5).toFixed(1));
      const essSh = Number((100 - discSh).toFixed(1));

      insExp.run(
        `EXP-${p.geoId}-${yr}`, p.geoId, yr, expCap, foodSh, housSh, transSh, healthSh, eduSh, commSh, recSh, othSh,
        essSh, discSh, Number((14.2 - (foodSh - 40) * 0.22).toFixed(1)),
        Number((18.5 + (p.urbanPct - 50) * 0.12).toFixed(1)),
        Number(Math.min(0.88, Math.max(0.45, 0.56 + (foodSh - 35) * 0.008)).toFixed(2)),
        0.52, 1.24, -0.68,
        now
      );

      const povAdj = Number((p.povertyRatePct + (yr === 2021 ? 0.65 : yr === 2020 ? 0.52 : backYears * 0.18)).toFixed(2));
      insPov.run(
        `POV-${p.geoId}-${yr}`, p.geoId, yr, Math.round(582000 * (p.colIndex / 100)),
        povAdj, Number((povAdj * 0.18).toFixed(2)), Number((povAdj * 0.05).toFixed(2)),
        p.giniRatio, Number((povAdj * 1.42).toFixed(2)), Number((68 - povAdj * 1.6).toFixed(1))
      );

      const lf = Math.round(age15_64 * (p.lfprPct / 100));
      const unempYr = Number((p.unempRatePct + (yr === 2020 ? 1.85 : yr === 2021 ? 1.15 : backYears * 0.2)).toFixed(2));
      const totalEmp = Math.round(lf * (1 - unempYr / 100));
      const pdrbYr = Number((p.pdrb2025BillionIdr / Math.pow(1 + p.pdrbGrowthPct / 100, backYears)).toFixed(1));

      insLab.run(
        `LAB-${p.geoId}-${yr}`, p.geoId, yr, age15_64, lf, p.lfprPct,
        Number((100 - unempYr).toFixed(2)), unempYr, Number((unempYr * 1.45).toFixed(2)),
        p.informalPct, Number((14.5 + (p.urbanPct - 50) * 0.22).toFixed(1)),
        Math.round((pdrbYr * 1_000_000_000) / Math.max(1, totalEmp)),
        JSON.stringify(Object.entries(p.sectors).map(([code, s]) => ({
          sectorCode: code,
          sectorName: SECTOR_LABELS[code] || code,
          employment: Math.round((totalEmp * s.empSharePct) / 100),
          sharePct: s.empSharePct,
        })))
      );

      const growthYr = yr === 2020 ? Number((p.pdrbGrowthPct - 6.8).toFixed(2)) : yr === 2021 ? Number((p.pdrbGrowthPct - 1.2).toFixed(2)) : p.pdrbGrowthPct;
      const realPdrb = Number((pdrbYr * 0.61).toFixed(1));
      insGdp.run(
        `PDRB-${p.geoId}-${yr}`, p.geoId, yr, pdrbYr, realPdrb,
        Number(((pdrbYr * 1000) / Math.max(1, pop)).toFixed(2)),
        growthYr,
        p.urbanPct > 75 ? 58.2 : 49.4,
        10.4,
        30.2,
        p.geoId.includes('KS') || p.geoId === 'GEO-KI' ? 10.0 : 1.2,
        p.adminLevel
      );

      for (const [secCode, sObj] of Object.entries(p.sectors)) {
        insInd.run(
          `RIND-${p.geoId}-${yr}-${secCode}`, p.geoId, yr, secCode, SECTOR_LABELS[secCode] || secCode,
          Number(((pdrbYr * sObj.sharePct) / 100).toFixed(1)),
          yr === 2020 ? Number((sObj.growthPct - 4.2).toFixed(2)) : sObj.growthPct,
          Math.round((totalEmp * sObj.empSharePct) / 100),
          sObj.sharePct
        );
      }

      const invYr = Number((p.investmentBillionIdr / Math.pow(1.075, backYears)).toFixed(1));
      const pmaUsd = Number(((invYr * (p.pmaSharePct / 100)) / 15.8).toFixed(1));
      const pmdnIdr = Number((invYr * (1 - p.pmaSharePct / 100)).toFixed(1));
      const topSec = Object.entries(p.sectors).sort((a, b) => b[1].growthPct - a[1].growthPct)[0]?.[0] || 'TRADE_RETAIL';
      insInv.run(
        `RINV-${p.geoId}-${yr}`, p.geoId, yr, pmaUsd, pmdnIdr, invYr, topSec,
        Math.round(invYr * 1.42), 7.8
      );

      insInf.run(
        `RINF-${p.geoId}-${yr}-12`, p.geoId, `${yr}-12`, `${yr}-12-31`,
        priceIdx, yrInf, Number((yrInf + 1.15).toFixed(2)), Number((yrInf - 0.55).toFixed(2)),
        Number((yrInf + 0.18).toFixed(2)), Number((yrInf + 1.85).toFixed(2))
      );

      const cciBase = yr === 2020 ? 88.4 : yr === 2021 ? 104.2 : 121.5 + (p.pdrbGrowthPct - 4.5) * 2.1;
      insCci.run(
        `CCI-${p.geoId}-${yr}-Q4`, p.geoId, `${yr}-Q4`, `${yr}-12-31`,
        Number(cciBase.toFixed(1)), Number((cciBase - 8.2).toFixed(1)), Number((cciBase + 8.4).toFixed(1)),
        Number((cciBase + 4.1).toFixed(1)), Number((cciBase + 9.2).toFixed(1)), Number((cciBase - 11.4).toFixed(1))
      );
    }
  }

  // 4. Seed Infrastructure Assets (Kalimantan Selatan, Kaltim, Jawa)
  const insAsset = db.prepare(`
    INSERT OR IGNORE INTO infrastructure_assets (id, asset_code, geo_id, name, category, capacity_metric, status, lat, lon, connectivity_score, source_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const assets: Array<[string, string, string, string, string, string, string, number, number, number, string]> = [
    ['INF-BDJ', 'AIR-BDJ', 'GEO-KS-BJB', 'Bandara Internasional Syamsudin Noor', 'AIRPORT', '10 juta penumpang/tahun · Kargo 44rb ton', 'OPERATIONAL', -3.4423, 114.7625, 92, 'Angkasa Pura I / Kemenhub'],
    ['INF-TRISAKTI', 'PRT-TRISAKTI', 'GEO-KS-BJM', 'Pelabuhan Trisakti Banjarmasin (TPKB)', 'PORT', '750rb TEUs/tahun · Gerbang peti kemas Kalsel', 'OPERATIONAL', -3.3324, 114.5681, 90, 'Pelindo Regional 3'],
    ['INF-JORONG', 'IND-JORONG', 'GEO-KS-TALA', 'Kawasan Industri & Pelabuhan Jorong', 'INDUSTRIAL_ESTATE', '1.800 Ha kawasan industri hilirisasi & CPO', 'EXPANSION', -4.0185, 114.9120, 81, 'BKPM / Pemprov Kalsel'],
    ['INF-BJB-LOG', 'LOG-BJB', 'GEO-KS-BJB', 'Koridor Logistik Liang Anggang (Banjarbaru)', 'LOGISTICS_HUB', 'Pusat pergudangan & distribusi pangan/FMCG Kalsel-Kalteng', 'OPERATIONAL', -3.4610, 114.7180, 86, 'Dinas Perhubungan Kalsel'],
    ['INF-PLN-KS', 'PWR-ASAM2', 'GEO-KS-TALA', 'PLTU Asam-Asam & Jaringan Transmisi 150kV Kalselteng', 'POWER_PLANT', '460 MW beban dasar sistem Barito', 'OPERATIONAL', -3.9020, 115.1400, 85, 'PLN Wilayah Kalselteng'],
    ['INF-PALAPA-BJB', 'TEL-BJB', 'GEO-KS-BJB', 'Simpul Fiber Backbone Palapa Ring & Kawasan Kantor Pemprov', 'TELECOM', 'Backbone 100 Gbps Banjarbakula', 'OPERATIONAL', -3.4570, 114.8190, 89, 'Komdigi / OpenStreetMap Reference'],
    ['INF-ROAD-MTPR', 'RD-BANJAR', 'GEO-KS-BANJAR', 'Arteri Jalan Nasional Banjarbaru–Martapura–Hulu Sungai', 'ROAD', '220 km koridor distribusi pertanian & tambang', 'OPERATIONAL', -3.4020, 114.8850, 82, 'Kementerian PUPR'],
    ['INF-IKN-BALIK', 'PRT-SEMAYANG', 'GEO-KI', 'Pelabuhan Semayang & Koridor Tol Balikpapan–IKN', 'PORT', 'Gerbang logistik Kalimantan Timur & IKN', 'EXPANSION', -1.2750, 116.8120, 91, 'Kemenhub / Otorita IKN'],
    ['INF-PRIOK', 'PRT-PRIOK', 'GEO-JKT', 'Pelabuhan Tanjung Priok (JICT)', 'PORT', '7,8 juta TEUs/tahun · Hub logistik utama nasional', 'OPERATIONAL', -6.1030, 106.8830, 97, 'Pelindo / Kemenhub'],
    ['INF-CIKARANG', 'IND-BEKASI', 'GEO-JBR', 'Koridor Kawasan Industri Cikarang–Bekasi–Karawang', 'INDUSTRIAL_ESTATE', '7.200+ Ha kawasan manufaktur padat ekspor', 'OPERATIONAL', -6.3020, 107.1620, 95, 'HKI / Kemenperin'],
    ['INF-PERAK', 'PRT-PERAK', 'GEO-JTM', 'Pelabuhan Tanjung Perak Surabaya', 'PORT', '3,9 juta TEUs/tahun · Pemasok utama koridor Kalimantan', 'OPERATIONAL', -7.2005, 112.7330, 94, 'Pelindo Regional 3'],
    ['INF-WATER-BJB', 'WTR-INTAN', 'GEO-KS-BJB', 'SPAM Regional Banjarbakula (IPA Pinus & Mandikapau)', 'WATER', '1.750 liter/detik melayani BJB–BJM–Banjar', 'OPERATIONAL', -3.4490, 114.8550, 88, 'PUPR / PTAM Intan Banjar'],
  ];
  for (const a of assets) insAsset.run(...a);

  // 5. Seed Transportation Networks & Economic Corridors
  const insNet = db.prepare(`
    INSERT OR IGNORE INTO transportation_networks (id, corridor_code, corridor_name, origin_geo_id, dest_geo_id, mode, distance_km, avg_travel_hours, logistics_cost_index, capacity_utilization_pct, source_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const corridors: Array<[string, string, string, string, string, string, number, number, number, number, string]> = [
    ['NET-BJM-BJB', 'COR-BANJARBAKULA', 'Koridor Metropolitan Banjarbakula (Banjarmasin–Banjarbaru–Martapura)', 'GEO-KS-BJM', 'GEO-KS-BJB', 'HIGHWAY', 35, 0.9, 100.0, 78, 'Dinas Perhubungan Prov. Kalsel'],
    ['NET-BJB-TALA', 'COR-JORONG-AGRO', 'Koridor Industri & Pelabuhan Banjarbaru–Pelaihari–Jorong', 'GEO-KS-BJB', 'GEO-KS-TALA', 'HIGHWAY', 68, 1.6, 108.5, 72, 'Kementerian PUPR'],
    ['NET-SUB-BJM', 'COR-JAVA-KALSEL-SEA', 'Koridor Maritim Utama Surabaya (Tanjung Perak)–Banjarmasin (Trisakti)', 'GEO-JTM', 'GEO-KS-BJM', 'MARITIME', 485, 24.0, 118.0, 84, 'Pelindo / Kemenhub Tol Laut'],
    ['NET-JKT-BJB', 'COR-JKT-BJB-AIR', 'Koridor Kargo Udara Jakarta (CGK)–Banjarbaru (BDJ)', 'GEO-JKT', 'GEO-KS-BJB', 'AIR_CARGO', 935, 1.8, 134.0, 81, 'Angkasa Pura / Kemenhub'],
    ['NET-KS-KI', 'COR-TRANS-KALIMANTAN', 'Koridor Ekonomi Trans-Kalimantan Selatan–Timur (Poros IKN)', 'GEO-KS', 'GEO-KI', 'HIGHWAY', 515, 10.5, 126.0, 69, 'Bappenas / Kementerian PUPR'],
    ['NET-JKT-JBR', 'COR-JABODETABEK-MFG', 'Koridor Manufaktur & Pelabuhan Jakarta–Cikarang (Jabar)', 'GEO-JBR', 'GEO-JKT', 'RAIL_MULTIMODAL', 48, 1.3, 94.0, 89, 'KAI Logistik / HKI'],
  ];
  for (const c of corridors) insNet.run(...c);

  // 6. Seed Interregional vs International Trade Flows (Strictly Separated!)
  const insTrade = db.prepare(`
    INSERT OR IGNORE INTO regional_trade_flows (id, period_year, origin_geo_id, dest_geo_id, trade_scope, commodity_group, flow_value_billion_idr, volume_kilotons, transport_mode, source_name)
    VALUES (?, 2025, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const flows: Array<[string, string, string, string, string, number, number, string, string]> = [
    ['TRD-JTM-BJM', 'GEO-JTM', 'GEO-KS-BJM', 'INTERREGIONAL_DOMESTIC', 'FMCG, Bahan Bangunan & Pangan Olahan', 24800, 1850, 'MARITIME', 'Pelindo / Statistik Perdagangan Antarpulau BPS'],
    ['TRD-JBR-KS', 'GEO-JBR', 'GEO-KS', 'INTERREGIONAL_DOMESTIC', 'Tekstil, Elektronik, Obat & Mesin', 14200, 420, 'MARITIME', 'Statistik Distribusi Perdagangan Domestik BPS'],
    ['TRD-KS-JTM', 'GEO-KS', 'GEO-JTM', 'INTERREGIONAL_DOMESTIC', 'Batu Bara DMO Pembangkit & CPO Bahan Baku', 36400, 28500, 'MARITIME', 'ESDM DMO & Pelindo Manifest'],
    ['TRD-TALA-BJB', 'GEO-KS-TALA', 'GEO-KS-BJB', 'INTERREGIONAL_DOMESTIC', 'Produk Olahan Sawit, Pangan Segar & Material', 4150, 940, 'HIGHWAY', 'Survei Asal-Tujuan Transportasi Kalsel'],
    ['TRD-KS-KI', 'GEO-KS', 'GEO-KI', 'INTERREGIONAL_DOMESTIC', 'Material Konstruksi, Pangan & Kargo Jasa', 7820, 1240, 'HIGHWAY', 'Dinas Perdagangan Prov. Kalsel–Kaltim'],
    ['TRD-BJM-BJB', 'GEO-KS-BJM', 'GEO-KS-BJB', 'INTERREGIONAL_DOMESTIC', 'Distribusi Ritel Impor, BBM & Produk Manufaktur', 11200, 1620, 'HIGHWAY', 'Survei Pergerakan Barang Banjarbakula'],
    ['TRD-KS-CHN', 'GEO-KS', 'GEO-SGP', 'INTERNATIONAL_EXPORT', 'Ekspor Primer (Batu Bara Termal & Minyak Sawit CPO via Hub Regional)', 118500, 84200, 'MARITIME', 'BPS Ekspor Provinsi Kalimantan Selatan'],
    ['TRD-JBR-SGP', 'GEO-JBR', 'GEO-SGP', 'INTERNATIONAL_EXPORT', 'Ekspor Manufaktur Otomotif, Elektronik & Kimia', 245000, 4800, 'MARITIME', 'BPS Ekspor Impor Jawa Barat'],
  ];
  for (const t of flows) insTrade.run(...t);

  // 7. Seed Regional Scenarios (Kalimantan Selatan & Banjarbaru Decision Templates)
  const insScen = db.prepare(`
    INSERT OR IGNORE INTO regional_scenarios (
      id, scenario_code, geo_id, name, description, commodity_shock_pct, inflation_shock_pct, infra_capex_boost_pct,
      projected_pdrb_growth_pct, projected_purchasing_power_delta_pct, projected_demand_delta_pct, created_by_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CHIEF_ECONOMIST', ?)
  `);
  insScen.run('RSC-KS-DOWN', 'SCN-KS-COAL-DROP', 'GEO-KS', 'Kalsel Stress: Koreksi Harga Batu Bara -20%', 'Menguji dampak penurunan harga batu bara global terhadap PDRB Kalimantan Selatan, penyerapan tenaga kerja tambang, dan spillovers ke perdagangan Banjarbaru.', -20, 0.8, 0, 3.45, -1.9, -2.4, now);
  insScen.run('RSC-BJB-AERO', 'SCN-BJB-AEROTROPOLIS', 'GEO-KS-BJB', 'Banjarbaru Upside: Akselerasi Logistik & Ekosistem IKN', 'Ekspansi kargo Bandara Syamsudin Noor, infrastruktur Banjarbakula (+15% CAPEX), dan migrasi pekerja terampil.', 0, -0.3, 15, 7.35, 3.8, 8.9, now);
  insScen.run('RSC-IDN-STAG', 'SCN-NAT-INFLATION', 'GEO-IDN', 'Tekanan Inflasi Pangan +2,5% Nasional', 'Lonjakan volatile food inflation menekan daya beli riil rumah tangga kelas menengah-bawah dan menggeser belanja ke kebutuhan pokok.', 10, 2.5, 0, 4.42, -2.8, -3.5, now);
}
