import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { roundFinancial, roundIdr, writeAuditLog } from '../engines.ts';
import {
  createRateLimiter,
  requireRoleWrite,
  resolveValidatedRole,
} from '../middleware/security.ts';
import {
  appraiseFullProject,
  calcValuationAndEvBridge,
  calcWaccAndCostOfCapital,
  CashflowBasis,
  CashflowYearInput,
  EquityMethod,
  LeverageBasis,
  optimizeCapitalAllocation,
  runInvestmentFormulaVerificationSuite,
  runInvestmentMonteCarlo,
  scoreInvestmentRisk,
  TaxBasis,
} from '../engines/investmentCalculationEngine.ts';
import {
  approveOrRejectDecisionMemo,
  askInvestmentCopilot,
  exportBoardPresentationPptx,
  exportCsvPayload,
  exportDocumentDocx,
  exportWorkbookXlsx,
  generateExecutiveBriefing,
  generateTypedIntelligenceReport,
  INVESTMENT_COPILOT_AGENTS,
} from '../engines/executiveDecisionAndCopilotEngine.ts';
import { loadEnterpriseFinancialBaseline } from '../engines/transmissionAndScenarioEngine.ts';

export const investmentDecisionRouter = Router();
const copilotLimiter = createRateLimiter('investment-copilot', 15, 60_000);

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

function getEntityFilter(req: Request): string {
  const e = String(req.query.entityId || req.body?.entityId || 'ALL').trim();
  return e || 'ALL';
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// 1. UNIFIED WORKSPACE PAYLOAD
// ---------------------------------------------------------------------------
investmentDecisionRouter.get('/workspace', (req: Request, res: Response) => {
  try {
    const entityId = getEntityFilter(req);
    const hasEntity = entityId !== 'ALL';
    const eWhere = hasEntity ? `WHERE entity_id = ?` : '';
    const eParams = hasEntity ? [entityId] : [];

    const marketOutlook = db
      .prepare(`SELECT * FROM market_outlook_observations ORDER BY market_type, tenor_label, period_code`)
      .all();
    const climateScores = db
      .prepare(`SELECT * FROM investment_climate_scores ORDER BY composite_score DESC`)
      .all()
      .map((c: any) => ({ ...c, weights: safeJsonParse(c.weights_json, {}) }));
    const fdiObservations = db
      .prepare(`SELECT * FROM fdi_observations ORDER BY period_year DESC, stage, amount_usd_million DESC`)
      .all();
    const domesticInvestments = db
      .prepare(`SELECT * FROM domestic_investment_observations ORDER BY period_year DESC, amount_billion_idr DESC`)
      .all();

    const capitalFormation = db
      .prepare(
        hasEntity
          ? `SELECT * FROM capital_formation_observations WHERE scope = 'NATIONAL_GFCF' OR entity_id = ? ORDER BY scope, period_year DESC`
          : `SELECT * FROM capital_formation_observations ORDER BY scope, period_year DESC`
      )
      .all(...eParams);

    const investmentPolicy = db
      .prepare(`SELECT * FROM investment_profiles ORDER BY updated_at DESC LIMIT 1`)
      .get() as any;

    const opportunities = db
      .prepare(`SELECT * FROM investment_opportunities ${eWhere} ORDER BY expected_irr_pct DESC`)
      .all(...eParams);

    const rawProjects = db
      .prepare(`SELECT * FROM investment_projects ${eWhere} ORDER BY created_at ASC`)
      .all(...eParams) as any[];

    const projects = rawProjects.map((p) => {
      const assumptions = db
        .prepare(`SELECT * FROM investment_assumptions WHERE project_id = ? ORDER BY created_at DESC`)
        .all(p.id) as any[];
      const appraisals = db
        .prepare(`SELECT * FROM investment_appraisals WHERE project_id = ? ORDER BY computed_at DESC`)
        .all(p.id) as any[];
      const latestAppraisal = appraisals[0] || null;
      const activeVersion = latestAppraisal?.assumption_version || p.model_version || 'v1.0';
      let schedule = db
        .prepare(`SELECT * FROM project_cashflow_schedules WHERE project_id = ? AND version_tag = ? ORDER BY period_year ASC`)
        .all(p.id, activeVersion) as any[];
      if (schedule.length === 0) {
        schedule = db
          .prepare(`SELECT * FROM project_cashflow_schedules WHERE project_id = ? ORDER BY version_tag DESC, period_year ASC`)
          .all(p.id) as any[];
      }
      const scenarios = db
        .prepare(`SELECT * FROM investment_scenarios WHERE project_id = ? ORDER BY created_at ASC`)
        .all(p.id)
        .map((s: any) => ({ ...s, histogram: safeJsonParse(s.mc_histogram_json, []) }));

      return {
        ...p,
        assumptions,
        latestAssumption: assumptions[0] || null,
        appraisals,
        latestAppraisal,
        schedule,
        scenarios,
      };
    });

    const capitalBudget = db.prepare(`SELECT * FROM capital_budgets ORDER BY fiscal_year DESC LIMIT 1`).get();
    const capitalAllocations = db
      .prepare(`SELECT * FROM capital_allocations ORDER BY created_at DESC LIMIT 15`)
      .all()
      .map((a: any) => ({
        ...a,
        selectedProjectIds: safeJsonParse<string[]>(a.selected_project_ids_json, []),
        rejectedProjectIds: safeJsonParse<string[]>(a.rejected_project_ids_json, []),
        strategyComparison: safeJsonParse<any[]>(a.comparison_json, []),
      }));

    const waccModels = db
      .prepare(`SELECT * FROM wacc_models ${eWhere} ORDER BY created_at DESC`)
      .all(...eParams)
      .map((w: any) => ({
        ...w,
        sensitivityMatrix: safeJsonParse<any[]>(w.sensitivity_matrix_json, []),
      }));

    const valuationModels = db
      .prepare(`SELECT * FROM valuation_models ${eWhere} ORDER BY created_at DESC`)
      .all(...eParams)
      .map((v: any) => ({
        ...v,
        comps: safeJsonParse<any[]>(v.comps_json, []),
        precedents: safeJsonParse<any[]>(v.precedents_json, []),
        sensitivityMatrix: safeJsonParse<any[]>(v.sensitivity_json, []),
      }));

    const investmentRisks = db
      .prepare(`SELECT * FROM investment_risks ${eWhere} ORDER BY residual_risk_score DESC`)
      .all(...eParams);

    const briefings = db
      .prepare(`SELECT * FROM executive_briefings ORDER BY created_at DESC LIMIT 20`)
      .all()
      .map((b: any) => ({
        ...b,
        sections: safeJsonParse(b.sections_json, {}),
        sourceDatasets: safeJsonParse<string[]>(b.source_datasets_json, []),
      }));

    const reports = db
      .prepare(`SELECT * FROM intelligence_reports ORDER BY created_at DESC LIMIT 30`)
      .all()
      .map((r: any) => ({
        ...r,
        actualData: safeJsonParse(r.actual_data_json, {}),
        forecasts: safeJsonParse(r.forecasts_json, {}),
        assumptions: safeJsonParse<string[]>(r.assumptions_json, []),
        analystInterpretations: safeJsonParse<string[]>(r.analyst_interpretations_json, []),
        sections: safeJsonParse<any[]>(r.sections_json, []),
        citations: safeJsonParse<string[]>(r.citations_json, []),
      }));

    const automatedSchedules = db
      .prepare(`SELECT * FROM automated_report_schedules ORDER BY schedule_code ASC`)
      .all()
      .map((s: any) => ({
        ...s,
        distributionRoles: safeJsonParse<string[]>(s.distribution_roles_json, []),
      }));

    const decisionMemos = db
      .prepare(`SELECT * FROM decision_memos ${eWhere} ORDER BY created_at DESC`)
      .all(...eParams)
      .map((m: any) => ({
        ...m,
        supportingEvidence: safeJsonParse<string[]>(m.supporting_evidence_json, []),
        alternatives: safeJsonParse<any[]>(m.alternatives_json, []),
        decisionHistory: safeJsonParse<any[]>(m.decision_history_json, []),
      }));

    const boardPresentations = db
      .prepare(`SELECT * FROM board_presentations ORDER BY created_at DESC LIMIT 15`)
      .all()
      .map((d: any) => ({
        ...d,
        slides: safeJsonParse<any[]>(d.slides_json, []),
      }));

    const recommendations = db
      .prepare(`SELECT * FROM recommendation_trackers ${eWhere} ORDER BY deadline ASC`)
      .all(...eParams)
      .map((r: any) => ({
        ...r,
        milestones: safeJsonParse<any[]>(r.milestones_json, []),
      }));

    const outcomes = db
      .prepare(`SELECT * FROM outcome_monitoring ${eWhere} ORDER BY review_date DESC`)
      .all(...eParams);

    const formulaRegistry = db.prepare(`SELECT * FROM investment_formula_registry ORDER BY formula_id`).all();
    const formulaVerification = runInvestmentFormulaVerificationSuite();
    const enterpriseBaseline = loadEnterpriseFinancialBaseline(entityId);
    const macroContext = db
      .prepare(`
        SELECT indicator_code, period_code, value, unit, data_classification, source_name
        FROM economic_observations
        WHERE country_iso3 = 'IDN' AND indicator_code IN ('GDP_GROWTH_YOY','CPI_INFLATION_YOY','POLICY_RATE','FX_USD_IDR')
        ORDER BY period_date DESC LIMIT 12
      `)
      .all();

    const auditLogs = db
      .prepare(`
        SELECT * FROM audit_logs
        WHERE object_type IN ('InvestmentProject','ProjectAppraisal','CapitalAllocation','WaccModel','ValuationModel','InvestmentRisk','ExecutiveBriefing','IntelligenceReport','DecisionMemo','BoardPresentation','RecommendationTracker','OutcomeMonitoring','InvestmentCopilot')
        ORDER BY created_at DESC LIMIT 25
      `)
      .all();

    const sharedStats = {
      decisionsCount: (db.prepare(`SELECT COUNT(*) as cnt FROM decisions`).get() as any).cnt,
      pendingApprovalsCount: (db.prepare(`SELECT COUNT(*) as cnt FROM workflow_approvals WHERE status = 'PENDING'`).get() as any).cnt,
      enterpriseRisksCount: (db.prepare(`SELECT COUNT(*) as cnt FROM enterprise_risks`).get() as any).cnt,
    };

    res.json({
      entityId,
      marketOutlook,
      climateScores,
      fdiObservations,
      domesticInvestments,
      capitalFormation,
      investmentPolicy: investmentPolicy
        ? { ...investmentPolicy, approvalAuthorityMatrix: safeJsonParse(investmentPolicy.approval_authority_matrix_json, []) }
        : null,
      opportunities,
      projects,
      capitalBudget,
      capitalAllocations,
      waccModels,
      valuationModels,
      investmentRisks,
      briefings,
      reports,
      automatedSchedules,
      decisionMemos,
      boardPresentations,
      recommendations,
      outcomes,
      formulaRegistry,
      formulaVerification,
      copilotAgents: INVESTMENT_COPILOT_AGENTS,
      enterpriseBaseline,
      macroContext,
      auditLogs,
      sharedStats,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat workspace Investment & Executive Decision.' });
  }
});

// ---------------------------------------------------------------------------
// 2. CREATE PROJECT & INITIAL APPRAISAL
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/projects', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const objective = String(body.objective || '').trim() || 'Ekspansi kapasitas dan penciptaan nilai modal entitas.';
    const scope = String(body.scope || '').trim() || 'Pengadaan fasilitas produksi, utilitas, dan sistem kontrol.';
    const industryName = String(body.industryName || 'Manufaktur & Peralatan Industri').trim();
    const regionName = String(body.regionName || 'Jawa Barat').trim();
    const entityId = body.entityId && body.entityId !== 'ALL' ? String(body.entityId) : 'ENT-MFG';

    const lifecycleYears = Math.min(20, Math.max(2, Math.round(Number(body.lifecycleYears || 5))));
    const initialInvestmentIdr = Number(body.initialInvestmentIdr || 0);
    const annualBaseRevenueIdr = Number(body.annualBaseRevenueIdr || 0);
    const opexRatio = Math.min(0.95, Math.max(0.1, Number(body.opexRatioPct ?? 55) / 100));
    const revenueGrowthPct = Number(body.revenueGrowthPct ?? 8);
    const discountRatePct = Number(body.discountRatePct ?? 11.45);
    const terminalValueIdr = Number(body.terminalValueIdr ?? roundIdr(initialInvestmentIdr * 0.15));
    const strategicFitScore = Math.min(100, Math.max(0, Number(body.strategicFitScore ?? 82)));
    const riskScore = Math.min(100, Math.max(0, Number(body.riskScore ?? 35)));
    const dependencyProjectId = body.dependencyProjectId ? String(body.dependencyProjectId) : null;

    if (!name || name.length < 3 || initialInvestmentIdr <= 0 || annualBaseRevenueIdr <= 0) {
      return res.status(400).json({ error: 'Nama proyek (>=3 karakter), belanja awal CAPEX (>0), dan basis pendapatan tahunan (>0) wajib valid.' });
    }

    const projId = `PRJ-${Date.now()}`;
    const projCode = `INV-PRJ-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();
    const depPerYr = roundIdr(initialInvestmentIdr / (lifecycleYears + 2));

    const yearsInput: CashflowYearInput[] = [];
    for (let t = 1; t <= lifecycleYears; t++) {
      const rev = roundIdr(annualBaseRevenueIdr * Math.pow(1 + revenueGrowthPct / 100, t - 1));
      const prevRev = t === 1 ? 0 : annualBaseRevenueIdr * Math.pow(1 + revenueGrowthPct / 100, t - 2);
      const opx = roundIdr(rev * opexRatio);
      yearsInput.push({
        periodYear: t,
        capexIdr: 0,
        revenueIdr: rev,
        opexIdr: opx,
        depreciationIdr: depPerYr,
        workingCapitalDeltaIdr: roundIdr(Math.max(0, (rev - prevRev) * 0.08)),
        interestIdr: roundIdr(initialInvestmentIdr * 0.4 * 0.0875 * (1 - (t - 1) / lifecycleYears)),
        unitVolume: Math.max(1, Math.round(rev / 5_000_000)),
        unitPriceIdr: 5_000_000,
        variableCostPerUnitIdr: roundIdr(5_000_000 * opexRatio * 0.62),
        fixedCostIdr: roundIdr(opx * 0.38),
      });
    }

    const appOut = appraiseFullProject({
      initialInvestmentIdr,
      years: yearsInput,
      discountRatePct,
      financeRatePct: 8.75,
      reinvestRatePct: 10.5,
      taxRatePct: 22,
      inflationRatePct: 2.8,
      cashflowBasis: 'NOMINAL',
      taxBasis: 'AFTER_TAX',
      leverageBasis: 'UNLEVERED',
      terminalValueIdr,
    });

    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO investment_projects
        (id, project_code, entity_id, name, objective, scope, industry_name, country_iso3, region_name, lifecycle_years, initial_investment_idr, terminal_value_idr, depreciation_years, tax_rate_pct, working_capital_pct_rev, debt_financing_pct, debt_interest_pct, inflation_rate_pct, strategic_fit_score, risk_score, dependency_project_id, approval_status, model_version, owner_role, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'IDN', ?, ?, ?, ?, ?, 22.0, 8.0, 40.0, 8.75, 2.8, ?, ?, ?, 'IN_REVIEW', 'v1.0', ?, ?, ?)
      `).run(
        projId, projCode, entityId, name, objective, scope, industryName, regionName,
        lifecycleYears, roundIdr(initialInvestmentIdr), roundIdr(terminalValueIdr), lifecycleYears + 2,
        strategicFitScore, riskScore, dependencyProjectId, actorRole, now, now
      );

      db.prepare(`
        INSERT INTO investment_assumptions
        (id, project_id, version_tag, cashflow_basis, tax_basis, leverage_basis, discount_rate_pct, finance_rate_pct, reinvest_rate_pct, revenue_growth_pct, opex_escalation_pct, fx_usd_idr, source_note, is_approved, approved_by_role, created_by_role, created_at)
        VALUES (?, ?, 'v1.0', 'NOMINAL', 'AFTER_TAX', 'UNLEVERED', ?, 8.75, 10.5, ?, 3.0, 15920, 'User Project Assumptions v1.0', 0, NULL, ?, ?)
      `).run(`ASM-${projId}-V1`, projId, discountRatePct, revenueGrowthPct, actorRole, now);

      const insSched = db.prepare(`
        INSERT INTO project_cashflow_schedules
        (id, project_id, version_tag, period_year, capex_idr, revenue_idr, opex_idr, depreciation_idr, working_capital_delta_idr, interest_idr, tax_idr, unit_volume, unit_price_idr, variable_cost_per_unit_idr, fixed_cost_idr, free_cash_flow_idr)
        VALUES (?, ?, 'v1.0', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insSched.run(`SCH-${projId}-0`, projId, 0, roundIdr(initialInvestmentIdr), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -roundIdr(initialInvestmentIdr));
      for (const row of appOut.schedule) {
        insSched.run(
          `SCH-${projId}-${row.periodYear}`, projId, row.periodYear, row.capexIdr, row.revenueIdr, row.opexIdr,
          row.depreciationIdr, row.workingCapitalDeltaIdr, row.interestIdr, row.taxIdr,
          row.unitVolume || 0, row.unitPriceIdr || 0, row.variableCostPerUnitIdr || 0, row.fixedCostIdr || 0, row.freeCashFlowIdr
        );
      }

      db.prepare(`
        INSERT INTO investment_appraisals
        (id, project_id, assumption_version, cashflow_basis, tax_basis, leverage_basis, discount_rate_pct, npv_idr, irr_pct, irr_status, irr_note, mirr_pct, payback_years, discounted_payback_years, profitability_index, break_even_revenue_idr, break_even_units, formula_version, verified_pass, computed_at)
        VALUES (?, ?, 'v1.0', 'NOMINAL', 'AFTER_TAX', 'UNLEVERED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        `APR-${projId}-V1`, projId, discountRatePct, appOut.npvIdr, appOut.irrPct,
        appOut.irrStatus, appOut.irrNote, appOut.mirrPct, appOut.paybackYears,
        appOut.discountedPaybackYears, appOut.profitabilityIndex, appOut.breakEvenRevenueIdr,
        appOut.breakEvenUnits, appOut.formulaVersion, now
      );

      db.prepare(`
        INSERT INTO investment_opportunities
        (id, opportunity_code, entity_id, title, industry_name, country_iso3, region_name, estimated_capex_idr, expected_irr_pct, strategic_alignment_score, climate_attractiveness_score, stage, linked_project_id, created_at)
        VALUES (?, ?, ?, ?, ?, 'IDN', ?, ?, ?, ?, 78.4, 'FEASIBILITY', ?, ?)
      `).run(`OPP-${projId}`, `OPP-${projCode.slice(-3)}`, entityId, name, industryName, regionName, roundIdr(initialInvestmentIdr), appOut.irrPct || 0, strategicFitScore, projId, now);

      writeAuditLog({
        actorRole,
        action: 'CREATE_INVESTMENT_PROJECT',
        objectType: 'InvestmentProject',
        objectId: projId,
        newValue: { projCode, name, initialInvestmentIdr, npvIdr: appOut.npvIdr, irrPct: appOut.irrPct },
        reason: `Membuat model ekonomi & kelayakan proyek ${projCode}`,
      });
      db.exec('COMMIT');
      res.status(201).json({ id: projId, projectCode: projCode, appraisal: appOut });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membuat proyek investasi.' });
  }
});

// ---------------------------------------------------------------------------
// 3. VERSIONED PROJECT RE-APPRAISAL (NOMINAL/REAL, TAX, LEVERAGE BASES)
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/projects/:id/appraise', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const { id } = req.params;
    const project = db.prepare(`SELECT * FROM investment_projects WHERE id = ?`).get(id) as any;
    if (!project) return res.status(404).json({ error: 'Proyek investasi tidak ditemukan.' });

    const body = req.body || {};
    const cashflowBasis = (body.cashflowBasis === 'REAL' ? 'REAL' : 'NOMINAL') as CashflowBasis;
    const taxBasis = (body.taxBasis === 'PRE_TAX' ? 'PRE_TAX' : 'AFTER_TAX') as TaxBasis;
    const leverageBasis = (body.leverageBasis === 'LEVERED' ? 'LEVERED' : 'UNLEVERED') as LeverageBasis;
    const discountRatePct = Number(body.discountRatePct ?? 11.45);
    const financeRatePct = Number(body.financeRatePct ?? 8.75);
    const reinvestRatePct = Number(body.reinvestRatePct ?? 10.5);
    const inflationRatePct = Number(body.inflationRatePct ?? project.inflation_rate_pct ?? 2.8);
    const taxRatePct = Number(body.taxRatePct ?? project.tax_rate_pct ?? 22);
    const revenueShiftPct = Number(body.revenueShiftPct ?? 0);
    const opexShiftPct = Number(body.opexShiftPct ?? 0);

    const existingSched = db
      .prepare(`SELECT * FROM project_cashflow_schedules WHERE project_id = ? AND version_tag = 'v1.0' AND period_year > 0 ORDER BY period_year ASC`)
      .all(id) as any[];
    if (existingSched.length === 0) {
      return res.status(400).json({ error: 'Jadwal arus kas dasar (v1.0) proyek tidak tersedia.' });
    }

    const yearsInput: CashflowYearInput[] = existingSched.map((r) => ({
      periodYear: r.period_year,
      capexIdr: r.capex_idr,
      revenueIdr: roundIdr(r.revenue_idr * (1 + revenueShiftPct / 100)),
      opexIdr: roundIdr(r.opex_idr * (1 + opexShiftPct / 100)),
      depreciationIdr: r.depreciation_idr,
      workingCapitalDeltaIdr: r.working_capital_delta_idr,
      interestIdr: r.interest_idr,
      unitVolume: r.unit_volume,
      unitPriceIdr: r.unit_price_idr,
      variableCostPerUnitIdr: r.variable_cost_per_unit_idr,
      fixedCostIdr: r.fixed_cost_idr,
    }));

    const appOut = appraiseFullProject({
      initialInvestmentIdr: project.initial_investment_idr,
      years: yearsInput,
      discountRatePct,
      financeRatePct,
      reinvestRatePct,
      taxRatePct,
      inflationRatePct,
      cashflowBasis,
      taxBasis,
      leverageBasis,
      terminalValueIdr: project.terminal_value_idr,
    });

    const prevCount = (db.prepare(`SELECT COUNT(*) as cnt FROM investment_assumptions WHERE project_id = ?`).get(id) as any).cnt;
    const versionTag = `v1.${prevCount}`;
    const now = new Date().toISOString();

    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO investment_assumptions
        (id, project_id, version_tag, cashflow_basis, tax_basis, leverage_basis, discount_rate_pct, finance_rate_pct, reinvest_rate_pct, revenue_growth_pct, opex_escalation_pct, fx_usd_idr, source_note, is_approved, approved_by_role, created_by_role, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 15920, ?, 0, NULL, ?, ?)
      `).run(
        `ASM-${id}-${Date.now()}`, id, versionTag, cashflowBasis, taxBasis, leverageBasis,
        discountRatePct, financeRatePct, reinvestRatePct, revenueShiftPct, opexShiftPct,
        String(body.sourceNote || `Evaluasi ulang model (${cashflowBasis} · ${taxBasis} · ${leverageBasis})`),
        actorRole, now
      );

      const insSched = db.prepare(`
        INSERT INTO project_cashflow_schedules
        (id, project_id, version_tag, period_year, capex_idr, revenue_idr, opex_idr, depreciation_idr, working_capital_delta_idr, interest_idr, tax_idr, unit_volume, unit_price_idr, variable_cost_per_unit_idr, fixed_cost_idr, free_cash_flow_idr)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insSched.run(`SCH-${id}-${versionTag}-0`, id, versionTag, 0, project.initial_investment_idr, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -project.initial_investment_idr);
      for (const row of appOut.schedule) {
        insSched.run(
          `SCH-${id}-${versionTag}-${row.periodYear}`, id, versionTag, row.periodYear, row.capexIdr, row.revenueIdr, row.opexIdr,
          row.depreciationIdr, row.workingCapitalDeltaIdr, row.interestIdr, row.taxIdr,
          row.unitVolume || 0, row.unitPriceIdr || 0, row.variableCostPerUnitIdr || 0, row.fixedCostIdr || 0, row.freeCashFlowIdr
        );
      }

      db.prepare(`
        INSERT INTO investment_appraisals
        (id, project_id, assumption_version, cashflow_basis, tax_basis, leverage_basis, discount_rate_pct, npv_idr, irr_pct, irr_status, irr_note, mirr_pct, payback_years, discounted_payback_years, profitability_index, break_even_revenue_idr, break_even_units, formula_version, verified_pass, computed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        `APR-${id}-${Date.now()}`, id, versionTag, cashflowBasis, taxBasis, leverageBasis,
        discountRatePct, appOut.npvIdr, appOut.irrPct, appOut.irrStatus, appOut.irrNote,
        appOut.mirrPct, appOut.paybackYears, appOut.discountedPaybackYears,
        appOut.profitabilityIndex, appOut.breakEvenRevenueIdr, appOut.breakEvenUnits,
        appOut.formulaVersion, now
      );

      db.prepare(`UPDATE investment_projects SET model_version = ?, updated_at = ? WHERE id = ?`).run(versionTag, now, id);

      writeAuditLog({
        actorRole,
        action: 'REAPPRAISE_PROJECT_VERSIONED',
        objectType: 'ProjectAppraisal',
        objectId: id,
        newValue: { versionTag, cashflowBasis, taxBasis, leverageBasis, discountRatePct, npvIdr: appOut.npvIdr },
        reason: `Evaluasi kelayakan berversi ${versionTag} (${cashflowBasis}/${taxBasis}/${leverageBasis})`,
      });

      db.exec('COMMIT');
      res.status(201).json({ versionTag, appraisal: appOut });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mengevaluasi ulang kelayakan proyek.' });
  }
});

// ---------------------------------------------------------------------------
// 4. PROJECT INVESTMENT SCENARIO + DETERMINISTIC MONTE CARLO
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/projects/:id/scenarios', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const { id } = req.params;
    const project = db.prepare(`SELECT * FROM investment_projects WHERE id = ?`).get(id) as any;
    if (!project) return res.status(404).json({ error: 'Proyek tidak ditemukan.' });

    const body = req.body || {};
    const scenarioType = String(body.scenarioType || 'MACRO_SHOCK').toUpperCase();
    const allowedTypes = ['BASE_CASE', 'OPTIMISTIC', 'PESSIMISTIC', 'STRESS', 'MACRO_SHOCK', 'INDUSTRY_SHOCK', 'FINANCIAL_SHOCK'];
    const validType = allowedTypes.includes(scenarioType) ? scenarioType : 'MACRO_SHOCK';
    const name = String(body.name || `Simulasi ${validType}`).trim();
    const rateDeltaBps = Number(body.rateDeltaBps ?? 100);
    const fxDeltaPct = Number(body.fxDeltaPct ?? 5);
    const revenueShockPct = Number(body.revenueShockPct ?? -5);
    const opexShockPct = Number(body.opexShockPct ?? 6);
    const probabilityPct = body.probabilityPct !== undefined ? Number(body.probabilityPct) : 25;
    const iterations = Math.min(2500, Math.max(200, Number(body.iterations ?? 600)));

    const baseSched = db
      .prepare(`SELECT * FROM project_cashflow_schedules WHERE project_id = ? AND version_tag = 'v1.0' AND period_year > 0 ORDER BY period_year ASC`)
      .all(id) as any[];
    const latestAssump = db
      .prepare(`SELECT * FROM investment_assumptions WHERE project_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(id) as any;

    const baseDiscount = latestAssump?.discount_rate_pct ?? 11.45;
    const effectiveWacc = Math.max(3, roundFinancial(baseDiscount + rateDeltaBps / 100, 2));

    const shockedYears: CashflowYearInput[] = baseSched.map((r) => ({
      periodYear: r.period_year,
      capexIdr: r.capex_idr,
      revenueIdr: roundIdr(r.revenue_idr * (1 + revenueShockPct / 100)),
      opexIdr: roundIdr(r.opex_idr * (1 + opexShockPct / 100) * (1 + Math.max(0, fxDeltaPct) * 0.002)),
      depreciationIdr: r.depreciation_idr,
      workingCapitalDeltaIdr: r.working_capital_delta_idr,
      interestIdr: r.interest_idr,
    }));

    const appOut = appraiseFullProject({
      initialInvestmentIdr: project.initial_investment_idr,
      years: shockedYears,
      discountRatePct: effectiveWacc,
      financeRatePct: 8.75 + rateDeltaBps / 100,
      reinvestRatePct: 10.5,
      taxRatePct: project.tax_rate_pct,
      inflationRatePct: project.inflation_rate_pct,
      cashflowBasis: 'NOMINAL',
      taxBasis: 'AFTER_TAX',
      leverageBasis: 'UNLEVERED',
      terminalValueIdr: project.terminal_value_idr,
    });

    const mc = runInvestmentMonteCarlo({
      initialInvestmentIdr: project.initial_investment_idr,
      baseRevenuesIdr: baseSched.map((r) => r.revenue_idr),
      baseOpexIdr: baseSched.map((r) => r.opex_idr),
      baseDepIdr: baseSched.map((r) => r.depreciation_idr),
      baseWaccPct: baseDiscount,
      taxRatePct: project.tax_rate_pct,
      revenueShockPct,
      opexShockPct,
      rateDeltaBps,
      iterations,
      seed: Number(body.seed ?? 20261210),
    });

    const scenId = `ISCN-${Date.now()}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO investment_scenarios
      (id, project_id, scenario_type, name, probability_pct, macro_gdp_delta_pct, macro_cpi_delta_pct, rate_delta_bps, fx_delta_pct, revenue_shock_pct, opex_shock_pct, effective_wacc_pct, npv_idr, irr_pct, payback_years, mc_iterations, mc_p5_npv_idr, mc_p50_npv_idr, mc_p95_npv_idr, mc_negative_npv_prob_pct, mc_histogram_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      scenId, id, validType, name, probabilityPct, Number(body.macroGdpDeltaPct ?? 0), Number(body.macroCpiDeltaPct ?? 0),
      rateDeltaBps, fxDeltaPct, revenueShockPct, opexShockPct, effectiveWacc, appOut.npvIdr, appOut.irrPct, appOut.paybackYears,
      mc.iterations, mc.p5NpvIdr, mc.p50NpvIdr, mc.p95NpvIdr, mc.negativeNpvProbPct, JSON.stringify(mc.histogram), now
    );

    writeAuditLog({
      actorRole,
      action: 'RUN_INVESTMENT_SCENARIO',
      objectType: 'InvestmentProject',
      objectId: id,
      newValue: { scenId, validType, name, npvIdr: appOut.npvIdr, mcP50NpvIdr: mc.p50NpvIdr },
      reason: `Simulasi skenario & Monte Carlo (${mc.iterations} iterasi) untuk ${project.project_code}`,
    });

    res.status(201).json({
      id: scenId,
      name,
      scenarioType: validType,
      effectiveWaccPct: effectiveWacc,
      npvIdr: appOut.npvIdr,
      irrPct: appOut.irrPct,
      paybackYears: appOut.paybackYears,
      monteCarlo: mc,
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menjalankan skenario & Monte Carlo investasi.' });
  }
});

// ---------------------------------------------------------------------------
// 5. CAPITAL ALLOCATION OPTIMIZATION (0/1 KNAPSACK vs PI vs MCDA vs IRR)
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/capital-allocation/optimize', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const entityId = getEntityFilter(req);
    const ceilingIdr = Math.max(1_000_000_000, Number(body.capitalCeilingIdr ?? 110_000_000_000));
    const modeRaw = String(body.objectiveMode || 'MAX_NPV_OPTIMIZATION').toUpperCase();
    const objectiveMode = (
      ['MAX_NPV_OPTIMIZATION', 'PI_RANKING', 'MCDA_BALANCED', 'IRR_BENCHMARK'].includes(modeRaw)
        ? modeRaw
        : 'MAX_NPV_OPTIMIZATION'
    ) as 'MAX_NPV_OPTIMIZATION' | 'PI_RANKING' | 'MCDA_BALANCED' | 'IRR_BENCHMARK';

    const rawProjects = db
      .prepare(entityId !== 'ALL' ? `SELECT * FROM investment_projects WHERE entity_id = ?` : `SELECT * FROM investment_projects`)
      .all(...(entityId !== 'ALL' ? [entityId] : [])) as any[];

    const candidates = rawProjects.map((p) => {
      const apr = db
        .prepare(`SELECT * FROM investment_appraisals WHERE project_id = ? ORDER BY computed_at DESC LIMIT 1`)
        .get(p.id) as any;
      return {
        id: p.id,
        projectCode: p.project_code,
        name: p.name,
        entityId: p.entity_id,
        capexIdr: p.initial_investment_idr,
        npvIdr: apr?.npv_idr ?? 0,
        irrPct: apr?.irr_pct ?? 0,
        profitabilityIndex: apr?.profitability_index ?? 1,
        paybackYears: apr?.payback_years ?? 5,
        strategicFitScore: p.strategic_fit_score,
        riskScore: p.risk_score,
        dependencyProjectId: p.dependency_project_id,
      };
    });

    const opt = optimizeCapitalAllocation({
      projects: candidates,
      capitalCeilingIdr: ceilingIdr,
      objectiveMode,
    });

    const allocId = `CAL-${Date.now()}`;
    const allocCode = `ALLOC-2026-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO capital_allocations
      (id, allocation_code, entity_id, capital_ceiling_idr, objective_mode, selected_project_ids_json, rejected_project_ids_json, total_capex_allocated_idr, total_portfolio_npv_idr, weighted_pi, rationale_summary, comparison_json, created_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      allocId,
      allocCode,
      entityId,
      opt.capitalCeilingIdr,
      opt.objectiveMode,
      JSON.stringify(opt.selectedProjects.map((p) => p.id)),
      JSON.stringify(opt.rejectedProjects.map((p) => p.id)),
      opt.totalCapexAllocatedIdr,
      opt.totalPortfolioNpvIdr,
      opt.weightedPi,
      opt.rationaleSummary,
      JSON.stringify(opt.strategyComparison),
      actorRole,
      now
    );

    writeAuditLog({
      actorRole,
      action: 'OPTIMIZE_CAPITAL_ALLOCATION',
      objectType: 'CapitalAllocation',
      objectId: allocId,
      newValue: { allocCode, ceilingIdr, objectiveMode, totalPortfolioNpvIdr: opt.totalPortfolioNpvIdr },
      reason: `Optimasi alokasi modal (${objectiveMode}) pada pagu Rp ${roundIdr(ceilingIdr / 1e9)} M`,
    });

    res.status(201).json({ id: allocId, allocationCode: allocCode, ...opt });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mengoptimalkan alokasi modal.' });
  }
});

// ---------------------------------------------------------------------------
// 6. WACC & COST OF CAPITAL CALCULATOR (VERSIONED)
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/wacc', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const entityId = body.entityId && body.entityId !== 'ALL' ? String(body.entityId) : 'ENT-HOLD';
    const equityMethod = (['CAPM', 'BUILD_UP', 'DIVIDEND_GROWTH'].includes(String(body.equityMethod)) ? body.equityMethod : 'CAPM') as EquityMethod;
    const cashflowBasis = (body.cashflowBasis === 'REAL' ? 'REAL' : 'NOMINAL') as CashflowBasis;

    const calc = calcWaccAndCostOfCapital({
      equityMethod,
      cashflowBasis,
      currency: String(body.currency || 'IDR'),
      riskFreeRatePct: Number(body.riskFreeRatePct ?? 6.85),
      equityRiskPremiumPct: Number(body.equityRiskPremiumPct ?? 5.5),
      beta: Number(body.beta ?? 1.1),
      countryRiskPremiumPct: Number(body.countryRiskPremiumPct ?? 1.5),
      altEquityPremiumPct: Number(body.altEquityPremiumPct ?? 0),
      dividendYieldPct: Number(body.dividendYieldPct ?? 0),
      dividendGrowthPct: Number(body.dividendGrowthPct ?? 0),
      pretaxCostOfDebtPct: Number(body.pretaxCostOfDebtPct ?? 9.0),
      taxRatePct: Number(body.taxRatePct ?? 22),
      debtWeightPct: Number(body.debtWeightPct ?? 40),
      inflationRatePct: Number(body.inflationRatePct ?? 2.8),
    });

    const waccId = `WACC-${Date.now()}`;
    const modelCode = `WACC-${entityId.replace('ENT-', '')}-${String(Math.floor(100 + Math.random() * 899))}`;
    const prevCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM wacc_models WHERE entity_id = ?`).get(entityId) as any).cnt;
    const versionTag = `v1.${prevCnt}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO wacc_models
      (id, model_code, entity_id, project_id, version_tag, equity_method, cashflow_basis, currency, risk_free_rate_pct, equity_risk_premium_pct, beta, country_risk_premium_pct, alt_equity_premium_pct, dividend_yield_pct, dividend_growth_pct, cost_of_equity_pct, pretax_cost_of_debt_pct, tax_rate_pct, aftertax_cost_of_debt_pct, debt_weight_pct, equity_weight_pct, wacc_pct, sensitivity_matrix_json, source_note, is_approved, created_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      waccId, modelCode, entityId, body.projectId || null, versionTag, equityMethod, cashflowBasis,
      String(body.currency || 'IDR'), Number(body.riskFreeRatePct ?? 6.85), Number(body.equityRiskPremiumPct ?? 5.5),
      Number(body.beta ?? 1.1), Number(body.countryRiskPremiumPct ?? 1.5), Number(body.altEquityPremiumPct ?? 0),
      Number(body.dividendYieldPct ?? 0), Number(body.dividendGrowthPct ?? 0),
      calc.costOfEquityPct, calc.pretaxCostOfDebtPct, Number(body.taxRatePct ?? 22),
      calc.afterTaxCostOfDebtPct, calc.debtWeightPct, calc.equityWeightPct, calc.waccPct,
      JSON.stringify(calc.sensitivityMatrix),
      String(body.sourceNote || `Estimasi ${equityMethod} (${cashflowBasis})`),
      actorRole, now
    );

    writeAuditLog({
      actorRole,
      action: 'CREATE_WACC_MODEL',
      objectType: 'WaccModel',
      objectId: waccId,
      newValue: { modelCode, equityMethod, cashflowBasis, waccPct: calc.waccPct },
      reason: `Perhitungan model biaya modal ${modelCode} (${versionTag})`,
    });

    res.status(201).json({ id: waccId, modelCode, versionTag, ...calc });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menghitung WACC & Cost of Capital.' });
  }
});

// ---------------------------------------------------------------------------
// 7. VALUATION ENVIRONMENT (DCF + EV-TO-EQUITY BRIDGE)
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/valuation', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const entityId = body.entityId && body.entityId !== 'ALL' ? String(body.entityId) : 'ENT-HOLD';
    const targetName = String(body.targetName || 'Valuasi Portofolio Target EIOS').trim();
    const annualFcfsIdr = Array.isArray(body.annualFcfsIdr) && body.annualFcfsIdr.length > 0
      ? body.annualFcfsIdr.map((n: any) => Number(n))
      : [21_000_000_000, 24_200_000_000, 27_100_000_000, 29_800_000_000, 32_500_000_000];

    const out = calcValuationAndEvBridge({
      annualFcfsIdr,
      waccPct: Number(body.waccPct ?? 11.45),
      terminalGrowthPct: Number(body.terminalGrowthPct ?? 3.5),
      totalDebtIdr: Number(body.totalDebtIdr ?? 58_000_000_000),
      cashAndEquivalentsIdr: Number(body.cashAndEquivalentsIdr ?? 22_000_000_000),
      ebitdaIdr: Number(body.ebitdaIdr ?? 34_000_000_000),
      revenueIdr: Number(body.revenueIdr ?? 145_000_000_000),
      netIncomeIdr: Number(body.netIncomeIdr ?? 19_200_000_000),
      bookValueEquityIdr: Number(body.bookValueEquityIdr ?? 112_000_000_000),
    });

    const valId = `VAL-${Date.now()}`;
    const valCode = `VAL-2026-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO valuation_models
      (id, valuation_code, entity_id, project_id, target_name, currency, dcf_pv_fcf_idr, dcf_pv_terminal_idr, enterprise_value_idr, total_debt_idr, cash_and_equivalents_idr, net_debt_idr, equity_value_idr, wacc_pct, terminal_growth_pct, ev_ebitda_multiple, ev_revenue_multiple, pe_ratio, pb_ratio, comps_json, precedents_json, sensitivity_json, consistency_note, created_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, 'IDR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', ?, ?, ?, ?)
    `).run(
      valId, valCode, entityId, body.projectId || null, targetName,
      out.dcfPvFcfIdr, out.dcfPvTerminalIdr, out.enterpriseValueIdr, out.totalDebtIdr,
      out.cashAndEquivalentsIdr, out.netDebtIdr, out.equityValueIdr,
      Number(body.waccPct ?? 11.45), Number(body.terminalGrowthPct ?? 3.5),
      out.evEbitdaMultiple, out.evRevenueMultiple, out.peRatio, out.pbRatio,
      JSON.stringify(out.sensitivityMatrix), out.consistencyNote, actorRole, now
    );

    writeAuditLog({
      actorRole,
      action: 'CREATE_VALUATION_MODEL',
      objectType: 'ValuationModel',
      objectId: valId,
      newValue: { valCode, enterpriseValueIdr: out.enterpriseValueIdr, equityValueIdr: out.equityValueIdr },
      reason: `Pemodelan valuasi DCF & jembatan EV-to-Equity (${valCode})`,
    });

    res.status(201).json({ id: valId, valuationCode: valCode, ...out });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menghitung valuasi DCF.' });
  }
});

// ---------------------------------------------------------------------------
// 8. INVESTMENT RISK REGISTER (11 CATEGORIES + DOCUMENTED SCORING)
// ---------------------------------------------------------------------------
const RISK_CATEGORIES = new Set([
  'MARKET', 'CREDIT', 'LIQUIDITY', 'OPERATIONAL', 'REGULATORY', 'COUNTRY',
  'CURRENCY', 'INTEREST_RATE', 'PROJECT', 'COUNTERPARTY', 'EXECUTION',
]);

investmentDecisionRouter.post('/risks', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const category = String(body.riskCategory || 'MARKET').toUpperCase();
    if (!RISK_CATEGORIES.has(category)) {
      return res.status(400).json({ error: `Kategori risiko tidak valid. Gunakan salah satu: ${Array.from(RISK_CATEGORIES).join(', ')}` });
    }
    const title = String(body.title || '').trim();
    if (!title || title.length < 3) {
      return res.status(400).json({ error: 'Judul risiko investasi minimal 3 karakter.' });
    }
    const entityId = body.entityId && body.entityId !== 'ALL' ? String(body.entityId) : 'ENT-HOLD';
    const scored = scoreInvestmentRisk({
      likelihoodScore: Number(body.likelihoodScore ?? 3),
      impactScore: Number(body.impactScore ?? 3),
      probabilityPct: Number(body.probabilityPct ?? 30),
      exposureIdr: Number(body.exposureIdr ?? 5_000_000_000),
      controlEffectivenessPct: Number(body.controlEffectivenessPct ?? 35),
    });

    const id = `IRSK-${Date.now()}`;
    const code = `IRSK-${category.slice(0, 3)}-${String(Math.floor(10 + Math.random() * 89))}`;
    const now = new Date().toISOString();

    let linkedEnterpriseId: string | null = null;
    const entityExists = db.prepare(`SELECT id FROM legal_entities WHERE id = ?`).get(entityId);
    if (entityExists) {
      linkedEnterpriseId = `RSK-${Date.now()}`;
      db.prepare(`
        INSERT INTO enterprise_risks (id, risk_code, category, title, entity_id, likelihood, impact, risk_score_exposure_idr, control_effectiveness, mitigation_plan, owner_role, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MITIGATING')
      `).run(
        linkedEnterpriseId,
        code,
        category,
        title,
        entityId,
        Math.min(5, Math.max(1, Math.round(Number(body.likelihoodScore ?? 3)))),
        Math.min(5, Math.max(1, Math.round(Number(body.impactScore ?? 3)))),
        Number(body.exposureIdr ?? 5_000_000_000),
        Number(body.controlEffectivenessPct ?? 35) >= 60 ? 'EFFECTIVE' : 'PARTIAL',
        String(body.mitigationPlan || 'Rencana mitigasi & pemantauan komite investasi.'),
        actorRole
      );
    }

    db.prepare(`
      INSERT INTO investment_risks
      (id, risk_code, entity_id, project_id, risk_category, title, probability_pct, impact_score, likelihood_score, exposure_idr, inherent_risk_score, control_effectiveness_pct, residual_risk_score, scoring_methodology, mitigation_plan, stress_loss_idr, linked_enterprise_risk_id, owner_role, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
    `).run(
      id, code, entityId, body.projectId || null, category, title,
      Number(body.probabilityPct ?? 30),
      Math.min(5, Math.max(1, Math.round(Number(body.impactScore ?? 3)))),
      Math.min(5, Math.max(1, Math.round(Number(body.likelihoodScore ?? 3)))),
      Number(body.exposureIdr ?? 5_000_000_000),
      scored.inherentRiskScore, Number(body.controlEffectivenessPct ?? 35), scored.residualRiskScore,
      scored.methodology, String(body.mitigationPlan || 'Rencana mitigasi investasi EIOS.'),
      roundIdr(Number(body.stressLossIdr ?? scored.expectedLossIdr * 1.4)),
      linkedEnterpriseId, actorRole, now
    );

    writeAuditLog({
      actorRole,
      action: 'CREATE_INVESTMENT_RISK',
      objectType: 'InvestmentRisk',
      objectId: id,
      newValue: { code, category, residualRiskScore: scored.residualRiskScore },
      reason: `Registrasi risiko investasi (${category}): ${title}`,
    });

    res.status(201).json({ id, riskCode: code, ...scored, linkedEnterpriseId });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mencatat risiko investasi.' });
  }
});

// ---------------------------------------------------------------------------
// 9. EXECUTIVE BRIEFINGS, TYPED REPORTS & AUTOMATED SCHEDULES
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/briefings/generate', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const cadenceRaw = String(req.body?.cadence || 'WEEKLY').toUpperCase();
    const cadence = (['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(cadenceRaw) ? cadenceRaw : 'WEEKLY') as
      | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
    const out = generateExecutiveBriefing({
      cadence,
      entityId: getEntityFilter(req),
      actorRole,
    });
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menyusun Executive Briefing.' });
  }
});

investmentDecisionRouter.post('/reports/generate', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const rRaw = String(req.body?.reportType || 'ECONOMIC_OUTLOOK').toUpperCase();
    const allowed = [
      'ECONOMIC_OUTLOOK', 'INDUSTRY_OUTLOOK', 'COUNTRY_RISK', 'BUSINESS_IMPACT',
      'SCENARIO_REPORT', 'RESEARCH_CUSTOM', 'INVESTMENT_ANALYSIS', 'PROJECT_FEASIBILITY',
    ];
    const reportType = (allowed.includes(rRaw) ? rRaw : 'ECONOMIC_OUTLOOK') as any;
    const out = generateTypedIntelligenceReport({
      reportType,
      entityId: getEntityFilter(req),
      title: req.body?.title ? String(req.body.title) : undefined,
      actorRole,
      customSections: Array.isArray(req.body?.customSections) ? req.body.customSections : undefined,
    });
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menghasilkan Intelligence Report.' });
  }
});

investmentDecisionRouter.post('/automated-schedules/:id/run', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const { id } = req.params;
    const sched = db.prepare(`SELECT * FROM automated_report_schedules WHERE id = ?`).get(id) as any;
    if (!sched) return res.status(404).json({ error: 'Jadwal laporan otomatis tidak ditemukan.' });

    const now = new Date().toISOString();
    let generated: any;
    if (sched.report_type === 'EXECUTIVE_BRIEFING') {
      const cadence = (['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(sched.frequency) ? sched.frequency : 'DAILY') as any;
      generated = generateExecutiveBriefing({ cadence, entityId: 'ALL', actorRole });
    } else {
      generated = generateTypedIntelligenceReport({
        reportType: sched.report_type as any,
        entityId: 'ALL',
        title: `${sched.title} (${now.slice(0, 10)})`,
        actorRole,
      });
    }

    db.prepare(`UPDATE automated_report_schedules SET last_run_at = ? WHERE id = ?`).run(now, id);

    writeAuditLog({
      actorRole,
      action: 'RUN_AUTOMATED_REPORT_SCHEDULE',
      objectType: 'IntelligenceReport',
      objectId: generated.id,
      newValue: { scheduleCode: sched.schedule_code, approvalStatus: 'DRAFT', humanApprovalRequired: true },
      reason: `Eksekusi jadwal ${sched.schedule_code} (otomatis berstatus DRAFT, wajib review manusia)`,
    });

    res.status(201).json({ scheduleCode: sched.schedule_code, generated, approvalStatus: 'DRAFT' });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menjalankan jadwal laporan otomatis.' });
  }
});

// ---------------------------------------------------------------------------
// 10. DECISION MEMO WORKFLOW + HUMAN-ONLY SoD APPROVAL
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/memos', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const title = String(body.title || '').trim();
    const recommendedAlternative = String(body.recommendedAlternative || '').trim();
    if (!title || !recommendedAlternative) {
      return res.status(400).json({ error: 'Judul keputusan dan alternatif rekomendasi wajib diisi.' });
    }

    const entityId = body.entityId && body.entityId !== 'ALL' ? String(body.entityId) : 'ENT-HOLD';
    const memoId = `MEMO-${Date.now()}`;
    const memoCode = `DM-INV-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();
    const requiredResIdr = Number(body.requiredResourcesIdr || 0);
    const alternatives = Array.isArray(body.alternatives) && body.alternatives.length > 0
      ? body.alternatives
      : [{ option: recommendedAlternative, capexIdr: requiredResIdr, pros: 'NPV & Kesesuaian Strategis Optimal', cons: 'Memerlukan disiplin pelaksanaan' }];
    const evidence = Array.isArray(body.supportingEvidence) && body.supportingEvidence.length > 0
      ? body.supportingEvidence
      : ['Evaluasi NPV/IRR/MIRR terverifikasi pada Investment Appraisal Engine', 'Kesesuaian terhadap Pagu Modal Konsolidasi'];

    let linkedDecisionId: string | null = null;
    let linkedWorkflowId: string | null = null;
    const entityExists = db.prepare(`SELECT id FROM legal_entities WHERE id = ?`).get(entityId);
    if (entityExists) {
      linkedDecisionId = `DEC-${Date.now()}`;
      linkedWorkflowId = `WF-${Date.now()}`;
      db.prepare(`
        INSERT INTO decisions (id, decision_code, insight_id, title, problem_statement, affected_domains, entity_id, owner_role, chosen_option, financial_impact_idr, expected_outcome, actual_outcome, status, created_at)
        VALUES (?, ?, NULL, ?, ?, 'Investment, Capital Allocation, Treasury, Risk', ?, ?, ?, ?, ?, NULL, 'PROPOSED', ?)
      `).run(
        linkedDecisionId, memoCode, title,
        String(body.problemStatement || 'Kebutuhan ekspansi dan optimalisasi nilai modal'),
        entityId, actorRole, recommendedAlternative, roundIdr(requiredResIdr),
        String(body.strategicObjective || 'Mencapai imbal hasil di atas hurdle WACC'), now
      );
      db.prepare(`
        INSERT INTO workflow_approvals (id, workflow_code, object_type, object_id, object_label, domain, entity_id, requester_role, required_approver_role, amount_idr, sod_status, status, created_at)
        VALUES (?, ?, 'DecisionMemo', ?, ?, 'Investment & Executive Decision', ?, ?, 'CFO', ?, 'COMPLIANT', 'PENDING', ?)
      `).run(linkedWorkflowId, `APPR-${memoCode}`, memoId, `${memoCode} ${title}`, entityId, actorRole, roundIdr(requiredResIdr), now);
    }

    db.prepare(`
      INSERT INTO decision_memos
      (id, memo_code, entity_id, project_id, linked_decision_id, linked_workflow_id, decision_category, title, decision_owner, decision_context, problem_statement, strategic_objective, supporting_evidence_json, alternatives_json, financial_implications, economic_implications, risk_assessment, scenario_comparison, recommended_alternative, required_resources_idr, implementation_plan, approval_authority, approval_status, created_by_role, approved_by_role, approved_at, review_schedule, decision_history_json, version_no, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, NULL, NULL, ?, ?, 1, ?)
    `).run(
      memoId, memoCode, entityId, body.projectId || null, linkedDecisionId, linkedWorkflowId,
      String(body.decisionCategory || 'CAPITAL_ALLOCATION'), title, actorRole,
      String(body.decisionContext || 'Evaluasi investasi strategis EIOS.'),
      String(body.problemStatement || 'Optimalisasi kapasitas & margin entitas.'),
      String(body.strategicObjective || 'Menghasilkan NPV positif di atas WACC.'),
      JSON.stringify(evidence), JSON.stringify(alternatives),
      String(body.financialImplications || 'Kebutuhan modal sesuai alokasi CAPEX.'),
      String(body.economicImplications || 'Mempertimbangkan suku bunga BI, inflasi, dan kurs.'),
      String(body.riskAssessment || 'Risiko teridentifikasi dengan rencana mitigasi aktif.'),
      String(body.scenarioComparison || 'Diuji pada skenario Base, Optimistic, Pessimistic, dan Stress.'),
      recommendedAlternative, roundIdr(requiredResIdr),
      String(body.implementationPlan || 'Eksekusi bertahap sesuai milestone komite investasi.'),
      String(body.approvalAuthority || 'CEO / CFO (Human Authority Only)'),
      actorRole,
      String(body.reviewSchedule || 'Review T+90 & T+180 Hari'),
      JSON.stringify([{ version: 1, action: 'SUBMITTED', actorRole, note: 'Memo diajukan untuk otorisasi eksekutif manusia', timestamp: now }]),
      now
    );

    writeAuditLog({
      actorRole,
      action: 'SUBMIT_DECISION_MEMO',
      objectType: 'DecisionMemo',
      objectId: memoId,
      newValue: { memoCode, title, requiredResourcesIdr: requiredResIdr, approvalStatus: 'SUBMITTED' },
      reason: `Pengajuan 17-field Decision Memo ${memoCode}`,
    });

    res.status(201).json({ id: memoId, memoCode, approvalStatus: 'SUBMITTED', linkedDecisionId, linkedWorkflowId });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membuat Decision Memo.' });
  }
});

investmentDecisionRouter.post('/memos/:id/approve', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const { id } = req.params;
    const decision = req.body?.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED';
    const note = String(req.body?.note || '').trim();
    const isAiAutomated = Boolean(req.body?.isAiAutomated || req.headers['x-ai-automated'] === 'true');

    const out = approveOrRejectDecisionMemo({
      memoId: id,
      decision,
      actorRole,
      note,
      isAiAutomated,
    });
    res.json(out);
  } catch (err: any) {
    const msg = err?.message || 'Gagal memproses persetujuan Decision Memo.';
    const status = msg.includes('Ditolak') || msg.includes('Segregation of Duties') ? 403 : msg.includes('tidak ditemukan') ? 404 : 400;
    res.status(status).json({ error: msg });
  }
});

// ---------------------------------------------------------------------------
// 11. BOARD PRESENTATIONS & REAL MULTI-FORMAT EXPORTS (.PPTX, .XLSX, .DOCX, .CSV)
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/presentations', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const title = String(body.title || 'Board Capital Allocation & Executive Review').trim();
    const entityId = body.entityId && body.entityId !== 'ALL' ? String(body.entityId) : 'ENT-HOLD';
    const slides = Array.isArray(body.slides) && body.slides.length > 0
      ? body.slides
      : [
          { category: 'Executive Summary', title, bullets: ['Ringkasan portofolio investasi & implikasi keuangan EIOS.'], kpiNote: 'Board Deck' },
          { category: 'Decision Requests', title: 'Keputusan Direksi yang Diminta', bullets: ['Review dan otorisasi memo keputusan investasi aktif.'], kpiNote: 'Human Governance' },
        ];

    const id = `DECK-${Date.now()}`;
    const deckCode = `BRD-INV-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO board_presentations
      (id, deck_code, entity_id, title, template_name, slides_json, source_dataset, model_version, owner_role, approval_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'investment_appraisals + wacc_models + decision_memos', 'EIOS-INV-V1.0', ?, 'DRAFT', ?)
    `).run(id, deckCode, entityId, title, String(body.templateName || 'Executive Board Standard'), JSON.stringify(slides), actorRole, now);

    writeAuditLog({
      actorRole,
      action: 'CREATE_BOARD_PRESENTATION',
      objectType: 'BoardPresentation',
      objectId: id,
      newValue: { deckCode, title, slideCount: slides.length },
      reason: `Penyusunan deck presentasi direksi ${deckCode}`,
    });

    res.status(201).json({ id, deckCode, title, slides });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membuat Board Presentation.' });
  }
});

investmentDecisionRouter.post('/export', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const exportTarget = String(body.target || 'BOARD_DECK').toUpperCase();
    const format = String(body.format || 'PPTX').toUpperCase();

    if (exportTarget === 'BOARD_DECK' || format === 'PPTX') {
      const deckId = body.id ? String(body.id) : null;
      const deck = (deckId
        ? db.prepare(`SELECT * FROM board_presentations WHERE id = ?`).get(deckId)
        : db.prepare(`SELECT * FROM board_presentations ORDER BY created_at DESC LIMIT 1`).get()) as any;
      if (!deck) return res.status(404).json({ error: 'Deck presentasi tidak ditemukan.' });
      const slides = safeJsonParse<any[]>(deck.slides_json, []);
      const pptx = await exportBoardPresentationPptx({
        title: deck.title,
        deckCode: deck.deck_code,
        ownerRole: deck.owner_role,
        modelVersion: deck.model_version,
        slides,
      });
      return res.json(pptx);
    }

    if (exportTarget === 'WACC_MODEL') {
      const waccRows = db.prepare(`SELECT model_code, entity_id, equity_method, cashflow_basis, risk_free_rate_pct, beta, equity_risk_premium_pct, country_risk_premium_pct, cost_of_equity_pct, pretax_cost_of_debt_pct, aftertax_cost_of_debt_pct, debt_weight_pct, wacc_pct FROM wacc_models`).all() as any[];
      const headers = ['Model Code', 'Entity', 'Method', 'Basis', 'Rf (%)', 'Beta', 'ERP (%)', 'CRP (%)', 'Ke (%)', 'Kd Pre (%)', 'Kd Post (%)', 'Debt Wt (%)', 'WACC (%)'];
      const rows = waccRows.map((w) => [w.model_code, w.entity_id, w.equity_method, w.cashflow_basis, w.risk_free_rate_pct, w.beta, w.equity_risk_premium_pct, w.country_risk_premium_pct, w.cost_of_equity_pct, w.pretax_cost_of_debt_pct, w.aftertax_cost_of_debt_pct, w.debt_weight_pct, w.wacc_pct]);
      if (format === 'CSV') return res.json(exportCsvPayload('EIOS_WACC_Models', headers, rows));
      return res.json(await exportWorkbookXlsx({ filenameBase: 'EIOS_WACC_Analysis', sheets: [{ name: 'WACC_Models', headers, rows }] }));
    }

    if (exportTarget === 'CAPITAL_ALLOCATION') {
      const allocs = db.prepare(`SELECT allocation_code, entity_id, capital_ceiling_idr, objective_mode, total_capex_allocated_idr, total_portfolio_npv_idr, weighted_pi, rationale_summary FROM capital_allocations ORDER BY created_at DESC`).all() as any[];
      const projects = db.prepare(`SELECT p.project_code, p.name, p.entity_id, p.initial_investment_idr, a.npv_idr, a.irr_pct, a.mirr_pct, a.profitability_index, a.payback_years FROM investment_projects p LEFT JOIN investment_appraisals a ON a.project_id = p.id`).all() as any[];
      const headers = ['Allocation Code', 'Entity', 'Ceiling (IDR)', 'Mode', 'Allocated CAPEX (IDR)', 'Portfolio NPV (IDR)', 'Weighted PI', 'Rationale'];
      const rows = allocs.map((a) => [a.allocation_code, a.entity_id, a.capital_ceiling_idr, a.objective_mode, a.total_capex_allocated_idr, a.total_portfolio_npv_idr, a.weighted_pi, a.rationale_summary]);
      if (format === 'CSV') return res.json(exportCsvPayload('EIOS_Capital_Allocation', headers, rows));
      return res.json(await exportWorkbookXlsx({
        filenameBase: 'EIOS_Capital_Allocation',
        sheets: [
          { name: 'Allocation_Runs', headers, rows },
          {
            name: 'Project_Metrics',
            headers: ['Code', 'Project', 'Entity', 'CAPEX (IDR)', 'NPV (IDR)', 'IRR (%)', 'MIRR (%)', 'PI', 'Payback (Yr)'],
            rows: projects.map((p) => [p.project_code, p.name, p.entity_id, p.initial_investment_idr, p.npv_idr, p.irr_pct, p.mirr_pct, p.profitability_index, p.payback_years]),
          },
        ],
      }));
    }

    if (exportTarget === 'INTELLIGENCE_REPORT') {
      const rpt = (body.id
        ? db.prepare(`SELECT * FROM intelligence_reports WHERE id = ?`).get(String(body.id))
        : db.prepare(`SELECT * FROM intelligence_reports ORDER BY created_at DESC LIMIT 1`).get()) as any;
      if (!rpt) return res.status(404).json({ error: 'Laporan tidak ditemukan.' });
      const secs = safeJsonParse<any[]>(rpt.sections_json, []);
      if (format === 'DOCX') {
        return res.json(await exportDocumentDocx({
          filenameBase: rpt.report_code,
          title: rpt.title,
          metaLine: `Report ID: ${rpt.report_code} · Owner: ${rpt.owner_role} · Model: ${rpt.model_version} · Status: ${rpt.approval_status} · Source: ${rpt.source_dataset}`,
          sections: secs.map((s) => ({ heading: s.heading, body: typeof s.content === 'string' ? s.content : JSON.stringify(s.content) })),
        }));
      }
      return res.json(await exportWorkbookXlsx({
        filenameBase: rpt.report_code,
        sheets: [{ name: 'Report_Sections', headers: ['Section', 'Dataset', 'Content'], rows: secs.map((s) => [s.heading, s.sourceDataset || rpt.source_dataset, typeof s.content === 'string' ? s.content : JSON.stringify(s.content)]) }],
      }));
    }

    if (exportTarget === 'DECISION_MEMO') {
      const memo = (body.id
        ? db.prepare(`SELECT * FROM decision_memos WHERE id = ?`).get(String(body.id))
        : db.prepare(`SELECT * FROM decision_memos ORDER BY created_at DESC LIMIT 1`).get()) as any;
      if (!memo) return res.status(404).json({ error: 'Decision Memo tidak ditemukan.' });
      return res.json(await exportDocumentDocx({
        filenameBase: memo.memo_code,
        title: `${memo.memo_code}: ${memo.title}`,
        metaLine: `Owner: ${memo.decision_owner} · Status: ${memo.approval_status} · Approver: ${memo.approved_by_role || 'Pending Human Authority'} · Authority: ${memo.approval_authority}`,
        sections: [
          { heading: '1. Decision Context & Problem Statement', body: `${memo.decision_context}\n\nProblem: ${memo.problem_statement}` },
          { heading: '2. Strategic Objective & Supporting Evidence', body: `${memo.strategic_objective}\n\nEvidence: ${memo.supporting_evidence_json}` },
          { heading: '3. Evaluated Alternatives', body: memo.alternatives_json },
          { heading: '4. Financial, Economic & Risk Implications', body: `Financial: ${memo.financial_implications}\nEconomic: ${memo.economic_implications}\nRisk: ${memo.risk_assessment}\nScenarios: ${memo.scenario_comparison}` },
          { heading: '5. Recommended Alternative & Implementation Plan', body: `Recommendation: ${memo.recommended_alternative}\nRequired Resources: Rp ${Number(memo.required_resources_idr).toLocaleString('id-ID')}\nPlan: ${memo.implementation_plan}\nReview Schedule: ${memo.review_schedule}` },
        ],
      }));
    }

    // Default: Decision Register / Dataset XLSX or CSV
    const memos = db.prepare(`SELECT memo_code, entity_id, decision_category, title, decision_owner, required_resources_idr, approval_authority, approval_status, approved_by_role, created_at FROM decision_memos`).all() as any[];
    const headers = ['Memo Code', 'Entity', 'Category', 'Title', 'Owner', 'Required Capital (IDR)', 'Authority', 'Status', 'Approver', 'Created At'];
    const rows = memos.map((m) => [m.memo_code, m.entity_id, m.decision_category, m.title, m.decision_owner, m.required_resources_idr, m.approval_authority, m.approval_status, m.approved_by_role || '-', m.created_at]);
    if (format === 'CSV') return res.json(exportCsvPayload('EIOS_Decision_Register', headers, rows));
    return res.json(await exportWorkbookXlsx({ filenameBase: 'EIOS_Decision_Register', sheets: [{ name: 'Decision_Register', headers, rows }] }));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal mengekspor dokumen.' });
  }
});

// ---------------------------------------------------------------------------
// 12. RECOMMENDATION TRACKER & OUTCOME MONITORING
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/recommendations', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const title = String(body.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Judul rekomendasi wajib diisi.' });
    const id = `REC-${Date.now()}`;
    const recCode = `REC-2026-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO recommendation_trackers
      (id, rec_code, memo_id, linked_decision_id, linked_action_id, entity_id, title, action_owner, implementation_plan, milestones_json, deadline, progress_pct, status, escalation_note, evidence_of_completion, updated_at)
      VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, 0, 'OPEN', NULL, NULL, ?)
    `).run(
      id, recCode, body.memoId || null,
      body.entityId && body.entityId !== 'ALL' ? String(body.entityId) : 'ENT-HOLD',
      title, String(body.actionOwner || actorRole),
      String(body.implementationPlan || 'Rencana eksekusi rekomendasi strategis.'),
      JSON.stringify(Array.isArray(body.milestones) ? body.milestones : [{ milestone: 'Inisiasi eksekusi', done: false }]),
      String(body.deadline || '2027-03-31'),
      now
    );

    writeAuditLog({
      actorRole,
      action: 'CREATE_RECOMMENDATION',
      objectType: 'RecommendationTracker',
      objectId: id,
      newValue: { recCode, title },
      reason: `Registrasi tindak lanjut rekomendasi ${recCode}`,
    });

    res.status(201).json({ id, recCode, title });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menambahkan rekomendasi.' });
  }
});

investmentDecisionRouter.patch('/recommendations/:id', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const { id } = req.params;
    const existing = db.prepare(`SELECT * FROM recommendation_trackers WHERE id = ?`).get(id) as any;
    if (!existing) return res.status(404).json({ error: 'Rekomendasi tidak ditemukan.' });

    const progressPct = Math.min(100, Math.max(0, Math.round(Number(req.body?.progressPct ?? existing.progress_pct))));
    const allowedStatus = ['OPEN', 'IN_PROGRESS', 'ESCALATED', 'COMPLETED'];
    const reqStatus = String(req.body?.status || (progressPct >= 100 ? 'COMPLETED' : progressPct > 0 ? 'IN_PROGRESS' : existing.status)).toUpperCase();
    const status = allowedStatus.includes(reqStatus) ? reqStatus : existing.status;
    const evidence = req.body?.evidenceOfCompletion !== undefined ? String(req.body.evidenceOfCompletion) : existing.evidence_of_completion;
    const escalationNote = req.body?.escalationNote !== undefined ? String(req.body.escalationNote) : existing.escalation_note;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE recommendation_trackers
      SET progress_pct = ?, status = ?, evidence_of_completion = ?, escalation_note = ?, updated_at = ?
      WHERE id = ?
    `).run(progressPct, status, evidence, escalationNote, now, id);

    writeAuditLog({
      actorRole,
      action: 'UPDATE_RECOMMENDATION_PROGRESS',
      objectType: 'RecommendationTracker',
      objectId: id,
      previousValue: { progressPct: existing.progress_pct, status: existing.status },
      newValue: { progressPct, status, evidence },
      reason: evidence || escalationNote || `Pembaruan progres rekomendasi ${existing.rec_code}`,
    });

    res.json({ ok: true, id, progressPct, status, evidenceOfCompletion: evidence });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal memperbarui progres rekomendasi.' });
  }
});

investmentDecisionRouter.post('/outcomes', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const title = String(body.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Judul tinjauan outcome wajib diisi.' });

    const expFin = Number(body.expectedFinancialImpactIdr || 0);
    const actFin = Number(body.actualFinancialImpactIdr || 0);
    const variancePct = expFin !== 0 ? roundFinancial(((actFin - expFin) / Math.abs(expFin)) * 100, 2) : 0;
    const id = `OUT-${Date.now()}`;
    const outcomeCode = `OUT-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;

    db.prepare(`
      INSERT INTO outcome_monitoring
      (id, outcome_code, memo_id, project_id, entity_id, title, expected_outcome, actual_outcome, expected_financial_impact_idr, actual_financial_impact_idr, expected_timeline_days, actual_timeline_days, budget_idr, actual_spend_idr, forecast_variance_pct, risk_realization, strategic_target_pct, lessons_learned, assumption_review, review_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, outcomeCode, body.memoId || null, body.projectId || null,
      body.entityId && body.entityId !== 'ALL' ? String(body.entityId) : 'ENT-HOLD',
      title,
      String(body.expectedOutcome || 'Target dampak finansial sesuai memo keputusan.'),
      String(body.actualOutcome || 'Realisasi aktual pasca-eksekusi.'),
      roundIdr(expFin), roundIdr(actFin),
      Math.max(1, Math.round(Number(body.expectedTimelineDays ?? 90))),
      Math.max(1, Math.round(Number(body.actualTimelineDays ?? 90))),
      roundIdr(Number(body.budgetIdr ?? 0)),
      roundIdr(Number(body.actualSpendIdr ?? 0)),
      variancePct,
      String(body.riskRealization || 'Tidak ada deviasi risiko material.'),
      Math.min(100, Math.max(0, Number(body.strategicTargetPct ?? 85))),
      String(body.lessonsLearned || 'Evaluasi berkala asumsi CAPEX & jadwal izin teknis.'),
      String(body.assumptionReview || 'Asumsi WACC dan efisiensi biaya ditinjau ulang untuk periode berikutnya.'),
      String(body.reviewDate || new Date().toISOString().slice(0, 10))
    );

    writeAuditLog({
      actorRole,
      action: 'LOG_OUTCOME_MONITORING',
      objectType: 'OutcomeMonitoring',
      objectId: id,
      newValue: { outcomeCode, forecastVariancePct: variancePct, actFin },
      reason: `Evaluasi hasil aktual vs ekspektasi (${outcomeCode})`,
    });

    res.status(201).json({ id, outcomeCode, forecastVariancePct: variancePct });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mencatat outcome monitoring.' });
  }
});

// ---------------------------------------------------------------------------
// 13. LIVE EIOS MACRO -> VERSIONED WACC ASSUMPTION SYNC (NEVER OVERWRITES APPROVED)
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/sync-macro-assumptions', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const entityId = req.body?.entityId && req.body.entityId !== 'ALL' ? String(req.body.entityId) : 'ENT-HOLD';
    const sbn10y = (db.prepare(`SELECT value FROM market_outlook_observations WHERE instrument_code = 'ID_SBN_10Y' ORDER BY period_code DESC LIMIT 1`).get() as any)?.value ?? 6.85;
    const cpi = (db.prepare(`SELECT value FROM economic_observations WHERE country_iso3 = 'IDN' AND indicator_code = 'CPI_INFLATION_YOY' ORDER BY period_date DESC LIMIT 1`).get() as any)?.value ?? 2.82;
    const fx = (db.prepare(`SELECT value FROM economic_observations WHERE country_iso3 = 'IDN' AND indicator_code = 'FX_USD_IDR' ORDER BY period_date DESC LIMIT 1`).get() as any)?.value ?? 15920;

    const latestWacc = db.prepare(`SELECT * FROM wacc_models WHERE entity_id = ? ORDER BY created_at DESC LIMIT 1`).get(entityId) as any;
    const calc = calcWaccAndCostOfCapital({
      equityMethod: (latestWacc?.equity_method || 'CAPM') as EquityMethod,
      cashflowBasis: 'NOMINAL',
      riskFreeRatePct: sbn10y,
      equityRiskPremiumPct: latestWacc?.equity_risk_premium_pct ?? 5.5,
      beta: latestWacc?.beta ?? 1.1,
      countryRiskPremiumPct: latestWacc?.country_risk_premium_pct ?? 1.5,
      pretaxCostOfDebtPct: latestWacc?.pretax_cost_of_debt_pct ?? 9.0,
      taxRatePct: latestWacc?.tax_rate_pct ?? 22,
      debtWeightPct: latestWacc?.debt_weight_pct ?? 40,
      inflationRatePct: cpi,
    });

    const waccId = `WACC-SYNC-${Date.now()}`;
    const prevCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM wacc_models WHERE entity_id = ?`).get(entityId) as any).cnt;
    const versionTag = `v1.${prevCnt}`;
    const modelCode = `WACC-${entityId.replace('ENT-', '')}-SYNC-${prevCnt}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO wacc_models
      (id, model_code, entity_id, project_id, version_tag, equity_method, cashflow_basis, currency, risk_free_rate_pct, equity_risk_premium_pct, beta, country_risk_premium_pct, alt_equity_premium_pct, dividend_yield_pct, dividend_growth_pct, cost_of_equity_pct, pretax_cost_of_debt_pct, tax_rate_pct, aftertax_cost_of_debt_pct, debt_weight_pct, equity_weight_pct, wacc_pct, sensitivity_matrix_json, source_note, is_approved, created_by_role, created_at)
      VALUES (?, ?, ?, NULL, ?, ?, 'NOMINAL', 'IDR', ?, ?, ?, ?, 0, 0, 0, ?, ?, 22, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      waccId, modelCode, entityId, versionTag, latestWacc?.equity_method || 'CAPM',
      sbn10y, latestWacc?.equity_risk_premium_pct ?? 5.5, latestWacc?.beta ?? 1.1, latestWacc?.country_risk_premium_pct ?? 1.5,
      calc.costOfEquityPct, latestWacc?.pretax_cost_of_debt_pct ?? 9.0, calc.afterTaxCostOfDebtPct,
      calc.debtWeightPct, calc.equityWeightPct, calc.waccPct, JSON.stringify(calc.sensitivityMatrix),
      `Macro Sync EIOS: SBN 10Y ${sbn10y}%, CPI ${cpi}%, FX USD/IDR ${fx} (Draft berversi, tidak mengubah model disetujui)`,
      actorRole, now
    );

    writeAuditLog({
      actorRole,
      action: 'SYNC_MACRO_TO_WACC_DRAFT',
      objectType: 'WaccModel',
      objectId: waccId,
      newValue: { modelCode, versionTag, sbn10y, cpi, fx, waccPct: calc.waccPct },
      reason: 'Sinkronisasi data makro EIOS ke versi draft WACC baru tanpa mengubah model approved',
    });

    res.status(201).json({ id: waccId, modelCode, versionTag, sbn10y, cpi, fx, waccPct: calc.waccPct });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menyinkronkan asumsi makro.' });
  }
});

// ---------------------------------------------------------------------------
// 14. 13-AGENT AI INVESTMENT & EXECUTIVE DECISION COPILOT
// ---------------------------------------------------------------------------
investmentDecisionRouter.post('/copilot/ask', requireRoleWrite, copilotLimiter, async (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const out = await askInvestmentCopilot({
      question: String(req.body?.question || ''),
      entityId: getEntityFilter(req),
      requestedAgent: req.body?.agent ? String(req.body.agent) : undefined,
      actorRole,
    });
    res.json(out);
  } catch (err: any) {
    const msg = err?.message || 'Gagal menjalankan AI Investment Copilot.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : msg.includes('kosong') ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});
