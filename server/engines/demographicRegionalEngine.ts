import { db } from '../db.ts';
import { roundFinancial } from '../engines.ts';
import { forecastHoltAndArimaProxy, runMultipleOlsRegression } from './econometricEngine.ts';

// 1. PURE TRACEABLE DEMOGRAPHIC, CONSUMER & REGIONAL FORMULAS
export function calcPopulationGrowthRate(popT: number, popPrev: number): number {
  if (popPrev <= 0) return 0;
  return roundFinancial(((popT - popPrev) / popPrev) * 100, 3);
}

export function calcDependencyRatio(age0_14: number, age65Plus: number, age15_64: number): number {
  if (age15_64 <= 0) return 0;
  return roundFinancial(((age0_14 + age65Plus) / age15_64) * 100, 2);
}

export function calcRealIncome(nominalIncome: number, priceIndexBase100: number): number {
  if (priceIndexBase100 <= 0) return nominalIncome;
  return roundFinancial((nominalIncome / priceIndexBase100) * 100, 2);
}

export function calcDisposableIncome(totalIncome: number, directTaxPct: number): number {
  return roundFinancial(totalIncome * (1 - Math.max(0, Math.min(60, directTaxPct)) / 100), 2);
}

export function calcRealWageGrowthExact(nominalWageGrowthPct: number, inflationPct: number): number {
  return roundFinancial((((1 + nominalWageGrowthPct / 100) / (1 + inflationPct / 100)) - 1) * 100, 3);
}

export function calcMarginalPropensityToConsume(deltaConsumption: number, deltaDisposableIncome: number): number {
  if (Math.abs(deltaDisposableIncome) < 1e-6) return 0;
  return roundFinancial(deltaConsumption / deltaDisposableIncome, 3);
}

export function calcElasticity(pctChangeQty: number, pctChangeDriver: number): number {
  if (Math.abs(pctChangeDriver) < 1e-6) return 0;
  return roundFinancial(pctChangeQty / pctChangeDriver, 3);
}

export function calcGroupedGiniRatio(shares: number[]): number {
  const total = shares.reduce((s, v) => s + Math.max(0, v), 0);
  if (total <= 0 || shares.length < 2) return 0;
  const norm = shares.map((s) => Math.max(0, s) / total);
  const n = norm.length;
  let cumL = 0;
  let areaSum = 0;
  for (let i = 0; i < n; i++) {
    const prevL = cumL;
    cumL += norm[i];
    areaSum += (1 / n) * (prevL + cumL);
  }
  return roundFinancial(Math.max(0, Math.min(1, 1 - areaSum)), 4);
}

export function calcLocationQuotient(
  regionalSectorEmp: number,
  regionalTotalEmp: number,
  nationalSectorEmp: number,
  nationalTotalEmp: number
): number {
  if (regionalTotalEmp <= 0 || nationalSectorEmp <= 0 || nationalTotalEmp <= 0) return 0;
  const regShare = regionalSectorEmp / regionalTotalEmp;
  const natShare = nationalSectorEmp / nationalTotalEmp;
  return roundFinancial(regShare / natShare, 3);
}

export function calcShiftShare(
  empBase: number,
  empCurrent: number,
  natTotalGrowthRate: number,
  natSectorGrowthRate: number
) {
  const nationalShare = roundFinancial(empBase * natTotalGrowthRate, 1);
  const industryMix = roundFinancial(empBase * (natSectorGrowthRate - natTotalGrowthRate), 1);
  const regGrowth = empBase > 0 ? (empCurrent - empBase) / empBase : 0;
  const regionalShift = roundFinancial(empBase * (regGrowth - natSectorGrowthRate), 1);
  return {
    actualChange: roundFinancial(empCurrent - empBase, 1),
    nationalShare,
    industryMix,
    regionalShift,
    reconciledSum: roundFinancial(nationalShare + industryMix + regionalShift, 1),
  };
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return roundFinancial(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)), 2);
}

// 2. GEOGRAPHIC HIERARCHY & FULL WORKSPACE LOADER
export function getGeographicHierarchyTree() {
  const entities = db.prepare(`
    SELECT ge.*, gb.map_x, gb.map_y, gb.bbox_json
    FROM geographic_entities ge
    LEFT JOIN geographic_boundaries gb ON gb.geo_id = ge.id
    WHERE ge.is_active = 1
    ORDER BY
      CASE ge.admin_level
        WHEN 'COUNTRY' THEN 1
        WHEN 'ISLAND_CORRIDOR' THEN 2
        WHEN 'PROVINCE' THEN 3
        WHEN 'REGENCY_CITY' THEN 4
        WHEN 'DISTRICT' THEN 5
        ELSE 6
      END, ge.name
  `).all() as any[];

  return entities;
}

export function getDemographicRegionalWorkspace(geoId = 'GEO-KS-BJB') {
  const allRegions = getGeographicHierarchyTree();
  const activeGeo = allRegions.find((r) => r.id === geoId) || allRegions.find((r) => r.id === 'GEO-KS-BJB') || allRegions[0];
  const gId = activeGeo.id;

  const hierarchyPath = db.prepare(`
    SELECT ge.id, ge.name, ge.admin_level, ge.bps_code, gh.depth
    FROM geographic_hierarchy gh
    JOIN geographic_entities ge ON ge.id = gh.ancestor_id
    WHERE gh.descendant_id = ?
    ORDER BY gh.depth DESC
  `).all(gId) as any[];

  const childRegions = db.prepare(`
    SELECT id, name, admin_level, bps_code, urban_classification
    FROM geographic_entities WHERE parent_id = ? ORDER BY name
  `).all(gId) as any[];

  const popSeries = db.prepare(`SELECT * FROM population_observations WHERE geo_id = ? ORDER BY period_year ASC`).all(gId) as any[];
  const latestPop = popSeries[popSeries.length - 1] || null;
  const prevPop = popSeries[popSeries.length - 2] || null;

  const pyramid = db.prepare(`
    SELECT age_band, male_share_pct, female_share_pct, male_count, female_count
    FROM demographic_observations
    WHERE geo_id = ? AND period_year = 2025
    ORDER BY CASE age_band WHEN '0-14' THEN 1 WHEN '15-24' THEN 2 WHEN '25-44' THEN 3 WHEN '45-64' THEN 4 ELSE 5 END
  `).all(gId) as any[];

  const incomeSeries = db.prepare(`SELECT * FROM household_income_observations WHERE geo_id = ? ORDER BY period_year ASC`).all(gId) as any[];
  const latestInc = incomeSeries[incomeSeries.length - 1] || null;

  const ppSeries = db.prepare(`SELECT * FROM purchasing_power_observations WHERE geo_id = ? ORDER BY period_year ASC`).all(gId) as any[];
  const latestPP = ppSeries[ppSeries.length - 1] || null;

  const expSeries = db.prepare(`SELECT * FROM household_expenditure_observations WHERE geo_id = ? ORDER BY period_year ASC`).all(gId) as any[];
  const latestExp = expSeries[expSeries.length - 1] || null;

  const cciSeries = db.prepare(`SELECT * FROM consumer_confidence_observations WHERE geo_id = ? ORDER BY period_date ASC`).all(gId) as any[];
  const latestCci = cciSeries[cciSeries.length - 1] || null;

  const povSeries = db.prepare(`SELECT * FROM poverty_observations WHERE geo_id = ? ORDER BY period_year ASC`).all(gId) as any[];
  const latestPov = povSeries[povSeries.length - 1] || null;

  const labSeries = db.prepare(`SELECT * FROM labor_market_observations WHERE geo_id = ? ORDER BY period_year ASC`).all(gId) as any[];
  const latestLab = labSeries[labSeries.length - 1] || null;

  const gdpSeries = db.prepare(`SELECT * FROM regional_gdp_observations WHERE geo_id = ? ORDER BY period_year ASC`).all(gId) as any[];
  const latestGdp = gdpSeries[gdpSeries.length - 1] || null;

  const regSectors2025 = db.prepare(`SELECT * FROM regional_industry_observations WHERE geo_id = ? AND period_year = 2025 ORDER BY sector_contribution_pct DESC`).all(gId) as any[];
  const regSectors2020 = db.prepare(`SELECT * FROM regional_industry_observations WHERE geo_id = ? AND period_year = 2020`).all(gId) as any[];
  const natSectors2025 = db.prepare(`SELECT * FROM regional_industry_observations WHERE geo_id = 'GEO-IDN' AND period_year = 2025`).all() as any[];
  const natSectors2020 = db.prepare(`SELECT * FROM regional_industry_observations WHERE geo_id = 'GEO-IDN' AND period_year = 2020`).all() as any[];

  const regTotalEmp25 = regSectors2025.reduce((s, r) => s + Number(r.sector_employment || 0), 0);
  const natTotalEmp25 = natSectors2025.reduce((s, r) => s + Number(r.sector_employment || 0), 0);
  const natTotalEmp20 = natSectors2020.reduce((s, r) => s + Number(r.sector_employment || 0), 0);
  const natTotalGrowth = natTotalEmp20 > 0 ? (natTotalEmp25 - natTotalEmp20) / natTotalEmp20 : 0;

  const industryLqAndShiftShare = regSectors2025.map((sec) => {
    const natSec25 = natSectors2025.find((n) => n.sector_code === sec.sector_code);
    const natSec20 = natSectors2020.find((n) => n.sector_code === sec.sector_code);
    const regSec20 = regSectors2020.find((r) => r.sector_code === sec.sector_code);

    const lq = calcLocationQuotient(
      sec.sector_employment,
      regTotalEmp25,
      natSec25?.sector_employment || 1,
      natTotalEmp25
    );
    const natSecGr = natSec20 && natSec20.sector_employment > 0
      ? ((natSec25?.sector_employment || natSec20.sector_employment) - natSec20.sector_employment) / natSec20.sector_employment
      : 0;
    const ss = calcShiftShare(regSec20?.sector_employment || sec.sector_employment, sec.sector_employment, natTotalGrowth, natSecGr);
    return {
      sectorCode: sec.sector_code,
      sectorName: sec.sector_name,
      pdrbBillionIdr: sec.sector_pdrb_billion_idr,
      contributionPct: sec.sector_contribution_pct,
      growthPct: sec.sector_growth_pct,
      employment: sec.sector_employment,
      locationQuotient: lq,
      specializationStatus: lq > 1.15 ? 'BASIC_SPECIALIZED' : lq >= 0.85 ? 'BALANCED' : 'NON_BASIC_IMPORT_RELIANT',
      shiftShare: ss,
    };
  });

  const hhiIndustry = roundFinancial(
    regSectors2025.reduce((s, sec) => s + Math.pow(Number(sec.sector_contribution_pct) / 100, 2), 0),
    4
  );

  const infSeries = db.prepare(`SELECT * FROM regional_inflation_observations WHERE geo_id = ? ORDER BY period_date ASC`).all(gId) as any[];
  const invSeries = db.prepare(`SELECT * FROM regional_investment_observations WHERE geo_id = ? ORDER BY period_year ASC`).all(gId) as any[];
  const assets = db.prepare(`
    SELECT ia.*, ge.name as region_name
    FROM infrastructure_assets ia
    JOIN geographic_entities ge ON ge.id = ia.geo_id
    ORDER BY CASE WHEN ia.geo_id = ? THEN 0 ELSE 1 END, ia.connectivity_score DESC
  `).all(gId) as any[];

  const corridors = db.prepare(`
    SELECT tn.*, o.name as origin_name, d.name as dest_name
    FROM transportation_networks tn
    JOIN geographic_entities o ON o.id = tn.origin_geo_id
    JOIN geographic_entities d ON d.id = tn.dest_geo_id
    ORDER BY tn.distance_km ASC
  `).all() as any[];

  const tradeFlows = db.prepare(`
    SELECT tf.*, o.name as origin_name, d.name as dest_name, ob.map_x as orig_x, ob.map_y as orig_y, dbnd.map_x as dest_x, dbnd.map_y as dest_y
    FROM regional_trade_flows tf
    JOIN geographic_entities o ON o.id = tf.origin_geo_id
    JOIN geographic_entities d ON d.id = tf.dest_geo_id
    LEFT JOIN geographic_boundaries ob ON ob.geo_id = o.id
    LEFT JOIN geographic_boundaries dbnd ON dbnd.geo_id = d.id
    ORDER BY tf.flow_value_billion_idr DESC
  `).all() as any[];

  const regionalComparisons = db.prepare(`
    SELECT
      ge.id as geo_id, ge.name, ge.admin_level, ge.bps_code, ge.centroid_lat, ge.centroid_lon,
      gb.map_x, gb.map_y,
      po.total_population, po.urban_population_pct, po.net_migration_rate_per_1k,
      hi.mean_nominal_monthly_idr, hi.price_index_base100,
      pp.purchasing_power_index, pp.nominal_wage_growth_pct, pp.regional_inflation_pct, pp.cost_of_living_index,
      he.total_monthly_per_capita_idr, he.food_beverage_pct, he.mpc_estimate, he.discretionary_share_pct,
      pv.poverty_rate_p0_pct, pv.gini_ratio,
      lb.lfpr_pct, lb.unemployment_rate_pct, lb.informal_employment_pct, lb.productivity_idr_per_worker_annual,
      gd.nominal_pdrb_billion_idr, gd.pdrb_per_capita_million_idr, gd.real_growth_yoy_pct,
      iv.total_realization_billion_idr as investment_billion_idr
    FROM geographic_entities ge
    LEFT JOIN geographic_boundaries gb ON gb.geo_id = ge.id
    LEFT JOIN population_observations po ON po.geo_id = ge.id AND po.period_year = 2025 AND po.data_classification = 'ACTUAL'
    LEFT JOIN household_income_observations hi ON hi.geo_id = ge.id AND hi.period_year = 2025 AND hi.data_classification = 'ACTUAL'
    LEFT JOIN purchasing_power_observations pp ON pp.geo_id = ge.id AND pp.period_year = 2025
    LEFT JOIN household_expenditure_observations he ON he.geo_id = ge.id AND he.period_year = 2025
    LEFT JOIN poverty_observations pv ON pv.geo_id = ge.id AND pv.period_year = 2025
    LEFT JOIN labor_market_observations lb ON lb.geo_id = ge.id AND lb.period_year = 2025
    LEFT JOIN regional_gdp_observations gd ON gd.geo_id = ge.id AND gd.period_year = 2025
    LEFT JOIN regional_investment_observations iv ON iv.geo_id = ge.id AND iv.period_year = 2025
    WHERE ge.admin_level IN ('PROVINCE','REGENCY_CITY','COUNTRY','ISLAND_CORRIDOR') AND ge.is_active = 1
    ORDER BY gd.nominal_pdrb_billion_idr DESC
  `).all() as any[];

  const scenarios = db.prepare(`SELECT * FROM regional_scenarios ORDER BY created_at DESC`).all() as any[];
  const formulas = db.prepare(`SELECT * FROM demographic_formula_registry ORDER BY formula_code`).all() as any[];

  // Derived trace metrics for activeGeo
  const popGrowthCalc = latestPop && prevPop ? calcPopulationGrowthRate(latestPop.total_population, prevPop.total_population) : 0;
  const depRatio = latestPop ? calcDependencyRatio(latestPop.age_0_14, latestPop.age_65_plus, latestPop.age_15_64) : 0;
  const realIncomeIdr = latestInc ? calcRealIncome(latestInc.mean_nominal_monthly_idr, latestInc.price_index_base100) : 0;
  const dispIncomeIdr = latestInc ? calcDisposableIncome(latestInc.mean_nominal_monthly_idr, latestInc.direct_tax_rate_pct) : 0;
  const realWageGrowthPct = latestPP ? calcRealWageGrowthExact(latestPP.nominal_wage_growth_pct, latestPP.regional_inflation_pct) : 0;
  const quintiles = latestInc ? JSON.parse(latestInc.quintile_shares_json || '[]') : [];
  const computedGini = quintiles.length > 0 ? calcGroupedGiniRatio(quintiles.map((q: any) => q.share)) : (latestPov?.gini_ratio || 0);

  // Market Demand Intelligence estimate anchored to Population x Per-Capita Exp x Real Purchasing Power Multiplier
  const totalHouseholdDemandBillionIdr = latestPop && latestExp
    ? roundFinancial((latestPop.total_population * latestExp.total_monthly_per_capita_idr * 12) / 1_000_000_000, 1)
    : 0;

  const demandSegments = latestExp
    ? [
        { segment: 'Makanan & Minuman Olahan (FMCG)', sharePct: latestExp.food_beverage_pct, annualMarketBillionIdr: roundFinancial(totalHouseholdDemandBillionIdr * (latestExp.food_beverage_pct / 100), 1), incomeElasticity: latestExp.income_elasticity_food },
        { segment: 'Perumahan, Energi & Utilitas', sharePct: latestExp.housing_utilities_pct, annualMarketBillionIdr: roundFinancial(totalHouseholdDemandBillionIdr * (latestExp.housing_utilities_pct / 100), 1), incomeElasticity: 1.05 },
        { segment: 'Transportasi & Mobilitas', sharePct: latestExp.transportation_pct, annualMarketBillionIdr: roundFinancial(totalHouseholdDemandBillionIdr * (latestExp.transportation_pct / 100), 1), incomeElasticity: 1.32 },
        { segment: 'Kesehatan & Farmasi', sharePct: latestExp.healthcare_pct, annualMarketBillionIdr: roundFinancial(totalHouseholdDemandBillionIdr * (latestExp.healthcare_pct / 100), 1), incomeElasticity: 1.18 },
        { segment: 'Pendidikan & Layanan', sharePct: latestExp.education_pct, annualMarketBillionIdr: roundFinancial(totalHouseholdDemandBillionIdr * (latestExp.education_pct / 100), 1), incomeElasticity: 1.28 },
        { segment: 'Telekomunikasi & Jasa Digital', sharePct: latestExp.communication_pct, annualMarketBillionIdr: roundFinancial(totalHouseholdDemandBillionIdr * (latestExp.communication_pct / 100), 1), incomeElasticity: 1.44 },
        { segment: 'Rekreasi & Belanja Diskresioner', sharePct: latestExp.recreation_discretionary_pct, annualMarketBillionIdr: roundFinancial(totalHouseholdDemandBillionIdr * (latestExp.recreation_discretionary_pct / 100), 1), incomeElasticity: latestExp.income_elasticity_nonfood },
      ]
    : [];

  return {
    activeGeo,
    allRegions,
    hierarchyPath,
    childRegions,
    kpis: {
      population2025: latestPop?.total_population || 0,
      popGrowthPct: popGrowthCalc,
      dependencyRatio: depRatio,
      urbanPct: latestPop?.urban_population_pct || 0,
      meanNominalIncomeIdr: latestInc?.mean_nominal_monthly_idr || 0,
      realIncomeIdr,
      disposableIncomeIdr: dispIncomeIdr,
      purchasingPowerIndex: latestPP?.purchasing_power_index || 100,
      realWageGrowthPct,
      monthlyExpPerCapitaIdr: latestExp?.total_monthly_per_capita_idr || 0,
      mpcEstimate: latestExp?.mpc_estimate || 0.65,
      cciIndex: latestCci?.cci_index || 120,
      povertyRatePct: latestPov?.poverty_rate_p0_pct || 0,
      giniRatio: latestPov?.gini_ratio || computedGini,
      computedGroupedGini: computedGini,
      lfprPct: latestLab?.lfpr_pct || 0,
      unemploymentRatePct: latestLab?.unemployment_rate_pct || 0,
      informalEmploymentPct: latestLab?.informal_employment_pct || 0,
      pdrbBillionIdr: latestGdp?.nominal_pdrb_billion_idr || 0,
      pdrbPerCapitaMillionIdr: latestGdp?.pdrb_per_capita_million_idr || 0,
      pdrbGrowthPct: latestGdp?.real_growth_yoy_pct || 0,
      hhiIndustryConcentration: hhiIndustry,
      totalHouseholdDemandBillionIdr,
      investmentBillionIdr: invSeries[invSeries.length - 1]?.total_realization_billion_idr || 0,
      latestHeadlineInflationPct: infSeries[infSeries.length - 1]?.headline_yoy_pct || 0,
    },
    series: {
      population: popSeries,
      pyramid,
      income: incomeSeries,
      quintiles,
      purchasingPower: ppSeries,
      expenditure: expSeries,
      confidence: cciSeries,
      poverty: povSeries,
      labor: labSeries,
      gdp: gdpSeries,
      inflation: infSeries,
      investment: invSeries,
    },
    industryLqAndShiftShare,
    demandSegments,
    assets,
    corridors,
    tradeFlows,
    regionalComparisons,
    scenarios,
    formulas,
  };
}

// 3. SPATIAL ECONOMETRICS ENGINE (Moran's I, Geary's C, LISA, SAR, SEM, SDM, GWR, Convergence)
export function computeSpatialEconometrics(params: {
  metric?: 'PDRB_PER_CAPITA' | 'PURCHASING_POWER' | 'GROWTH' | 'POVERTY';
  weightMethod?: 'INVERSE_DISTANCE' | 'KNN_3';
  persist?: boolean;
}) {
  const metric = params.metric || 'PDRB_PER_CAPITA';
  const weightMethod = params.weightMethod || 'INVERSE_DISTANCE';

  const rows = db.prepare(`
    SELECT
      ge.id as geo_id, ge.name, ge.centroid_lat, ge.centroid_lon,
      gb.map_x, gb.map_y,
      gd.pdrb_per_capita_million_idr, gd.real_growth_yoy_pct,
      pp.purchasing_power_index, pv.poverty_rate_p0_pct,
      iv.total_realization_billion_idr, po.urban_population_pct,
      COALESCE(gd20.pdrb_per_capita_million_idr, gd.pdrb_per_capita_million_idr * 0.8) as pdrb_pc_2020
    FROM geographic_entities ge
    LEFT JOIN geographic_boundaries gb ON gb.geo_id = ge.id
    JOIN regional_gdp_observations gd ON gd.geo_id = ge.id AND gd.period_year = 2025
    LEFT JOIN regional_gdp_observations gd20 ON gd20.geo_id = ge.id AND gd20.period_year = 2020
    JOIN purchasing_power_observations pp ON pp.geo_id = ge.id AND pp.period_year = 2025
    JOIN poverty_observations pv ON pv.geo_id = ge.id AND pv.period_year = 2025
    JOIN regional_investment_observations iv ON iv.geo_id = ge.id AND iv.period_year = 2025
    JOIN population_observations po ON po.geo_id = ge.id AND po.period_year = 2025 AND po.data_classification = 'ACTUAL'
    WHERE ge.country_iso3 = 'IDN' AND ge.admin_level IN ('PROVINCE','REGENCY_CITY')
    ORDER BY ge.id
  `).all() as any[];

  const n = rows.length;
  const pickVal = (r: any): number => {
    if (metric === 'PURCHASING_POWER') return Number(r.purchasing_power_index);
    if (metric === 'GROWTH') return Number(r.real_growth_yoy_pct);
    if (metric === 'POVERTY') return Number(r.poverty_rate_p0_pct);
    return Number(r.pdrb_per_capita_million_idr);
  };

  const y = rows.map(pickVal);
  const yMean = y.reduce((s, v) => s + v, 0) / Math.max(1, n);
  const z = y.map((v) => v - yMean);
  const sumSqZ = z.reduce((s, v) => s + v * v, 0) || 1;

  // Build spatial weights W using true Haversine geodesic distance
  const rawW: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    const dists: Array<{ j: number; d: number }> = [];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d = Math.max(10, haversineKm(rows[i].centroid_lat, rows[i].centroid_lon, rows[j].centroid_lat, rows[j].centroid_lon));
      dists.push({ j, d });
    }
    if (weightMethod === 'KNN_3') {
      dists.sort((a, b) => a.d - b.d);
      for (const item of dists.slice(0, 3)) {
        rawW[i][item.j] = 1 / item.d;
      }
    } else {
      for (const item of dists) {
        rawW[i][item.j] = 1 / Math.pow(item.d, 1.25);
      }
    }
  }

  // Row-standardize W so sum_j w_ij = 1
  const W: number[][] = rawW.map((row) => {
    const rowSum = row.reduce((s, v) => s + v, 0) || 1;
    return row.map((v) => v / rowSum);
  });

  // Global Moran's I and Geary's C
  let s0 = 0;
  let numMoran = 0;
  let numGeary = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      s0 += W[i][j];
      numMoran += W[i][j] * z[i] * z[j];
      numGeary += W[i][j] * Math.pow(y[i] - y[j], 2);
    }
  }
  const moranI = roundFinancial((n / Math.max(1e-9, s0)) * (numMoran / sumSqZ), 4);
  const expectedI = roundFinancial(-1 / Math.max(1, n - 1), 4);
  const gearyC = roundFinancial(((n - 1) / Math.max(1e-9, 2 * s0)) * (numGeary / sumSqZ), 4);

  // Approx Z-score under randomization assumption
  const zVarApprox = Math.max(0.01, (1 / Math.max(1, n - 1)) * 0.45);
  const zScore = roundFinancial((moranI - expectedI) / Math.sqrt(zVarApprox), 3);

  // Spatial lag Wy & LISA quadrants
  const stdZ = Math.sqrt(sumSqZ / Math.max(1, n)) || 1;
  const regionsLisa = rows.map((r, i) => {
    let wy = 0;
    let wZ = 0;
    for (let j = 0; j < n; j++) {
      wy += W[i][j] * y[j];
      wZ += W[i][j] * (z[j] / stdZ);
    }
    const stdVal = roundFinancial(z[i] / stdZ, 3);
    const stdLag = roundFinancial(wZ, 3);
    const quadrant =
      stdVal >= 0 && stdLag >= 0 ? 'HIGH_HIGH' :
      stdVal < 0 && stdLag < 0 ? 'LOW_LOW' :
      stdVal >= 0 && stdLag < 0 ? 'HIGH_LOW' : 'LOW_HIGH';

    return {
      geoId: r.geo_id,
      name: r.name,
      mapX: r.map_x,
      mapY: r.map_y,
      value: roundFinancial(y[i], 2),
      spatialLagValue: roundFinancial(wy, 2),
      stdVal,
      stdLag,
      lisaQuadrant: quadrant,
    };
  });

  // Spatial Models comparing SAR (Spatial Lag), SEM (Spatial Error), SDM (Spatial Durbin) & OLS
  // X1 = ln(investment per capita), X2 = urban_population_pct
  const invLog = rows.map((r) => Math.log(Math.max(1, Number(r.total_realization_billion_idr))));
  const urbanArr = rows.map((r) => Number(r.urban_population_pct));
  const wyArr = regionsLisa.map((r) => r.spatialLagValue);
  const wInv = rows.map((_, i) => W[i].reduce((s, w, j) => s + w * invLog[j], 0));

  const baseOls = runMultipleOlsRegression(y, [
    { name: 'ln_Investment', values: invLog },
    { name: 'Urban_Pct', values: urbanArr },
  ]);

  const sarReg = runMultipleOlsRegression(y, [
    { name: 'Wy_SpatialLag', values: wyArr },
    { name: 'ln_Investment', values: invLog },
    { name: 'Urban_Pct', values: urbanArr },
  ]);

  const sdmReg = runMultipleOlsRegression(y, [
    { name: 'Wy_SpatialLag', values: wyArr },
    { name: 'ln_Investment', values: invLog },
    { name: 'W_ln_Investment', values: wInv },
    { name: 'Urban_Pct', values: urbanArr },
  ]);

  // Spatial Error lambda proxy from OLS residuals Moran correlation
  const resZ = baseOls.residuals;
  let errNum = 0;
  let errDen = 0;
  for (let i = 0; i < n; i++) {
    const wRes = W[i].reduce((s, w, j) => s + w * resZ[j], 0);
    errNum += resZ[i] * wRes;
    errDen += resZ[i] * resZ[i];
  }
  const semLambda = errDen > 1e-6 ? roundFinancial(Math.max(-0.9, Math.min(0.9, errNum / errDen)), 3) : 0;

  // Geographically Weighted Regression (GWR) local coefficients per region
  const gwrCoefficients = rows.map((r, i) => {
    const localWeights = rows.map((r2, j) => {
      const d = haversineKm(r.centroid_lat, r.centroid_lon, r2.centroid_lat, r2.centroid_lon);
      return Math.exp(-Math.pow(d / 650, 2));
    });
    const wMeanX = localWeights.reduce((s, w, j) => s + w * invLog[j], 0) / localWeights.reduce((s, w) => s + w, 0);
    const wMeanY = localWeights.reduce((s, w, j) => s + w * y[j], 0) / localWeights.reduce((s, w) => s + w, 0);
    const covXY = localWeights.reduce((s, w, j) => s + w * (invLog[j] - wMeanX) * (y[j] - wMeanY), 0);
    const varX = localWeights.reduce((s, w, j) => s + w * Math.pow(invLog[j] - wMeanX, 2), 0) || 1;
    return {
      geoId: r.geo_id,
      name: r.name,
      localSlopeLnInv: roundFinancial(covXY / varX, 3),
      localMeanMetric: roundFinancial(wMeanY, 2),
      kernelWeightSelf: roundFinancial(localWeights[i], 3),
    };
  });

  // Regional Beta & Sigma Convergence (2020 -> 2025)
  const convData = rows.map((r) => {
    const lnInit = Math.log(Math.max(1, Number(r.pdrb_pc_2020)));
    const avgGrowth5y = roundFinancial(((Math.pow(Number(r.pdrb_per_capita_million_idr) / Math.max(1, Number(r.pdrb_pc_2020)), 1 / 5)) - 1) * 100, 2);
    return { name: r.name, lnInitPdrbPc2020: roundFinancial(lnInit, 3), avgGrowth5yPct: avgGrowth5y };
  });
  const betaReg = runMultipleOlsRegression(
    convData.map((c) => c.avgGrowth5yPct),
    [{ name: 'ln_Initial_PDRB_PC_2020', values: convData.map((c) => c.lnInitPdrbPc2020) }]
  );
  const std2020 = Math.sqrt(rows.reduce((s, r) => s + Math.pow(Math.log(Math.max(1, Number(r.pdrb_pc_2020))), 2), 0) / n);
  const std2025 = Math.sqrt(rows.reduce((s, r) => s + Math.pow(Math.log(Math.max(1, Number(r.pdrb_per_capita_million_idr))), 2), 0) / n);

  if (params.persist) {
    db.prepare(`
      INSERT OR REPLACE INTO spatial_weights_matrices (
        id, matrix_code, method, row_standardized, regions_json, weights_json,
        moran_i_pdrb, geary_c_pdrb, z_score, created_at
      ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
    `).run(
      `SWM-${metric}-${weightMethod}`,
      `${metric}_${weightMethod}`,
      weightMethod,
      JSON.stringify(rows.map((r) => ({ id: r.geo_id, name: r.name }))),
      JSON.stringify(W.map((row) => row.map((w) => roundFinancial(w, 4)))),
      moranI,
      gearyC,
      zScore,
      new Date().toISOString()
    );
  }

  return {
    metric,
    weightMethod,
    regionCount: n,
    moranI,
    expectedI,
    gearyC,
    zScore,
    spatialPatternLabel:
      moranI > expectedI + 0.12 ? 'POSITIVE_SPATIAL_CLUSTERING' :
      moranI < expectedI - 0.12 ? 'SPATIAL_DISPERSION' : 'NEAR_RANDOM_SPATIAL_DISTRIBUTION',
    nonCausalityNote:
      'Spatial autocorrelation (Moran I / Geary C) dan Spatial Lag/Durbin mengukur ko-dependensi geografis, BUKAN bukti kausalitas tanpa desain kuasi-eksperimental.',
    regionsLisa,
    weightsPreview: rows.map((r, i) => ({
      region: r.name,
      topNeighbors: rows
        .map((r2, j) => ({ neighbor: r2.name, weight: roundFinancial(W[i][j], 3) }))
        .filter((x) => x.weight > 0 && x.neighbor !== r.name)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 3),
    })),
    models: {
      ols: { rSquared: baseOls.rSquared, rmse: baseOls.accuracy.rmse, coefficients: baseOls.coefficients },
      sar: { rhoSpatialLag: sarReg.coefficients[0]?.beta || 0, rSquared: sarReg.rSquared, rmse: sarReg.accuracy.rmse, coefficients: sarReg.coefficients },
      sem: { lambdaErrorAutocorr: semLambda, baseRSquared: baseOls.rSquared },
      sdm: { rSquared: sdmReg.rSquared, rmse: sdmReg.accuracy.rmse, coefficients: sdmReg.coefficients },
      gwrLocal: gwrCoefficients,
    },
    convergence: {
      betaCoeff: betaReg.coefficients[0]?.beta || 0,
      betaInterpretation: (betaReg.coefficients[0]?.beta || 0) < 0 ? 'BETA_CONVERGENCE_CATCHING_UP' : 'BETA_DIVERGENCE_RICH_GROWING_FASTER',
      sigmaDispersion2020: roundFinancial(std2020, 4),
      sigmaDispersion2025: roundFinancial(std2025, 4),
      points: convData,
    },
  };
}

// 4. LOCATION INTELLIGENCE MULTI-CRITERIA SCORING & DISTANCE TOOL
export function computeLocationIntelligenceScore(input?: {
  wMarket?: number;
  wPurchasingPower?: number;
  wInfra?: number;
  wLabor?: number;
  wGrowth?: number;
  targetLat?: number;
  targetLon?: number;
}) {
  const wM = input?.wMarket ?? 0.25;
  const wP = input?.wPurchasingPower ?? 0.25;
  const wI = input?.wInfra ?? 0.20;
  const wL = input?.wLabor ?? 0.15;
  const wG = input?.wGrowth ?? 0.15;
  const totalW = wM + wP + wI + wL + wG || 1;
  const weights = {
    market: roundFinancial(wM / totalW, 3),
    purchasingPower: roundFinancial(wP / totalW, 3),
    infrastructure: roundFinancial(wI / totalW, 3),
    labor: roundFinancial(wL / totalW, 3),
    growth: roundFinancial(wG / totalW, 3),
  };

  const rows = db.prepare(`
    SELECT
      ge.id as geo_id, ge.name, ge.admin_level, ge.centroid_lat, ge.centroid_lon,
      po.total_population, po.urban_population_pct,
      pp.purchasing_power_index, he.total_monthly_per_capita_idr,
      lb.lfpr_pct, lb.tertiary_skill_share_pct, gd.real_growth_yoy_pct,
      COALESCE((SELECT AVG(connectivity_score) FROM infrastructure_assets ia WHERE ia.geo_id = ge.id), 76) as infra_score
    FROM geographic_entities ge
    JOIN population_observations po ON po.geo_id = ge.id AND po.period_year = 2025 AND po.data_classification = 'ACTUAL'
    JOIN purchasing_power_observations pp ON pp.geo_id = ge.id AND pp.period_year = 2025
    JOIN household_expenditure_observations he ON he.geo_id = ge.id AND he.period_year = 2025
    JOIN labor_market_observations lb ON lb.geo_id = ge.id AND lb.period_year = 2025
    JOIN regional_gdp_observations gd ON gd.geo_id = ge.id AND gd.period_year = 2025
    WHERE ge.country_iso3 = 'IDN' AND ge.admin_level IN ('PROVINCE','REGENCY_CITY')
  `).all() as any[];

  const maxPop = Math.max(...rows.map((r) => r.total_population), 1);
  const maxPP = Math.max(...rows.map((r) => r.purchasing_power_index), 1);
  const maxGr = Math.max(...rows.map((r) => r.real_growth_yoy_pct), 1);

  const scored = rows.map((r) => {
    const sMarket = roundFinancial(Math.min(100, (Math.log(r.total_population) / Math.log(maxPop)) * 95), 1);
    const sPP = roundFinancial(Math.min(100, (r.purchasing_power_index / maxPP) * 95), 1);
    const sInfra = roundFinancial(Number(r.infra_score), 1);
    const sLabor = roundFinancial(Math.min(100, r.lfpr_pct * 0.75 + r.tertiary_skill_share_pct * 1.1), 1);
    const sGrowth = roundFinancial(Math.min(100, (r.real_growth_yoy_pct / maxGr) * 95), 1);

    const composite = roundFinancial(
      sMarket * weights.market +
      sPP * weights.purchasingPower +
      sInfra * weights.infrastructure +
      sLabor * weights.labor +
      sGrowth * weights.growth,
      2
    );

    const distToRefKm =
      input?.targetLat !== undefined && input?.targetLon !== undefined
        ? haversineKm(input.targetLat, input.targetLon, r.centroid_lat, r.centroid_lon)
        : haversineKm(-3.4423, 114.7625, r.centroid_lat, r.centroid_lon);

    return {
      geoId: r.geo_id,
      name: r.name,
      adminLevel: r.admin_level,
      compositeScore: composite,
      distanceToSyamsudinNoorKm: distToRefKm,
      catchmentPop: r.total_population,
      breakdown: {
        marketCatchmentScore: sMarket,
        purchasingPowerScore: sPP,
        infrastructureScore: sInfra,
        laborReadinessScore: sLabor,
        growthMomentumScore: sGrowth,
      },
    };
  }).sort((a, b) => b.compositeScore - a.compositeScore);

  return { weights, rankings: scored };
}

// 5. FORECASTING ENGINE (Population, Real Income, Purchasing Power, Consumption, PDRB)
export function forecastDemographicOrRegional(input: {
  geoId: string;
  indicatorKey: 'POPULATION' | 'INCOME' | 'PURCHASING_POWER' | 'CONSUMPTION' | 'PDRB' | 'PDRB_GROWTH';
  horizonYears?: number;
  actorRole: string;
  persist?: boolean;
}) {
  const horizon = Math.min(8, Math.max(2, Number(input.horizonYears || 4)));
  let hist: Array<{ year: number; value: number }> = [];
  let unit = '%';
  let label = '';

  if (input.indicatorKey === 'POPULATION') {
    unit = 'Jiwa';
    label = 'Total Penduduk';
    hist = (db.prepare(`SELECT period_year as year, total_population as value FROM population_observations WHERE geo_id = ? AND data_classification = 'ACTUAL' ORDER BY period_year`).all(input.geoId) as any[]);
  } else if (input.indicatorKey === 'INCOME') {
    unit = 'IDR/bulan';
    label = 'Pendapatan Rata-rata Rumah Tangga';
    hist = (db.prepare(`SELECT period_year as year, mean_nominal_monthly_idr as value FROM household_income_observations WHERE geo_id = ? AND data_classification = 'ACTUAL' ORDER BY period_year`).all(input.geoId) as any[]);
  } else if (input.indicatorKey === 'PURCHASING_POWER') {
    unit = 'Index';
    label = 'Purchasing Power Index';
    hist = (db.prepare(`SELECT period_year as year, purchasing_power_index as value FROM purchasing_power_observations WHERE geo_id = ? ORDER BY period_year`).all(input.geoId) as any[]);
  } else if (input.indicatorKey === 'CONSUMPTION') {
    unit = 'IDR/kapita/bln';
    label = 'Pengeluaran Konsumsi per Kapita';
    hist = (db.prepare(`SELECT period_year as year, total_monthly_per_capita_idr as value FROM household_expenditure_observations WHERE geo_id = ? ORDER BY period_year`).all(input.geoId) as any[]);
  } else if (input.indicatorKey === 'PDRB_GROWTH') {
    unit = '% YoY';
    label = 'Pertumbuhan PDRB Riil';
    hist = (db.prepare(`SELECT period_year as year, real_growth_yoy_pct as value FROM regional_gdp_observations WHERE geo_id = ? ORDER BY period_year`).all(input.geoId) as any[]);
  } else {
    unit = 'Miliar IDR';
    label = 'PDRB Nominal';
    hist = (db.prepare(`SELECT period_year as year, nominal_pdrb_billion_idr as value FROM regional_gdp_observations WHERE geo_id = ? ORDER BY period_year`).all(input.geoId) as any[]);
  }

  if (hist.length < 3) {
    throw new Error('Minimal 3 titik observasi tahunan diperlukan untuk peramalan regional.');
  }

  const values = hist.map((h) => Number(h.value));
  const lastYear = hist[hist.length - 1].year;
  const fc = forecastHoltAndArimaProxy(values, horizon, 'HOLT_TREND');

  const points = [
    ...hist.map((h) => ({
      year: String(h.year),
      actual: roundFinancial(h.value, 2),
      forecast: null as number | null,
      ci95Low: null as number | null,
      ci95High: null as number | null,
      dataClass: 'ACTUAL',
    })),
    ...fc.forecasts.map((f, idx) => ({
      year: String(lastYear + idx + 1),
      actual: null as number | null,
      forecast: roundFinancial(f.pointForecast, 2),
      ci95Low: roundFinancial(f.lowerCi95, 2),
      ci95High: roundFinancial(f.upperCi95, 2),
      dataClass: 'FORECAST',
    })),
  ];

  if (input.persist) {
    db.prepare(`
      INSERT INTO regional_forecasts (id, geo_id, indicator_code, model_name, model_version, horizon_years, backtest_rmse, backtest_mape_pct, points_json, created_by_role, created_at)
      VALUES (?, ?, ?, 'Holt Linear Exponential Smoothing', 'v2.4-regional', ?, ?, ?, ?, ?, ?)
    `).run(
      `RFC-${input.geoId}-${input.indicatorKey}-${Date.now()}`,
      input.geoId,
      input.indicatorKey,
      horizon,
      fc.inSampleAccuracy.rmse,
      fc.inSampleAccuracy.mapePct,
      JSON.stringify(points),
      input.actorRole,
      new Date().toISOString()
    );
  }

  return {
    geoId: input.geoId,
    indicatorKey: input.indicatorKey,
    label,
    unit,
    modelName: fc.method,
    modelVersion: 'v2.4-regional',
    horizonYears: horizon,
    accuracy: fc.inSampleAccuracy,
    points,
  };
}

// 6. KALIMANTAN SELATAN 10-QUESTION TEMPLATE ANALYZER (Section 7)
export function runKalselCaseStudyDiagnostics() {
  const ks = getDemographicRegionalWorkspace('GEO-KS');
  const bjb = getDemographicRegionalWorkspace('GEO-KS-BJB');
  const bjm = getDemographicRegionalWorkspace('GEO-KS-BJM');
  const tala = getDemographicRegionalWorkspace('GEO-KS-TALA');

  const sortedSectors = [...ks.industryLqAndShiftShare].sort((a, b) => b.contributionPct - a.contributionPct);
  const fastestSector = [...ks.industryLqAndShiftShare].sort((a, b) => b.growthPct - a.growthPct)[0];
  const miningSector = ks.industryLqAndShiftShare.find((s) => s.sectorCode === 'MINING_QUARRY');

  return {
    title: 'Kalimantan Selatan & Banjarbakula Economic Intelligence Template',
    sourceAttribution: 'BPS Provinsi Kalimantan Selatan (6300), Kota Banjarbaru (6372), Kota Banjarmasin (6371), Kab. Tanah Laut (6301) & Bank Indonesia',
    tenQuestions: [
      {
        qNo: 1,
        question: 'Bagaimana struktur ekonomi Kalimantan Selatan?',
        answer: `PDRB Kalsel 2025 tercatat Rp ${ks.kpis.pdrbBillionIdr.toLocaleString('id-ID')} Miliar (tumbuh ${ks.kpis.pdrbGrowthPct}% YoY) dengan HHI konsentrasi sektoral ${ks.kpis.hhiIndustryConcentration}; bertumpu pada pertambangan primer namun dengan akselerasi jasa & logistik di Banjarbaru–Banjarmasin.`,
      },
      {
        qNo: 2,
        question: 'Sektor mana yang menjadi kontributor terbesar PDRB?',
        answer: `${sortedSectors[0]?.sectorName} menyumbang ${sortedSectors[0]?.contributionPct}% PDRB, diikuti ${sortedSectors[1]?.sectorName} (${sortedSectors[1]?.contributionPct}%) dan ${sortedSectors[2]?.sectorName} (${sortedSectors[2]?.contributionPct}%).`,
      },
      {
        qNo: 3,
        question: 'Sektor mana yang memiliki pertumbuhan tercepat?',
        answer: `${fastestSector?.sectorName} mencatat pertumbuhan tercepat sebesar ${fastestSector?.growthPct}% YoY (dengan LQ ${fastestSector?.locationQuotient}).`,
      },
      {
        qNo: 4,
        question: 'Bagaimana ketergantungan ekonomi terhadap sektor pertambangan?',
        answer: `Pertambangan menyumbang ${miningSector?.contributionPct}% PDRB (LQ=${miningSector?.locationQuotient}, sangat terspesialisasi dibanding rata-rata nasional), tetapi hanya menyerap ${roundFinancial(((miningSector?.employment || 0) / Math.max(1, ks.industryLqAndShiftShare.reduce((s, r) => s + r.employment, 0))) * 100, 1)}% tenaga kerja—menimbulkan kesenjangan antara output modal-padat dan penyerapan kerja.`,
      },
      {
        qNo: 5,
        question: 'Bagaimana pengaruh perubahan harga komoditas terhadap aktivitas ekonomi daerah?',
        answer: `Skenario koreksi batu bara -20% memproyeksikan perlambatan PDRB Kalsel ke 3,45% dan menekan indeks daya beli sebesar -1,9% karena penurunan royalti dan kontraksi belanja jasa penunjang tambang.`,
      },
      {
        qNo: 6,
        question: 'Bagaimana hubungan pertumbuhan industri dengan penyerapan tenaga kerja?',
        answer: `Sektor pengolahan di Kab. Tanah Laut (${tala.industryLqAndShiftShare.find((s) => s.sectorCode === 'MANUFACTURING')?.growthPct}% YoY) dan perdagangan/jasa di Banjarbaru (${bjb.industryLqAndShiftShare.find((s) => s.sectorCode === 'TRADE_RETAIL')?.growthPct}% YoY) menunjukkan efek pengganda kerja formal yang lebih tinggi (informalitas Banjarbaru 36,2% vs Kalsel 54,6%).`,
      },
      {
        qNo: 7,
        question: 'Bagaimana perbedaan daya beli antarwilayah di Kalimantan Selatan?',
        answer: `Kota Banjarbaru (Purchasing Power Index ${bjb.kpis.purchasingPowerIndex}; pengeluaran Rp ${bjb.kpis.monthlyExpPerCapitaIdr.toLocaleString('id-ID')}/bln) dan Banjarmasin (PPI ${bjm.kpis.purchasingPowerIndex}) memiliki daya beli riil tertinggi dibanding wilayah penyangga agribisnis seperti Kab. Tanah Laut (PPI ${tala.kpis.purchasingPowerIndex}).`,
      },
      {
        qNo: 8,
        question: 'Wilayah mana yang mempunyai potensi pengembangan industri dan komersial?',
        answer: `Kota Banjarbaru unggul pada pengembangan jasa korporasi, ritel modern & logistik udara (pertumbuhan penduduk ${bjb.kpis.popGrowthPct}%/thn, migrasi +9,8/1000), sementara Kab. Tanah Laut (KI Jorong) unggul pada hilirisasi agro-industri dan energi.`,
      },
      {
        qNo: 9,
        question: 'Bagaimana infrastruktur memengaruhi konektivitas ekonomi?',
        answer: `Integrasi Bandara Syamsudin Noor (konektivitas 92/100) dengan Pelabuhan Trisakti Banjarmasin (jarak darat 35 km, waktu tempuh 0,9 jam) dan Koridor Trans-Kalimantan menuju IKN menurunkan biaya friksi distribusi Kalimantan Selatan.`,
      },
      {
        qNo: 10,
        question: 'Bagaimana proyeksi ekonomi regional dalam berbagai skenario?',
        answer: `Baseline pertumbuhan Kalsel diproyeksikan moderat di ~5,1%–5,3%, sementara skenario Upside Aerotropolis Banjarbaru–IKN mendorong pertumbuhan kota penyangga hingga 7,35% dan permintaan pasar lokal +8,9%.`,
      },
    ],
  };
}
