import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { writeAuditLog } from '../engines.ts';
import { requireRoleWrite, resolveValidatedRole } from '../middleware/security.ts';
import {
  SensitivityFinancialSnapshot,
  SensitivityTimeframe,
  executeSensitivityAnalysis,
  generateSensitivityReport,
  runTwoWayMatrix,
} from '../engines/sensitivityEngine.ts';

export const sensitivityRouter = Router();

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

// ---------------------------------------------------------------------------
// 1. OVERVIEW & INITIAL SENSITIVITY SNAPSHOT
// ---------------------------------------------------------------------------
sensitivityRouter.get('/overview', (req: Request, res: Response) => {
  const entityId = String(req.query.entityId || 'ALL');
  const industryCode = String(req.query.industryCode || 'MANUFACTURING');
  const timeframe = String(req.query.timeframe || 'QUARTERLY').toUpperCase() as SensitivityTimeframe;
  const outputCode = String(req.query.outputCode || 'EBITDA').toUpperCase() as keyof SensitivityFinancialSnapshot;
  const rowVar = String(req.query.rowVar || 'COMMODITY_PRICE');
  const colVar = String(req.query.colVar || 'FX_USD_IDR');
  const scenarioId = req.query.scenarioId ? String(req.query.scenarioId) : null;

  const models = db.prepare(`SELECT * FROM sensitivity_models ORDER BY id`).all();
  const versions = db.prepare(`SELECT * FROM sensitivity_model_versions ORDER BY created_at DESC`).all();
  const inputs = db.prepare(`SELECT * FROM sensitivity_inputs ORDER BY sort_order ASC`).all();
  const outputs = db.prepare(`SELECT * FROM sensitivity_outputs ORDER BY sort_order ASC`).all();
  const parameters = db.prepare(`SELECT * FROM sensitivity_parameters WHERE industry_code = ? ORDER BY variable_code`).all(industryCode);
  const scenarios = db.prepare(`SELECT id, scenario_code, name, scenario_category, industry_code FROM scenarios ORDER BY updated_at DESC`).all();
  const industries = db.prepare(`SELECT industry_code, industry_name FROM industry_exposures ORDER BY industry_name`).all();
  const recentRuns = db.prepare(`SELECT id, run_code, analysis_mode, method, timeframe, primary_output_code, industry_code, created_at FROM sensitivity_runs ORDER BY created_at DESC LIMIT 15`).all();
  const reports = db.prepare(`SELECT * FROM sensitivity_reports ORDER BY created_at DESC LIMIT 10`).all().map((r: any) => ({
    ...r,
    ten_questions: JSON.parse(r.ten_questions_json || '[]'),
    validation_report: JSON.parse(r.validation_report_json || '{}'),
  }));

  // Execute fresh baseline-reconciled view (non-persistent unless user hits Calculate / Save)
  const snapshot = executeSensitivityAnalysis({
    entityId,
    industryCode,
    timeframe,
    primaryOutputCode: outputCode,
    rowVariableCode: rowVar,
    colVariableCode: colVar,
    scenarioId,
    persist: false,
  });

  res.json({
    models,
    versions,
    inputs,
    outputs,
    parameters,
    scenarios,
    industries,
    recentRuns,
    reports,
    snapshot,
  });
});

// ---------------------------------------------------------------------------
// 2. RUN SENSITIVITY ANALYSIS (ONE-WAY / MULTI-VAR / SCENARIO / MC)
// ---------------------------------------------------------------------------
sensitivityRouter.post('/calculate', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const b = req.body || {};

  const result = executeSensitivityAnalysis({
    modelId: b.modelId || 'MOD-SENS-MAIN',
    entityId: b.entityId || 'ALL',
    industryCode: b.industryCode || 'MANUFACTURING',
    scenarioId: b.scenarioId || null,
    analysisMode: b.analysisMode || 'TWO_WAY',
    method: b.method || 'NONLINEAR_MULTI_METHOD',
    timeframe: (b.timeframe || 'QUARTERLY') as SensitivityTimeframe,
    windowPeriods: Number(b.windowPeriods || 12),
    primaryOutputCode: (b.primaryOutputCode || 'EBITDA') as keyof SensitivityFinancialSnapshot,
    rowVariableCode: b.rowVariableCode || 'COMMODITY_PRICE',
    colVariableCode: b.colVariableCode || 'FX_USD_IDR',
    selectedVariables: Array.isArray(b.selectedVariables) ? b.selectedVariables : undefined,
    shocks: b.shocks || {},
    nonlinearEnabled: b.nonlinearEnabled !== false,
    interactionEnabled: b.interactionEnabled !== false,
    monteCarloIterations: Number(b.monteCarloIterations || 600),
    actorRole,
    persist: b.persist !== false,
  });

  writeAuditLog({
    actorRole,
    action: 'RUN_SENSITIVITY_ANALYSIS',
    objectType: 'SensitivityRun',
    objectId: result.runId,
    newValue: {
      runCode: result.runCode,
      industryCode: result.industryCode,
      primaryOutput: result.primaryOutputCode,
      topDriver: result.kpis.mostInfluentialVariable,
    },
    reason: `Eksekusi Economic Sensitivity Matrix (${result.timeframe})`,
  });

  res.status(201).json(result);
});

// ---------------------------------------------------------------------------
// 3. BUILD DYNAMIC TWO-WAY HEATMAP MATRIX
// ---------------------------------------------------------------------------
sensitivityRouter.post('/matrix', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const b = req.body || {};
  const runId = b.runId || `SRUN-MTX-${Date.now()}`;

  // Ensure parent run exists if saving cells independently
  const exists = db.prepare(`SELECT id FROM sensitivity_runs WHERE id = ?`).get(runId);
  if (!exists) {
    db.prepare(`
      INSERT INTO sensitivity_runs (
        id, run_code, model_id, model_version, entity_id, industry_code,
        scenario_id, analysis_mode, method, timeframe, window_periods,
        primary_output_code, row_variable_code, col_variable_code,
        assumptions_json, validation_summary_json, summary_kpis_json, executed_by_role, created_at
      ) VALUES (?, ?, 'MOD-SENS-MAIN', 'v2.3.0', ?, ?, NULL, 'TWO_WAY', 'TWO_WAY_MATRIX', ?, 12, ?, ?, ?, ?, '{}', '{}', ?, ?)
    `).run(
      runId,
      `MTX-${Date.now()}`,
      b.entityId || 'ALL',
      b.industryCode || 'MANUFACTURING',
      b.timeframe || 'QUARTERLY',
      b.outputCode || 'EBITDA',
      b.rowVariableCode || 'COMMODITY_PRICE',
      b.colVariableCode || 'FX_USD_IDR',
      JSON.stringify({ baseShocks: b.baseShocks || {} }),
      actorRole,
      new Date().toISOString()
    );
  } else {
    db.prepare(`DELETE FROM sensitivity_matrix_cells WHERE run_id = ?`).run(runId);
  }

  const matrix = runTwoWayMatrix({
    entityId: b.entityId || 'ALL',
    industryCode: b.industryCode || 'MANUFACTURING',
    timeframe: (b.timeframe || 'QUARTERLY') as SensitivityTimeframe,
    rowVariableCode: b.rowVariableCode || 'COMMODITY_PRICE',
    colVariableCode: b.colVariableCode || 'FX_USD_IDR',
    outputCode: (b.outputCode || 'EBITDA') as keyof SensitivityFinancialSnapshot,
    rowSteps: Array.isArray(b.rowSteps) ? b.rowSteps.map(Number) : undefined,
    colSteps: Array.isArray(b.colSteps) ? b.colSteps.map(Number) : undefined,
    baseShocks: b.baseShocks || {},
    nonlinearEnabled: b.nonlinearEnabled !== false,
    interactionEnabled: b.interactionEnabled !== false,
    runId,
  });

  res.status(201).json({ runId, matrix });
});

// ---------------------------------------------------------------------------
// 4. CONFIGURABLE POLICY THRESHOLDS & REUSABLE MODEL PARAMETERS
// ---------------------------------------------------------------------------
sensitivityRouter.post('/thresholds', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { id, metricCode, metricLabel, operator, thresholdValue, unit, driverVariableCode, policyNote } = req.body || {};

  if (!metricCode || thresholdValue === undefined || !operator) {
    return res.status(400).json({ error: 'metricCode, operator, dan thresholdValue wajib diisi.' });
  }
  if (!['>', '>=', '<', '<='].includes(operator)) {
    return res.status(400).json({ error: 'Operator threshold harus >, >=, <, atau <=.' });
  }

  const now = new Date().toISOString();
  const targetId = id || `STHR-${metricCode}-${Date.now()}`;
  const existing = id ? db.prepare(`SELECT id FROM sensitivity_thresholds WHERE id = ?`).get(id) : null;

  if (existing) {
    db.prepare(`
      UPDATE sensitivity_thresholds
      SET metric_label = ?, operator = ?, threshold_value = ?, driver_variable_code = ?, policy_note = ?, updated_by_role = ?, updated_at = ?
      WHERE id = ?
    `).run(
      metricLabel || `${metricCode} ${operator} ${thresholdValue}`,
      operator,
      Number(thresholdValue),
      driverVariableCode || 'FX_USD_IDR',
      policyNote || 'Kebijakan ambang batas diperbarui',
      actorRole,
      now,
      id
    );
  } else {
    db.prepare(`
      INSERT INTO sensitivity_thresholds (
        id, model_id, entity_id, metric_code, metric_label, operator,
        threshold_value, unit, driver_variable_code, policy_note,
        is_active, updated_by_role, updated_at
      ) VALUES (?, 'MOD-SENS-MAIN', 'ALL', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      targetId,
      metricCode,
      metricLabel || `${metricCode} ${operator} ${thresholdValue}`,
      operator,
      Number(thresholdValue),
      unit || '%',
      driverVariableCode || 'FX_USD_IDR',
      policyNote || 'Kebijakan kustom perusahaan',
      actorRole,
      now
    );
  }

  writeAuditLog({
    actorRole,
    action: 'UPSERT_SENSITIVITY_THRESHOLD',
    objectType: 'SensitivityThreshold',
    objectId: targetId,
    newValue: { metricCode, operator, thresholdValue },
    reason: 'Pembaruan batas toleransi kebijakan Economic Sensitivity Matrix',
  });

  const thresholds = db.prepare(`SELECT * FROM sensitivity_thresholds WHERE is_active = 1 ORDER BY id`).all();
  res.json({ ok: true, id: targetId, thresholds });
});

sensitivityRouter.post('/parameters', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { industryCode, variableCode, linearElasticity, convexityFactor, fxInteractionCoeff, passThroughRatio } = req.body || {};

  if (!industryCode || !variableCode) {
    return res.status(400).json({ error: 'industryCode dan variableCode wajib diisi.' });
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE sensitivity_parameters
    SET linear_elasticity = ?, convexity_factor = ?, fx_interaction_coeff = ?, pass_through_ratio = ?, is_custom = 1, updated_by_role = ?, updated_at = ?
    WHERE model_id = 'MOD-SENS-MAIN' AND industry_code = ? AND variable_code = ?
  `).run(
    Number(linearElasticity ?? -1.0),
    Number(convexityFactor ?? 0.12),
    Number(fxInteractionCoeff ?? 0.15),
    Number(passThroughRatio ?? 0.55),
    actorRole,
    now,
    industryCode,
    variableCode
  );

  writeAuditLog({
    actorRole,
    action: 'UPDATE_SENSITIVITY_PARAMETER',
    objectType: 'SensitivityParameter',
    objectId: `${industryCode}:${variableCode}`,
    newValue: { linearElasticity, convexityFactor, fxInteractionCoeff, passThroughRatio },
    reason: `Kalibrasi parameter sensitivitas non-linear untuk ${industryCode}`,
  });

  const parameters = db.prepare(`SELECT * FROM sensitivity_parameters WHERE industry_code = ? ORDER BY variable_code`).all(industryCode);
  res.json({ ok: true, parameters });
});

// ---------------------------------------------------------------------------
// 5. DIAGNOSTIC 10-QUESTION REPORT GENERATOR
// ---------------------------------------------------------------------------
sensitivityRouter.get('/reports', (_req: Request, res: Response) => {
  const reports = db.prepare(`SELECT * FROM sensitivity_reports ORDER BY created_at DESC LIMIT 20`).all().map((r: any) => ({
    ...r,
    ten_questions: JSON.parse(r.ten_questions_json || '[]'),
    validation_report: JSON.parse(r.validation_report_json || '{}'),
  }));
  res.json({ reports });
});

sensitivityRouter.post('/reports', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const report = generateSensitivityReport(req.body?.runId || null, actorRole);
  res.status(201).json(report);
});
