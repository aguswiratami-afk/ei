import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { writeAuditLog } from '../engines.ts';
import {
  createRateLimiter,
  requireRoleWrite,
  resolveValidatedRole,
} from '../middleware/security.ts';
import {
  computeLocationIntelligenceScore,
  computeSpatialEconometrics,
  forecastDemographicOrRegional,
  getDemographicRegionalWorkspace,
  runKalselCaseStudyDiagnostics,
} from '../engines/demographicRegionalEngine.ts';
import {
  askDemographicRegionalCopilot,
  logRegionalAccess,
  REGIONAL_COPILOT_AGENTS,
  runCustomRegionalScenario,
  syncDemographicSignalToEiosModule,
  validateStatisticalDisclosure,
} from '../engines/demographicRegionalCopilotAndBridge.ts';

export const demographicRegionalRouter = Router();
const regionalCopilotLimiter = createRateLimiter('demographic-regional-copilot', 15, 60_000);

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

// 1. Workspace & Governance Logs
demographicRegionalRouter.get('/workspace', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const geoId = String(req.query.geoId || 'GEO-KS-BJB').trim();
    const tab = String(req.query.tab || 'overview').trim();
    const workspace = getDemographicRegionalWorkspace(geoId);
    const accessLogs = db
      .prepare(`SELECT * FROM regional_access_logs ORDER BY created_at DESC LIMIT 15`)
      .all();

    logRegionalAccess(
      workspace.activeGeo.id,
      tab,
      actorRole,
      'VIEW_WORKSPACE',
      `Memuat data demografi & spasial ${workspace.activeGeo.name} (${workspace.activeGeo.bps_code})`
    );

    res.json({
      ...workspace,
      copilotAgents: REGIONAL_COPILOT_AGENTS,
      accessLogs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat workspace demografi & ekonomi regional.' });
  }
});

// 2. Kalimantan Selatan & Banjarbaru 10-Question Template Diagnostic
demographicRegionalRouter.get('/kalsel-diagnostics', (_req: Request, res: Response) => {
  try {
    res.json(runKalselCaseStudyDiagnostics());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal menjalankan diagnostik template Kalimantan Selatan.' });
  }
});

// 3. Spatial Econometrics (Moran's I, Geary's C, LISA, SAR, SEM, SDM, GWR, Convergence)
demographicRegionalRouter.post('/spatial', (req: Request, res: Response) => {
  try {
    const metricRaw = String(req.body?.metric || 'PDRB_PER_CAPITA').toUpperCase();
    const metric = (
      ['PDRB_PER_CAPITA', 'PURCHASING_POWER', 'GROWTH', 'POVERTY'].includes(metricRaw)
        ? metricRaw
        : 'PDRB_PER_CAPITA'
    ) as 'PDRB_PER_CAPITA' | 'PURCHASING_POWER' | 'GROWTH' | 'POVERTY';

    const weightRaw = String(req.body?.weightMethod || 'INVERSE_DISTANCE').toUpperCase();
    const weightMethod = (weightRaw === 'KNN_3' ? 'KNN_3' : 'INVERSE_DISTANCE') as
      | 'INVERSE_DISTANCE'
      | 'KNN_3';

    const out = computeSpatialEconometrics({
      metric,
      weightMethod,
      persist: Boolean(req.body?.persist),
    });
    res.json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menghitung model ekonometrika spasial.' });
  }
});

// 4. Location Intelligence Multi-Criteria Scoring
demographicRegionalRouter.post('/location-score', (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const out = computeLocationIntelligenceScore({
      wMarket: body.wMarket !== undefined ? Number(body.wMarket) : undefined,
      wPurchasingPower: body.wPurchasingPower !== undefined ? Number(body.wPurchasingPower) : undefined,
      wInfra: body.wInfra !== undefined ? Number(body.wInfra) : undefined,
      wLabor: body.wLabor !== undefined ? Number(body.wLabor) : undefined,
      wGrowth: body.wGrowth !== undefined ? Number(body.wGrowth) : undefined,
      targetLat: body.targetLat !== undefined && body.targetLat !== '' ? Number(body.targetLat) : undefined,
      targetLon: body.targetLon !== undefined && body.targetLon !== '' ? Number(body.targetLon) : undefined,
    });
    res.json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menghitung skor Location Intelligence.' });
  }
});

// 5. Demographic, Consumption & Regional Forecasting Engine
demographicRegionalRouter.post('/forecast', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const geoId = String(body.geoId || 'GEO-KS-BJB').trim();
    const indRaw = String(body.indicatorKey || 'PDRB').toUpperCase();
    const indicatorKey = (
      ['POPULATION', 'INCOME', 'PURCHASING_POWER', 'CONSUMPTION', 'PDRB', 'PDRB_GROWTH'].includes(indRaw)
        ? indRaw
        : 'PDRB'
    ) as 'POPULATION' | 'INCOME' | 'PURCHASING_POWER' | 'CONSUMPTION' | 'PDRB' | 'PDRB_GROWTH';

    const out = forecastDemographicOrRegional({
      geoId,
      indicatorKey,
      horizonYears: body.horizonYears ? Number(body.horizonYears) : 4,
      actorRole,
      persist: Boolean(body.persist),
    });
    res.json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menghitung proyeksi demografi/regional.' });
  }
});

// 6. Custom Regional Scenario Simulator
demographicRegionalRouter.post('/scenarios', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const name = String(body.name || '').trim();
    if (!name || name.length < 3) {
      return res.status(400).json({ error: 'Nama skenario regional minimal 3 karakter.' });
    }
    const out = runCustomRegionalScenario({
      geoId: String(body.geoId || 'GEO-KS-BJB').trim(),
      name,
      commodityShockPct: Number(body.commodityShockPct ?? 0),
      inflationShockPct: Number(body.inflationShockPct ?? 0),
      infraCapexBoostPct: Number(body.infraCapexBoostPct ?? 0),
      actorRole,
    });
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mensimulasikan skenario regional.' });
  }
});

// 7. Verified Regional Observation Entry with Statistical Disclosure Control (SDC)
demographicRegionalRouter.post('/observations', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const geoId = String(body.geoId || '').trim();
    const periodYear = Number(body.periodYear || 2025);
    const totalPopulation = Number(body.totalPopulation || 0);
    const householdsCount = Number(body.householdsCount || 0);
    const urbanPopulationPct = Number(body.urbanPopulationPct ?? 50);
    const netMigrationRatePer1k = Number(body.netMigrationRatePer1k ?? 0);
    const sourceName = String(body.sourceName || 'Verified Regional Analyst Entry').trim();
    const containsIndividualPii = Boolean(body.containsIndividualPii);

    // Mandatory Statistical Disclosure Control check
    validateStatisticalDisclosure({
      householdsCount,
      containsIndividualPii,
    });

    if (!geoId || totalPopulation <= 0 || householdsCount <= 0) {
      return res.status(400).json({
        error: 'geoId, totalPopulation (>0), dan householdsCount (>=5) wajib diisi dengan valid.',
      });
    }
    if (periodYear < 2015 || periodYear > 2035) {
      return res.status(400).json({ error: 'periodYear harus berada antara 2015 hingga 2035.' });
    }

    const geo = db.prepare(`SELECT id, name, admin_level FROM geographic_entities WHERE id = ?`).get(geoId) as any;
    if (!geo) {
      return res.status(404).json({ error: `Wilayah geografis ${geoId} tidak ditemukan.` });
    }

    const male = Math.round(totalPopulation * 0.504);
    const female = totalPopulation - male;
    const age0_14 = Math.round(totalPopulation * 0.24);
    const age65p = Math.round(totalPopulation * 0.075);
    const age15_64 = Math.max(0, totalPopulation - age0_14 - age65p);
    const now = new Date().toISOString();
    const obsId = `POP-USR-${geoId}-${periodYear}`;

    db.prepare(`
      INSERT INTO population_observations (
        id, geo_id, period_year, total_population, male_population, female_population,
        age_0_14, age_15_64, age_65_plus, households_count, urban_population_pct,
        net_migration_rate_per_1k, total_fertility_rate, crude_death_rate_per_1k,
        granularity, data_classification, source_name, source_url, vintage_tag,
        revision_no, quality_status, disclosure_min_cell_ok, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2.1, 6.4, ?, 'USER_INPUT', ?, NULL, 'USER-V2026.1', 1, 'VERIFIED', 1, ?)
      ON CONFLICT(geo_id, period_year, data_classification) DO UPDATE SET
        total_population = excluded.total_population,
        male_population = excluded.male_population,
        female_population = excluded.female_population,
        age_0_14 = excluded.age_0_14,
        age_15_64 = excluded.age_15_64,
        age_65_plus = excluded.age_65_plus,
        households_count = excluded.households_count,
        urban_population_pct = excluded.urban_population_pct,
        net_migration_rate_per_1k = excluded.net_migration_rate_per_1k,
        source_name = excluded.source_name,
        revision_no = revision_no + 1,
        updated_at = excluded.updated_at
    `).run(
      obsId,
      geoId,
      periodYear,
      Math.round(totalPopulation),
      male,
      female,
      age0_14,
      age15_64,
      age65p,
      Math.round(householdsCount),
      Math.max(0, Math.min(100, urbanPopulationPct)),
      netMigrationRatePer1k,
      geo.admin_level,
      sourceName,
      now
    );

    writeAuditLog({
      actorRole,
      action: 'UPSERT_DEMOGRAPHIC_OBSERVATION',
      objectType: 'PopulationObservation',
      objectId: obsId,
      newValue: { geoId, periodYear, totalPopulation, householdsCount },
      reason: `Input data demografi terverifikasi dengan lolos Statistical Disclosure Control (${sourceName})`,
    });

    logRegionalAccess(geoId, 'data-input', actorRole, 'UPSERT_OBSERVATION', `Input agregat ${householdsCount} rumah tangga`);

    res.status(201).json({
      id: obsId,
      geoId,
      geoName: geo.name,
      periodYear,
      householdsCount,
      disclosureCheckPassed: true,
      dataClassification: 'USER_INPUT',
    });
  } catch (err: any) {
    const msg = err?.message || 'Gagal menyimpan observasi demografi.';
    if (msg.includes('Statistical Disclosure Control')) {
      logRegionalAccess(req.body?.geoId || null, 'data-input', getActorRole(req), 'SDC_BLOCKED', msg);
    }
    res.status(400).json({ error: msg });
  }
});

// 8. Cross-Module EIOS Integration (Ontology Graph / Executive Business Impact / Industry Demand)
demographicRegionalRouter.post('/sync-eios', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const targetRaw = String(body.targetModule || 'ONTOLOGY_GRAPH').toUpperCase();
    const targetModule = (
      ['ONTOLOGY_GRAPH', 'BUSINESS_IMPACT_INSIGHT', 'INDUSTRY_DEMAND'].includes(targetRaw)
        ? targetRaw
        : 'ONTOLOGY_GRAPH'
    ) as 'ONTOLOGY_GRAPH' | 'BUSINESS_IMPACT_INSIGHT' | 'INDUSTRY_DEMAND';

    const out = syncDemographicSignalToEiosModule({
      geoId: String(body.geoId || 'GEO-KS-BJB').trim(),
      targetModule,
      actorRole,
    });
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menyinkronkan sinyal wilayah ke modul EIOS.' });
  }
});

// 9. 12-Agent Grounded AI Regional Copilot
demographicRegionalRouter.post('/copilot/ask', requireRoleWrite, regionalCopilotLimiter, async (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const out = await askDemographicRegionalCopilot({
      question: String(req.body?.question || ''),
      geoId: req.body?.geoId ? String(req.body.geoId) : undefined,
      actorRole,
    });
    res.json(out);
  } catch (err: any) {
    const msg = err?.message || 'Gagal menjalankan AI Regional Copilot.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : msg.includes('minimal') ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});
