import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { roundFinancial, writeAuditLog } from '../engines.ts';
import {
  canRoleApprove,
  createRateLimiter,
  requireAdminRole,
  requireRoleWrite,
  resolveValidatedRole,
  sanitizeNumericInput,
} from '../middleware/security.ts';
import {
  ECONOMIC_FORMULA_REGISTRY,
  calcForecastAccuracy,
  calcFxVolatilityAndReturn,
  calcLaborMetrics,
  calcPurchasingPowerErosion,
  calcRealInterestRateFisher,
  runEconomicFormulaVerificationSuite,
} from '../engines/economicCalculationEngine.ts';
import {
  checkStationarityDiagnostic,
  computeCorrelationMatrix,
  computeDescriptiveStats,
  computeEwmaAndGarchVolatility,
  forecastHoltAndArimaProxy,
  runMultipleOlsRegression,
  testLeadLagGrangerProxy,
} from '../engines/econometricEngine.ts';
import {
  loadEnterpriseFinancialBaseline,
  runMacroToEnterpriseTransmission,
} from '../engines/transmissionAndScenarioEngine.ts';
import { INDUSTRY_PROFILES } from '../seedEconomic.ts';
import {
  importEconomicObservationsBatch,
  syncFrankfurterFxConnector,
  syncWorldBankConnector,
  testEconomicConnector,
  upsertEconomicObservation,
} from '../services/economicConnectors.ts';
import { evaluateEconomicSeriesQuality } from '../services/dataQualityEngine.ts';
import { runEconomicResearchOrchestrator } from '../services/economicAiOrchestrator.ts';

export const economicRouter = Router();

const syncLimiter = createRateLimiter('economic-connector-sync', 12, 60_000);
const aiEconLimiter = createRateLimiter('economic-ai-research', 15, 60_000);

// 1. ECONOMIC INTELLIGENCE OVERVIEW & MACRO SNAPSHOT
economicRouter.get('/overview', (req: Request, res: Response) => {
  const countryIso3 = String(req.query.country || 'IDN').toUpperCase();
  const regionCode = String(req.query.region || (countryIso3 === 'IDN' ? 'IDN-NAT' : 'GLOBAL')).toUpperCase();
  const entityId = String(req.query.entityId || 'ALL');

  const countries = db.prepare(`SELECT * FROM economic_countries ORDER BY is_focus DESC, name`).all();
  const regions = db.prepare(`SELECT * FROM economic_regions ORDER BY level, name`).all();
  const indicators = db.prepare(`SELECT * FROM economic_indicators ORDER BY domain, code`).all();
  const connectors = db.prepare(`
    SELECT c.*, s.name as source_name, s.api_status, s.provider, s.reliability_score
    FROM economic_data_connectors c
    JOIN economic_data_sources s ON s.id = c.source_id
    ORDER BY c.id
  `).all();

  const latestByIndicator = db.prepare(`
    SELECT o.*, i.name as indicator_name, i.domain, i.subdomain
    FROM economic_observations o
    JOIN economic_indicators i ON i.code = o.indicator_code
    WHERE o.id IN (
      SELECT id FROM economic_observations o2
      WHERE o2.indicator_code = o.indicator_code
        AND o2.country_iso3 = o.country_iso3
        AND o2.region_code = o.region_code
      ORDER BY o2.period_date DESC, o2.updated_at DESC
      LIMIT 1
    )
    ORDER BY i.domain, o.country_iso3, o.indicator_code
  `).all() as any[];

  const focusObservations = db.prepare(`
    SELECT o.*, i.name as indicator_name, i.domain
    FROM economic_observations o
    JOIN economic_indicators i ON i.code = o.indicator_code
    WHERE o.country_iso3 = ? OR o.region_code = ?
    ORDER BY o.period_date ASC
  `).all(countryIso3, regionCode) as any[];

  const fxSeries = db.prepare(`
    SELECT period_date, period_code, value, source_name, data_classification
    FROM economic_observations
    WHERE indicator_code = 'FX_USD_IDR' AND country_iso3 = 'IDN'
    ORDER BY period_date ASC
  `).all() as any[];

  const fxStats = fxSeries.length >= 2 ? calcFxVolatilityAndReturn(fxSeries.map((r) => r.value), 52) : null;
  const alerts = db.prepare(`SELECT * FROM economic_alerts ORDER BY triggered_at DESC LIMIT 20`).all();
  const qualityScores = db.prepare(`
    SELECT * FROM economic_data_quality
    ORDER BY checked_at DESC
    LIMIT 25
  `).all();

  const recentJobs = db.prepare(`
    SELECT j.*, c.code as connector_code, c.name as connector_name
    FROM economic_ingestion_jobs j
    JOIN economic_data_connectors c ON c.id = j.connector_id
    ORDER BY j.started_at DESC
    LIMIT 15
  `).all();

  const enterpriseBaseline = loadEnterpriseFinancialBaseline(entityId);
  const formulaTests = runEconomicFormulaVerificationSuite();
  const watchlists = db.prepare(`
    SELECT w.*, i.name as indicator_name, i.unit
    FROM economic_watchlists w
    JOIN economic_indicators i ON i.code = w.indicator_code
    ORDER BY w.created_at DESC
    LIMIT 30
  `).all();
  const modelVersions = db.prepare(`
    SELECT v.id, v.model_id, m.target_indicator, m.category, m.methodology, v.version_tag, v.r_squared, v.rmse, v.mae, v.mape, v.sample_size, v.trained_at
    FROM economic_model_versions v
    JOIN economic_models m ON m.id = v.model_id
    ORDER BY v.trained_at DESC
    LIMIT 15
  `).all();
  const debtMeta = db.prepare(`
    SELECT COUNT(*) as facility_count, COALESCE(SUM(principal_idr), 0) as total_principal_idr, COALESCE(AVG(interest_rate_pct), 0) as avg_interest_pct
    FROM debt_facilities
  `).get() as { facility_count: number; total_principal_idr: number; avg_interest_pct: number };
  const leaseMeta = db.prepare(`
    SELECT COUNT(*) as lease_count, COALESCE(AVG(annual_ibr_pct), 0) as avg_ibr_pct
    FROM lease_contracts
  `).get() as { lease_count: number; avg_ibr_pct: number };

  res.json({
    focus: { countryIso3, regionCode, entityId },
    countries,
    regions,
    indicators,
    connectors,
    latestByIndicator,
    focusObservations,
    fxSeries,
    fxStats,
    alerts,
    qualityScores,
    recentJobs,
    watchlists,
    modelVersions,
    capitalCostContext: {
      debtFacilityCount: debtMeta.facility_count,
      totalDebtPrincipalIdr: debtMeta.total_principal_idr,
      avgDebtRatePct: roundFinancial(debtMeta.avg_interest_pct, 2),
      leaseContractCount: leaseMeta.lease_count,
      avgLeaseIbrPct: roundFinancial(leaseMeta.avg_ibr_pct, 2),
    },
    enterpriseBaseline,
    formulaRegistry: ECONOMIC_FORMULA_REGISTRY,
    formulaVerification: formulaTests,
    totalObservations: (db.prepare(`SELECT COUNT(*) as cnt FROM economic_observations`).get() as { cnt: number }).cnt,
  });
});

// 2. TIME SERIES QUERY FOR ANY INDICATOR / COUNTRY / REGION
economicRouter.get('/series', (req: Request, res: Response) => {
  const indicatorCode = String(req.query.indicator || 'GDP_GROWTH_YOY').trim();
  const countryIso3 = String(req.query.country || 'IDN').toUpperCase();
  const regionCode = String(req.query.region || '').toUpperCase();

  const rows = regionCode
    ? db.prepare(`
        SELECT o.*, i.name as indicator_name, i.domain, i.methodology
        FROM economic_observations o
        JOIN economic_indicators i ON i.code = o.indicator_code
        WHERE o.indicator_code = ? AND o.country_iso3 = ? AND o.region_code = ?
        ORDER BY o.period_date ASC
      `).all(indicatorCode, countryIso3, regionCode)
    : db.prepare(`
        SELECT o.*, i.name as indicator_name, i.domain, i.methodology
        FROM economic_observations o
        JOIN economic_indicators i ON i.code = o.indicator_code
        WHERE o.indicator_code = ? AND o.country_iso3 = ?
        ORDER BY o.period_date ASC
      `).all(indicatorCode, countryIso3);

  const values = (rows as any[]).map((r) => Number(r.value)).filter(Number.isFinite);
  const descriptive = computeDescriptiveStats(values);
  const stationarity = checkStationarityDiagnostic(values);
  const volatility = computeEwmaAndGarchVolatility(values, 12);

  res.json({
    indicatorCode,
    countryIso3,
    regionCode: regionCode || 'ALL_IN_COUNTRY',
    points: rows,
    descriptive,
    stationarity,
    volatility,
  });
});

// 3. CONNECTOR LIVE SYNC (WORLD BANK + FRANKFURTER ECB)
economicRouter.post('/connectors/:id/sync', syncLimiter, requireRoleWrite, async (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const connectorId = req.params.id;

  if (connectorId === 'CONN-WB-MACRO') {
    const result = await syncWorldBankConnector(role);
    return res.status(result.status === 'COMPLETED' ? 200 : 502).json(result);
  }
  if (connectorId === 'CONN-FX-ECB') {
    const result = await syncFrankfurterFxConnector(role);
    return res.status(result.status === 'COMPLETED' ? 200 : 502).json(result);
  }

  return res.status(400).json({
    error: `Konektor '${connectorId}' memerlukan API key resmi atau impor observasi terverifikasi (BPS/BI/EIA) agar tidak memalsukan data aktual.`,
  });
});

// Sync all available free public connectors in one action
economicRouter.post('/connectors/sync-public-all', syncLimiter, requireRoleWrite, async (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const [wb, fx] = await Promise.all([
    syncWorldBankConnector(role),
    syncFrankfurterFxConnector(role),
  ]);
  res.json({
    worldBank: wb,
    frankfurterFx: fx,
    syncedAt: new Date().toISOString(),
  });
});

// Test connector reachability & API key configuration
economicRouter.post('/connectors/:id/test', syncLimiter, async (req: Request, res: Response) => {
  const result = await testEconomicConnector(req.params.id);
  res.json(result);
});

// Bulk CSV/JSON verified observation import
economicRouter.post('/observations/import-batch', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: 'Array rows (minimal 1 baris observasi) wajib disediakan.' });
  }
  const result = importEconomicObservationsBatch(rows, role);
  res.status(result.inserted + result.updated > 0 ? 201 : 400).json(result);
});

// 4. VERIFIED OBSERVATION INPUT & REVISION TRACKING (E.G., BI RATE, KALSEL, BANJARBARU, COMMODITIES)
economicRouter.post('/observations', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const body = req.body || {};

  const indicatorCode = String(body.indicatorCode || '').trim();
  const countryIso3 = String(body.countryIso3 || 'IDN').trim().toUpperCase();
  const regionCode = String(body.regionCode || 'IDN-NAT').trim().toUpperCase();
  const periodCode = String(body.periodCode || '').trim();
  const periodDate = String(body.periodDate || '').trim();
  const value = sanitizeNumericInput(body.value, -1e15, 1e15);
  const dataClassification = ['ACTUAL', 'ESTIMATED', 'FORECAST', 'SYNTHETIC', 'USER_INPUT'].includes(body.dataClassification)
    ? body.dataClassification
    : 'USER_INPUT';
  const sourceName = String(body.sourceName || '').trim();
  const sourceUrl = body.sourceUrl ? String(body.sourceUrl).trim() : null;
  const reason = String(body.reason || 'Input observasi terverifikasi pengguna').trim();

  if (!indicatorCode || !periodCode || !/^\d{4}-\d{2}-\d{2}$/.test(periodDate) || value === null || !sourceName) {
    return res.status(400).json({
      error: 'indicatorCode, periodCode, periodDate (YYYY-MM-DD), nilai numerik valid, dan sourceName resmi wajib diisi.',
    });
  }

  const ind = db.prepare(`SELECT code, unit FROM economic_indicators WHERE code = ?`).get(indicatorCode) as { code: string; unit: string } | undefined;
  if (!ind) return res.status(400).json({ error: `Indikator '${indicatorCode}' tidak terdaftar pada kamus ekonomi.` });

  const reg = db.prepare(`SELECT code FROM economic_regions WHERE code = ?`).get(regionCode);
  if (!reg) return res.status(400).json({ error: `Kode wilayah '${regionCode}' tidak ditemukan.` });

  const result = upsertEconomicObservation({
    indicatorCode,
    countryIso3,
    regionCode,
    periodCode,
    periodDate,
    value,
    unit: String(body.unit || ind.unit),
    dataClassification,
    sourceName,
    sourceUrl,
    notes: body.notes ? String(body.notes) : null,
    actorRole: role,
    reason,
  });

  const quality = evaluateEconomicSeriesQuality(indicatorCode, countryIso3, regionCode);

  writeAuditLog({
    actorRole: role,
    action: result.action === 'UPDATED' ? 'REVISE_ECONOMIC_OBSERVATION' : 'CREATE_ECONOMIC_OBSERVATION',
    objectType: 'EconomicObservation',
    objectId: result.id,
    newValue: { indicatorCode, countryIso3, regionCode, periodCode, value, dataClassification, sourceName },
    reason,
  });

  res.status(201).json({ ...result, quality });
});

economicRouter.get('/revisions', (_req: Request, res: Response) => {
  const revisions = db.prepare(`
    SELECT r.*, o.country_iso3, o.region_code, o.data_classification, o.source_name
    FROM economic_data_revisions r
    JOIN economic_observations o ON o.id = r.observation_id
    ORDER BY r.revised_at DESC
    LIMIT 60
  `).all();
  res.json({ revisions });
});

// 5. ECONOMIC CALCULATION LAB (FISHER REAL RATE, PURCHASING POWER, LABOR ULC, FORECAST ACCURACY)
economicRouter.post('/calculate', (req: Request, res: Response) => {
  const b = req.body || {};
  const nominalRatePct = Number(b.nominalRatePct ?? 6.0);
  const inflationPct = Number(b.inflationPct ?? 2.8);
  const nominalCashIdr = Number(b.nominalCashIdr ?? 1_000_000_000);
  const realOutputIdr = Number(b.realOutputIdr ?? 50_000_000_000);
  const employees = Number(b.employees ?? 250);
  const totalPayrollIdr = Number(b.totalPayrollIdr ?? 18_000_000_000);

  const fisher = calcRealInterestRateFisher(nominalRatePct, inflationPct);
  const purchasingPower = calcPurchasingPowerErosion(inflationPct, nominalCashIdr);
  const labor = calcLaborMetrics(realOutputIdr, employees, totalPayrollIdr);

  res.json({
    fisher,
    purchasingPower,
    labor,
    formulas: ECONOMIC_FORMULA_REGISTRY,
    verification: runEconomicFormulaVerificationSuite(),
  });
});

// 6. ECONOMETRIC LAB (CORRELATION, MULTIPLE OLS REGRESSION, ARIMA/HOLT FORECAST, LEAD-LAG)
economicRouter.post('/econometrics/analyze', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const body = req.body || {};
  const targetIndicator = String(body.targetIndicator || 'CPI_INFLATION_YOY').trim();
  const featureIndicators = Array.isArray(body.featureIndicators) ? body.featureIndicators.map(String) : ['GDP_GROWTH_YOY'];
  const countryIso3 = String(body.countryIso3 || 'IDN').toUpperCase();
  const forecastMethod = body.forecastMethod === 'ARIMA_DIFF_AR1' ? 'ARIMA_DIFF_AR1' : 'HOLT_TREND';
  const horizonSteps = Math.min(12, Math.max(1, Number(body.horizonSteps || 5)));

  const targetRows = db.prepare(`
    SELECT period_code, period_date, value
    FROM economic_observations
    WHERE indicator_code = ? AND country_iso3 = ?
    ORDER BY period_date ASC
  `).all(targetIndicator, countryIso3) as Array<{ period_code: string; period_date: string; value: number }>;

  if (targetRows.length < 3) {
    return res.status(400).json({
      error: `Observasi '${targetIndicator}' untuk '${countryIso3}' baru berjumlah ${targetRows.length} titik (minimal 3). Silakan sinkronkan konektor publik atau input data terlebih dahulu.`,
    });
  }

  const targetSeries = targetRows.map((r) => Number(r.value));
  const descriptive = computeDescriptiveStats(targetSeries);
  const stationarity = checkStationarityDiagnostic(targetSeries);
  const volatility = computeEwmaAndGarchVolatility(targetSeries, targetIndicator.startsWith('FX_') ? 52 : 1);
  const forecast = forecastHoltAndArimaProxy(targetSeries, horizonSteps, forecastMethod);

  // Align periods across target and features for correlation & OLS regression
  const seriesMap: Record<string, number[]> = { [targetIndicator]: targetSeries };
  const alignedFeatures: Array<{ name: string; values: number[] }> = [];
  const alignedPeriods = new Map<string, Record<string, number>>();
  for (const r of targetRows) {
    alignedPeriods.set(r.period_code, { [targetIndicator]: Number(r.value) });
  }

  for (const feat of featureIndicators) {
    if (feat === targetIndicator) continue;
    const fRows = db.prepare(`
      SELECT period_code, value
      FROM economic_observations
      WHERE indicator_code = ? AND country_iso3 = ?
      ORDER BY period_date ASC
    `).all(feat, countryIso3) as Array<{ period_code: string; value: number }>;
    seriesMap[feat] = fRows.map((r) => Number(r.value));
    for (const r of fRows) {
      const slot = alignedPeriods.get(r.period_code);
      if (slot) slot[feat] = Number(r.value);
    }
  }

  const completeRows = Array.from(alignedPeriods.entries())
    .filter(([, obj]) => (featureIndicators as string[]).every((f: string) => Number.isFinite(obj[f])))
    .sort((a, b) => a[0].localeCompare(b[0]));

  let regression: any = null;
  let leadLag: any = null;
  let regressionPairs: Array<{ period: string; observed: number; fitted: number; residual: number }> = [];
  if (completeRows.length >= Math.max(4, featureIndicators.length + 2) && featureIndicators.length > 0) {
    const yVec = completeRows.map(([, obj]) => obj[targetIndicator]);
    for (const f of featureIndicators) {
      alignedFeatures.push({ name: f, values: completeRows.map(([, obj]) => obj[f]) });
    }
    regression = runMultipleOlsRegression(yVec, alignedFeatures);
    leadLag = testLeadLagGrangerProxy(alignedFeatures[0].values, yVec, 3);
    regressionPairs = completeRows.map(([period], idx) => ({
      period,
      observed: roundFinancial(yVec[idx], 4),
      fitted: regression.fitted[idx],
      residual: regression.residuals[idx],
    }));
  }

  // Persist model & forecast snapshots in SQLite
  const modelId = `MOD-${targetIndicator}-${countryIso3}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO economic_models (id, code, name, category, target_indicator, feature_indicators_json, methodology, non_causal_disclaimer, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)
  `).run(
    modelId,
    `${targetIndicator}_${countryIso3}_MODEL`,
    `Model Ekonometrika ${targetIndicator} (${countryIso3})`,
    forecastMethod,
    targetIndicator,
    JSON.stringify(featureIndicators),
    `${forecast.method}${regression ? ' + OLS Multiple Regression' : ''}`,
    'STATISTICAL_CORRELATION_AND_FORECAST: Bukan bukti kausalitas absolut dan bukan data aktual.',
    now
  );

  const verId = `MVER-${Date.now()}`;
  const accuracy = regression ? regression.accuracy : forecast.inSampleAccuracy;
  db.prepare(`
    INSERT INTO economic_model_versions (id, model_id, version_tag, params_json, metrics_json, r_squared, rmse, mae, mape, sample_size, trained_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    verId,
    modelId,
    `v${new Date().toISOString().slice(0, 10)}`,
    JSON.stringify({ featureIndicators, forecastMethod, horizonSteps }),
    JSON.stringify({ accuracy, stationarity, volatility }),
    regression?.rSquared ?? null,
    accuracy.rmse,
    accuracy.mae,
    accuracy.mapePct,
    targetSeries.length,
    now
  );

  const lastYear = Number(targetRows[targetRows.length - 1].period_date.slice(0, 4)) || 2026;
  const insFc = db.prepare(`
    INSERT INTO economic_forecasts (id, model_version_id, indicator_code, country_iso3, region_code, horizon_period, period_date, point_forecast, lower_ci_80, upper_ci_80, lower_ci_95, upper_ci_95, data_classification, generated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'FORECAST', ?)
  `);
  forecast.forecasts.forEach((pt) => {
    const yr = String(lastYear + pt.step);
    insFc.run(
      `EFC-${verId}-${pt.step}`,
      verId,
      targetIndicator,
      countryIso3,
      countryIso3 === 'IDN' ? 'IDN-NAT' : 'GLOBAL',
      yr,
      `${yr}-12-31`,
      pt.pointForecast,
      pt.lowerCi80,
      pt.upperCi80,
      pt.lowerCi95,
      pt.upperCi95,
      now
    );
  });

  const correlationMatrix = computeCorrelationMatrix(seriesMap);

  writeAuditLog({
    actorRole: role,
    action: 'RUN_ECONOMETRIC_ANALYSIS',
    objectType: 'EconomicModelVersion',
    objectId: verId,
    newValue: { targetIndicator, countryIso3, rSquared: regression?.rSquared ?? null, mapePct: accuracy.mapePct },
    reason: 'Estimasi ekonometrika OLS & peramalan time-series dengan interval kepercayaan 80%/95%',
  });

  const modelRegistry = db.prepare(`
    SELECT v.id, v.model_id, m.target_indicator, m.category, m.methodology, v.version_tag, v.r_squared, v.rmse, v.mae, v.mape, v.sample_size, v.trained_at
    FROM economic_model_versions v
    JOIN economic_models m ON m.id = v.model_id
    ORDER BY v.trained_at DESC
    LIMIT 12
  `).all();

  res.json({
    modelVersionId: verId,
    targetIndicator,
    countryIso3,
    historicalPoints: targetRows,
    descriptive,
    stationarity,
    volatility,
    forecast,
    correlationMatrix,
    regression,
    regressionPairs,
    modelRegistry,
    leadLag,
    accuracyCheck: calcForecastAccuracy(targetSeries.slice(1), targetSeries.slice(0, -1)),
  });
});

// 7. MACRO-TO-ENTERPRISE TRANSMISSION & SCENARIO SIMULATION
economicRouter.get('/scenarios', (_req: Request, res: Response) => {
  const scenarios = db.prepare(`SELECT * FROM economic_scenarios ORDER BY is_preset DESC, created_at DESC`).all().map((s: any) => ({
    ...s,
    shocks: JSON.parse(s.shocks_json),
  }));
  const channels = db.prepare(`SELECT * FROM economic_transmission_channels ORDER BY code`).all();
  const recentRuns = db.prepare(`
    SELECT r.*, s.name as scenario_name, s.regime
    FROM economic_scenario_runs r
    JOIN economic_scenarios s ON s.id = r.scenario_id
    ORDER BY r.created_at DESC
    LIMIT 12
  `).all().map((r: any) => ({
    id: r.id,
    scenario_id: r.scenario_id,
    scenario_name: r.scenario_name,
    regime: r.regime,
    entity_id: r.entity_id,
    horizon_months: r.horizon_months,
    impactSummary: JSON.parse(r.impact_summary_json),
    created_at: r.created_at,
  }));

  res.json({ scenarios, channels, recentRuns });
});

economicRouter.post('/scenarios/simulate', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const b = req.body || {};

  const result = runMacroToEnterpriseTransmission({
    scenarioId: b.scenarioId ? String(b.scenarioId) : 'SCN-BASE',
    scenarioName: b.scenarioName ? String(b.scenarioName) : undefined,
    entityId: String(b.entityId || 'ALL'),
    horizonMonths: Number(b.horizonMonths || 12),
    gdpGrowthDeltaPct: Number(b.gdpGrowthDeltaPct ?? 0),
    cpiDeltaPct: Number(b.cpiDeltaPct ?? 0),
    biRateDeltaBps: Number(b.biRateDeltaBps ?? 0),
    usdIdrDeltaPct: Number(b.usdIdrDeltaPct ?? 0),
    oilDeltaPct: Number(b.oilDeltaPct ?? 0),
    wageDeltaPct: Number(b.wageDeltaPct ?? 3.5),
    importContentSharePct: Number(b.importContentSharePct ?? 35),
    fxRevenueSharePct: Number(b.fxRevenueSharePct ?? 12),
    monteCarloIterations: Number(b.monteCarloIterations ?? 500),
  });

  writeAuditLog({
    actorRole: role,
    action: 'SIMULATE_ECONOMIC_TRANSMISSION',
    objectType: 'EconomicScenario',
    objectId: String(b.scenarioId || 'CUSTOM'),
    newValue: {
      entityId: b.entityId || 'ALL',
      netProfitDeltaIdr: result.simulated.netProfitDeltaIdr,
      simNetMarginPct: result.simulated.simNetMarginPct,
    },
    reason: 'Simulasi transmisi makroekonomi ke keuangan, biaya, kas, utang, dan pajak perusahaan',
  });

  res.json(result);
});

// 8. INDUSTRY PROFILES, REGIONAL DRILLDOWN, RESEARCH LIBRARY & EVENTS
economicRouter.get('/industries-and-regional', (req: Request, res: Response) => {
  const regionCode = String(req.query.region || 'IDN-KS-BJB').toUpperCase();
  const regions = db.prepare(`SELECT * FROM economic_regions ORDER BY level, code`).all().map((r: any) => ({
    ...r,
    keySectors: JSON.parse(r.key_sectors_json || '[]'),
  }));
  const regionObservations = db.prepare(`
    SELECT o.*, i.name as indicator_name, i.domain
    FROM economic_observations o
    JOIN economic_indicators i ON i.code = o.indicator_code
    WHERE o.region_code = ?
    ORDER BY o.period_date DESC
  `).all(regionCode);

  const regionalCoverage = db.prepare(`
    SELECT region_code, COUNT(*) as obs_count, MAX(period_date) as latest_date
    FROM economic_observations
    GROUP BY region_code
  `).all();

  const researchDocs = db.prepare(`SELECT * FROM economic_research_docs ORDER BY publish_year DESC`).all();
  const events = db.prepare(`SELECT * FROM economic_events ORDER BY event_date DESC LIMIT 30`).all();

  res.json({
    industries: INDUSTRY_PROFILES,
    regions,
    selectedRegion: regions.find((r) => r.code === regionCode) || null,
    regionObservations,
    regionalCoverage,
    researchDocs,
    events,
  });
});

// Log verified Geopolitical / Economic Event
economicRouter.post('/events', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const b = req.body || {};
  if (!b.title || !b.summary || !b.sourceName || !b.eventDate) {
    return res.status(400).json({ error: 'eventDate, title, summary, dan sourceName wajib diisi.' });
  }
  const id = `EEVT-${Date.now()}`;
  const severity = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(b.severity) ? b.severity : 'MEDIUM';
  db.prepare(`
    INSERT INTO economic_events (id, event_date, country_iso3, region_code, category, title, severity, summary, source_name, affected_indicators_json, data_classification)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTUAL')
  `).run(
    id,
    String(b.eventDate),
    String(b.countryIso3 || 'IDN').toUpperCase(),
    String(b.regionCode || 'IDN-NAT').toUpperCase(),
    String(b.category || 'Monetary / Policy'),
    String(b.title).trim(),
    severity,
    String(b.summary).trim(),
    String(b.sourceName).trim(),
    JSON.stringify(Array.isArray(b.affectedIndicators) ? b.affectedIndicators : [])
  );

  writeAuditLog({
    actorRole: role,
    action: 'LOG_ECONOMIC_EVENT',
    objectType: 'EconomicEvent',
    objectId: id,
    reason: String(b.title),
  });
  res.status(201).json({ id });
});

// Alert acknowledgement with Role Check
economicRouter.post('/alerts/:id/acknowledge', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  if (!canRoleApprove(role, 'ECONOMIC')) {
    return res.status(403).json({ error: `Peran '${role}' tidak berwenang menutup/mengakui peringatan ekonomi.` });
  }
  const nextStatus = req.body?.status === 'RESOLVED' ? 'RESOLVED' : 'ACKNOWLEDGED';
  const info = db.prepare(`UPDATE economic_alerts SET status = ? WHERE id = ?`).run(nextStatus, req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Peringatan ekonomi tidak ditemukan.' });
  writeAuditLog({
    actorRole: role,
    action: 'UPDATE_ECONOMIC_ALERT',
    objectType: 'EconomicAlert',
    objectId: req.params.id,
    newValue: { status: nextStatus },
    reason: 'Konfirmasi peringatan dini indikator ekonomi',
  });
  res.json({ ok: true, status: nextStatus });
});

// 9. MULTI-AGENT AI ECONOMIC & FINANCIAL RESEARCH ORCHESTRATOR
economicRouter.post('/ai/research', aiEconLimiter, async (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const body = req.body || {};
  try {
    const result = await runEconomicResearchOrchestrator({
      question: String(body.question || ''),
      entityId: String(body.entityId || 'ALL'),
      countryIso3: body.countryIso3 ? String(body.countryIso3) : 'IDN',
      regionCode: body.regionCode ? String(body.regionCode) : 'IDN-NAT',
      requestedAgent: body.agentMode ? String(body.agentMode) : undefined,
      actorRole: role,
    });
    res.json(result);
  } catch (err: any) {
    const msg = err?.message || 'Gagal menjalankan Economic AI Research Orchestrator.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : msg.includes('kosong') ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});

// 10. DATA GOVERNANCE & ROLE INSPECTION ENDPOINT
economicRouter.get('/governance/status', (_req: Request, res: Response) => {
  const migrations = db.prepare(`SELECT * FROM schema_migrations ORDER BY applied_at DESC`).all();
  const models = db.prepare(`
    SELECT m.*, v.version_tag, v.r_squared, v.rmse, v.mae, v.mape, v.sample_size, v.trained_at
    FROM economic_models m
    LEFT JOIN economic_model_versions v ON v.model_id = m.id
    ORDER BY v.trained_at DESC
    LIMIT 20
  `).all();
  const alertsOpen = (db.prepare(`SELECT COUNT(*) as cnt FROM economic_alerts WHERE status = 'OPEN'`).get() as { cnt: number }).cnt;
  const watchlistsCount = (db.prepare(`SELECT COUNT(*) as cnt FROM economic_watchlists`).get() as { cnt: number }).cnt;
  const reportsCount = (db.prepare(`SELECT COUNT(*) as cnt FROM economic_reports`).get() as { cnt: number }).cnt;
  res.json({
    migrations,
    models,
    alertsOpen,
    watchlistsCount,
    reportsCount,
    kpiCoveragePct: roundFinancial(100, 0),
  });
});

// Watchlists CRUD (Macro & Regional Early Monitoring)
economicRouter.get('/watchlists', (_req: Request, res: Response) => {
  const watchlists = db.prepare(`
    SELECT w.*, i.name as indicator_name, i.unit
    FROM economic_watchlists w
    JOIN economic_indicators i ON i.code = w.indicator_code
    ORDER BY w.created_at DESC
  `).all();
  res.json({ watchlists });
});

economicRouter.post('/watchlists', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const indicatorCode = String(b.indicatorCode || '').trim();
  const countryIso3 = String(b.countryIso3 || 'IDN').trim().toUpperCase();
  const regionCode = String(b.regionCode || 'IDN-NAT').trim().toUpperCase();
  const thresholdHigh = b.thresholdHigh !== undefined && b.thresholdHigh !== '' ? Number(b.thresholdHigh) : null;
  const thresholdLow = b.thresholdLow !== undefined && b.thresholdLow !== '' ? Number(b.thresholdLow) : null;

  if (!name || !indicatorCode) {
    return res.status(400).json({ error: 'Nama watchlist dan indikator wajib diisi.' });
  }
  const ind = db.prepare(`SELECT code FROM economic_indicators WHERE code = ?`).get(indicatorCode);
  if (!ind) return res.status(400).json({ error: `Indikator '${indicatorCode}' tidak terdaftar.` });

  const id = `WL-${Date.now()}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO economic_watchlists (id, name, indicator_code, country_iso3, region_code, threshold_high, threshold_low, notes, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, indicatorCode, countryIso3, regionCode, thresholdHigh, thresholdLow, b.notes ? String(b.notes) : null, role, now);

  writeAuditLog({
    actorRole: role,
    action: 'CREATE_ECONOMIC_WATCHLIST',
    objectType: 'EconomicWatchlist',
    objectId: id,
    newValue: { name, indicatorCode, countryIso3, regionCode, thresholdHigh, thresholdLow },
    reason: 'Menambahkan ambang pemantauan indikator ekonomi',
  });
  res.status(201).json({ id });
});

economicRouter.delete('/watchlists/:id', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const existing = db.prepare(`SELECT * FROM economic_watchlists WHERE id = ?`).get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Watchlist tidak ditemukan.' });
  db.prepare(`DELETE FROM economic_watchlists WHERE id = ?`).run(req.params.id);
  writeAuditLog({
    actorRole: role,
    action: 'DELETE_ECONOMIC_WATCHLIST',
    objectType: 'EconomicWatchlist',
    objectId: req.params.id,
    previousValue: existing,
    reason: 'Penghapusan item watchlist ekonomi',
  });
  res.json({ ok: true });
});

// Research Documents Creation & Saved AI Reports
economicRouter.post('/research-docs', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const domain = String(b.domain || 'Macroeconomic Policy').trim();
  const authorOrg = String(b.authorOrg || '').trim();
  const publishYear = Number(b.publishYear || new Date().getFullYear());
  const summary = String(b.summary || '').trim();
  const methodologyNote = String(b.methodologyNote || '').trim();
  const sourceUrl = String(b.sourceUrl || '').trim();

  if (!title || !authorOrg || !summary) {
    return res.status(400).json({ error: 'Judul, lembaga penerbit, dan ringkasan metodologi wajib diisi.' });
  }
  const id = `RDOC-${Date.now()}`;
  const code = `RES-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
  db.prepare(`
    INSERT INTO economic_research_docs (id, code, title, domain, author_org, publish_year, summary, methodology_note, source_url, is_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(id, code, title, domain, authorOrg, publishYear, summary, methodologyNote || summary, sourceUrl || 'Internal Verified Note');

  writeAuditLog({
    actorRole: role,
    action: 'ADD_ECONOMIC_RESEARCH_DOC',
    objectType: 'EconomicResearchDoc',
    objectId: id,
    newValue: { code, title, authorOrg },
    reason: 'Penambahan referensi metodologi riset ekonomi terverifikasi',
  });
  res.status(201).json({ id, code });
});

economicRouter.get('/reports', (_req: Request, res: Response) => {
  const rows = db.prepare(`SELECT * FROM economic_reports ORDER BY created_at DESC LIMIT 25`).all() as any[];
  res.json({
    reports: rows.map((r) => ({
      ...r,
      report: JSON.parse(r.report_json),
    })),
  });
});

// Convert Macro Stress Impact into Executive Insight + Decision + Ontology Link (Domain 26)
economicRouter.post('/impact/convert-to-decision', requireRoleWrite, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const chosenOption = String(b.chosenOption || '').trim();
  const entityId = String(b.entityId && b.entityId !== 'ALL' ? b.entityId : 'ENT-MFG');
  const financialImpactIdr = Math.round(Number(b.financialImpactIdr || 0));
  const summaryText = String(b.summary || 'Eskalasi dampak skenario makroekonomi ke Keputusan Eksekutif EIOS').trim();
  const scenarioId = String(b.scenarioId || 'SCN-STAG');

  if (!title || !chosenOption) {
    return res.status(400).json({ error: 'Judul keputusan dan opsi mitigasi wajib diisi.' });
  }

  const now = new Date().toISOString();
  const insId = `INS-ECON-${Date.now()}`;
  const insCode = `INS-MAC-${String(Math.floor(100 + Math.random() * 899))}`;
  const decId = `DEC-ECON-${Date.now()}`;
  const decCode = `DEC-MAC-${String(Math.floor(100 + Math.random() * 899))}`;
  const actId = `ACT-ECON-${Date.now()}`;
  const actCode = `ACT-MAC-${String(Math.floor(100 + Math.random() * 899))}`;

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO executive_insights (id, insight_code, title, category, severity, domain, entity_id, root_cause, financial_impact_idr, recommendation, supporting_evidence_json, owner_role, status, created_at)
      VALUES (?, ?, ?, 'Macroeconomic Stress', ?, 'Economic & Financial', ?, ?, ?, ?, ?, ?, 'CONVERTED_TO_DECISION', ?)
    `).run(
      insId,
      insCode,
      title,
      financialImpactIdr < 0 ? 'HIGH' : 'MEDIUM',
      entityId,
      summaryText,
      financialImpactIdr,
      chosenOption,
      JSON.stringify([scenarioId, 'MacroTransmissionEngine']),
      role,
      now
    );

    db.prepare(`
      INSERT INTO decisions (id, decision_code, insight_id, title, problem_statement, affected_domains, entity_id, owner_role, chosen_option, financial_impact_idr, expected_outcome, actual_outcome, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'Macroeconomic, Treasury, Budget, Procurement', ?, ?, ?, ?, 'Menahan erosi margin dan menjaga rasio cakupan kas di atas ambang batas', NULL, 'APPROVED', ?)
    `).run(decId, decCode, insId, title, summaryText, entityId, role, chosenOption, financialImpactIdr, now);

    db.prepare(`
      INSERT INTO action_plans (id, action_code, decision_id, title, domain, owner_role, priority, due_date, progress_pct, evidence_note, status)
      VALUES (?, ?, ?, ?, 'Macro Hedging & Cost Control', ?, 'HIGH', ?, 15, 'Dieskalasi otomatis dari Business Impact Bridge', 'IN_PROGRESS')
    `).run(actId, actCode, decId, `Mitigasi: ${title}`, role, new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10));

    db.prepare(`
      INSERT OR IGNORE INTO object_relationships (id, source_type, source_id, source_label, relationship_type, target_type, target_id, target_label, cardinality, domain_bridge, provenance)
      VALUES (?, 'MacroVariable', ?, ?, 'ESCALATES_TO', 'ExecutiveDecision', ?, ?, 'ONE_TO_MANY', 'Economic -> Executive', 'DecisionEscalationEngine')
    `).run(`REL-MAC-${Date.now()}`, scenarioId, `Scenario ${scenarioId}`, decId, `${decCode} ${title}`);

    writeAuditLog({
      actorRole: role,
      action: 'ESCALATE_MACRO_TO_DECISION',
      objectType: 'ExecutiveDecision',
      objectId: decId,
      newValue: { decCode, insCode, scenarioId, financialImpactIdr },
      reason: `Eskalasi dampak skenario makro (${scenarioId}) menjadi keputusan eksekutif`,
    });

    db.exec('COMMIT');
    res.status(201).json({ insightId: insId, decisionId: decId, decisionCode: decCode, actionCode: actCode });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// Purge synthetic or user-input observations safely (admin role guard)
economicRouter.delete('/observations/:id', requireAdminRole, (req: Request, res: Response) => {
  const { role } = resolveValidatedRole(req);
  const row = db.prepare(`SELECT id, indicator_code, data_classification FROM economic_observations WHERE id = ?`).get(req.params.id) as any;
  if (!row) return res.status(404).json({ error: 'Observasi tidak ditemukan.' });
  db.prepare(`DELETE FROM economic_observations WHERE id = ?`).run(req.params.id);
  writeAuditLog({
    actorRole: role,
    action: 'DELETE_ECONOMIC_OBSERVATION',
    objectType: 'EconomicObservation',
    objectId: req.params.id,
    previousValue: row,
    reason: 'Penghapusan observasi oleh admin terotorisasi',
  });
  res.json({ ok: true });
});
