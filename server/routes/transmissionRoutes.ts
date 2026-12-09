import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { roundIdr, writeAuditLog } from '../engines.ts';
import { requireRoleWrite, resolveValidatedRole } from '../middleware/security.ts';
import {
  buildTransmissionGraph,
  executeTransmissionCalculation,
  generateTransmissionReport,
  getTransmissionVariablesWithLiveSync,
} from '../engines/macroTransmissionMapEngine.ts';

export const transmissionRouter = Router();

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

// ---------------------------------------------------------------------------
// 1. OVERVIEW (Variables, Channels, 14 Industries, Company Exposures, Runs, Evidence, Reports)
// ---------------------------------------------------------------------------
transmissionRouter.get('/overview', (req: Request, res: Response) => {
  const entityId = String(req.query.entityId || 'ALL').trim() || 'ALL';
  const industryCode = String(req.query.industryCode || 'MANUFACTURING').trim().toUpperCase();

  const variables = getTransmissionVariablesWithLiveSync();
  const channels = db.prepare(`SELECT * FROM transmission_channels ORDER BY channel_group, primary_or_secondary`).all().map((c: any) => ({
    ...c,
    steps: JSON.parse(c.steps_json || '[]'),
  }));

  const industries = db.prepare(`SELECT * FROM industry_exposures ORDER BY industry_name`).all().map((ind: any) => ({
    ...ind,
    keyDrivers: JSON.parse(ind.key_drivers_json || '[]'),
    risks: JSON.parse(ind.risks_json || '[]'),
    opportunities: JSON.parse(ind.opportunities_json || '[]'),
    mitigationOptions: JSON.parse(ind.mitigation_options_json || '[]'),
  }));

  const coefficients = db.prepare(`SELECT * FROM transmission_coefficients ORDER BY industry_code, entity_id`).all();

  const compWhere = entityId !== 'ALL' ? `WHERE ce.entity_id = ?` : ``;
  const compParams = entityId !== 'ALL' ? [entityId] : [];
  const companyExposures = db.prepare(`
    SELECT ce.*, le.name as entity_name, cc.code as cost_center_code, cc.name as cost_center_name
    FROM company_exposures ce
    LEFT JOIN legal_entities le ON le.id = ce.entity_id
    LEFT JOIN cost_centers cc ON cc.id = ce.cost_center_id
    ${compWhere}
    ORDER BY ce.base_exposure_idr DESC
  `).all(...compParams);

  const models = db.prepare(`SELECT * FROM transmission_models`).all();
  const modelVersions = db.prepare(`SELECT * FROM transmission_model_versions ORDER BY created_at DESC`).all();
  const evidence = db.prepare(`SELECT * FROM transmission_evidence ORDER BY publication_year DESC`).all();

  const recentCalculations = db.prepare(`
    SELECT * FROM transmission_calculations
    ORDER BY created_at DESC
    LIMIT 20
  `).all().map((c: any) => ({
    ...c,
    shocks: JSON.parse(c.shocks_json || '{}'),
    assumptions: JSON.parse(c.assumptions_json || '{}'),
    baselineSnapshot: JSON.parse(c.baseline_snapshot_json || '{}'),
    summaryMetrics: JSON.parse(c.summary_metrics_json || '{}'),
  }));

  // If latest calculation exists, attach its account results; otherwise compute ephemeral non-persisted preview
  let activeSimulation: any = null;
  if (recentCalculations.length > 0) {
    const latest = recentCalculations[0];
    const calcResults = db.prepare(`SELECT * FROM transmission_results WHERE calculation_id = ?`).all(latest.id).map((r: any) => ({
      accountLine: r.account_line,
      accountLabel: r.account_label,
      baselineIdr: r.baseline_idr,
      directImpactIdr: r.direct_impact_idr,
      indirectImpactIdr: r.indirect_impact_idr,
      firstRoundIdr: r.first_round_idr,
      secondRoundIdr: r.second_round_idr,
      totalImpactIdr: r.total_impact_idr,
      projectedIdr: r.projected_idr,
      pctChange: r.pct_change,
      lagBreakdown: JSON.parse(r.lag_breakdown_json || '{}'),
      formulaTrace: r.formula_trace,
    }));
    activeSimulation = {
      runId: latest.id,
      runCode: latest.run_code,
      summaryMetrics: latest.summaryMetrics,
      results: calcResults,
      shocks: latest.shocks,
    };
  } else {
    activeSimulation = executeTransmissionCalculation({
      industryCode,
      entityId,
      horizonMonths: 12,
      inflationDeltaPct: 1.5,
      interestRateDeltaBps: 75,
      usdIdrDeltaPct: 5.0,
      commodityPriceDeltaPct: 10.0,
      gdpDemandDeltaPct: -0.6,
      wageDeltaPct: 5.0,
      freightRateDeltaPct: 8.0,
      creditGrowthDeltaPct: -1.0,
      persist: false,
    });
  }

  const reports = db.prepare(`SELECT * FROM transmission_reports ORDER BY created_at DESC LIMIT 15`).all().map((r: any) => ({
    ...r,
    ten_questions: JSON.parse(r.ten_questions_json || '[]'),
    comparison: JSON.parse(r.comparison_json || '{}'),
  }));

  const graph = buildTransmissionGraph({ industryCode: 'ALL' });

  res.json({
    variables,
    channels,
    industries,
    coefficients,
    companyExposures,
    models,
    modelVersions,
    evidence,
    recentCalculations,
    activeSimulation,
    reports,
    graph,
  });
});

// ---------------------------------------------------------------------------
// 2. FILTERABLE TRANSMISSION GRAPH & MULTI-HOP PATH ANALYSIS
// ---------------------------------------------------------------------------
transmissionRouter.get('/graph', (req: Request, res: Response) => {
  const industryCode = String(req.query.industryCode || 'ALL').trim();
  const variableGroup = String(req.query.variableGroup || 'ALL').trim();
  const edgeType = String(req.query.edgeType || 'ALL').trim();
  const sourceFilter = String(req.query.sourceFilter || 'ALL').trim();
  const maxDepth = Number(req.query.maxDepth || 5);

  const graph = buildTransmissionGraph({
    industryCode,
    variableGroup,
    edgeType,
    maxDepth,
    sourceFilter,
  });

  res.json(graph);
});

// ---------------------------------------------------------------------------
// 3. QUANTITATIVE TRANSMISSION SIMULATION EXECUTION (PERSISTED)
// ---------------------------------------------------------------------------
transmissionRouter.post('/calculate', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const body = req.body || {};

  const industryCode = String(body.industryCode || 'MANUFACTURING').trim().toUpperCase();
  const entityId = String(body.entityId || 'ALL').trim() || 'ALL';
  const horizonMonths = Number(body.horizonMonths ?? 12);

  try {
    const out = executeTransmissionCalculation({
      title: body.title ? String(body.title).slice(0, 120) : undefined,
      industryCode,
      entityId,
      horizonMonths: Number.isFinite(horizonMonths) ? horizonMonths : 12,
      inflationDeltaPct: Number(body.inflationDeltaPct ?? 0),
      interestRateDeltaBps: Number(body.interestRateDeltaBps ?? 0),
      usdIdrDeltaPct: Number(body.usdIdrDeltaPct ?? 0),
      commodityPriceDeltaPct: Number(body.commodityPriceDeltaPct ?? 0),
      gdpDemandDeltaPct: Number(body.gdpDemandDeltaPct ?? 0),
      wageDeltaPct: Number(body.wageDeltaPct ?? 0),
      freightRateDeltaPct: Number(body.freightRateDeltaPct ?? 0),
      creditGrowthDeltaPct: Number(body.creditGrowthDeltaPct ?? 0),
      customPassThroughOverride: body.customPassThroughOverride !== undefined && body.customPassThroughOverride !== ''
        ? Number(body.customPassThroughOverride)
        : undefined,
      hedgeCoverageOverridePct: body.hedgeCoverageOverridePct !== undefined && body.hedgeCoverageOverridePct !== ''
        ? Number(body.hedgeCoverageOverridePct)
        : undefined,
      persist: body.persist !== false,
      actorRole,
    });
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal menghitung simulasi transmisi.' });
  }
});

// ---------------------------------------------------------------------------
// 4. UPDATE INDUSTRY / ENTITY COEFFICIENTS
// ---------------------------------------------------------------------------
transmissionRouter.post('/coefficients', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const b = req.body || {};
  const industryCode = String(b.industryCode || '').trim().toUpperCase();
  const entityId = String(b.entityId || 'ALL').trim() || 'ALL';

  if (!industryCode) {
    return res.status(400).json({ error: 'industryCode wajib diisi.' });
  }

  const indExists = db.prepare(`SELECT industry_code FROM industry_exposures WHERE industry_code = ?`).get(industryCode);
  if (!indExists) {
    return res.status(404).json({ error: `Industri '${industryCode}' tidak ditemukan.` });
  }

  const existing = db.prepare(`SELECT * FROM transmission_coefficients WHERE industry_code = ? AND entity_id = ?`).get(industryCode, entityId) as any
    || db.prepare(`SELECT * FROM transmission_coefficients WHERE industry_code = ? AND entity_id = 'ALL'`).get(industryCode) as any;

  const id = existing?.entity_id === entityId ? existing.id : `COEFF-${industryCode}-${entityId}`;

  db.prepare(`
    INSERT INTO transmission_coefficients
    (id, industry_code, entity_id, fx_import_share, fx_pass_through, inflation_cost_pass_through, wage_pass_through, wage_share_of_opex, material_share_of_cogs, energy_share_of_cogs, logistics_share_of_cogs, commodity_pass_through, rate_debt_pass_through, floating_debt_share, demand_elasticity, price_elasticity, credit_demand_sensitivity, freight_pass_through, lag_t0_weight, lag_t1_weight, lag_t3_weight, lag_t6_weight, lag_t12_weight, model_version, effective_period, calibration_note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TMAP-V1.0', '2026-Q4', ?)
    ON CONFLICT(industry_code, entity_id) DO UPDATE SET
      fx_import_share = excluded.fx_import_share,
      fx_pass_through = excluded.fx_pass_through,
      inflation_cost_pass_through = excluded.inflation_cost_pass_through,
      wage_pass_through = excluded.wage_pass_through,
      commodity_pass_through = excluded.commodity_pass_through,
      rate_debt_pass_through = excluded.rate_debt_pass_through,
      floating_debt_share = excluded.floating_debt_share,
      demand_elasticity = excluded.demand_elasticity,
      calibration_note = excluded.calibration_note
  `).run(
    id,
    industryCode,
    entityId,
    Number(b.fxImportShare ?? existing.fx_import_share),
    Number(b.fxPassThrough ?? existing.fx_pass_through),
    Number(b.inflationCostPassThrough ?? existing.inflation_cost_pass_through),
    Number(b.wagePassThrough ?? existing.wage_pass_through),
    Number(b.wageShareOfOpex ?? existing.wage_share_of_opex),
    Number(b.materialShareOfCogs ?? existing.material_share_of_cogs),
    Number(b.energyShareOfCogs ?? existing.energy_share_of_cogs),
    Number(b.logisticsShareOfCogs ?? existing.logistics_share_of_cogs),
    Number(b.commodityPassThrough ?? existing.commodity_pass_through),
    Number(b.rateDebtPassThrough ?? existing.rate_debt_pass_through),
    Number(b.floatingDebtShare ?? existing.floating_debt_share),
    Number(b.demandElasticity ?? existing.demand_elasticity),
    Number(b.priceElasticity ?? existing.price_elasticity),
    Number(b.creditDemandSensitivity ?? existing.credit_demand_sensitivity),
    Number(b.freightPassThrough ?? existing.freight_pass_through),
    Number(existing.lag_t0_weight),
    Number(existing.lag_t1_weight),
    Number(existing.lag_t3_weight),
    Number(existing.lag_t6_weight),
    Number(existing.lag_t12_weight),
    String(b.calibrationNote || existing.calibration_note)
  );

  writeAuditLog({
    actorRole,
    action: 'UPDATE_TRANSMISSION_COEFFICIENTS',
    objectType: 'TransmissionCoefficient',
    objectId: id,
    newValue: { industryCode, entityId, fxPassThrough: b.fxPassThrough, demandElasticity: b.demandElasticity },
    reason: `Kalibrasi koefisien transmisi ${industryCode}`,
  });

  res.json({ ok: true, id, industryCode, entityId });
});

// ---------------------------------------------------------------------------
// 5. CREATE TRANSMISSION RELATIONSHIP (STRICT CAUSAL DISCIPLINE ENFORCED)
// ---------------------------------------------------------------------------
transmissionRouter.post('/relationships', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const b = req.body || {};

  const edgeType = String(b.edgeType || 'INFLUENCES').toUpperCase();
  const validEdgeTypes = ['INFLUENCES', 'CAUSES', 'CORRELATES_WITH', 'TRANSMITS_THROUGH', 'AFFECTS', 'EXPOSED_TO', 'MITIGATED_BY', 'AMPLIFIED_BY'];
  if (!validEdgeTypes.includes(edgeType)) {
    return res.status(400).json({ error: 'edgeType tidak valid.' });
  }

  const causalSupported = Boolean(b.causalSupported);
  const evidence = String(b.evidence || '').trim();

  // Strict enforcement: NEVER allow CAUSES edge unless backed by causal evidence metadata
  if (edgeType === 'CAUSES' && (!causalSupported || evidence.length < 8)) {
    return res.status(400).json({
      error: 'CAUSAL_EVIDENCE_REQUIRED: Tipe relasi CAUSES ditolak tanpa bukti kausal terverifikasi (causalSupported=true & evidence min. 8 karakter). Gunakan INFLUENCES atau CORRELATES_WITH.',
    });
  }

  const epistemic = edgeType === 'CAUSES'
    ? 'CAUSAL'
    : edgeType === 'CORRELATES_WITH'
    ? 'STATISTICAL_CORRELATION'
    : edgeType === 'TRANSMITS_THROUGH'
    ? 'TRANSMISSION_PASS_THROUGH'
    : String(b.epistemicClassification || 'MODEL_ESTIMATE');

  if (!b.sourceLabel || !b.targetLabel || !b.mechanism) {
    return res.status(400).json({ error: 'sourceLabel, targetLabel, dan mechanism wajib diisi.' });
  }

  const id = `TREL-${Date.now()}`;
  const sourceNodeId = String(b.sourceNodeId || `NODE-${String(b.sourceLabel).toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 18)}`);
  const targetNodeId = String(b.targetNodeId || `NODE-${String(b.targetLabel).toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 18)}`);

  db.prepare(`
    INSERT INTO transmission_relationships
    (id, source_node_id, source_node_type, source_label, target_node_id, target_node_type, target_label, edge_type, mechanism, coefficient, direction, lag_period_months, confidence_score, epistemic_classification, causal_supported, evidence, model_version, effective_period, industry_scope, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TMAP-V1.0', '2026-Q4', ?, 1)
  `).run(
    id,
    sourceNodeId,
    String(b.sourceNodeType || 'EconomicVariable'),
    String(b.sourceLabel),
    targetNodeId,
    String(b.targetNodeType || 'FinancialAccount'),
    String(b.targetLabel),
    edgeType,
    String(b.mechanism),
    Number(b.coefficient ?? 0.5),
    String(b.direction || 'POSITIVE'),
    Math.max(0, Number(b.lagPeriodMonths ?? 1)),
    Math.min(1, Math.max(0.1, Number(b.confidenceScore ?? 0.8))),
    epistemic,
    causalSupported ? 1 : 0,
    evidence || 'Model structural hypothesis',
    String(b.industryScope || 'ALL').toUpperCase()
  );

  writeAuditLog({
    actorRole,
    action: 'CREATE_TRANSMISSION_RELATIONSHIP',
    objectType: 'TransmissionRelationship',
    objectId: id,
    newValue: { sourceLabel: b.sourceLabel, targetLabel: b.targetLabel, edgeType, epistemic },
    reason: String(b.mechanism),
  });

  res.status(201).json({ id, edgeType, epistemicClassification: epistemic });
});

// ---------------------------------------------------------------------------
// 6. COMPANY EXPOSURE MAPPING
// ---------------------------------------------------------------------------
transmissionRouter.post('/company-exposures', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const b = req.body || {};

  if (!b.exposureName || !b.industryCode || Number(b.baseExposureIdr) <= 0) {
    return res.status(400).json({ error: 'Nama eksposur, industri, dan nilai eksposur dasar positif wajib diisi.' });
  }

  const id = `CEXP-${Date.now()}`;
  const now = new Date().toISOString();
  const entityId = String(b.entityId && b.entityId !== 'ALL' ? b.entityId : 'ENT-MFG');

  db.prepare(`
    INSERT INTO company_exposures
    (id, entity_id, cost_center_id, industry_code, exposure_scope, exposure_name, driver_category, base_exposure_idr, fx_share_pct, floating_debt_share_pct, import_dependency_pct, hedge_ratio_pct, lag_months, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    entityId,
    b.costCenterId || null,
    String(b.industryCode).toUpperCase(),
    String(b.exposureScope || 'COMPANY').toUpperCase(),
    String(b.exposureName),
    String(b.driverCategory || 'Custom Operational Driver'),
    roundIdr(Number(b.baseExposureIdr)),
    Number(b.fxSharePct ?? 0),
    Number(b.floatingDebtSharePct ?? 0),
    Number(b.importDependencyPct ?? 0),
    Number(b.hedgeRatioPct ?? 0),
    Math.max(0, Number(b.lagMonths ?? 1)),
    String(b.notes || ''),
    now
  );

  writeAuditLog({
    actorRole,
    action: 'CREATE_COMPANY_EXPOSURE',
    objectType: 'CompanyExposure',
    objectId: id,
    newValue: { exposureName: b.exposureName, industryCode: b.industryCode, baseExposureIdr: b.baseExposureIdr },
    reason: `Penambahan eksposur transmisi perusahaan (${b.exposureScope || 'COMPANY'})`,
  });

  res.status(201).json({ id });
});

// ---------------------------------------------------------------------------
// 7. STRUCTURED TRANSMISSION REPORTS (ANSWERS ALL 10 DIAGNOSTIC QUESTIONS)
// ---------------------------------------------------------------------------
transmissionRouter.get('/reports', (_req: Request, res: Response) => {
  const reports = db.prepare(`SELECT * FROM transmission_reports ORDER BY created_at DESC LIMIT 20`).all().map((r: any) => ({
    ...r,
    ten_questions: JSON.parse(r.ten_questions_json || '[]'),
    comparison: JSON.parse(r.comparison_json || '{}'),
  }));
  res.json({ reports });
});

transmissionRouter.post('/reports', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const b = req.body || {};

  try {
    const report = generateTransmissionReport({
      calculationId: b.calculationId ? String(b.calculationId) : undefined,
      compareCalculationId: b.compareCalculationId ? String(b.compareCalculationId) : undefined,
      industryCode: b.industryCode ? String(b.industryCode) : 'MANUFACTURING',
      entityId: b.entityId ? String(b.entityId) : 'ALL',
      actorRole,
    });

    writeAuditLog({
      actorRole,
      action: 'GENERATE_TRANSMISSION_REPORT',
      objectType: 'TransmissionReport',
      objectId: report.id,
      newValue: { reportCode: report.report_code, industryCode: report.industry_code },
      reason: 'Pembuatan laporan terstruktur 10 pertanyaan transmisi makro',
    });

    res.status(201).json(report);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal membuat laporan transmisi.' });
  }
});
