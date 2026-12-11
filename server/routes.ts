import { Router, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from './db.ts';
import { clearOperationalData, seedSampleTemplateData } from './seed.ts';
import {
  calculateAssetDepreciationSchedule,
  calculateBudgetMetrics,
  calculateFinancialRatios,
  calculateFiscalTax,
  calculateLeaseSchedule,
  calculateProductCostMetrics,
  roundFinancial,
  roundIdr,
  runFormulaVerificationSuite,
  writeAuditLog,
} from './engines.ts';
import {
  cancelSyntheticJob,
  deleteSyntheticDataset,
  getJobLiveStatus,
  pauseSyntheticJob,
  querySyntheticAnalytics,
  resetAllSyntheticSimulation,
  resumeSyntheticJob,
  runAutomatedAcceptanceSuite,
  runScenarioSimulation,
  SCENARIO_PRESETS,
  startSyntheticGenerationJob,
  SyntheticDomain,
  SyntheticIndustry,
  SyntheticScenario,
  TimeGranularity,
} from './syntheticEngine.ts';
import { countSyntheticRecords, validateSyntheticDataset } from './syntheticValidation.ts';
import { economicRouter } from './routes/economicRoutes.ts';
import { transmissionRouter } from './routes/transmissionRoutes.ts';
import { scenarioLabRouter } from './routes/scenarioLabRoutes.ts';
import { sensitivityRouter } from './routes/sensitivityRoutes.ts';
import { ontologyRouter } from './routes/ontologyRoutes.ts';
import { researchCopilotRouter } from './routes/researchCopilotRoutes.ts';
import { knowledgeCenterRouter } from './routes/knowledgeCenterRoutes.ts';
import { demographicRegionalRouter } from './routes/demographicRegionalRoutes.ts';
import { investmentDecisionRouter } from './routes/investmentDecisionRoutes.ts';
import {
  createRateLimiter,
  requireAdminRole,
  requireRoleWrite,
  resolveValidatedRole,
  sanitizePromptInput,
} from './middleware/security.ts';

export const apiRouter = Router();
const aiAskLimiter = createRateLimiter('ai-executive-ask', 15, 60_000);

apiRouter.use('/economic', economicRouter);
apiRouter.use('/transmission', transmissionRouter);
apiRouter.use('/scenarios', scenarioLabRouter);
apiRouter.use('/sensitivity', sensitivityRouter);
apiRouter.use('/ontology', ontologyRouter);
apiRouter.use('/research', researchCopilotRouter);
apiRouter.use('/knowledge', knowledgeCenterRouter);
apiRouter.use('/demographic-regional', demographicRegionalRouter);
apiRouter.use('/investment-decision', investmentDecisionRouter);

function getEntityFilter(req: Request): string {
  const e = String(req.query.entityId || 'ALL').trim();
  return e || 'ALL';
}

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

// Helper: compute GL Account Balances & Financial Statements
function computeFinancialState(entityId: string, periodCode?: string) {
  const entityWhere = entityId !== 'ALL' ? `AND je.entity_id = ?` : ``;
  const periodWhere = periodCode && periodCode !== 'ALL' ? `AND je.period_code = ?` : ``;
  const params: string[] = [];
  if (entityId !== 'ALL') params.push(entityId);
  if (periodCode && periodCode !== 'ALL') params.push(periodCode);

  const accountBalances = db.prepare(`
    SELECT
      c.id,
      c.account_code,
      c.account_name,
      c.account_type,
      c.normal_balance,
      c.is_current,
      COALESCE(SUM(jl.debit), 0) AS total_debit,
      COALESCE(SUM(jl.credit), 0) AS total_credit
    FROM coa_accounts c
    LEFT JOIN journal_lines jl ON jl.account_id = c.id
    LEFT JOIN journal_entries je ON je.id = jl.journal_id AND je.status = 'POSTED' ${entityWhere} ${periodWhere}
    GROUP BY c.id
    ORDER BY c.account_code
  `).all(...params) as any[];

  const enriched = accountBalances.map((a) => {
    const netBalance = a.normal_balance === 'DEBIT'
      ? roundIdr(a.total_debit - a.total_credit)
      : roundIdr(a.total_credit - a.total_debit);
    return { ...a, net_balance: netBalance };
  });

  const sumByType = (type: string, onlyCurrent?: boolean) =>
    enriched
      .filter((a) => a.account_type === type && (onlyCurrent === undefined || Boolean(a.is_current) === onlyCurrent))
      .reduce((acc, a) => acc + a.net_balance, 0);

  const revenue = sumByType('REVENUE');
  const cogs = sumByType('COGS');
  const operatingExpenses = enriched
    .filter((a) => a.account_type === 'EXPENSE' && a.account_code !== '7100')
    .reduce((acc, a) => acc + a.net_balance, 0);
  const taxExpense = enriched
    .filter((a) => a.account_code === '7100')
    .reduce((acc, a) => acc + a.net_balance, 0);

  const currentAssets = sumByType('ASSET', true);
  const nonCurrentAssets = sumByType('ASSET', false);
  const totalAssets = roundIdr(currentAssets + nonCurrentAssets);
  const currentLiabilities = sumByType('LIABILITY', true);
  const nonCurrentLiabilities = sumByType('LIABILITY', false);
  const totalLiabilities = roundIdr(currentLiabilities + nonCurrentLiabilities);
  const equity = sumByType('EQUITY');

  const arBalance = enriched.find((a) => a.account_code === '1120')?.net_balance ?? 0;
  const apBalance = enriched.find((a) => a.account_code === '2110')?.net_balance ?? 0;

  const ratios = calculateFinancialRatios({
    currentAssets,
    currentLiabilities,
    revenue,
    cogs,
    operatingExpenses,
    otherExpense: taxExpense,
    avgAR: arBalance,
    avgAP: apBalance,
    days: 365,
  });

  return {
    trialBalance: enriched,
    summary: {
      revenue,
      cogs,
      operatingExpenses,
      taxExpense,
      currentAssets,
      nonCurrentAssets,
      totalAssets,
      currentLiabilities,
      nonCurrentLiabilities,
      totalLiabilities,
      equity,
      ...ratios,
    },
  };
}

// ---------------------------------------------------------------------------
// 0. CONTEXT & GLOBAL SEARCH
// ---------------------------------------------------------------------------
apiRouter.get('/context', (req: Request, res: Response) => {
  const entities = db.prepare(`SELECT * FROM legal_entities ORDER BY entity_type, code`).all();
  const departments = db.prepare(`SELECT * FROM departments ORDER BY code`).all();
  const costCenters = db.prepare(`SELECT * FROM cost_centers ORDER BY code`).all();
  const periods = db.prepare(`SELECT * FROM accounting_periods ORDER BY period_code DESC`).all();
  const exchangeRates = db.prepare(`SELECT * FROM exchange_rates`).all();
  const coaAccounts = db.prepare(`SELECT * FROM coa_accounts ORDER BY account_code`).all();
  const modeRow = db.prepare(`SELECT value FROM workspace_meta WHERE key = 'workspace_mode'`).get() as { value: string } | undefined;
  const workspaceMode = modeRow?.value || 'clean';

  const q = String(req.query.q || '').trim().toLowerCase();
  let searchResults: Array<{ type: string; id: string; code: string; label: string; domain: string }> = [];
  if (q.length >= 2) {
    const like = `%${q}%`;
    const assets = db.prepare(`SELECT id, asset_tag as code, name as label FROM fixed_assets WHERE LOWER(name) LIKE ? OR LOWER(asset_tag) LIKE ? LIMIT 5`).all(like, like) as any[];
    const sups = db.prepare(`SELECT id, supplier_code as code, name as label FROM suppliers WHERE LOWER(name) LIKE ? OR LOWER(supplier_code) LIKE ? LIMIT 5`).all(like, like) as any[];
    const budgets = db.prepare(`SELECT id, budget_code as code, name as label FROM budgets WHERE LOWER(name) LIKE ? OR LOWER(budget_code) LIKE ? LIMIT 5`).all(like, like) as any[];
    const risks = db.prepare(`SELECT id, risk_code as code, title as label FROM enterprise_risks WHERE LOWER(title) LIKE ? OR LOWER(risk_code) LIKE ? LIMIT 5`).all(like, like) as any[];
    const leases = db.prepare(`SELECT id, contract_code as code, asset_description as label FROM lease_contracts WHERE LOWER(asset_description) LIKE ? OR LOWER(contract_code) LIKE ? LIMIT 5`).all(like, like) as any[];
    const insights = db.prepare(`SELECT id, insight_code as code, title as label FROM executive_insights WHERE LOWER(title) LIKE ? OR LOWER(insight_code) LIKE ? LIMIT 5`).all(like, like) as any[];

    searchResults = [
      ...assets.map((r) => ({ ...r, type: 'FixedAsset', domain: 'fixed-assets' })),
      ...sups.map((r) => ({ ...r, type: 'Supplier', domain: 'procurement' })),
      ...budgets.map((r) => ({ ...r, type: 'Budget', domain: 'budget' })),
      ...risks.map((r) => ({ ...r, type: 'EnterpriseRisk', domain: 'risk' })),
      ...leases.map((r) => ({ ...r, type: 'LeaseContract', domain: 'leases' })),
      ...insights.map((r) => ({ ...r, type: 'ExecutiveInsight', domain: 'executive' })),
    ];
  }

  const synStats = db.prepare(`SELECT COALESCE(SUM(actual_records), 0) as total, COUNT(*) as cnt FROM synthetic_datasets WHERE status = 'COMPLETED'`).get() as { total: number; cnt: number };
  const latestScenario = db.prepare(`SELECT scenario_name FROM synthetic_scenario_runs ORDER BY created_at DESC LIMIT 1`).get() as { scenario_name: string } | undefined;
  const latestDsScenario = db.prepare(`SELECT scenario FROM synthetic_datasets WHERE status = 'COMPLETED' ORDER BY created_at DESC LIMIT 1`).get() as { scenario: string } | undefined;

  res.json({
    entities,
    departments,
    costCenters,
    periods,
    exchangeRates,
    coaAccounts,
    workspaceMode,
    syntheticRecordCount: synStats?.total || 0,
    syntheticDatasetCount: synStats?.cnt || 0,
    activeSyntheticScenario: latestScenario?.scenario_name || latestDsScenario?.scenario || 'BASE_CASE',
    searchResults,
  });
});

// ---------------------------------------------------------------------------
// 1. EXECUTIVE INTELLIGENCE CENTER
// ---------------------------------------------------------------------------
apiRouter.get('/executive/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const fin = computeFinancialState(entityId);

  const entitySql = entityId !== 'ALL' ? `WHERE entity_id = ?` : ``;
  const eParams = entityId !== 'ALL' ? [entityId] : [];

  const insights = db.prepare(`SELECT * FROM executive_insights ${entitySql} ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END`).all(...eParams) as any[];
  const decisions = db.prepare(`SELECT * FROM decisions ${entitySql} ORDER BY created_at DESC`).all(...eParams) as any[];
  const actionPlans = db.prepare(`SELECT * FROM action_plans ORDER BY due_date ASC`).all() as any[];

  const budgets = db.prepare(`SELECT * FROM budgets ${entitySql}`).all(...eParams) as any[];
  const budgetTotals = budgets.reduce(
    (acc, b) => {
      const m = calculateBudgetMetrics(b);
      acc.approved += b.approved_amount;
      acc.consumed += m.consumed;
      acc.available += m.availableBudget;
      return acc;
    },
    { approved: 0, consumed: 0, available: 0 }
  );

  const banks = db.prepare(`SELECT * FROM bank_accounts ${entitySql}`).all(...eParams) as any[];
  const fxUsd = (db.prepare(`SELECT rate FROM exchange_rates WHERE from_currency = 'USD'`).get() as any)?.rate ?? 15850;
  const totalCashIdr = banks.reduce((acc, b) => {
    const mult = b.currency === 'USD' ? fxUsd : 1;
    return acc + (b.balance - b.restricted_balance) * mult;
  }, 0);

  const risks = db.prepare(`SELECT * FROM enterprise_risks ${entitySql}`).all(...eParams) as any[];
  const highRisks = risks.filter((r) => r.likelihood * r.impact >= 12).length;
  const pendingApprovals = (db.prepare(`SELECT COUNT(*) as cnt FROM workflow_approvals WHERE status = 'PENDING' ${entityId !== 'ALL' ? 'AND entity_id = ?' : ''}`).get(...eParams) as any).cnt;

  // Entity breakdown for consolidated group view (single-pass SQL aggregation for 1M+ scalability)
  const entities = db.prepare(`SELECT id, code, name, entity_type FROM legal_entities`).all() as any[];
  const entBalRows = db.prepare(`
    SELECT
      je.entity_id,
      CASE WHEN c.account_code = '7100' THEN 'TAX_EXPENSE' ELSE c.account_type END AS account_type,
      c.is_current,
      COALESCE(SUM(jl.debit), 0) as d,
      COALESCE(SUM(jl.credit), 0) as cr
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_id = je.id
    JOIN coa_accounts c ON c.id = jl.account_id
    WHERE je.status = 'POSTED'
    GROUP BY je.entity_id, CASE WHEN c.account_code = '7100' THEN 'TAX_EXPENSE' ELSE c.account_type END, c.is_current
  `).all() as Array<{ entity_id: string; account_type: string; is_current: number; d: number; cr: number }>;

  const entRiskRows = db.prepare(`
    SELECT entity_id, MAX(likelihood * impact) as max_risk
    FROM enterprise_risks
    GROUP BY entity_id
  `).all() as Array<{ entity_id: string; max_risk: number }>;
  const riskMap = new Map(entRiskRows.map((r) => [r.entity_id, r.max_risk || 0]));

  const entStats = new Map<string, { rev: number; cogs: number; opex: number; tax: number; ca: number; cl: number }>();
  for (const r of entBalRows) {
    const s = entStats.get(r.entity_id) || { rev: 0, cogs: 0, opex: 0, tax: 0, ca: 0, cl: 0 };
    if (r.account_type === 'REVENUE') s.rev += r.cr - r.d;
    else if (r.account_type === 'COGS') s.cogs += r.d - r.cr;
    else if (r.account_type === 'EXPENSE') s.opex += r.d - r.cr;
    else if (r.account_type === 'TAX_EXPENSE') s.tax += r.d - r.cr;
    else if (r.account_type === 'ASSET' && r.is_current === 1) s.ca += r.d - r.cr;
    else if (r.account_type === 'LIABILITY' && r.is_current === 1) s.cl += r.cr - r.d;
    entStats.set(r.entity_id, s);
  }

  const entityScorecard = entities.map((ent) => {
    const s = entStats.get(ent.id) || { rev: 0, cogs: 0, opex: 0, tax: 0, ca: 0, cl: 0 };
    const netProfit = roundIdr(s.rev - s.cogs - s.opex - s.tax);
    const revenue = roundIdr(s.rev);
    return {
      ...ent,
      revenue,
      netProfit,
      netMarginPct: revenue > 0 ? roundFinancial((netProfit / revenue) * 100, 2) : 0,
      currentRatio: s.cl > 0 ? roundFinancial(s.ca / s.cl, 2) : 0,
      maxRiskScore: riskMap.get(ent.id) || 0,
    };
  });

  res.json({
    kpis: {
      revenue: fin.summary.revenue,
      grossProfit: fin.summary.grossProfit,
      netProfit: fin.summary.netProfit,
      netMarginPct: fin.summary.netMarginPct,
      workingCapital: fin.summary.workingCapital,
      currentRatio: fin.summary.currentRatio,
      availableCashIdr: roundIdr(totalCashIdr),
      budgetUtilizationPct: budgetTotals.approved > 0 ? roundFinancial((budgetTotals.consumed / budgetTotals.approved) * 100, 1) : 0,
      availableBudgetIdr: roundIdr(budgetTotals.available),
      highRiskCount: highRisks,
      pendingApprovals,
    },
    entityScorecard,
    insights: insights.map((i) => ({
      ...i,
      supporting_evidence: JSON.parse(i.supporting_evidence_json),
    })),
    decisions,
    actionPlans,
  });
});

apiRouter.post('/executive/simulate', (req: Request, res: Response) => {
  const entityId = String(req.body?.entityId || 'ALL');
  const revenueDeltaPct = Number(req.body?.revenueDeltaPct ?? 0);
  const materialCostDeltaPct = Number(req.body?.materialCostDeltaPct ?? 0);
  const ibrDeltaBps = Number(req.body?.ibrDeltaBps ?? 0);
  const fxDeltaPct = Number(req.body?.fxDeltaPct ?? 0);
  const replaceCncMachine = Boolean(req.body?.replaceCncMachine ?? false);

  const base = computeFinancialState(entityId).summary;
  const baseRevenue = base.revenue;
  const baseCogs = base.cogs;
  const baseOpex = base.operatingExpenses;

  const simRevenue = roundIdr(baseRevenue * (1 + revenueDeltaPct / 100));
  const simCogs = roundIdr(baseCogs * (1 + materialCostDeltaPct / 100));

  const entitySql = entityId !== 'ALL' ? `WHERE entity_id = ?` : ``;
  const eParams = entityId !== 'ALL' ? [entityId] : [];
  const hasCncAsset = Boolean(db.prepare(`SELECT id FROM fixed_assets WHERE id = 'AST-CNC-04'`).get());

  // Apply CNC machine CAPEX simulation only when opted-in and asset data exists (or scaled if user toggled)
  const applyCnc = replaceCncMachine && (hasCncAsset || baseRevenue > 0);
  const cncMaintSavings = applyCnc ? 680000000 : 0;
  const cncCapexOutflow = applyCnc ? 4800000000 : 0;
  const cncNewDep = applyCnc ? 480000000 : 0;
  const cncOutputGain = applyCnc ? 740000000 : 0;

  // Dynamic Debt & Lease Exposure from actual DB records
  const totalDebtPrincipal = (db.prepare(`SELECT COALESCE(SUM(principal_idr), 0) as total FROM debt_facilities ${entitySql}`).get(...eParams) as any).total;
  const totalLeaseLiab = (db.prepare(`SELECT COALESCE(SUM(initial_lease_liability), 0) as total FROM lease_contracts ${entitySql}`).get(...eParams) as any).total;
  const debtAndLeaseExposure = totalDebtPrincipal + totalLeaseLiab;
  const interestImpact = roundIdr(debtAndLeaseExposure * (ibrDeltaBps / 10000));

  const banks = db.prepare(`SELECT * FROM bank_accounts ${entitySql}`).all(...eParams) as any[];
  const baseUsdRate = (db.prepare(`SELECT rate FROM exchange_rates WHERE from_currency = 'USD'`).get() as any)?.rate ?? 15850;
  const simUsdRate = baseUsdRate * (1 + fxDeltaPct / 100);
  const usdCashIdr = banks.filter((b) => b.currency === 'USD').reduce((s, b) => s + (b.balance - b.restricted_balance) * baseUsdRate, 0);
  const fxNetExposureIdr = roundIdr(usdCashIdr - baseCogs * 0.08);
  const fxImpact = roundIdr(fxNetExposureIdr * (fxDeltaPct / 100));

  const adjustedRevenue = roundIdr(simRevenue + cncOutputGain);
  const adjustedOpex = roundIdr(baseOpex - cncMaintSavings + cncNewDep + interestImpact - fxImpact);
  const simGrossProfit = roundIdr(adjustedRevenue - simCogs);
  const simEbit = roundIdr(simGrossProfit - adjustedOpex);
  const simTax = Math.max(0, roundIdr(simEbit * 0.22));
  const simNetProfit = roundIdr(simEbit - simTax);

  const baseEbit = roundIdr(baseRevenue - baseCogs - baseOpex);
  const baseNetAfterStdTax = roundIdr(baseEbit - Math.max(0, baseEbit * 0.22));

  const baseCash = banks.reduce((s, b) => s + (b.balance - b.restricted_balance) * (b.currency === 'USD' ? baseUsdRate : 1), 0);
  const simCash = roundIdr(
    banks.reduce((s, b) => s + (b.balance - b.restricted_balance) * (b.currency === 'USD' ? simUsdRate : 1), 0) -
    cncCapexOutflow +
    (simNetProfit - baseNetAfterStdTax)
  );
  const monthlyOutflowRef = Math.max(1, (baseCogs + baseOpex) / 12);

  res.json({
    baseline: {
      revenue: baseRevenue,
      cogs: baseCogs,
      operatingExpenses: baseOpex,
      netProfit: baseNetAfterStdTax,
      availableCash: roundIdr(baseCash),
    },
    simulated: {
      revenue: adjustedRevenue,
      cogs: simCogs,
      operatingExpenses: adjustedOpex,
      taxProvision: simTax,
      netProfit: simNetProfit,
      availableCash: simCash,
      netProfitDelta: roundIdr(simNetProfit - baseNetAfterStdTax),
      cashDelta: roundIdr(simCash - baseCash),
      marginPct: adjustedRevenue > 0 ? roundFinancial((simNetProfit / adjustedRevenue) * 100, 2) : 0,
    },
    domainImpacts: [
      { domain: 'Financial Control', impact: `Laba Bersih berubah ${simNetProfit - baseNetAfterStdTax >= 0 ? '+' : ''}Rp ${((simNetProfit - baseNetAfterStdTax) / 1e6).toFixed(1)} Jt` },
      { domain: 'Procurement & Cost', impact: `COGS material bergeser ${materialCostDeltaPct >= 0 ? '+' : ''}${materialCostDeltaPct}% (${fxDeltaPct !== 0 ? `kurs USD ${fxDeltaPct}%` : 'kurs stabil'})` },
      { domain: 'Fixed Asset & CAPEX', impact: applyCnc ? 'Skenario CAPEX Rp 4,8 M aktif; estimasi efisiensi pemeliharaan Rp 680 Jt/thn' : 'Tidak ada tambahan CAPEX mesin pada skenario ini' },
      { domain: 'Treasury & Liquidity', impact: `Kas bebas proyeksi: Rp ${(simCash / 1e9).toFixed(2)} M (${baseCogs + baseOpex > 0 ? `Coverage ${(simCash / monthlyOutflowRef).toFixed(1)} bln` : 'menunggu data arus kas'})` },
      { domain: 'Tax Compliance', impact: `Provisi PPh Badan (22%): Rp ${(simTax / 1e6).toFixed(1)} Jt` },
    ],
  });
});

apiRouter.post('/executive/decisions', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { insightId, title, problemStatement, affectedDomains, entityId, chosenOption, financialImpactIdr, expectedOutcome, actionTitle, actionOwnerRole, actionDueDate } = req.body || {};

  if (!title || !chosenOption) {
    return res.status(400).json({ error: 'Judul keputusan dan opsi terpilih wajib diisi.' });
  }

  const decId = `DEC-${Date.now()}`;
  const decCode = `DEC-2026-${String(Math.floor(100 + Math.random() * 899))}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO decisions (id, decision_code, insight_id, title, problem_statement, affected_domains, entity_id, owner_role, chosen_option, financial_impact_idr, expected_outcome, actual_outcome, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    decId,
    decCode,
    insightId || null,
    title,
    problemStatement || 'Keputusan lintas domain dari Executive Intelligence Center',
    affectedDomains || 'Executive, Financial, Risk',
    entityId && entityId !== 'ALL' ? entityId : 'ENT-MFG',
    actorRole,
    chosenOption,
    Number(financialImpactIdr || 0),
    expectedOutcome || 'Terukur pada tinjauan kuartal berikutnya',
    null,
    'APPROVED',
    now
  );

  if (insightId) {
    db.prepare(`UPDATE executive_insights SET status = 'CONVERTED_TO_DECISION' WHERE id = ?`).run(insightId);
  }

  const actId = `ACT-${Date.now()}`;
  const actCode = `ACT-2026-${String(Math.floor(200 + Math.random() * 799))}`;
  db.prepare(`
    INSERT INTO action_plans (id, action_code, decision_id, title, domain, owner_role, priority, due_date, progress_pct, evidence_note, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    actId,
    actCode,
    decId,
    actionTitle || `Eksekusi: ${title}`,
    'Executive Action',
    actionOwnerRole || 'COO',
    'HIGH',
    actionDueDate || '2026-12-30',
    10,
    'Rencana aksi otomatis dibuat dari Decision Register.',
    'IN_PROGRESS'
  );

  writeAuditLog({
    actorRole,
    action: 'CREATE_EXECUTIVE_DECISION',
    objectType: 'ExecutiveDecision',
    objectId: decId,
    newValue: { decCode, title, chosenOption },
    reason: `Konversi insight/analisis menjadi keputusan resmi (${decCode})`,
  });

  res.status(201).json({ id: decId, decision_code: decCode, action_id: actId });
});

apiRouter.patch('/executive/actions/:id', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { id } = req.params;
  const progressPct = Math.min(100, Math.max(0, Number(req.body?.progressPct ?? 0)));
  const evidenceNote = String(req.body?.evidenceNote || '');
  const status = progressPct >= 100 ? 'COMPLETED' : progressPct > 0 ? 'IN_PROGRESS' : 'OPEN';

  const existing = db.prepare(`SELECT * FROM action_plans WHERE id = ?`).get(id);
  if (!existing) return res.status(404).json({ error: 'Action plan tidak ditemukan.' });

  db.prepare(`UPDATE action_plans SET progress_pct = ?, evidence_note = ?, status = ? WHERE id = ?`).run(
    progressPct,
    evidenceNote || (existing as any).evidence_note,
    status,
    id
  );

  writeAuditLog({
    actorRole,
    action: 'UPDATE_ACTION_PROGRESS',
    objectType: 'ActionPlan',
    objectId: id,
    previousValue: { progress_pct: (existing as any).progress_pct, status: (existing as any).status },
    newValue: { progress_pct: progressPct, status },
    reason: evidenceNote || 'Pembaruan progres eksekusi action plan',
  });

  res.json({ ok: true, id, progress_pct: progressPct, status });
});

// ---------------------------------------------------------------------------
// 2. FINANCIAL CONTROL CENTER
// ---------------------------------------------------------------------------
apiRouter.get('/financial/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const periodCode = String(req.query.periodCode || 'ALL');
  const fin = computeFinancialState(entityId, periodCode);

  const entityWhere = entityId !== 'ALL' ? `WHERE je.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const journals = db.prepare(`
    SELECT je.*, le.name as entity_name
    FROM journal_entries je
    JOIN legal_entities le ON le.id = je.entity_id
    ${entityWhere}
    ORDER BY je.entry_date DESC, je.journal_no DESC
    LIMIT 100
  `).all(...params) as any[];

  const totalJournalCount = (db.prepare(`SELECT COUNT(*) as cnt FROM journal_entries je ${entityWhere}`).get(...params) as any)?.cnt || 0;

  let journalsWithLines: any[] = [];
  if (journals.length > 0) {
    const ids = journals.map((j) => j.id);
    const placeholders = ids.map(() => '?').join(', ');
    const allLines = db.prepare(`
      SELECT jl.*, c.account_code, c.account_name
      FROM journal_lines jl
      JOIN coa_accounts c ON c.id = jl.account_id
      WHERE jl.journal_id IN (${placeholders})
    `).all(...ids) as any[];
    const lineMap = new Map<string, any[]>();
    for (const ln of allLines) {
      const arr = lineMap.get(ln.journal_id) || [];
      arr.push(ln);
      lineMap.set(ln.journal_id, arr);
    }
    journalsWithLines = journals.map((j) => ({
      ...j,
      lines: lineMap.get(j.id) || [],
    }));
  }

  const invWhere = entityId !== 'ALL' ? `WHERE inv.entity_id = ?` : ``;
  const invoices = db.prepare(`
    SELECT inv.*, le.name as entity_name
    FROM ap_ar_invoices inv
    JOIN legal_entities le ON le.id = inv.entity_id
    ${invWhere}
    ORDER BY inv.due_date ASC
    LIMIT 100
  `).all(...params);
  const totalInvoiceCount = (db.prepare(`SELECT COUNT(*) as cnt FROM ap_ar_invoices inv ${invWhere}`).get(...params) as any)?.cnt || 0;

  const clsWhere = entityId !== 'ALL' ? `WHERE c.entity_id = ?` : ``;
  const closingChecklist = db.prepare(`
    SELECT c.*, le.name as entity_name
    FROM closing_checklist c
    JOIN legal_entities le ON le.id = c.entity_id
    ${clsWhere}
    LIMIT 100
  `).all(...params);

  const periods = db.prepare(`SELECT * FROM accounting_periods ORDER BY period_code DESC`).all();

  res.json({
    ...fin,
    journals: journalsWithLines,
    totalJournalCount,
    invoices,
    totalInvoiceCount,
    closingChecklist,
    periods,
  });
});

apiRouter.post('/financial/journals', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { entityId, periodCode, entryDate, journalType, description, lines } = req.body || {};

  if (!entityId || entityId === 'ALL') {
    return res.status(400).json({ error: 'Pilih Legal Entity spesifik (bukan Consolidated ALL) untuk membuat jurnal.' });
  }
  if (!Array.isArray(lines) || lines.length < 2) {
    return res.status(400).json({ error: 'Jurnal double-entry minimal membutuhkan 2 baris akun.' });
  }

  const period = db.prepare(`SELECT * FROM accounting_periods WHERE period_code = ?`).get(periodCode || '2026-12') as any;
  if (!period) return res.status(400).json({ error: 'Periode akuntansi tidak ditemukan.' });
  if (period.is_locked === 1) {
    return res.status(403).json({ error: `RULE-FIN-002: Periode ${period.period_code} sudah dikunci (Period Lock). Posting ditolak.` });
  }

  let totalDebit = 0;
  let totalCredit = 0;
  for (const l of lines) {
    const d = Number(l.debit || 0);
    const c = Number(l.credit || 0);
    if (d < 0 || c < 0 || (d === 0 && c === 0)) {
      return res.status(400).json({ error: 'Setiap baris jurnal harus memiliki nilai Debit atau Kredit positif.' });
    }
    totalDebit += d;
    totalCredit += c;
  }

  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    return res.status(400).json({
      error: `RULE-FIN-001: Jurnal tidak seimbang. Total Debit (${totalDebit.toLocaleString('id-ID')}) != Total Kredit (${totalCredit.toLocaleString('id-ID')}).`,
    });
  }

  const jeId = `JE-${Date.now()}`;
  const journalNo = `JRN-2026-12-${String(Math.floor(100 + Math.random() * 899))}`;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO journal_entries (id, journal_no, entity_id, period_code, entry_date, journal_type, description, currency, total_debit, total_credit, status, source_module, source_object_id, created_by_role, approved_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'IDR', ?, ?, 'POSTED', 'FINANCIAL_CONTROL', ?, ?, ?, ?)
    `).run(jeId, journalNo, entityId, period.period_code, entryDate || '2026-12-06', journalType || 'MANUAL_ADJUSTMENT', description || 'Jurnal Penyesuaian Manual', roundIdr(totalDebit), roundIdr(totalCredit), jeId, actorRole, actorRole, now);

    const insLine = db.prepare(`INSERT INTO journal_lines (id, journal_id, account_id, cost_center_id, debit, credit, memo) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    lines.forEach((l: any, idx: number) => {
      insLine.run(`JL-${Date.now()}-${idx}`, jeId, l.accountId, l.costCenterId || null, roundIdr(Number(l.debit || 0)), roundIdr(Number(l.credit || 0)), l.memo || description || '');
    });

    writeAuditLog({
      actorRole,
      action: 'POST_JOURNAL_ENTRY',
      objectType: 'JournalEntry',
      objectId: jeId,
      newValue: { journalNo, totalDebit, totalCredit, period: period.period_code },
      reason: description || 'Posting jurnal double-entry tervalidasi',
    });
    db.exec('COMMIT');
    res.status(201).json({ id: jeId, journal_no: journalNo, total_debit: totalDebit, total_credit: totalCredit });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

apiRouter.patch('/financial/closing/:id', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { id } = req.params;
  const status = String(req.body?.status || 'COMPLETED');
  if (!['PENDING', 'IN_REVIEW', 'COMPLETED'].includes(status)) {
    return res.status(400).json({ error: 'Status closing tidak valid.' });
  }
  db.prepare(`UPDATE closing_checklist SET status = ? WHERE id = ?`).run(status, id);
  writeAuditLog({
    actorRole,
    action: 'UPDATE_CLOSING_TASK',
    objectType: 'ClosingChecklist',
    objectId: id,
    newValue: { status },
    reason: 'Pembaruan checklist penutupan buku periode 2026-12',
  });
  res.json({ ok: true, id, status });
});

apiRouter.patch('/financial/periods/:code/lock', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { code } = req.params;
  const isLocked = req.body?.isLocked ? 1 : 0;
  db.prepare(`UPDATE accounting_periods SET is_locked = ? WHERE period_code = ?`).run(isLocked, code);
  writeAuditLog({
    actorRole,
    action: isLocked ? 'LOCK_PERIOD' : 'UNLOCK_PERIOD',
    objectType: 'AccountingPeriod',
    objectId: code,
    newValue: { is_locked: isLocked },
    reason: `Kontrol periode akuntansi ${code} oleh ${actorRole}`,
  });
  res.json({ ok: true, period_code: code, is_locked: isLocked });
});

// ---------------------------------------------------------------------------
// 3. COST INTELLIGENCE CENTER
// ---------------------------------------------------------------------------
apiRouter.get('/cost/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const where = entityId !== 'ALL' ? `WHERE a.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const abcActivities = db.prepare(`
    SELECT a.*, cc.code as cost_center_code, cc.name as cost_center_name, le.name as entity_name
    FROM cost_drivers_abc a
    JOIN cost_centers cc ON cc.id = a.cost_center_id
    JOIN legal_entities le ON le.id = a.entity_id
    ${where}
  `).all(...params) as any[];

  const enrichedAbc = abcActivities.map((a) => ({
    ...a,
    activity_rate_idr: a.total_driver_volume > 0 ? roundIdr(a.total_pool_cost_idr / a.total_driver_volume) : 0,
  }));

  const prodWhere = entityId !== 'ALL' ? `WHERE p.entity_id = ?` : ``;
  const products = db.prepare(`
    SELECT p.*, le.name as entity_name
    FROM product_costing p
    JOIN legal_entities le ON le.id = p.entity_id
    ${prodWhere}
  `).all(...params) as any[];

  const enrichedProducts = products.map((p) => ({
    ...p,
    metrics: calculateProductCostMetrics(p),
  }));

  const costCenters = db.prepare(`
    SELECT cc.*, d.name as department_name, le.name as entity_name
    FROM cost_centers cc
    JOIN departments d ON d.id = cc.department_id
    JOIN legal_entities le ON le.id = cc.entity_id
    ${entityId !== 'ALL' ? 'WHERE cc.entity_id = ?' : ''}
  `).all(...params);

  res.json({
    abcActivities: enrichedAbc,
    products: enrichedProducts,
    costCenters,
  });
});

// ---------------------------------------------------------------------------
// 4. BUDGET MANAGEMENT CENTER
// ---------------------------------------------------------------------------
apiRouter.get('/budget/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const where = entityId !== 'ALL' ? `WHERE b.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const rows = db.prepare(`
    SELECT b.*, cc.code as cost_center_code, cc.name as cost_center_name, le.name as entity_name
    FROM budgets b
    JOIN cost_centers cc ON cc.id = b.cost_center_id
    JOIN legal_entities le ON le.id = b.entity_id
    ${where}
    ORDER BY b.budget_code
  `).all(...params) as any[];

  const budgets = rows.map((b) => ({
    ...b,
    metrics: calculateBudgetMetrics(b),
  }));

  res.json({ budgets });
});

apiRouter.post('/budget/transfer', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { fromBudgetId, toBudgetId, amount, reason } = req.body || {};
  const transferAmt = roundIdr(Number(amount || 0));

  if (!fromBudgetId || !toBudgetId || fromBudgetId === toBudgetId || transferAmt <= 0) {
    return res.status(400).json({ error: 'Pilih sumber dan tujuan anggaran yang berbeda dengan nominal positif.' });
  }

  const fromB = db.prepare(`SELECT * FROM budgets WHERE id = ?`).get(fromBudgetId) as any;
  const toB = db.prepare(`SELECT * FROM budgets WHERE id = ?`).get(toBudgetId) as any;
  if (!fromB || !toB) return res.status(404).json({ error: 'Anggaran tidak ditemukan.' });

  const fromMetrics = calculateBudgetMetrics(fromB);
  if (transferAmt > fromMetrics.availableBudget) {
    return res.status(400).json({ error: `Sisa anggaran tersedia pada ${fromB.budget_code} tidak mencukupi (tersedia Rp ${fromMetrics.availableBudget.toLocaleString('id-ID')}).` });
  }

  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE budgets SET approved_amount = approved_amount - ? WHERE id = ?`).run(transferAmt, fromBudgetId);
    db.prepare(`UPDATE budgets SET approved_amount = approved_amount + ? WHERE id = ?`).run(transferAmt, toBudgetId);
    writeAuditLog({
      actorRole,
      action: 'BUDGET_TRANSFER',
      objectType: 'Budget',
      objectId: `${fromBudgetId}->${toBudgetId}`,
      previousValue: { fromApproved: fromB.approved_amount, toApproved: toB.approved_amount },
      newValue: { transferAmt },
      reason: reason || 'Realokasi anggaran antar Cost Center',
    });
    db.exec('COMMIT');
    res.json({ ok: true, transferred: transferAmt });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 5. PROCUREMENT CONTROL CENTER
// ---------------------------------------------------------------------------
apiRouter.get('/procurement/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const where = entityId !== 'ALL' ? `WHERE pr.entity_id = ?` : ``;
  const poWhere = entityId !== 'ALL' ? `WHERE po.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const suppliers = db.prepare(`SELECT * FROM suppliers ORDER BY total_spend_ytd_idr DESC LIMIT 150`).all() as any[];
  const totalSupplierSpend = (db.prepare(`SELECT COALESCE(SUM(total_spend_ytd_idr), 0) as total FROM suppliers`).get() as any)?.total || 0;
  const enrichedSuppliers = suppliers.map((s) => ({
    ...s,
    spend_concentration_pct: totalSupplierSpend > 0 ? roundFinancial((s.total_spend_ytd_idr / totalSupplierSpend) * 100, 1) : 0,
  }));

  const requisitions = db.prepare(`
    SELECT pr.*, b.budget_code, b.name as budget_name, cc.code as cost_center_code, le.name as entity_name
    FROM purchase_requisitions pr
    JOIN budgets b ON b.id = pr.budget_id
    JOIN cost_centers cc ON cc.id = pr.cost_center_id
    JOIN legal_entities le ON le.id = pr.entity_id
    ${where}
    ORDER BY pr.created_at DESC
    LIMIT 150
  `).all(...params);

  const orders = db.prepare(`
    SELECT po.*, s.name as supplier_name, b.budget_code, le.name as entity_name
    FROM purchase_orders po
    JOIN suppliers s ON s.id = po.supplier_id
    JOIN budgets b ON b.id = po.budget_id
    JOIN legal_entities le ON le.id = po.entity_id
    ${poWhere}
    ORDER BY po.po_date DESC
    LIMIT 150
  `).all(...params) as any[];

  const enrichedOrders = orders.map((po) => ({
    ...po,
    ppv_idr: roundIdr((po.actual_unit_price - po.standard_unit_price) * po.quantity),
  }));

  res.json({
    suppliers: enrichedSuppliers,
    requisitions,
    orders: enrichedOrders,
  });
});

apiRouter.post('/procurement/requisitions', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { entityId, budgetId, description, estimatedAmount } = req.body || {};
  const est = roundIdr(Number(estimatedAmount || 0));

  if (!budgetId || !description || est <= 0) {
    return res.status(400).json({ error: 'Budget, deskripsi pengadaan, dan estimasi nilai wajib diisi.' });
  }

  const budget = db.prepare(`SELECT * FROM budgets WHERE id = ?`).get(budgetId) as any;
  if (!budget) return res.status(404).json({ error: 'Budget tidak ditemukan.' });

  const bMetrics = calculateBudgetMetrics(budget);
  const budgetCheckPassed = est <= bMetrics.availableBudget ? 1 : 0;

  const prId = `PR-${Date.now()}`;
  const prNumber = `PR-2026-${String(Math.floor(500 + Math.random() * 499))}`;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO purchase_requisitions (id, pr_number, entity_id, cost_center_id, budget_id, requester_role, description, estimated_amount, budget_check_passed, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?)
    `).run(prId, prNumber, entityId && entityId !== 'ALL' ? entityId : budget.entity_id, budget.cost_center_id, budgetId, actorRole, description, est, budgetCheckPassed, now);

    // Create workflow approval ticket
    const wfId = `WF-${Date.now()}`;
    const wfCode = `APPR-2026-${String(Math.floor(100 + Math.random() * 899))}`;
    db.prepare(`
      INSERT INTO workflow_approvals (id, workflow_code, object_type, object_id, object_label, domain, entity_id, requester_role, required_approver_role, amount_idr, sod_status, status, created_at)
      VALUES (?, ?, 'PurchaseRequisition', ?, ?, 'Procurement & Budget', ?, ?, 'CFO', ?, 'COMPLIANT', 'PENDING', ?)
    `).run(wfId, wfCode, prId, `${prNumber} ${description}${budgetCheckPassed ? '' : ' (Budget Override Required)'}`, budget.entity_id, actorRole, est, now);

    writeAuditLog({
      actorRole,
      action: 'SUBMIT_PURCHASE_REQUISITION',
      objectType: 'PurchaseRequisition',
      objectId: prId,
      newValue: { prNumber, est, budgetCheckPassed: Boolean(budgetCheckPassed) },
      reason: description,
    });
    db.exec('COMMIT');
    res.status(201).json({ id: prId, pr_number: prNumber, budget_check_passed: Boolean(budgetCheckPassed), workflow_code: wfCode });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 6. FIXED ASSET MANAGEMENT CENTER
// ---------------------------------------------------------------------------
apiRouter.get('/fixed-assets/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const where = entityId !== 'ALL' ? `WHERE fa.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const assets = db.prepare(`
    SELECT fa.*, cc.code as cost_center_code, cc.name as cost_center_name, le.name as entity_name
    FROM fixed_assets fa
    JOIN cost_centers cc ON cc.id = fa.cost_center_id
    JOIN legal_entities le ON le.id = fa.entity_id
    ${where}
    ORDER BY fa.asset_tag
    LIMIT 150
  `).all(...params) as any[];

  const enrichedAssets = assets.map((a) => ({
    ...a,
    financial_nbv: roundIdr(a.acquisition_cost - a.accumulated_depreciation - a.impairment_loss),
    tax_nbv: roundIdr(a.acquisition_cost - a.tax_accumulated_depreciation),
  }));

  const maintenanceOrders = db.prepare(`
    SELECT m.*, fa.asset_tag, fa.name as asset_name
    FROM asset_maintenance_orders m
    JOIN fixed_assets fa ON fa.id = m.asset_id
    ${entityId !== 'ALL' ? 'WHERE fa.entity_id = ?' : ''}
    ORDER BY m.order_date DESC
    LIMIT 150
  `).all(...params);

  res.json({ assets: enrichedAssets, maintenanceOrders });
});

apiRouter.get('/fixed-assets/:id/schedule', (req: Request, res: Response) => {
  const asset = db.prepare(`SELECT * FROM fixed_assets WHERE id = ?`).get(req.params.id) as any;
  if (!asset) return res.status(404).json({ error: 'Aset tidak ditemukan.' });

  const financialBook = calculateAssetDepreciationSchedule({
    acquisitionCost: asset.acquisition_cost,
    residualValue: asset.residual_value,
    usefulLifeYears: asset.useful_life_years,
    method: asset.depreciation_method,
  });

  const taxBook = calculateAssetDepreciationSchedule({
    acquisitionCost: asset.acquisition_cost,
    residualValue: 0, // Indonesian fiscal depreciation generally uses 0 residual value
    usefulLifeYears: asset.tax_useful_life_years,
    method: 'STRAIGHT_LINE',
  });

  res.json({ asset, financialBook, taxBook });
});

apiRouter.post('/fixed-assets/maintenance', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { assetId, maintenanceType, description, costIdr, downtimeHours } = req.body || {};
  if (!assetId || !description || Number(costIdr) <= 0) {
    return res.status(400).json({ error: 'Aset, deskripsi, dan biaya pemeliharaan wajib diisi.' });
  }

  const asset = db.prepare(`SELECT * FROM fixed_assets WHERE id = ?`).get(assetId) as any;
  if (!asset) return res.status(404).json({ error: 'Aset tidak ditemukan.' });

  const id = `MNT-${Date.now()}`;
  const orderCode = `WO-2026-${String(Math.floor(1300 + Math.random() * 699))}`;
  const cost = roundIdr(Number(costIdr));
  const dt = Number(downtimeHours || 0);

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO asset_maintenance_orders (id, order_code, asset_id, maintenance_type, description, cost_idr, downtime_hours, order_date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')
    `).run(id, orderCode, assetId, maintenanceType || 'CORRECTIVE', description, cost, dt, new Date().toISOString().slice(0, 10));

    db.prepare(`UPDATE fixed_assets SET maintenance_cost_ytd = maintenance_cost_ytd + ?, downtime_hours_ytd = downtime_hours_ytd + ? WHERE id = ?`).run(cost, dt, assetId);

    writeAuditLog({
      actorRole,
      action: 'CREATE_MAINTENANCE_ORDER',
      objectType: 'FixedAsset',
      objectId: assetId,
      newValue: { orderCode, cost, dt },
      reason: description,
    });
    db.exec('COMMIT');
    res.status(201).json({ id, order_code: orderCode });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 7. LEASE ACCOUNTING CENTER (PSAK 116 / IFRS 16)
// ---------------------------------------------------------------------------
apiRouter.get('/leases/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const where = entityId !== 'ALL' ? `WHERE l.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const leases = db.prepare(`
    SELECT l.*, le.name as entity_name
    FROM lease_contracts l
    JOIN legal_entities le ON le.id = l.entity_id
    ${where}
    ORDER BY l.contract_code
  `).all(...params) as any[];

  const enriched = leases.map((l) => {
    const calc = calculateLeaseSchedule({
      leaseTermMonths: l.lease_term_months,
      paymentFrequency: l.payment_frequency,
      periodicPayment: l.periodic_payment,
      annualIbrPct: l.annual_ibr_pct,
      initialDirectCost: l.initial_direct_cost,
      leaseIncentive: l.lease_incentive,
      restorationObligation: l.restoration_obligation,
      prepayment: l.prepayment,
    });
    const idx = Math.min(calc.schedule.length - 1, Math.max(0, l.elapsed_periods - 1));
    const currentRow = l.elapsed_periods > 0 ? calc.schedule[idx] : null;
    return {
      ...l,
      current_liability: currentRow ? currentRow.closingLiability : calc.initialLeaseLiability,
      current_rou_nbv: currentRow ? currentRow.closingRouNbv : calc.initialRouAsset,
      total_periods: calc.totalPeriods,
      schedule: calc.schedule,
    };
  });

  res.json({ leases: enriched });
});

apiRouter.post('/leases', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { entityId, lessorName, assetDescription, leaseCategory, leaseTermMonths, paymentFrequency, periodicPayment, annualIbrPct, initialDirectCost } = req.body || {};

  if (!lessorName || !assetDescription || Number(periodicPayment) <= 0 || Number(leaseTermMonths) <= 0) {
    return res.status(400).json({ error: 'Lessor, deskripsi aset sewa, tenor, dan pembayaran sewa wajib diisi.' });
  }

  const targetEntity = entityId && entityId !== 'ALL' ? entityId : 'ENT-MFG';
  const calc = calculateLeaseSchedule({
    leaseTermMonths: Number(leaseTermMonths),
    paymentFrequency: paymentFrequency || 'ANNUAL',
    periodicPayment: Number(periodicPayment),
    annualIbrPct: Number(annualIbrPct || 7.5),
    initialDirectCost: Number(initialDirectCost || 0),
  });

  const id = `LSE-${Date.now()}`;
  const contractCode = `LSE-2026-${String(Math.floor(100 + Math.random() * 899))}`;

  db.prepare(`
    INSERT INTO lease_contracts (id, contract_code, lessor_name, asset_description, lease_category, entity_id, commencement_date, lease_term_months, payment_frequency, periodic_payment, annual_ibr_pct, initial_direct_cost, lease_incentive, restoration_obligation, prepayment, initial_lease_liability, initial_rou_asset, elapsed_periods, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, 0, 'ACTIVE')
  `).run(id, contractCode, lessorName, assetDescription, leaseCategory || 'Properti & Fasilitas', targetEntity, '2026-12-01', Number(leaseTermMonths), paymentFrequency || 'ANNUAL', roundIdr(Number(periodicPayment)), Number(annualIbrPct || 7.5), roundIdr(Number(initialDirectCost || 0)), calc.initialLeaseLiability, calc.initialRouAsset);

  writeAuditLog({
    actorRole,
    action: 'RECOGNIZE_PSAK116_LEASE',
    objectType: 'LeaseContract',
    objectId: id,
    newValue: { contractCode, initialLeaseLiability: calc.initialLeaseLiability, initialRouAsset: calc.initialRouAsset },
    reason: `Pengakuan awal kontrak sewa PSAK 116 (${lessorName})`,
  });

  res.status(201).json({ id, contract_code: contractCode, ...calc });
});

// ---------------------------------------------------------------------------
// 8. TREASURY & LIQUIDITY CENTER
// ---------------------------------------------------------------------------
apiRouter.get('/treasury/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const where = entityId !== 'ALL' ? `WHERE b.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const bankAccounts = db.prepare(`
    SELECT b.*, le.name as entity_name
    FROM bank_accounts b
    JOIN legal_entities le ON le.id = b.entity_id
    ${where}
  `).all(...params) as any[];

  const fxUsd = (db.prepare(`SELECT rate FROM exchange_rates WHERE from_currency = 'USD'`).get() as any)?.rate ?? 15850;
  const enrichedBanks = bankAccounts.map((b) => {
    const rate = b.currency === 'USD' ? fxUsd : 1;
    return {
      ...b,
      balance_idr: roundIdr(b.balance * rate),
      available_idr: roundIdr((b.balance - b.restricted_balance) * rate),
    };
  });

  const cashForecasts = db.prepare(`SELECT * FROM cash_forecasts ORDER BY id`).all() as any[];
  const enrichedForecasts = cashForecasts.map((f) => ({
    ...f,
    net_cash_flow: roundIdr(f.projected_inflow - f.projected_outflow - f.debt_service - f.capex_outflow),
  }));

  const debtFacilities = db.prepare(`
    SELECT d.*, le.name as entity_name
    FROM debt_facilities d
    JOIN legal_entities le ON le.id = d.entity_id
    ${entityId !== 'ALL' ? 'WHERE d.entity_id = ?' : ''}
  `).all(...params);

  const fin = computeFinancialState(entityId);
  const invBalance = fin.trialBalance.find((a) => a.account_code === '1130')?.net_balance ?? 0;
  const computedDio = fin.summary.cogs > 0 ? roundFinancial((invBalance / fin.summary.cogs) * 365, 1) : 0;
  const ccc = roundFinancial(fin.summary.dso + computedDio - fin.summary.dpo, 1);

  res.json({
    bankAccounts: enrichedBanks,
    cashForecasts: enrichedForecasts,
    debtFacilities,
    workingCapitalMetrics: {
      dso: fin.summary.dso,
      dio: computedDio,
      dpo: fin.summary.dpo,
      ccc,
    },
    fxUsd,
  });
});

// ---------------------------------------------------------------------------
// 9. TAX COMPLIANCE CENTER (INDONESIA)
// ---------------------------------------------------------------------------
apiRouter.get('/tax/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const where = entityId !== 'ALL' ? `WHERE f.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const taxRules = db.prepare(`SELECT * FROM tax_rules ORDER BY tax_type, effective_date DESC`).all();
  const taxFilings = db.prepare(`
    SELECT f.*, le.name as entity_name, le.npwp
    FROM tax_filings f
    JOIN legal_entities le ON le.id = f.entity_id
    ${where}
    ORDER BY f.due_date ASC
  `).all(...params) as any[];

  const enrichedFilings = taxFilings.map((f) => ({
    ...f,
    reconciliation_diff: roundIdr(f.tax_amount_idr - f.gl_reconciled_idr),
  }));

  const fiscalRecons = db.prepare(`
    SELECT fr.*, le.name as entity_name
    FROM fiscal_reconciliations fr
    JOIN legal_entities le ON le.id = fr.entity_id
    ${entityId !== 'ALL' ? 'WHERE fr.entity_id = ?' : ''}
  `).all(...params) as any[];

  const enrichedFiscal = fiscalRecons.map((fr) => ({
    ...fr,
    computed: calculateFiscalTax({
      accountingProfit: fr.accounting_profit,
      permanentDifferences: fr.permanent_differences,
      temporaryDifferences: fr.temporary_differences,
      taxLossCarryforward: fr.tax_loss_carryforward,
      taxRatePct: fr.tax_rate_pct,
    }),
  }));

  res.json({
    taxRules,
    taxFilings: enrichedFilings,
    fiscalReconciliations: enrichedFiscal,
  });
});

apiRouter.patch('/tax/filings/:id/status', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { id } = req.params;
  const status = String(req.body?.status || 'VALIDATED');
  if (!['PREPARED', 'VALIDATED', 'APPROVED', 'SUBMITTED_RECORDED'].includes(status)) {
    return res.status(400).json({ error: 'Status SPT tidak valid.' });
  }
  db.prepare(`UPDATE tax_filings SET status = ? WHERE id = ?`).run(status, id);
  writeAuditLog({
    actorRole,
    action: 'UPDATE_TAX_FILING_STATUS',
    objectType: 'TaxFiling',
    objectId: id,
    newValue: { status },
    reason: `Pembaruan status rekonsiliasi/otorisasi pajak ke ${status}`,
  });
  res.json({ ok: true, id, status });
});

// ---------------------------------------------------------------------------
// 10. ENTERPRISE RISK CENTER
// ---------------------------------------------------------------------------
apiRouter.get('/risk/overview', (req: Request, res: Response) => {
  const entityId = getEntityFilter(req);
  const where = entityId !== 'ALL' ? `WHERE r.entity_id = ?` : ``;
  const params = entityId !== 'ALL' ? [entityId] : [];

  const risks = db.prepare(`
    SELECT r.*, le.name as entity_name
    FROM enterprise_risks r
    JOIN legal_entities le ON le.id = r.entity_id
    ${where}
    ORDER BY (r.likelihood * r.impact) DESC
    LIMIT 150
  `).all(...params) as any[];

  const enrichedRisks = risks.map((r) => {
    const inherentScore = r.likelihood * r.impact;
    const residualScore = roundFinancial(inherentScore * (1 - (r.control_effectiveness_pct / 100) * 0.65), 1);
    return {
      ...r,
      inherent_score: inherentScore,
      residual_score: residualScore,
      severity: inherentScore >= 15 ? 'CRITICAL' : inherentScore >= 10 ? 'HIGH' : inherentScore >= 6 ? 'MEDIUM' : 'LOW',
    };
  });

  const controls = db.prepare(`
    SELECT c.*, r.risk_code, r.title as risk_title
    FROM internal_controls c
    JOIN enterprise_risks r ON r.id = c.risk_id
    ${entityId !== 'ALL' ? 'WHERE r.entity_id = ?' : ''}
    LIMIT 150
  `).all(...params);

  res.json({ risks: enrichedRisks, controls });
});

apiRouter.post('/risk/register', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { title, category, entityId, likelihood, impact, kriName, kriValue, kriThreshold, mitigationPlan } = req.body || {};
  if (!title || !category) return res.status(400).json({ error: 'Judul dan kategori risiko wajib diisi.' });

  const id = `RSK-${Date.now()}`;
  const riskCode = `RSK-ENT-${String(Math.floor(10 + Math.random() * 89))}`;
  const targetEntity = entityId && entityId !== 'ALL' ? entityId : 'ENT-MFG';

  db.prepare(`
    INSERT INTO enterprise_risks (id, risk_code, title, category, entity_id, owner_role, likelihood, impact, control_effectiveness_pct, kri_name, kri_value, kri_threshold, mitigation_plan, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 60, ?, ?, ?, ?, 'OPEN')
  `).run(id, riskCode, title, category, targetEntity, actorRole, Math.min(5, Math.max(1, Number(likelihood || 3))), Math.min(5, Math.max(1, Number(impact || 3))), kriName || 'Risk Index', kriValue || 'Terpantau', kriThreshold || '< Batas Toleransi', mitigationPlan || 'Rencana mitigasi dalam peninjauan.');

  writeAuditLog({
    actorRole,
    action: 'REGISTER_ENTERPRISE_RISK',
    objectType: 'EnterpriseRisk',
    objectId: id,
    newValue: { riskCode, title, likelihood, impact },
    reason: 'Pencatatan risiko baru pada Enterprise Risk Register',
  });

  res.status(201).json({ id, risk_code: riskCode });
});

apiRouter.patch('/risk/controls/:id/test', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { id } = req.params;
  const testResult = req.body?.testResult === 'DEFICIENT' ? 'DEFICIENT' : 'EFFECTIVE';
  const today = new Date().toISOString().slice(0, 10);

  db.prepare(`UPDATE internal_controls SET test_result = ?, last_tested_date = ? WHERE id = ?`).run(testResult, today, id);
  writeAuditLog({
    actorRole,
    action: 'TEST_INTERNAL_CONTROL',
    objectType: 'InternalControl',
    objectId: id,
    newValue: { test_result: testResult, last_tested_date: today },
    reason: `Pengujian efektivitas kontrol internal oleh ${actorRole}`,
  });
  res.json({ ok: true, id, test_result: testResult });
});

// ---------------------------------------------------------------------------
// 11. PLATFORM FOUNDATION: RULES, FORMULAS, WORKFLOW, AUDIT (Ontology routes mounted via ontologyRouter)
// ---------------------------------------------------------------------------

apiRouter.get('/platform/overview', (_req: Request, res: Response) => {
  const dataSources = db.prepare(`SELECT * FROM data_sources ORDER BY source_code`).all();
  const ingestionBatches = db.prepare(`
    SELECT ib.*, ds.name as source_name
    FROM ingestion_batches ib
    JOIN data_sources ds ON ds.id = ib.source_id
    ORDER BY ib.created_at DESC
  `).all();
  const businessRules = db.prepare(`SELECT * FROM business_rules ORDER BY rule_code`).all();
  const formulaTests = runFormulaVerificationSuite();
  const workflows = db.prepare(`
    SELECT wf.*, le.name as entity_name
    FROM workflow_approvals wf
    JOIN legal_entities le ON le.id = wf.entity_id
    ORDER BY CASE wf.status WHEN 'PENDING' THEN 1 ELSE 2 END, wf.created_at DESC
  `).all();
  const auditLogs = db.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60`).all();

  res.json({
    dataSources,
    ingestionBatches,
    businessRules,
    formulaTests,
    workflows,
    auditLogs,
  });
});

apiRouter.post('/platform/ingest', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { sourceId, idempotencyKey, recordsCount, targetOntologyType, lineageNote } = req.body || {};
  if (!sourceId || !idempotencyKey) {
    return res.status(400).json({ error: 'Source ID dan Idempotency Key wajib diisi.' });
  }

  const dup = db.prepare(`SELECT id FROM ingestion_batches WHERE idempotency_key = ?`).get(idempotencyKey);
  if (dup) {
    return res.status(409).json({ error: `Idempotency Check: Batch dengan kunci '${idempotencyKey}' sudah pernah diproses. Duplikasi dicegah.` });
  }

  const batchId = `BAT-${Date.now()}`;
  const now = new Date().toISOString();
  const recs = Math.max(1, Number(recordsCount || 120));

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO ingestion_batches (id, source_id, idempotency_key, records_processed, records_rejected, target_ontology_type, lineage_note, status, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?, 'PUBLISHED', ?)
    `).run(batchId, sourceId, idempotencyKey, recs, targetOntologyType || 'JournalEntry', lineageNote || 'Staging -> Schema Validation -> Ontology Mapping', now);

    db.prepare(`UPDATE data_sources SET records_ingested = records_ingested + ?, last_sync_at = ? WHERE id = ?`).run(recs, now, sourceId);

    writeAuditLog({
      actorRole,
      action: 'RUN_DATA_INGESTION',
      objectType: 'IngestionBatch',
      objectId: batchId,
      newValue: { sourceId, idempotencyKey, recs },
      reason: 'Eksekusi pipeline data foundation tervalidasi',
    });
    db.exec('COMMIT');
    res.status(201).json({ id: batchId, status: 'PUBLISHED', records_processed: recs });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/workflows/:id/decide', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { id } = req.params;
  const decision = req.body?.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED';
  const note = String(req.body?.note || '');

  const wf = db.prepare(`SELECT * FROM workflow_approvals WHERE id = ?`).get(id) as any;
  if (!wf) return res.status(404).json({ error: 'Workflow tidak ditemukan.' });
  if (wf.status !== 'PENDING') return res.status(400).json({ error: 'Workflow ini sudah diproses sebelumnya.' });

  // Segregation of Duties (SoD) Rule Check (RULE-SEC-001)
  if (actorRole === wf.requester_role) {
    return res.status(403).json({
      error: `RULE-SEC-001 (Segregation of Duties): Peran '${actorRole}' adalah pengaju (requester) tiket ini sehingga tidak diizinkan menyetujui sendiri. Ganti konteks peran ke '${wf.required_approver_role}' atau 'CFO/Controller' di Top Bar.`,
    });
  }

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE workflow_approvals SET status = ?, decision_note = ?, decided_by_role = ?, decided_at = ? WHERE id = ?`).run(
      decision,
      note || `${decision} oleh ${actorRole}`,
      actorRole,
      now,
      id
    );

    if (wf.object_type === 'PurchaseRequisition') {
      const prStatus = decision === 'APPROVED' ? 'APPROVED' : 'REJECTED';
      db.prepare(`UPDATE purchase_requisitions SET status = ? WHERE id = ?`).run(prStatus, wf.object_id);
      if (decision === 'APPROVED') {
        const pr = db.prepare(`SELECT * FROM purchase_requisitions WHERE id = ?`).get(wf.object_id) as any;
        if (pr) {
          db.prepare(`UPDATE budgets SET committed_amount = committed_amount + ? WHERE id = ?`).run(pr.estimated_amount, pr.budget_id);
        }
      }
    }

    writeAuditLog({
      actorRole,
      action: `WORKFLOW_${decision}`,
      objectType: wf.object_type,
      objectId: wf.object_id,
      previousValue: { status: 'PENDING' },
      newValue: { status: decision, decided_by_role: actorRole },
      reason: note || `Keputusan workflow ${wf.workflow_code}`,
    });
    db.exec('COMMIT');
    res.json({ ok: true, id, status: decision, decided_by_role: actorRole });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 12. AI EXECUTIVE & DOMAIN ANALYST (GEMINI 4 HYDROGEN — SERVER-SIDE GROUNDED)
// ---------------------------------------------------------------------------
apiRouter.post('/ai/ask', aiAskLimiter, async (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { cleaned: question } = sanitizePromptInput(req.body?.question || '');
  const entityId = String(req.body?.entityId || 'ALL');
  const agentMode = String(req.body?.agentMode || 'Executive Orchestrator');

  if (!question) {
    return res.status(400).json({ error: 'Pertanyaan wajib diisi.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return res.status(503).json({
      error: 'GEMINI_API_KEY belum dikonfigurasi pada server environment (Settings > Secrets).',
    });
  }

  // Gather authoritative live database snapshot for strict grounding
  const fin = computeFinancialState(entityId);
  const entityRow = entityId === 'ALL'
    ? { name: 'PT Nusantara Holding Tbk (Konsolidasi Grup)' }
    : (db.prepare(`SELECT name FROM legal_entities WHERE id = ?`).get(entityId) as any);

  const budgets = db.prepare(`SELECT budget_code, name, category, approved_amount, committed_amount, actual_amount FROM budgets ${entityId !== 'ALL' ? 'WHERE entity_id = ?' : ''}`).all(...(entityId !== 'ALL' ? [entityId] : []));
  const assets = db.prepare(`SELECT asset_tag, name, acquisition_cost, accumulated_depreciation, maintenance_cost_ytd, downtime_hours_ytd, condition_status FROM fixed_assets ${entityId !== 'ALL' ? 'WHERE entity_id = ?' : ''}`).all(...(entityId !== 'ALL' ? [entityId] : []));
  const suppliers = db.prepare(`SELECT supplier_code, name, risk_rating, on_time_delivery_pct, total_spend_ytd_idr FROM suppliers`).all();
  const leases = db.prepare(`SELECT contract_code, asset_description, lease_term_months, periodic_payment, annual_ibr_pct, initial_lease_liability FROM lease_contracts ${entityId !== 'ALL' ? 'WHERE entity_id = ?' : ''}`).all(...(entityId !== 'ALL' ? [entityId] : []));
  const banks = db.prepare(`SELECT account_code, bank_name, currency, balance, restricted_balance FROM bank_accounts ${entityId !== 'ALL' ? 'WHERE entity_id = ?' : ''}`).all(...(entityId !== 'ALL' ? [entityId] : []));
  const risks = db.prepare(`SELECT risk_code, title, likelihood, impact, control_effectiveness_pct, kri_value, status FROM enterprise_risks ${entityId !== 'ALL' ? 'WHERE entity_id = ?' : ''}`).all(...(entityId !== 'ALL' ? [entityId] : []));
  const insights = db.prepare(`SELECT insight_code, title, severity, financial_impact_idr, recommendation FROM executive_insights ${entityId !== 'ALL' ? 'WHERE entity_id = ?' : ''}`).all(...(entityId !== 'ALL' ? [entityId] : []));

  const enterpriseContext = {
    scope: entityRow?.name || entityId,
    period: '2026-12 (Q4 2026)',
    currency: 'IDR',
    actorRole,
    agentMode,
    financialSummary: fin.summary,
    budgets,
    fixedAssets: assets,
    suppliers,
    leases,
    bankAccounts: banks,
    risks,
    executiveInsights: insights,
  };

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Pertanyaan Pengguna (${actorRole}): "${question}"\n\nData Enterprise Terotorisasi (JSON):\n${JSON.stringify(enterpriseContext, null, 2)}`,
      config: {
        systemInstruction: `Anda adalah ${agentMode} di dalam Enterprise Intelligence OS (EIOS).
Aturan ketat Tata Kelola AI:
1. Gunakan HANYA data yang disediakan pada JSON Data Enterprise Terotorisasi di atas. Jangan pernah mengarang angka atau fakta di luar JSON. Jika data tidak tersedia, nyatakan secara eksplisit keterbatasan data tersebut.
2. Bedakan secara jelas antara: Fakta Terobservasi (Observed Facts), Hipotesis / Korelasi, Asumsi & Batasan Data, dan Rekomendasi Tindakan.
3. Jawab dalam Bahasa Indonesia korporat yang lugas, presisi, dan terstruktur.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: { type: Type.STRING, description: 'Ringkasan jawaban langsung atas pertanyaan.' },
            observedFacts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Fakta numerik dan status objek yang benar-benar ada dalam data.',
            },
            rootCauseAndAnalysis: { type: Type.STRING, description: 'Analisis lintas domain dan identifikasi sebab-akibat berbasis bukti.' },
            recommendations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Rekomendasi konkret yang memerlukan persetujuan manajemen (Human-in-the-Loop).',
            },
            assumptionsAndLimitations: { type: Type.STRING, description: 'Asumsi dan batasan kelengkapan data.' },
            sourceObjects: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Daftar kode objek/tabel sumber yang dikutip (misal: AST-CNC-04, BUD-2026-203, PO-2026-089).',
            },
            confidenceLevel: { type: Type.STRING, description: 'Tingkat keyakinan analisis (Tinggi / Sedang / Terbatas).' },
          },
          required: ['executiveSummary', 'observedFacts', 'rootCauseAndAnalysis', 'recommendations', 'assumptionsAndLimitations', 'sourceObjects', 'confidenceLevel'],
        },
      },
    });

    const parsed = JSON.parse((response.text || '{}').trim());

    writeAuditLog({
      actorRole,
      action: 'AI_ENTERPRISE_QUERY',
      objectType: 'AIAgent',
      objectId: agentMode,
      newValue: { question, scope: enterpriseContext.scope },
      reason: 'Kueri analitik AI Executive Analyst teraudit',
    });

    res.json({
      ...parsed,
      metadata: {
        agent: agentMode,
        scope: enterpriseContext.scope,
        period: enterpriseContext.period,
        timestamp: new Date().toISOString(),
        model: 'gemini-4-hydrogen',
      },
    });
  } catch (err: any) {
    console.error('Gemini AI Error:', err);
    res.status(500).json({ error: err?.message || 'Gagal memproses kueri AI Executive Analyst.' });
  }
});

// ---------------------------------------------------------------------------
// 13. WORKSPACE MODE & UNIFIED DATA INPUT MODULE ENDPOINTS
// ---------------------------------------------------------------------------
apiRouter.post('/workspace/load-template', requireAdminRole, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  try {
    seedSampleTemplateData();
    writeAuditLog({
      actorRole,
      action: 'LOAD_TEMPLATE_DATASET',
      objectType: 'Workspace',
      objectId: 'TEMPLATE-DEMO',
      reason: 'Pengguna memuat dataset contoh (PT Nusantara Holding) secara eksplisit',
    });
    res.json({ ok: true, workspaceMode: 'template' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/workspace/reset', requireAdminRole, (_req: Request, res: Response) => {
  try {
    clearOperationalData();
    res.json({ ok: true, workspaceMode: 'clean' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Master Data: Legal Entity
apiRouter.post('/master/entities', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { code, name, entityType, currency, npwp } = req.body || {};
  if (!code || !name) {
    return res.status(400).json({ error: 'Kode dan Nama Entitas Hukum wajib diisi.' });
  }
  const cleanCode = String(code).trim().toUpperCase();
  const id = `ENT-${cleanCode.replace(/[^A-Z0-9]/g, '')}-${Date.now().toString().slice(-4)}`;
  const type = entityType === 'HOLDING' ? 'HOLDING' : 'SUBSIDIARY';

  try {
    db.prepare(`
      INSERT INTO legal_entities (id, code, name, entity_type, currency, npwp, status)
      VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
    `).run(id, cleanCode, String(name).trim(), type, String(currency || 'IDR').trim().toUpperCase(), String(npwp || '-').trim());

    // Link subsidiary to holding if a holding exists
    if (type === 'SUBSIDIARY') {
      const holding = db.prepare(`SELECT id, name FROM legal_entities WHERE entity_type = 'HOLDING' LIMIT 1`).get() as any;
      if (holding) {
        db.prepare(`
          INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at)
          VALUES (?, 'LegalEntity', ?, ?, 'LegalEntity', ?, ?, 'OWNS_SUBSIDIARY', '1:N', 'Organization -> Consolidation', 'Data Input Module', ?)
        `).run(`REL-${Date.now()}`, holding.id, holding.name, id, String(name).trim(), new Date().toISOString());
      }
    }

    writeAuditLog({
      actorRole,
      action: 'CREATE_LEGAL_ENTITY',
      objectType: 'LegalEntity',
      objectId: id,
      newValue: { code: cleanCode, name, type },
      reason: 'Input entitas hukum baru',
    });
    res.status(201).json({ id, code: cleanCode, name });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Master Data: Department & Cost Center
apiRouter.post('/master/cost-centers', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { entityId, departmentName, departmentCode, code, name, costBehavior } = req.body || {};
  if (!entityId || !code || !name || !departmentName) {
    return res.status(400).json({ error: 'Entitas, Departemen, Kode, dan Nama Cost Center wajib diisi.' });
  }

  const ent = db.prepare(`SELECT id, name FROM legal_entities WHERE id = ?`).get(entityId) as any;
  if (!ent) return res.status(404).json({ error: 'Entitas hukum tidak ditemukan.' });

  const deptCode = String(departmentCode || `DEP-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
  const ccCode = String(code).trim().toUpperCase();
  const behavior = ['FIXED', 'VARIABLE', 'SEMI_VARIABLE'].includes(costBehavior) ? costBehavior : 'VARIABLE';

  db.exec('BEGIN');
  try {
    let dept = db.prepare(`SELECT id FROM departments WHERE code = ?`).get(deptCode) as any;
    const deptId = dept ? dept.id : `DEP-${Date.now()}`;
    if (!dept) {
      db.prepare(`INSERT INTO departments (id, code, name, entity_id, head_role) VALUES (?, ?, ?, ?, ?)`).run(
        deptId,
        deptCode,
        String(departmentName).trim(),
        entityId,
        actorRole
      );
    }

    const ccId = `CC-${Date.now()}`;
    db.prepare(`INSERT INTO cost_centers (id, code, name, entity_id, department_id, cost_behavior) VALUES (?, ?, ?, ?, ?, ?)`).run(
      ccId,
      ccCode,
      String(name).trim(),
      entityId,
      deptId,
      behavior
    );

    db.prepare(`
      INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at)
      VALUES (?, 'LegalEntity', ?, ?, 'CostCenter', ?, ?, 'CONTAINS_COST_CENTER', '1:N', 'Organization -> Cost', 'Data Input Module', ?)
    `).run(`REL-${Date.now()}`, ent.id, ent.name, ccId, `${ccCode} ${String(name).trim()}`, new Date().toISOString());

    writeAuditLog({
      actorRole,
      action: 'CREATE_COST_CENTER',
      objectType: 'CostCenter',
      objectId: ccId,
      newValue: { ccCode, name, entityId, behavior },
      reason: 'Input cost center & departemen baru',
    });

    db.exec('COMMIT');
    res.status(201).json({ id: ccId, code: ccCode, department_id: deptId });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err.message });
  }
});

// Master Data: Accounting Period
apiRouter.post('/master/periods', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { periodCode, fiscalYear, startDate, endDate } = req.body || {};
  if (!periodCode || !startDate || !endDate) {
    return res.status(400).json({ error: 'Kode periode, tanggal mulai, dan tanggal akhir wajib diisi.' });
  }
  const cleanCode = String(periodCode).trim();
  const id = `PER-${cleanCode}`;
  try {
    db.prepare(`
      INSERT INTO accounting_periods (id, period_code, fiscal_year, start_date, end_date, is_locked)
      VALUES (?, ?, ?, ?, ?, 0)
    `).run(id, cleanCode, Number(fiscalYear || cleanCode.slice(0, 4) || 2026), startDate, endDate);
    writeAuditLog({
      actorRole,
      action: 'CREATE_ACCOUNTING_PERIOD',
      objectType: 'AccountingPeriod',
      objectId: cleanCode,
      reason: `Pembukaan periode akuntansi ${cleanCode}`,
    });
    res.status(201).json({ id, period_code: cleanCode });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Financial Control: AP / AR Invoice
apiRouter.post('/financial/invoices', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { invoiceNo, invoiceType, entityId, counterpartyName, poId, invoiceDate, dueDate, amountIdr, paidIdr } = req.body || {};
  if (!entityId || !counterpartyName || Number(amountIdr) <= 0) {
    return res.status(400).json({ error: 'Entitas, nama pihak lawan, dan nominal tagihan wajib diisi.' });
  }
  const id = `INV-${Date.now()}`;
  const cleanNo = String(invoiceNo || `${invoiceType === 'AR' ? 'CINV' : 'VINV'}-${Date.now().toString().slice(-6)}`).trim();
  const type = invoiceType === 'AR' ? 'AR' : 'AP';
  const amt = roundIdr(Number(amountIdr));
  const paid = roundIdr(Number(paidIdr || 0));
  const status = paid >= amt ? 'PAID' : paid > 0 ? 'PARTIAL' : 'OPEN';

  try {
    db.prepare(`
      INSERT INTO ap_ar_invoices (id, invoice_no, invoice_type, entity_id, counterparty_name, po_id, invoice_date, due_date, amount_idr, paid_idr, match_status, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, cleanNo, type, entityId, String(counterpartyName).trim(), poId || null, invoiceDate || new Date().toISOString().slice(0, 10), dueDate || new Date().toISOString().slice(0, 10), amt, paid, type === 'AR' ? 'MATCHED' : 'THREE_WAY_MATCHED', status);

    writeAuditLog({
      actorRole,
      action: 'CREATE_INVOICE',
      objectType: 'Invoice',
      objectId: id,
      newValue: { cleanNo, type, amt },
      reason: `Pencatatan faktur ${type} (${counterpartyName})`,
    });
    res.status(201).json({ id, invoice_no: cleanNo });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Cost Intelligence: ABC Driver & Product Costing
apiRouter.post('/cost/abc-drivers', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { activityCode, activityName, entityId, costCenterId, driverName, totalPoolCostIdr, totalDriverVolume, unitLabel } = req.body || {};
  if (!entityId || !costCenterId || !activityName || !driverName || Number(totalDriverVolume) <= 0) {
    return res.status(400).json({ error: 'Entitas, Cost Center, nama aktivitas, driver, dan volume driver wajib diisi.' });
  }
  const id = `ABC-${Date.now()}`;
  const code = String(activityCode || `ACT-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
  try {
    db.prepare(`
      INSERT INTO cost_drivers_abc (id, activity_code, activity_name, entity_id, cost_center_id, driver_name, total_pool_cost_idr, total_driver_volume, unit_label)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, code, String(activityName).trim(), entityId, costCenterId, String(driverName).trim(), roundIdr(Number(totalPoolCostIdr || 0)), Number(totalDriverVolume), String(unitLabel || 'Unit').trim());
    writeAuditLog({ actorRole, action: 'CREATE_ABC_DRIVER', objectType: 'CostDriver', objectId: id, reason: `Input ABC pool ${activityName}` });
    res.status(201).json({ id, activity_code: code });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/cost/products', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { productCode, productName, entityId, unitsProduced, sellingPricePerUnit, directMaterialTotal, directLaborTotal, variableOverheadTotal, fixedOverheadTotal, standardUnitCost } = req.body || {};
  if (!entityId || !productName || Number(unitsProduced) <= 0) {
    return res.status(400).json({ error: 'Entitas, nama produk, dan volume produksi wajib diisi.' });
  }
  const id = `PRD-${Date.now()}`;
  const code = String(productCode || `PRD-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
  try {
    db.prepare(`
      INSERT INTO product_costing (id, product_code, product_name, entity_id, units_produced, selling_price_per_unit, direct_material_total, direct_labor_total, variable_overhead_total, fixed_overhead_total, standard_unit_cost)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      code,
      String(productName).trim(),
      entityId,
      Math.round(Number(unitsProduced)),
      roundIdr(Number(sellingPricePerUnit || 0)),
      roundIdr(Number(directMaterialTotal || 0)),
      roundIdr(Number(directLaborTotal || 0)),
      roundIdr(Number(variableOverheadTotal || 0)),
      roundIdr(Number(fixedOverheadTotal || 0)),
      roundIdr(Number(standardUnitCost || 0))
    );
    writeAuditLog({ actorRole, action: 'CREATE_PRODUCT_COSTING', objectType: 'ProductCosting', objectId: id, reason: `Input struktur biaya produk ${productName}` });
    res.status(201).json({ id, product_code: code });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Budget Management: Create Budget
apiRouter.post('/budget/create', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { budgetCode, name, entityId, costCenterId, category, fiscalYear, approvedAmount, actualAmount, forecastEac } = req.body || {};
  if (!entityId || !costCenterId || !name || Number(approvedAmount) <= 0) {
    return res.status(400).json({ error: 'Entitas, Cost Center, nama anggaran, dan pagu disetujui wajib diisi.' });
  }
  const ent = db.prepare(`SELECT id, name FROM legal_entities WHERE id = ?`).get(entityId) as any;
  if (!ent) return res.status(404).json({ error: 'Entitas hukum tidak ditemukan.' });

  const id = `BUD-${Date.now()}`;
  const code = String(budgetCode || `BUD-2026-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
  const cat = ['OPEX', 'CAPEX', 'COGS', 'REVENUE'].includes(category) ? category : 'OPEX';
  const appAmt = roundIdr(Number(approvedAmount));
  const actAmt = roundIdr(Number(actualAmount || 0));
  const eac = roundIdr(Number(forecastEac || appAmt));

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO budgets (id, budget_code, name, entity_id, cost_center_id, category, fiscal_year, version, owner_role, approved_amount, committed_amount, obligation_amount, actual_amount, forecast_eac, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'v1.0', ?, ?, 0, 0, ?, ?, 'APPROVED')
    `).run(id, code, String(name).trim(), entityId, costCenterId, cat, Number(fiscalYear || 2026), actorRole, appAmt, actAmt, eac);

    db.prepare(`
      INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at)
      VALUES (?, 'LegalEntity', ?, ?, 'Budget', ?, ?, 'ALLOCATES_BUDGET', '1:N', 'Organization -> Budget', 'Data Input Module', ?)
    `).run(`REL-${Date.now()}`, ent.id, ent.name, id, `${code} ${String(name).trim()}`, new Date().toISOString());

    writeAuditLog({ actorRole, action: 'CREATE_BUDGET', objectType: 'Budget', objectId: id, newValue: { code, appAmt }, reason: `Input pagu anggaran ${name}` });
    db.exec('COMMIT');
    res.status(201).json({ id, budget_code: code });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err.message });
  }
});

// Procurement: Create Supplier
apiRouter.post('/procurement/suppliers', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { supplierCode, name, category, npwp, riskRating, onTimeDeliveryPct, contractValueIdr, totalSpendYtdIdr } = req.body || {};
  if (!name || !category) {
    return res.status(400).json({ error: 'Nama dan kategori pemasok wajib diisi.' });
  }
  const id = `SUP-${Date.now()}`;
  const code = String(supplierCode || `SUP-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
  const risk = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(riskRating) ? riskRating : 'LOW';
  try {
    db.prepare(`
      INSERT INTO suppliers (id, supplier_code, name, category, npwp, risk_rating, on_time_delivery_pct, contract_value_idr, total_spend_ytd_idr, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
    `).run(id, code, String(name).trim(), String(category).trim(), String(npwp || '-').trim(), risk, Number(onTimeDeliveryPct || 95), roundIdr(Number(contractValueIdr || 0)), roundIdr(Number(totalSpendYtdIdr || 0)));
    writeAuditLog({ actorRole, action: 'CREATE_SUPPLIER', objectType: 'Supplier', objectId: id, reason: `Registrasi pemasok ${name}` });
    res.status(201).json({ id, supplier_code: code });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Procurement: Create Purchase Order (with RULE-PROC-001 5% tolerance & budget commitment)
apiRouter.post('/procurement/orders', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { supplierId, entityId, budgetId, description, standardUnitPrice, actualUnitPrice, quantity, poDate, expectedDeliveryDate } = req.body || {};
  if (!supplierId || !budgetId || !description || Number(quantity) <= 0 || Number(actualUnitPrice) <= 0) {
    return res.status(400).json({ error: 'Pemasok, anggaran, deskripsi, kuantitas, dan harga aktual wajib diisi.' });
  }
  const budget = db.prepare(`SELECT * FROM budgets WHERE id = ?`).get(budgetId) as any;
  const sup = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(supplierId) as any;
  if (!budget || !sup) return res.status(404).json({ error: 'Anggaran atau pemasok tidak ditemukan.' });

  const qty = Math.round(Number(quantity));
  const actPrice = roundIdr(Number(actualUnitPrice));
  const stdPrice = roundIdr(Number(standardUnitPrice || actPrice));
  const totalAmt = roundIdr(actPrice * qty);
  const varianceRatio = stdPrice > 0 ? Math.abs(actPrice - stdPrice) / stdPrice : 0;
  const matchStatus = varianceRatio > 0.05 ? 'PRICE_VARIANCE_FLAG' : 'THREE_WAY_MATCHED';

  const id = `PO-${Date.now()}`;
  const poNumber = `PO-2026-${Date.now().toString().slice(-4)}`;
  const targetEntity = entityId && entityId !== 'ALL' ? entityId : budget.entity_id;

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO purchase_orders (id, po_number, pr_id, supplier_id, entity_id, cost_center_id, budget_id, description, standard_unit_price, actual_unit_price, quantity, total_amount, po_date, expected_delivery_date, gr_received_qty, invoiced_amount, match_status, status)
      VALUES (?, ?, null, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RELEASED')
    `).run(id, poNumber, supplierId, targetEntity, budget.cost_center_id, budgetId, String(description).trim(), stdPrice, actPrice, qty, totalAmt, poDate || new Date().toISOString().slice(0, 10), expectedDeliveryDate || new Date().toISOString().slice(0, 10), qty, totalAmt, matchStatus);

    db.prepare(`UPDATE budgets SET committed_amount = committed_amount + ? WHERE id = ?`).run(totalAmt, budgetId);
    db.prepare(`UPDATE suppliers SET total_spend_ytd_idr = total_spend_ytd_idr + ? WHERE id = ?`).run(totalAmt, supplierId);

    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at)
      VALUES (?, 'Budget', ?, ?, 'PurchaseOrder', ?, ?, 'COMMITS_BUDGET', '1:N', 'Budget -> Procurement', 'Data Input Module', ?)
    `).run(`REL-${Date.now()}-1`, budget.id, `${budget.budget_code} ${budget.name}`, id, `${poNumber} ${String(description).trim()}`, now);

    db.prepare(`
      INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at)
      VALUES (?, 'PurchaseOrder', ?, ?, 'Supplier', ?, ?, 'AWARDED_TO_SUPPLIER', 'N:1', 'Procurement -> Supplier', 'Data Input Module', ?)
    `).run(`REL-${Date.now()}-2`, id, `${poNumber} ${String(description).trim()}`, sup.id, sup.name, now);

    writeAuditLog({ actorRole, action: 'CREATE_PURCHASE_ORDER', objectType: 'PurchaseOrder', objectId: id, newValue: { poNumber, totalAmt, matchStatus }, reason: description });
    db.exec('COMMIT');
    res.status(201).json({ id, po_number: poNumber, match_status: matchStatus, total_amount: totalAmt });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err.message });
  }
});

// Fixed Assets: Create Fixed Asset
apiRouter.post('/fixed-assets/create', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { assetTag, name, category, entityId, costCenterId, acquisitionDate, acquisitionCost, residualValue, usefulLifeYears, taxUsefulLifeYears, depreciationMethod, conditionStatus } = req.body || {};
  if (!entityId || !costCenterId || !name || Number(acquisitionCost) <= 0) {
    return res.status(400).json({ error: 'Entitas, Cost Center, nama aset, dan biaya perolehan wajib diisi.' });
  }
  const cc = db.prepare(`SELECT id, code, name FROM cost_centers WHERE id = ?`).get(costCenterId) as any;
  if (!cc) return res.status(404).json({ error: 'Cost Center tidak ditemukan.' });

  const id = `AST-${Date.now()}`;
  const tag = String(assetTag || `FA-${Date.now().toString().slice(-5)}`).trim().toUpperCase();
  const method = ['STRAIGHT_LINE', 'DOUBLE_DECLINING', 'UNITS_OF_PRODUCTION'].includes(depreciationMethod) ? depreciationMethod : 'STRAIGHT_LINE';
  const cond = ['GOOD', 'FAIR', 'DEGRADED', 'CRITICAL'].includes(conditionStatus) ? conditionStatus : 'GOOD';

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO fixed_assets (id, asset_tag, qr_code, name, category, entity_id, cost_center_id, acquisition_date, acquisition_cost, residual_value, useful_life_years, tax_useful_life_years, depreciation_method, accumulated_depreciation, tax_accumulated_depreciation, impairment_loss, maintenance_cost_ytd, downtime_hours_ytd, condition_status, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, 'ACTIVE')
    `).run(id, tag, `QR:EIOS:${tag}`, String(name).trim(), String(category || 'Mesin & Peralatan').trim(), entityId, costCenterId, acquisitionDate || new Date().toISOString().slice(0, 10), roundIdr(Number(acquisitionCost)), roundIdr(Number(residualValue || 0)), Math.max(1, Number(usefulLifeYears || 8)), Math.max(1, Number(taxUsefulLifeYears || 8)), method, cond);

    db.prepare(`
      INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at)
      VALUES (?, 'CostCenter', ?, ?, 'FixedAsset', ?, ?, 'OPERATES_ASSET', '1:N', 'Cost -> Fixed Asset', 'Data Input Module', ?)
    `).run(`REL-${Date.now()}`, cc.id, `${cc.code} ${cc.name}`, id, String(name).trim(), new Date().toISOString());

    writeAuditLog({ actorRole, action: 'REGISTER_FIXED_ASSET', objectType: 'FixedAsset', objectId: id, newValue: { tag, name, acquisitionCost }, reason: `Kapitalisasi aset tetap ${name}` });
    db.exec('COMMIT');
    res.status(201).json({ id, asset_tag: tag });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err.message });
  }
});

// Treasury: Bank Account, Cash Forecast, Debt Facility
apiRouter.post('/treasury/bank-accounts', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { accountCode, bankName, accountNumberMasked, entityId, currency, balance, restrictedBalance, accountType } = req.body || {};
  if (!entityId || !bankName || !accountNumberMasked) {
    return res.status(400).json({ error: 'Entitas, nama bank, dan nomor rekening wajib diisi.' });
  }
  const ent = db.prepare(`SELECT id, name FROM legal_entities WHERE id = ?`).get(entityId) as any;
  if (!ent) return res.status(404).json({ error: 'Entitas hukum tidak ditemukan.' });

  const id = `BNK-${Date.now()}`;
  const code = String(accountCode || `BNK-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO bank_accounts (id, account_code, bank_name, account_number_masked, entity_id, currency, balance, restricted_balance, account_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, code, String(bankName).trim(), String(accountNumberMasked).trim(), entityId, String(currency || 'IDR').toUpperCase(), Number(balance || 0), Number(restrictedBalance || 0), String(accountType || 'OPERATING').trim());

    db.prepare(`
      INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at)
      VALUES (?, 'LegalEntity', ?, ?, 'BankAccount', ?, ?, 'MAINTAINS_BANK', '1:N', 'Organization -> Treasury', 'Data Input Module', ?)
    `).run(`REL-${Date.now()}`, ent.id, ent.name, id, `${bankName} (${code})`, new Date().toISOString());

    writeAuditLog({ actorRole, action: 'CREATE_BANK_ACCOUNT', objectType: 'BankAccount', objectId: id, reason: `Registrasi rekening ${bankName}` });
    db.exec('COMMIT');
    res.status(201).json({ id, account_code: code });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/treasury/cash-forecasts', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { periodLabel, entityId, projectedInflow, projectedOutflow, debtService, capexOutflow } = req.body || {};
  if (!entityId || !periodLabel) {
    return res.status(400).json({ error: 'Entitas dan label periode proyeksi kas wajib diisi.' });
  }
  const id = `CF-${Date.now()}`;
  try {
    db.prepare(`
      INSERT INTO cash_forecasts (id, period_label, entity_id, projected_inflow, projected_outflow, debt_service, capex_outflow)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, String(periodLabel).trim(), entityId, roundIdr(Number(projectedInflow || 0)), roundIdr(Number(projectedOutflow || 0)), roundIdr(Number(debtService || 0)), roundIdr(Number(capexOutflow || 0)));
    writeAuditLog({ actorRole, action: 'CREATE_CASH_FORECAST', objectType: 'CashForecast', objectId: id, reason: `Input proyeksi kas ${periodLabel}` });
    res.status(201).json({ id });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/treasury/debt-facilities', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { facilityCode, lender, entityId, principalIdr, interestRatePct, maturityDate, covenantDscrMin, currentDscr } = req.body || {};
  if (!entityId || !lender || Number(principalIdr) <= 0) {
    return res.status(400).json({ error: 'Entitas, nama kreditur, dan pokok fasilitas kredit wajib diisi.' });
  }
  const id = `DBT-${Date.now()}`;
  const code = String(facilityCode || `FAC-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
  const minDscr = Number(covenantDscrMin || 1.25);
  const curDscr = Number(currentDscr || 1.5);
  const status = curDscr >= minDscr ? 'COMPLIANT' : 'BREACH_WARNING';
  try {
    db.prepare(`
      INSERT INTO debt_facilities (id, facility_code, lender, entity_id, principal_idr, interest_rate_pct, maturity_date, covenant_dscr_min, current_dscr, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, code, String(lender).trim(), entityId, roundIdr(Number(principalIdr)), Number(interestRatePct || 8), maturityDate || '2028-12-31', minDscr, curDscr, status);
    writeAuditLog({ actorRole, action: 'CREATE_DEBT_FACILITY', objectType: 'DebtFacility', objectId: id, reason: `Input fasilitas kredit ${lender}` });
    res.status(201).json({ id, facility_code: code });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Tax Compliance: Tax Filing & Fiscal Reconciliation
apiRouter.post('/tax/filings', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { filingCode, entityId, taxType, periodCode, taxBaseIdr, taxAmountIdr, glReconciledIdr, dueDate } = req.body || {};
  if (!entityId || !taxType || !periodCode) {
    return res.status(400).json({ error: 'Entitas, jenis pajak, dan periode SPT wajib diisi.' });
  }
  const ent = db.prepare(`SELECT id, name FROM legal_entities WHERE id = ?`).get(entityId) as any;
  if (!ent) return res.status(404).json({ error: 'Entitas hukum tidak ditemukan.' });

  const id = `TXF-${Date.now()}`;
  const code = String(filingCode || `SPT-${taxType}-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO tax_filings (id, filing_code, entity_id, tax_type, period_code, tax_base_idr, tax_amount_idr, gl_reconciled_idr, rule_version, due_date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'v2.1', ?, 'PREPARED')
    `).run(id, code, entityId, String(taxType).trim(), String(periodCode).trim(), roundIdr(Number(taxBaseIdr || 0)), roundIdr(Number(taxAmountIdr || 0)), roundIdr(Number(glReconciledIdr ?? taxAmountIdr ?? 0)), dueDate || new Date().toISOString().slice(0, 10));

    db.prepare(`
      INSERT INTO object_relationships (id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, cardinality, domain_bridge, provenance, created_at)
      VALUES (?, 'LegalEntity', ?, ?, 'TaxFiling', ?, ?, 'FILES_TAX', '1:N', 'Organization -> Tax Indonesia', 'Data Input Module', ?)
    `).run(`REL-${Date.now()}`, ent.id, ent.name, id, code, new Date().toISOString());

    writeAuditLog({ actorRole, action: 'CREATE_TAX_FILING', objectType: 'TaxFiling', objectId: id, reason: `Input SPT Masa ${code}` });
    db.exec('COMMIT');
    res.status(201).json({ id, filing_code: code });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/tax/fiscal-reconciliations', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { entityId, periodCode, accountingProfit, permanentDifferences, temporaryDifferences, taxLossCarryforward, taxRatePct } = req.body || {};
  if (!entityId || !periodCode) {
    return res.status(400).json({ error: 'Entitas dan periode rekonsiliasi fiskal wajib diisi.' });
  }
  const id = `FSC-${Date.now()}`;
  try {
    db.prepare(`
      INSERT INTO fiscal_reconciliations (id, entity_id, period_code, accounting_profit, permanent_differences, temporary_differences, tax_loss_carryforward, tax_rate_pct)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, entityId, String(periodCode).trim(), roundIdr(Number(accountingProfit || 0)), roundIdr(Number(permanentDifferences || 0)), roundIdr(Number(temporaryDifferences || 0)), roundIdr(Number(taxLossCarryforward || 0)), Number(taxRatePct || 22));
    writeAuditLog({ actorRole, action: 'CREATE_FISCAL_RECONCILIATION', objectType: 'FiscalReconciliation', objectId: id, reason: `Input jembatan koreksi fiskal periode ${periodCode}` });
    res.status(201).json({ id });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Executive Intelligence: Create Insight
apiRouter.post('/executive/insights', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { title, domain, entityId, periodCode, severity, summary, rootCauseHypothesis, financialImpactIdr, operationalImpact, riskImpact, recommendation } = req.body || {};
  if (!entityId || !title || !summary || !recommendation) {
    return res.status(400).json({ error: 'Entitas, judul insight, ringkasan, dan rekomendasi wajib diisi.' });
  }
  const id = `INS-${Date.now()}`;
  const code = `EIC-INS-2026-${Date.now().toString().slice(-3)}`;
  const sev = ['CRITICAL', 'HIGH', 'MEDIUM', 'OPPORTUNITY'].includes(severity) ? severity : 'HIGH';
  try {
    db.prepare(`
      INSERT INTO executive_insights (id, insight_code, title, domain, entity_id, period_code, severity, summary, root_cause_hypothesis, supporting_evidence_json, financial_impact_idr, operational_impact, risk_impact, recommendation, confidence_pct, data_completeness_pct, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, 90, 95, 'NEW')
    `).run(id, code, String(title).trim(), String(domain || 'Cross-Domain').trim(), entityId, String(periodCode || '2026-12').trim(), sev, String(summary).trim(), String(rootCauseHypothesis || 'Analisis lintas domain dari input manajemen.').trim(), roundIdr(Number(financialImpactIdr || 0)), String(operationalImpact || '-').trim(), String(riskImpact || '-').trim(), String(recommendation).trim());
    writeAuditLog({ actorRole, action: 'CREATE_EXECUTIVE_INSIGHT', objectType: 'ExecutiveInsight', objectId: id, reason: title });
    res.status(201).json({ id, insight_code: code });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Batch Import (JSON array of domain records)
apiRouter.post('/input/import-batch', requireRoleWrite, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { targetType, records, idempotencyKey } = req.body || {};
  if (!targetType || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'Tipe objek tujuan dan array data (minimal 1 baris) wajib disediakan.' });
  }

  const key = String(idempotencyKey || `IMP-${targetType}-${Date.now()}`).trim();
  const dup = db.prepare(`SELECT id FROM ingestion_batches WHERE idempotency_key = ?`).get(key);
  if (dup) {
    return res.status(409).json({ error: `Idempotency Check: Batch dengan kunci '${key}' sudah pernah diproses.` });
  }

  let processed = 0;
  db.exec('BEGIN');
  try {
    for (let idx = 0; idx < records.length; idx++) {
      const r = records[idx] || {};
      const suffix = `${Date.now()}-${idx}`;
      if (targetType === 'legal_entities') {
        if (!r.code || !r.name) throw new Error(`Baris ${idx + 1}: code & name wajib diisi.`);
        db.prepare(`INSERT INTO legal_entities (id, code, name, entity_type, currency, npwp, status) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`).run(
          `ENT-${suffix}`,
          String(r.code).trim().toUpperCase(),
          String(r.name).trim(),
          r.entity_type === 'HOLDING' ? 'HOLDING' : 'SUBSIDIARY',
          String(r.currency || 'IDR').toUpperCase(),
          String(r.npwp || '-').trim()
        );
      } else if (targetType === 'suppliers') {
        if (!r.name) throw new Error(`Baris ${idx + 1}: name pemasok wajib diisi.`);
        db.prepare(`INSERT INTO suppliers (id, supplier_code, name, category, npwp, risk_rating, on_time_delivery_pct, contract_value_idr, total_spend_ytd_idr, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`).run(
          `SUP-${suffix}`,
          String(r.supplier_code || `SUP-${suffix.slice(-5)}`).toUpperCase(),
          String(r.name).trim(),
          String(r.category || 'Umum').trim(),
          String(r.npwp || '-').trim(),
          ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(r.risk_rating) ? r.risk_rating : 'LOW',
          Number(r.on_time_delivery_pct ?? 95),
          roundIdr(Number(r.contract_value_idr || 0)),
          roundIdr(Number(r.total_spend_ytd_idr || 0))
        );
      } else if (targetType === 'budgets') {
        if (!r.entity_id || !r.cost_center_id || !r.name) throw new Error(`Baris ${idx + 1}: entity_id, cost_center_id, dan name wajib diisi.`);
        db.prepare(`INSERT INTO budgets (id, budget_code, name, entity_id, cost_center_id, category, fiscal_year, version, owner_role, approved_amount, committed_amount, obligation_amount, actual_amount, forecast_eac, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'v1.0', ?, ?, 0, 0, ?, ?, 'APPROVED')`).run(
          `BUD-${suffix}`,
          String(r.budget_code || `BUD-${suffix.slice(-5)}`).toUpperCase(),
          String(r.name).trim(),
          String(r.entity_id),
          String(r.cost_center_id),
          ['OPEX', 'CAPEX', 'COGS', 'REVENUE'].includes(r.category) ? r.category : 'OPEX',
          Number(r.fiscal_year || 2026),
          actorRole,
          roundIdr(Number(r.approved_amount || 0)),
          roundIdr(Number(r.actual_amount || 0)),
          roundIdr(Number(r.forecast_eac || r.approved_amount || 0))
        );
      } else if (targetType === 'fixed_assets') {
        if (!r.entity_id || !r.cost_center_id || !r.name) throw new Error(`Baris ${idx + 1}: entity_id, cost_center_id, dan name aset wajib diisi.`);
        const tag = String(r.asset_tag || `FA-${suffix.slice(-5)}`).toUpperCase();
        db.prepare(`INSERT INTO fixed_assets (id, asset_tag, qr_code, name, category, entity_id, cost_center_id, acquisition_date, acquisition_cost, residual_value, useful_life_years, tax_useful_life_years, depreciation_method, accumulated_depreciation, tax_accumulated_depreciation, impairment_loss, maintenance_cost_ytd, downtime_hours_ytd, condition_status, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, 'ACTIVE')`).run(
          `AST-${suffix}`,
          tag,
          `QR:EIOS:${tag}`,
          String(r.name).trim(),
          String(r.category || 'Mesin & Peralatan').trim(),
          String(r.entity_id),
          String(r.cost_center_id),
          String(r.acquisition_date || new Date().toISOString().slice(0, 10)),
          roundIdr(Number(r.acquisition_cost || 0)),
          roundIdr(Number(r.residual_value || 0)),
          Math.max(1, Number(r.useful_life_years || 8)),
          Math.max(1, Number(r.tax_useful_life_years || 8)),
          ['STRAIGHT_LINE', 'DOUBLE_DECLINING', 'UNITS_OF_PRODUCTION'].includes(r.depreciation_method) ? r.depreciation_method : 'STRAIGHT_LINE',
          ['GOOD', 'FAIR', 'DEGRADED', 'CRITICAL'].includes(r.condition_status) ? r.condition_status : 'GOOD'
        );
      } else if (targetType === 'bank_accounts') {
        if (!r.entity_id || !r.bank_name) throw new Error(`Baris ${idx + 1}: entity_id dan bank_name wajib diisi.`);
        db.prepare(`INSERT INTO bank_accounts (id, account_code, bank_name, account_number_masked, entity_id, currency, balance, restricted_balance, account_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          `BNK-${suffix}`,
          String(r.account_code || `BNK-${suffix.slice(-4)}`).toUpperCase(),
          String(r.bank_name).trim(),
          String(r.account_number_masked || 'XXXX-0000').trim(),
          String(r.entity_id),
          String(r.currency || 'IDR').toUpperCase(),
          Number(r.balance || 0),
          Number(r.restricted_balance || 0),
          String(r.account_type || 'OPERATING').trim()
        );
      } else if (targetType === 'enterprise_risks') {
        if (!r.entity_id || !r.title) throw new Error(`Baris ${idx + 1}: entity_id dan title risiko wajib diisi.`);
        db.prepare(`INSERT INTO enterprise_risks (id, risk_code, title, category, entity_id, owner_role, likelihood, impact, control_effectiveness_pct, kri_name, kri_value, kri_threshold, mitigation_plan, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`).run(
          `RSK-${suffix}`,
          String(r.risk_code || `RSK-${suffix.slice(-4)}`).toUpperCase(),
          String(r.title).trim(),
          String(r.category || 'Operational Risk').trim(),
          String(r.entity_id),
          actorRole,
          Math.min(5, Math.max(1, Number(r.likelihood || 3))),
          Math.min(5, Math.max(1, Number(r.impact || 3))),
          Number(r.control_effectiveness_pct ?? 60),
          String(r.kri_name || 'Risk Index'),
          String(r.kri_value || 'Terpantau'),
          String(r.kri_threshold || '< Batas'),
          String(r.mitigation_plan || '-')
        );
      } else {
        throw new Error(`Target batch '${targetType}' belum didukung.`);
      }
      processed++;
    }

    const now = new Date().toISOString();
    const batchId = `BAT-${Date.now()}`;
    db.prepare(`
      INSERT INTO ingestion_batches (id, source_id, idempotency_key, records_processed, records_rejected, target_ontology_type, lineage_note, status, created_at)
      VALUES (?, 'DS-05', ?, ?, 0, ?, ?, 'PUBLISHED', ?)
    `).run(batchId, key, processed, targetType, `Batch Import -> Validasi Skema -> ${targetType}`, now);
    db.prepare(`UPDATE data_sources SET records_ingested = records_ingested + ?, last_sync_at = ? WHERE id = 'DS-05'`).run(processed, now);

    writeAuditLog({
      actorRole,
      action: 'BATCH_IMPORT_DATA',
      objectType: targetType,
      objectId: batchId,
      newValue: { recordsProcessed: processed, idempotencyKey: key },
      reason: `Impor batch ${processed} record ke ${targetType}`,
    });

    db.exec('COMMIT');
    res.status(201).json({ id: batchId, records_processed: processed, target_type: targetType });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 14. UNIVERSAL SYNTHETIC DATA GENERATOR & SIMULATION ENGINE ROUTES
// ---------------------------------------------------------------------------
function escapeCsvCell(val: unknown): string {
  let str = val === null || val === undefined ? '' : String(val);
  // Protect against Spreadsheet CSV Formula Injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeXmlCell(val: unknown): string {
  let str = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

apiRouter.get('/synthetic/overview', (_req: Request, res: Response) => {
  const datasets = db.prepare(`SELECT * FROM synthetic_datasets ORDER BY created_at DESC LIMIT 50`).all() as any[];
  const parsedDatasets = datasets.map((d) => ({
    ...d,
    counts: d.counts_json ? JSON.parse(d.counts_json) : {},
    validationReport: d.validation_report_json ? JSON.parse(d.validation_report_json) : null,
    benchmark: d.benchmark_json ? JSON.parse(d.benchmark_json) : null,
  }));

  const benchmarks = db.prepare(`SELECT * FROM synthetic_benchmarks ORDER BY created_at DESC LIMIT 30`).all();
  const scenarioRuns = db.prepare(`SELECT * FROM synthetic_scenario_runs ORDER BY created_at DESC LIMIT 20`).all().map((s: any) => ({
    ...s,
    params: JSON.parse(s.params_json),
    baselineMetrics: JSON.parse(s.baseline_metrics_json),
    simulatedMetrics: JSON.parse(s.simulated_metrics_json),
    timeSeries: JSON.parse(s.time_series_json),
  }));

  const activeCounts = countSyntheticRecords('SYN-');
  const completedDs = parsedDatasets.filter((d) => d.status === 'COMPLETED');
  const avgQualityScore = completedDs.length > 0
    ? roundFinancial(completedDs.reduce((acc, d) => acc + (d.quality_score || 0), 0) / completedDs.length, 1)
    : 0;

  const activeRunning = parsedDatasets.find((d) => d.status === 'RUNNING' || d.status === 'PAUSED');
  const liveJob = activeRunning ? getJobLiveStatus(activeRunning.id) : null;

  res.json({
    summary: {
      totalSyntheticRecords: activeCounts.total,
      tableBreakdown: activeCounts.byTable,
      datasetCount: parsedDatasets.length,
      completedCount: completedDs.length,
      latestStatus: parsedDatasets[0]?.status || 'IDLE',
      lastGeneratedAt: completedDs[0]?.completed_at || null,
      activeScenario: scenarioRuns[0]?.scenario_name || completedDs[0]?.scenario || 'BASE_CASE',
      avgQualityScore,
    },
    scenarioPresets: SCENARIO_PRESETS,
    datasets: parsedDatasets,
    benchmarks,
    scenarioRuns,
    liveJob,
  });
});

apiRouter.post('/synthetic/generate', (req: Request, res: Response) => {
  const body = req.body || {};
  const targetRecords = Math.min(2_000_000, Math.max(100, Number(body.targetRecords || 1000)));
  const domain = (['ALL_ENTERPRISE', 'FINANCE_ACCOUNTING', 'COST_BUDGET', 'PROCUREMENT_ASSETS', 'TREASURY_LEASE_TAX_RISK'].includes(body.domain)
    ? body.domain
    : 'ALL_ENTERPRISE') as SyntheticDomain;
  const industry = (['MANUFACTURING', 'RETAIL_ECOMMERCE', 'BANKING_FINANCE', 'LOGISTICS_SUPPLY_CHAIN', 'HEALTHCARE_EDUCATION', 'GENERAL_ENTERPRISE'].includes(body.industry)
    ? body.industry
    : 'MANUFACTURING') as SyntheticIndustry;
  const scenario = (['BASE_CASE', 'BULL_CASE', 'BEAR_CASE', 'STRESS_TEST', 'RECOVERY_CASE'].includes(body.scenario)
    ? body.scenario
    : 'BASE_CASE') as SyntheticScenario;
  const granularity = (['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'].includes(body.granularity)
    ? body.granularity
    : 'MONTHLY') as TimeGranularity;

  const job = startSyntheticGenerationJob({
    domain,
    industry,
    module: String(body.module || 'ALL'),
    targetRecords,
    seed: String(body.seed || 'EIOS-SEED-2026').trim(),
    scenario,
    dateStart: String(body.dateStart || '2026-01-01'),
    dateEnd: String(body.dateEnd || '2026-12-31'),
    granularity,
    mode: body.mode === 'APPEND' ? 'APPEND' : 'NEW',
  });

  res.status(202).json(job);
});

apiRouter.get('/synthetic/jobs/:id', (req: Request, res: Response) => {
  const status = getJobLiveStatus(req.params.id);
  if (!status) return res.status(404).json({ error: 'Job generasi sintetis tidak ditemukan.' });
  res.json(status);
});

apiRouter.post('/synthetic/jobs/:id/pause', (req: Request, res: Response) => {
  const ok = pauseSyntheticJob(req.params.id);
  if (!ok) return res.status(400).json({ error: 'Job tidak sedang berjalan atau tidak dapat dijeda.' });
  res.json({ ok: true, status: 'PAUSED' });
});

apiRouter.post('/synthetic/jobs/:id/resume', (req: Request, res: Response) => {
  const ok = resumeSyntheticJob(req.params.id);
  if (!ok) return res.status(400).json({ error: 'Job tidak dalam status PAUSED.' });
  res.json({ ok: true, status: 'RUNNING' });
});

apiRouter.post('/synthetic/jobs/:id/cancel', (req: Request, res: Response) => {
  const ok = cancelSyntheticJob(req.params.id);
  if (!ok) return res.status(400).json({ error: 'Job aktif tidak ditemukan untuk dibatalkan.' });
  res.json({ ok: true, status: 'CANCELLED' });
});

apiRouter.post('/synthetic/datasets/:id/regenerate', (req: Request, res: Response) => {
  const ds = db.prepare(`SELECT * FROM synthetic_datasets WHERE id = ?`).get(req.params.id) as any;
  if (!ds) return res.status(404).json({ error: 'Dataset sintetis tidak ditemukan.' });

  const job = startSyntheticGenerationJob({
    domain: ds.domain,
    industry: ds.industry,
    module: ds.module,
    targetRecords: ds.target_records,
    seed: ds.seed,
    scenario: ds.scenario,
    dateStart: ds.date_start,
    dateEnd: ds.date_end,
    granularity: ds.granularity,
    mode: 'NEW',
    versionOfDatasetId: ds.id,
  });

  res.status(202).json(job);
});

apiRouter.delete('/synthetic/datasets/:id', (req: Request, res: Response) => {
  try {
    const result = deleteSyntheticDataset(req.params.id);
    res.json({ ok: true, deletedRows: result.deletedRecords, deletedRecords: result.deletedRecords });
  } catch (err: any) {
    res.status(404).json({ error: err.message || 'Dataset tidak ditemukan.' });
  }
});

apiRouter.post('/synthetic/reset', requireAdminRole, (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const result = resetAllSyntheticSimulation();
  writeAuditLog({
    actorRole,
    action: 'RESET_SYNTHETIC_SIMULATION',
    objectType: 'SyntheticDataset',
    objectId: 'ALL_SYNTHETIC',
    newValue: { deletedSyntheticRows: result.deletedRecords },
    reason: 'Reset terisolasi seluruh data sintetis (data operasional asli tetap aman)',
  });
  res.json({ ok: true, deletedRows: result.deletedRecords, deletedRecords: result.deletedRecords });
});

apiRouter.post('/synthetic/validate', (req: Request, res: Response) => {
  const prefix = String(req.body?.idPrefix || 'SYN-');
  const report = validateSyntheticDataset(prefix);
  res.json(report);
});

apiRouter.post('/synthetic/scenarios/simulate', (req: Request, res: Response) => {
  const body = req.body || {};
  const scenarioName = (['BASE_CASE', 'BULL_CASE', 'BEAR_CASE', 'STRESS_TEST', 'RECOVERY_CASE'].includes(body.scenarioName)
    ? body.scenarioName
    : 'BASE_CASE') as SyntheticScenario;
  const result = runScenarioSimulation(scenarioName, body.customParams, {
    entityId: body.entityId,
    dateStart: body.dateStart,
    dateEnd: body.dateEnd,
  });
  res.json(result);
});

apiRouter.get('/synthetic/analytics', (req: Request, res: Response) => {
  const result = querySyntheticAnalytics({
    entityId: req.query.entityId ? String(req.query.entityId) : undefined,
    dateStart: req.query.dateStart ? String(req.query.dateStart) : undefined,
    dateEnd: req.query.dateEnd ? String(req.query.dateEnd) : undefined,
    category: req.query.category ? String(req.query.category) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
  });
  res.json(result);
});

apiRouter.get('/synthetic/datasets/:id/export', (req: Request, res: Response) => {
  const ds = db.prepare(`SELECT * FROM synthetic_datasets WHERE id = ?`).get(req.params.id) as any;
  if (!ds) return res.status(404).json({ error: 'Dataset tidak ditemukan.' });

  const format = String(req.query.format || 'csv').toLowerCase();
  const table = String(req.query.table || 'journal_entries');
  const limit = Math.min(50000, Math.max(10, Number(req.query.limit || 5000)));
  const likePrefix = `${ds.id_prefix}%`;

  const allowedTables: Record<string, string> = {
    journal_entries: `SELECT id, journal_no, entity_id, period_code, entry_date, journal_type, description, currency, total_debit, total_credit, status, source_module FROM journal_entries WHERE id LIKE ? ORDER BY entry_date DESC LIMIT ?`,
    ap_ar_invoices: `SELECT id, invoice_no, invoice_type, entity_id, counterparty_name, invoice_date, due_date, amount_idr, paid_idr, match_status, status FROM ap_ar_invoices WHERE id LIKE ? ORDER BY invoice_date DESC LIMIT ?`,
    purchase_orders: `SELECT id, po_number, supplier_id, entity_id, budget_id, description, standard_unit_price, actual_unit_price, quantity, total_amount, po_date, match_status, status FROM purchase_orders WHERE id LIKE ? ORDER BY po_date DESC LIMIT ?`,
    budgets: `SELECT id, budget_code, name, entity_id, category, fiscal_year, approved_amount, committed_amount, actual_amount, forecast_eac, status FROM budgets WHERE id LIKE ? LIMIT ?`,
    fixed_assets: `SELECT id, asset_tag, name, entity_id, acquisition_date, acquisition_cost, residual_value, useful_life_years, depreciation_method, accumulated_depreciation, maintenance_cost_ytd, downtime_hours_ytd, condition_status FROM fixed_assets WHERE id LIKE ? LIMIT ?`,
  };

  const sql = allowedTables[table] || allowedTables.journal_entries;
  const rows = db.prepare(sql).all(likePrefix, limit) as Record<string, unknown>[];
  const filenameBase = `${ds.dataset_code}_${table}`;

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.json"`);
    return res.send(JSON.stringify({
      warning: 'SYNTHETIC DATA — NOT REAL BUSINESS DATA',
      datasetCode: ds.dataset_code,
      seed: ds.seed,
      scenario: ds.scenario,
      industry: ds.industry,
      exportedTable: table,
      rowCount: rows.length,
      records: rows,
    }, null, 2));
  }

  if (format === 'xls' || format === 'excel') {
    const cols = rows.length > 0 ? Object.keys(rows[0]) : ['notice'];
    const headerRow = `<Row>${cols.map((c) => `<Cell><Data ss:Type="String">${escapeXmlCell(c)}</Data></Cell>`).join('')}</Row>`;
    const dataRows = rows.map((r) =>
      `<Row>${cols.map((c) => {
        const v = r[c];
        const isNum = typeof v === 'number' && Number.isFinite(v);
        return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXmlCell(v)}</Data></Cell>`;
      }).join('')}</Row>`
    ).join('\n');

    const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="SyntheticData">
  <Table>
   <Row><Cell><Data ss:Type="String">SYNTHETIC DATA — NOT REAL BUSINESS DATA (${escapeXmlCell(ds.dataset_code)})</Data></Cell></Row>
   ${headerRow}
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;
    res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xls"`);
    return res.send(xml);
  }

  // Default CSV
  const cols = rows.length > 0 ? Object.keys(rows[0]) : ['warning'];
  const csvLines = [
    `# SYNTHETIC DATA — NOT REAL BUSINESS DATA (${ds.dataset_code} | seed=${ds.seed})`,
    cols.map(escapeCsvCell).join(','),
    ...rows.map((r) => cols.map((c) => escapeCsvCell(r[c])).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.csv"`);
  return res.send(csvLines.join('\n'));
});

apiRouter.post('/synthetic/import', (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const { datasetName, targetTable, records, seed } = req.body || {};
  if (!Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'Array records JSON wajib diisi (minimal 1 baris).' });
  }

  const maxVer = (db.prepare(`SELECT COALESCE(MAX(version), 0) as mv FROM synthetic_datasets`).get() as { mv: number }).mv;
  const version = maxVer + 1;
  const prefix = `SYN-${String(version).padStart(4, '0')}-`;
  const dsId = `SYNDS-IMP-${Date.now()}`;
  const dsCode = `SYN-IMP-v${version}`;
  const now = new Date().toISOString();

  // Ensure an entity exists if database was clean
  let defaultEnt = db.prepare(`SELECT id FROM legal_entities LIMIT 1`).get() as { id: string } | undefined;
  let imported = 0;

  db.exec('BEGIN');
  try {
    if (!defaultEnt) {
      const entId = `${prefix}ENT-01`;
      db.prepare(`INSERT INTO legal_entities (id, code, name, entity_type, currency, npwp, status) VALUES (?, ?, 'PT Simulasi Impor (Synthetic)', 'HOLDING', 'IDR', '09.999.000.1-000.000', 'ACTIVE')`).run(entId, `${prefix.slice(4, 8)}ENT1`);
      defaultEnt = { id: entId };
    }

    const table = String(targetTable || 'ap_ar_invoices');
    if (table === 'ap_ar_invoices') {
      const ins = db.prepare(`INSERT INTO ap_ar_invoices (id, invoice_no, invoice_type, entity_id, counterparty_name, po_id, invoice_date, due_date, amount_idr, paid_idr, match_status, status) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`);
      records.slice(0, 10000).forEach((r: any, idx: number) => {
        const invId = `${prefix}IMP-INV-${idx + 1}`;
        const entId = r.entity_id && db.prepare(`SELECT id FROM legal_entities WHERE id = ?`).get(r.entity_id) ? r.entity_id : defaultEnt!.id;
        const baseNo = String(r.invoice_no || `INV-${idx + 1}`);
        const uniqueInvNo = `IMP${version}-${baseNo}`;
        ins.run(
          invId,
          uniqueInvNo,
          r.invoice_type === 'AP' ? 'AP' : 'AR',
          entId,
          String(r.counterparty_name || `Mitra Impor #${idx + 1}`),
          String(r.invoice_date || now.slice(0, 10)),
          String(r.due_date || now.slice(0, 10)),
          Math.max(1000, roundIdr(Number(r.amount_idr || 10_000_000))),
          Math.max(0, roundIdr(Number(r.paid_idr || 0))),
          String(r.match_status || 'MATCHED'),
          ['OPEN', 'PARTIAL', 'PAID'].includes(r.status) ? r.status : 'OPEN'
        );
        imported++;
      });
    } else if (table === 'suppliers') {
      const ins = db.prepare(`INSERT INTO suppliers (id, supplier_code, name, category, npwp, risk_rating, on_time_delivery_pct, contract_value_idr, total_spend_ytd_idr, status) VALUES (?, ?, ?, ?, '-', ?, ?, ?, ?, 'ACTIVE')`);
      records.slice(0, 10000).forEach((r: any, idx: number) => {
        const baseCode = String(r.supplier_code || `S-${idx + 1}`);
        ins.run(
          `${prefix}IMP-SUP-${idx + 1}`,
          `IMP${version}-${baseCode}`,
          String(r.name || `Vendor Impor #${idx + 1}`),
          String(r.category || 'Pemasok Umum'),
          ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(r.risk_rating) ? r.risk_rating : 'LOW',
          Number(r.on_time_delivery_pct ?? 92),
          roundIdr(Number(r.contract_value_idr || 50_000_000)),
          roundIdr(Number(r.total_spend_ytd_idr || 25_000_000))
        );
        imported++;
      });
    } else {
      throw new Error(`Impor sintetis mendukung tabel 'ap_ar_invoices' atau 'suppliers'.`);
    }

    db.prepare(`
      INSERT INTO synthetic_datasets (id, dataset_code, version, id_prefix, domain, industry, module, target_records, actual_records, counts_json, seed, scenario, date_start, date_end, granularity, status, progress_pct, processing_speed_rps, generation_ms, insertion_ms, quality_score, created_at, completed_at)
      VALUES (?, ?, ?, ?, 'IMPORTED_JSON', 'GENERAL_ENTERPRISE', ?, ?, ?, ?, ?, 'BASE_CASE', ?, ?, 'MONTHLY', 'COMPLETED', 100, ?, 1, 1, 95, ?, ?)
    `).run(dsId, dsCode, version, prefix, String(datasetName || table), imported, imported, JSON.stringify({ [table]: imported }), String(seed || 'JSON-IMPORT'), now.slice(0, 10), now.slice(0, 10), imported * 100, now, now);

    writeAuditLog({
      actorRole,
      action: 'IMPORT_SYNTHETIC_DATASET',
      objectType: 'SyntheticDataset',
      objectId: dsId,
      newValue: { imported, table, dsCode },
      reason: `Impor ${imported} record sintetis ke ${table}`,
    });

    db.exec('COMMIT');
    res.status(201).json({ id: dsId, datasetCode: dsCode, imported });
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err.message });
  }
});

apiRouter.post('/synthetic/tests/run', async (_req: Request, res: Response) => {
  try {
    const report = await runAutomatedAcceptanceSuite();
    res.json(report);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Gagal menjalankan automated acceptance suite.' });
  }
});
