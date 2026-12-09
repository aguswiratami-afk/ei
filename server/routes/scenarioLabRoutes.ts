import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { writeAuditLog } from '../engines.ts';
import { canRoleApprove, requireRoleWrite, resolveValidatedRole } from '../middleware/security.ts';
import { SCENARIO_VARIABLE_CATALOG } from '../seedScenarioLab.ts';
import {
  DistributionType,
  SimulationMethod,
  compareScenarios,
  generateScenarioReport,
  runScenarioSimulationJob,
} from '../engines/scenarioLabEngine.ts';

export const scenarioLabRouter = Router();

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

// ---------------------------------------------------------------------------
// 1. LIST SCENARIOS, TEMPLATES & CATALOG
// ---------------------------------------------------------------------------
scenarioLabRouter.get('/', (req: Request, res: Response) => {
  const statusFilter = String(req.query.status || 'ALL').toUpperCase();
  const categoryFilter = String(req.query.category || 'ALL').toUpperCase();

  const clauses: string[] = [];
  const params: string[] = [];
  if (statusFilter !== 'ALL') {
    clauses.push('status = ?');
    params.push(statusFilter);
  }
  if (categoryFilter !== 'ALL') {
    clauses.push('scenario_category = ?');
    params.push(categoryFilter);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

  const scenarios = db.prepare(`SELECT * FROM scenarios ${where} ORDER BY updated_at DESC`).all(...params);
  const templates = db.prepare(`SELECT * FROM scenario_templates ORDER BY id`).all().map((t: any) => ({
    ...t,
    defaultVariables: JSON.parse(t.default_variables_json || '[]'),
    defaultAssumptions: JSON.parse(t.default_assumptions_json || '[]'),
    defaultShocks: JSON.parse(t.default_shocks_json || '[]'),
  }));
  const industries = db.prepare(`SELECT industry_code, industry_name, overall_vulnerability_score FROM industry_exposures ORDER BY industry_name`).all();
  const jobs = db.prepare(`SELECT * FROM scenario_simulation_jobs ORDER BY started_at DESC LIMIT 25`).all();
  const comparisons = db.prepare(`SELECT * FROM scenario_comparisons ORDER BY created_at DESC LIMIT 10`).all().map((c: any) => ({
    ...c,
    scenarioIds: JSON.parse(c.scenario_ids_json || '[]'),
    metrics: JSON.parse(c.comparison_metrics_json || '{}'),
    heatmap: JSON.parse(c.heatmap_json || '[]'),
  }));
  const reports = db.prepare(`SELECT * FROM scenario_reports ORDER BY created_at DESC LIMIT 15`).all().map((r: any) => ({
    ...r,
    ten_questions: JSON.parse(r.ten_questions_json || '[]'),
    mitigation_recommendations: JSON.parse(r.mitigation_recommendations_json || '[]'),
  }));

  res.json({
    scenarios,
    templates,
    variableCatalog: SCENARIO_VARIABLE_CATALOG,
    industries,
    jobs,
    comparisons,
    reports,
  });
});

scenarioLabRouter.get('/templates', (_req: Request, res: Response) => {
  const templates = db.prepare(`SELECT * FROM scenario_templates ORDER BY id`).all().map((t: any) => ({
    ...t,
    defaultVariables: JSON.parse(t.default_variables_json || '[]'),
    defaultAssumptions: JSON.parse(t.default_assumptions_json || '[]'),
    defaultShocks: JSON.parse(t.default_shocks_json || '[]'),
  }));
  res.json({ templates });
});

scenarioLabRouter.get('/jobs/:jobId', (req: Request, res: Response) => {
  const job = db.prepare(`SELECT * FROM scenario_simulation_jobs WHERE id = ?`).get(req.params.jobId) as any;
  if (!job) return res.status(404).json({ error: 'Simulation job tidak ditemukan.' });
  const result = db.prepare(`SELECT * FROM scenario_simulation_results WHERE job_id = ?`).get(job.id) as any;
  res.json({ job, result });
});

// ---------------------------------------------------------------------------
// 2. GET SINGLE SCENARIO WITH FULL VARIABLES, VERSIONS, APPROVALS & RESULTS
// ---------------------------------------------------------------------------
scenarioLabRouter.get('/:id', (req: Request, res: Response) => {
  const scen = db.prepare(`SELECT * FROM scenarios WHERE id = ?`).get(req.params.id) as any;
  if (!scen) return res.status(404).json({ error: 'Skenario tidak ditemukan.' });

  const variables = db.prepare(`SELECT * FROM scenario_variables WHERE scenario_id = ? ORDER BY id`).all(scen.id);
  const assumptions = db.prepare(`SELECT * FROM scenario_assumptions WHERE scenario_id = ? ORDER BY id`).all(scen.id);
  const shocks = db.prepare(`SELECT * FROM scenario_shocks WHERE scenario_id = ? ORDER BY id`).all(scen.id);
  const paths = db.prepare(`SELECT * FROM scenario_paths WHERE scenario_id = ? ORDER BY horizon_month ASC`).all(scen.id);
  const versions = db.prepare(`SELECT * FROM scenario_versions WHERE scenario_id = ? ORDER BY version_no DESC`).all(scen.id);
  const approvals = db.prepare(`SELECT * FROM scenario_approvals WHERE scenario_id = ? ORDER BY decided_at DESC`).all(scen.id);
  const probabilities = db.prepare(`SELECT * FROM scenario_probabilities WHERE scenario_id = ? ORDER BY updated_at DESC`).all(scen.id);
  const results = db.prepare(`SELECT * FROM scenario_simulation_results WHERE scenario_id = ? ORDER BY executed_at DESC LIMIT 10`).all(scen.id);

  res.json({
    scenario: scen,
    variables,
    assumptions,
    shocks,
    paths,
    versions,
    approvals,
    probabilities,
    results,
  });
});

// ---------------------------------------------------------------------------
// 3. CREATE SCENARIO (FROM TEMPLATE OR MULTI-VARIABLE CUSTOM BUILDER)
// ---------------------------------------------------------------------------
scenarioLabRouter.post('/', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const b = req.body || {};

  if (!b.name || String(b.name).trim().length < 2) {
    return res.status(400).json({ error: 'Nama skenario wajib diisi (minimal 2 karakter).' });
  }

  const scenId = `SCN-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
  const scenCode = String(b.scenarioCode || `SLAB-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 899))}`);
  const category = String(b.scenarioCategory || 'CUSTOM').toUpperCase();
  const modelingMode = String(b.modelingMode || 'MULTI_VARIABLE').toUpperCase();
  const horizon = Math.max(3, Math.min(36, Number(b.forecastHorizonMonths || 12)));
  const now = new Date().toISOString();

  // Optional template seed
  let tplVars: any[] = [];
  let tplAssumps: any[] = [];
  if (b.templateCode) {
    const tpl = db.prepare(`SELECT * FROM scenario_templates WHERE code = ? OR id = ?`).get(b.templateCode, b.templateCode) as any;
    if (tpl) {
      tplVars = JSON.parse(tpl.default_variables_json || '[]');
      tplAssumps = JSON.parse(tpl.default_assumptions_json || '[]');
    }
  }

  const inputVars: any[] = Array.isArray(b.variables) && b.variables.length > 0
    ? b.variables
    : tplVars.length > 0
    ? tplVars
    : SCENARIO_VARIABLE_CATALOG.map((spec) => ({
        variableCode: spec.code,
        variableName: spec.name,
        category: spec.category,
        baselineValue: spec.defaultBaseline,
        scenarioValue: spec.defaultBaseline,
        absoluteChange: 0,
        percentageChange: 0,
        unit: spec.unit,
        frequency: spec.frequency,
        effectivePeriod: 'T+1M',
        recoveryProfile: b.recoveryProfile || 'U_SHAPED',
        distributionType: 'NORMAL',
        stdDev: spec.stdDev,
      }));

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO scenarios
      (id, scenario_code, name, description, scenario_category, modeling_mode, parent_scenario_id, country_iso3, industry_code, entity_id, baseline_period, forecast_horizon_months, start_date, end_date, probability_assumption_pct, recovery_profile, conditional_rule_json, model_version, current_version_no, status, is_template_derived, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SLAB-V1.0', 1, 'DRAFT', ?, ?, ?, ?)
    `).run(
      scenId,
      scenCode,
      String(b.name).trim(),
      String(b.description || 'Skenario simulasi ekonomi multi-variabel'),
      category,
      modelingMode,
      b.parentScenarioId || null,
      String(b.countryIso3 || 'IDN').toUpperCase(),
      String(b.industryCode || 'MANUFACTURING').toUpperCase(),
      String(b.entityId || 'ALL'),
      String(b.baselinePeriod || '2026-Q4'),
      horizon,
      String(b.startDate || '2026-12-01'),
      String(b.endDate || '2027-12-01'),
      Math.max(0, Math.min(100, Number(b.probabilityAssumptionPct ?? 15))),
      String(b.recoveryProfile || 'U_SHAPED').toUpperCase(),
      JSON.stringify(b.conditionalRule || { enabled: false }),
      b.templateCode ? 1 : 0,
      actorRole,
      now,
      now
    );

    const insVar = db.prepare(`
      INSERT INTO scenario_variables
      (id, scenario_id, variable_code, variable_name, category, baseline_value, scenario_value, absolute_change, percentage_change, unit, frequency, effective_period, recovery_profile, distribution_type, std_dev, min_val, max_val)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insShock = db.prepare(`
      INSERT INTO scenario_shocks (id, scenario_id, variable_code, shock_magnitude, shock_direction, starting_period, duration_months, recovery_pattern, correlation_group)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MACRO_CORE')
    `);

    inputVars.forEach((v, idx) => {
      const base = Number(v.baselineValue ?? 0);
      const scenVal = Number(v.scenarioValue ?? base);
      const absChg = v.absoluteChange !== undefined ? Number(v.absoluteChange) : Number((scenVal - base).toFixed(4));
      const pctChg = v.percentageChange !== undefined
        ? Number(v.percentageChange)
        : base !== 0
        ? Number(((absChg / Math.abs(base)) * 100).toFixed(2))
        : 0;
      const sd = Number(v.stdDev ?? Math.max(0.5, Math.abs(base) * 0.08));

      insVar.run(
        `SVAR-${scenId}-${idx}`,
        scenId,
        String(v.variableCode),
        String(v.variableName || v.variableCode),
        String(v.category || 'Macro'),
        base,
        scenVal,
        absChg,
        pctChg,
        String(v.unit || '%'),
        String(v.frequency || 'MONTHLY'),
        String(v.effectivePeriod || 'T+1M'),
        String(v.recoveryProfile || b.recoveryProfile || 'U_SHAPED'),
        String(v.distributionType || 'NORMAL'),
        sd,
        v.minVal !== undefined ? Number(v.minVal) : Number((scenVal - sd * 1.5).toFixed(2)),
        v.maxVal !== undefined ? Number(v.maxVal) : Number((scenVal + sd * 1.5).toFixed(2))
      );

      if (Math.abs(absChg) > 0) {
        insShock.run(
          `SSHK-${scenId}-${idx}`,
          scenId,
          String(v.variableCode),
          absChg,
          absChg >= 0 ? 'UP' : 'DOWN',
          String(v.effectivePeriod || 'T+1M'),
          Math.min(horizon, Number(v.durationMonths || 6)),
          String(v.recoveryProfile || b.recoveryProfile || 'U_SHAPED')
        );
      }
    });

    const inputAssumps: any[] = Array.isArray(b.assumptions) && b.assumptions.length > 0 ? b.assumptions : tplAssumps;
    const insAssump = db.prepare(`
      INSERT INTO scenario_assumptions (id, scenario_id, assumption_key, assumption_label, value_text, numeric_value, unit, rationale)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    inputAssumps.forEach((a, idx) => {
      insAssump.run(
        `SASS-${scenId}-${idx}`,
        scenId,
        String(a.key || a.assumptionKey || `ASSUMP_${idx + 1}`),
        String(a.label || a.assumptionLabel || 'Asumsi Kustom'),
        String(a.valueText ?? a.value ?? ''),
        a.numericValue !== undefined ? Number(a.numericValue) : null,
        String(a.unit || ''),
        String(a.rationale || '')
      );
    });

    db.prepare(`
      INSERT INTO scenario_versions (id, scenario_id, version_no, version_tag, change_note, snapshot_json, created_by, created_at)
      VALUES (?, ?, 1, 'v1.0', 'Pembuatan skenario awal', ?, ?, ?)
    `).run(`SVER-${scenId}-V1`, scenId, JSON.stringify({ name: b.name, category, variables: inputVars }), actorRole, now);

    db.prepare(`
      INSERT INTO scenario_probabilities (id, scenario_id, probability_pct, confidence_level, rationale, updated_by, updated_at)
      VALUES (?, ?, ?, 'MEDIUM', 'Bobot probabilitas awal saat pembuatan skenario', ?, ?)
    `).run(`SPRB-${scenId}`, scenId, Math.max(0, Math.min(100, Number(b.probabilityAssumptionPct ?? 15))), actorRole, now);

    writeAuditLog({
      actorRole,
      action: 'CREATE_SCENARIO',
      objectType: 'Scenario',
      objectId: scenId,
      newValue: { scenCode, name: b.name, category, modelingMode, horizon },
      reason: String(b.description || 'Pembuatan skenario ekonomi baru'),
    });

    db.exec('COMMIT');
    res.status(201).json({ id: scenId, scenario_code: scenCode, status: 'DRAFT', version: 1 });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 4. UPDATE SCENARIO (AUTO-INCREMENTS IMMUTABLE VERSION)
// ---------------------------------------------------------------------------
scenarioLabRouter.put('/:id', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const existing = db.prepare(`SELECT * FROM scenarios WHERE id = ?`).get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'Skenario tidak ditemukan.' });

  const b = req.body || {};
  const nextVersion = Number(existing.current_version_no || 1) + 1;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE scenarios
      SET name = ?, description = ?, scenario_category = ?, modeling_mode = ?, industry_code = ?, entity_id = ?,
          forecast_horizon_months = ?, probability_assumption_pct = ?, recovery_profile = ?, conditional_rule_json = ?,
          current_version_no = ?, updated_at = ?
      WHERE id = ?
    `).run(
      b.name !== undefined ? String(b.name) : existing.name,
      b.description !== undefined ? String(b.description) : existing.description,
      b.scenarioCategory !== undefined ? String(b.scenarioCategory).toUpperCase() : existing.scenario_category,
      b.modelingMode !== undefined ? String(b.modelingMode).toUpperCase() : existing.modeling_mode,
      b.industryCode !== undefined ? String(b.industryCode).toUpperCase() : existing.industry_code,
      b.entityId !== undefined ? String(b.entityId) : existing.entity_id,
      b.forecastHorizonMonths !== undefined ? Number(b.forecastHorizonMonths) : existing.forecast_horizon_months,
      b.probabilityAssumptionPct !== undefined ? Number(b.probabilityAssumptionPct) : existing.probability_assumption_pct,
      b.recoveryProfile !== undefined ? String(b.recoveryProfile).toUpperCase() : existing.recovery_profile,
      b.conditionalRule !== undefined ? JSON.stringify(b.conditionalRule) : existing.conditional_rule_json,
      nextVersion,
      now,
      existing.id
    );

    if (Array.isArray(b.variables)) {
      db.prepare(`DELETE FROM scenario_variables WHERE scenario_id = ?`).run(existing.id);
      db.prepare(`DELETE FROM scenario_shocks WHERE scenario_id = ?`).run(existing.id);

      const insVar = db.prepare(`
        INSERT INTO scenario_variables
        (id, scenario_id, variable_code, variable_name, category, baseline_value, scenario_value, absolute_change, percentage_change, unit, frequency, effective_period, recovery_profile, distribution_type, std_dev, min_val, max_val)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insShock = db.prepare(`
        INSERT INTO scenario_shocks (id, scenario_id, variable_code, shock_magnitude, shock_direction, starting_period, duration_months, recovery_pattern, correlation_group)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MACRO_CORE')
      `);

      b.variables.forEach((v: any, idx: number) => {
        const base = Number(v.baseline_value ?? v.baselineValue ?? 0);
        const scenVal = Number(v.scenario_value ?? v.scenarioValue ?? base);
        const absChg = Number((scenVal - base).toFixed(4));
        const pctChg = base !== 0 ? Number(((absChg / Math.abs(base)) * 100).toFixed(2)) : 0;
        const sd = Number(v.std_dev ?? v.stdDev ?? 1.0);
        const code = String(v.variable_code ?? v.variableCode);
        const rec = String(v.recovery_profile ?? v.recoveryProfile ?? existing.recovery_profile);

        insVar.run(
          `SVAR-${existing.id}-V${nextVersion}-${idx}`,
          existing.id,
          code,
          String(v.variable_name ?? v.variableName ?? code),
          String(v.category || 'Macro'),
          base,
          scenVal,
          absChg,
          pctChg,
          String(v.unit || '%'),
          String(v.frequency || 'MONTHLY'),
          String(v.effective_period ?? v.effectivePeriod ?? 'T+1M'),
          rec,
          String(v.distribution_type ?? v.distributionType ?? 'NORMAL'),
          sd,
          Number((scenVal - sd * 1.5).toFixed(2)),
          Number((scenVal + sd * 1.5).toFixed(2))
        );

        if (Math.abs(absChg) > 0) {
          insShock.run(
            `SSHK-${existing.id}-V${nextVersion}-${idx}`,
            existing.id,
            code,
            absChg,
            absChg >= 0 ? 'UP' : 'DOWN',
            String(v.effective_period ?? v.effectivePeriod ?? 'T+1M'),
            6,
            rec
          );
        }
      });
    }

    db.prepare(`
      INSERT INTO scenario_versions (id, scenario_id, version_no, version_tag, change_note, snapshot_json, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `SVER-${existing.id}-V${nextVersion}`,
      existing.id,
      nextVersion,
      `v${nextVersion}.0`,
      String(b.changeNote || 'Pembaruan parameter & asumsi skenario'),
      JSON.stringify(b),
      actorRole,
      now
    );

    writeAuditLog({
      actorRole,
      action: 'UPDATE_SCENARIO',
      objectType: 'Scenario',
      objectId: existing.id,
      newValue: { versionNo: nextVersion, changeNote: b.changeNote },
      reason: String(b.changeNote || 'Pembaruan versi skenario'),
    });

    db.exec('COMMIT');
    res.json({ ok: true, id: existing.id, version_no: nextVersion });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 5. RUN SIMULATION JOB & GET RESULTS
// ---------------------------------------------------------------------------
scenarioLabRouter.post('/:id/run', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const b = req.body || {};

  try {
    const out = runScenarioSimulationJob({
      scenarioId: req.params.id,
      simulationMethod: (b.simulationMethod || 'MONTE_CARLO') as SimulationMethod,
      distributionType: (b.distributionType || 'NORMAL') as DistributionType,
      iterations: Number(b.iterations || 500),
      randomSeed: b.randomSeed !== undefined ? Number(b.randomSeed) : 20261208,
      horizonMonths: b.horizonMonths !== undefined ? Number(b.horizonMonths) : undefined,
      historicalPreset: b.historicalPreset,
      actorRole,
    });
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal menjalankan simulasi skenario.' });
  }
});

scenarioLabRouter.get('/:id/results', (req: Request, res: Response) => {
  const results = db.prepare(`SELECT * FROM scenario_simulation_results WHERE scenario_id = ? ORDER BY executed_at DESC LIMIT 20`).all(req.params.id).map((r: any) => ({
    ...r,
    inputSnapshot: JSON.parse(r.input_snapshot_json),
    assumptionSnapshot: JSON.parse(r.assumption_snapshot_json),
    businessImpact: JSON.parse(r.business_impact_json),
    multiPeriod: JSON.parse(r.multi_period_json),
    monteCarlo: JSON.parse(r.monte_carlo_json),
    stressTesting: JSON.parse(r.stress_testing_json),
    sensitivityTornado: JSON.parse(r.sensitivity_tornado_json),
    mitigationAlternatives: JSON.parse(r.mitigation_test_json),
    outputSummary: JSON.parse(r.output_summary_json),
  }));
  res.json({ results });
});

// ---------------------------------------------------------------------------
// 6. CLONE, APPROVE & ARCHIVE SCENARIO GOVERNANCE WORKFLOW
// ---------------------------------------------------------------------------
scenarioLabRouter.post('/:id/clone', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const src = db.prepare(`SELECT * FROM scenarios WHERE id = ?`).get(req.params.id) as any;
  if (!src) return res.status(404).json({ error: 'Skenario sumber tidak ditemukan.' });

  const newId = `SCN-CLN-${Date.now()}`;
  const newCode = `${src.scenario_code}-CLN-${String(Math.floor(10 + Math.random() * 89))}`;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO scenarios
      (id, scenario_code, name, description, scenario_category, modeling_mode, parent_scenario_id, country_iso3, industry_code, entity_id, baseline_period, forecast_horizon_months, start_date, end_date, probability_assumption_pct, recovery_profile, conditional_rule_json, model_version, current_version_no, status, is_template_derived, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'DRAFT', 0, ?, ?, ?)
    `).run(
      newId,
      newCode,
      String(req.body?.name || `${src.name} (Clone)`),
      src.description,
      src.scenario_category,
      src.modeling_mode,
      src.id,
      src.country_iso3,
      src.industry_code,
      src.entity_id,
      src.baseline_period,
      src.forecast_horizon_months,
      src.start_date,
      src.end_date,
      src.probability_assumption_pct,
      src.recovery_profile,
      src.conditional_rule_json,
      src.model_version,
      actorRole,
      now,
      now
    );

    const vars = db.prepare(`SELECT * FROM scenario_variables WHERE scenario_id = ?`).all(src.id) as any[];
    const insVar = db.prepare(`
      INSERT INTO scenario_variables (id, scenario_id, variable_code, variable_name, category, baseline_value, scenario_value, absolute_change, percentage_change, unit, frequency, effective_period, recovery_profile, distribution_type, std_dev, min_val, max_val)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    vars.forEach((v, idx) => {
      insVar.run(`SVAR-${newId}-${idx}`, newId, v.variable_code, v.variable_name, v.category, v.baseline_value, v.scenario_value, v.absolute_change, v.percentage_change, v.unit, v.frequency, v.effective_period, v.recovery_profile, v.distribution_type, v.std_dev, v.min_val, v.max_val);
    });

    const assumps = db.prepare(`SELECT * FROM scenario_assumptions WHERE scenario_id = ?`).all(src.id) as any[];
    const insAss = db.prepare(`INSERT INTO scenario_assumptions (id, scenario_id, assumption_key, assumption_label, value_text, numeric_value, unit, rationale) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    assumps.forEach((a, idx) => {
      insAss.run(`SASS-${newId}-${idx}`, newId, a.assumption_key, a.assumption_label, a.value_text, a.numeric_value, a.unit, a.rationale);
    });

    const shocks = db.prepare(`SELECT * FROM scenario_shocks WHERE scenario_id = ?`).all(src.id) as any[];
    const insShk = db.prepare(`INSERT INTO scenario_shocks (id, scenario_id, variable_code, shock_magnitude, shock_direction, starting_period, duration_months, recovery_pattern, correlation_group) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    shocks.forEach((s, idx) => {
      insShk.run(`SSHK-${newId}-${idx}`, newId, s.variable_code, s.shock_magnitude, s.shock_direction, s.starting_period, s.duration_months, s.recovery_pattern, s.correlation_group);
    });

    db.prepare(`INSERT INTO scenario_versions (id, scenario_id, version_no, version_tag, change_note, snapshot_json, created_by, created_at) VALUES (?, ?, 1, 'v1.0', ?, ?, ?, ?)`)
      .run(`SVER-${newId}-V1`, newId, `Cloned from ${src.scenario_code}`, JSON.stringify({ clonedFrom: src.id }), actorRole, now);

    db.exec('COMMIT');
    res.status(201).json({ id: newId, scenario_code: newCode });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

scenarioLabRouter.post('/:id/approve', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const scen = db.prepare(`SELECT * FROM scenarios WHERE id = ?`).get(req.params.id) as any;
  if (!scen) return res.status(404).json({ error: 'Skenario tidak ditemukan.' });

  const decision = String(req.body?.decision || 'APPROVED').toUpperCase();
  if (!['APPROVED', 'REJECTED', 'PENDING'].includes(decision)) {
    return res.status(400).json({ error: 'Decision harus APPROVED, REJECTED, atau PENDING.' });
  }
  if (decision === 'APPROVED' && !canRoleApprove(actorRole, 'DECISION')) {
    return res.status(403).json({ error: `Role ${actorRole} tidak memiliki wewenang persetujuan resmi skenario (wajib CEO/CFO/COO/Controller).` });
  }

  const nextStatus = decision === 'APPROVED' ? 'APPROVED' : decision === 'REJECTED' ? 'DRAFT' : 'IN_REVIEW';
  const now = new Date().toISOString();

  db.prepare(`UPDATE scenarios SET status = ?, updated_at = ? WHERE id = ?`).run(nextStatus, now, scen.id);
  db.prepare(`
    INSERT INTO scenario_approvals (id, scenario_id, version_no, requested_by, approver_role, decision, comments, decided_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(`SAPP-${Date.now()}`, scen.id, scen.current_version_no, scen.created_by, actorRole, decision, String(req.body?.comments || ''), now);

  writeAuditLog({
    actorRole,
    action: `SCENARIO_${decision}`,
    objectType: 'Scenario',
    objectId: scen.id,
    newValue: { status: nextStatus, version: scen.current_version_no },
    reason: String(req.body?.comments || 'Persetujuan tata kelola skenario resmi'),
  });

  res.json({ ok: true, id: scen.id, status: nextStatus, decision });
});

scenarioLabRouter.post('/:id/archive', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const scen = db.prepare(`SELECT * FROM scenarios WHERE id = ?`).get(req.params.id) as any;
  if (!scen) return res.status(404).json({ error: 'Skenario tidak ditemukan.' });

  db.prepare(`UPDATE scenarios SET status = 'ARCHIVED', updated_at = ? WHERE id = ?`).run(new Date().toISOString(), scen.id);
  writeAuditLog({
    actorRole,
    action: 'ARCHIVE_SCENARIO',
    objectType: 'Scenario',
    objectId: scen.id,
    newValue: { status: 'ARCHIVED' },
    reason: 'Pengarsipan skenario',
  });
  res.json({ ok: true, id: scen.id, status: 'ARCHIVED' });
});

// ---------------------------------------------------------------------------
// 7. COMPARE SCENARIOS & GENERATE 10-QUESTION REPORT
// ---------------------------------------------------------------------------
scenarioLabRouter.post('/compare', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const ids = Array.isArray(req.body?.scenarioIds) ? req.body.scenarioIds.map(String) : [];

  try {
    const out = compareScenarios(ids, actorRole);
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal membandingkan skenario.' });
  }
});

scenarioLabRouter.post('/:id/report', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  try {
    const rep = generateScenarioReport(req.params.id, actorRole);
    res.status(201).json(rep);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal menyusun laporan skenario.' });
  }
});
