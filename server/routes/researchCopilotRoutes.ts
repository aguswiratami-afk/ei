import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { writeAuditLog } from '../engines.ts';
import {
  createRateLimiter,
  requireRoleWrite,
  resolveValidatedRole,
  sanitizePromptInput,
} from '../middleware/security.ts';
import {
  buildResearchExportArtifact,
  classifyResearchIntent,
  createResearchProjectShell,
  executeMultiAgentResearchPipeline,
} from '../engines/researchCopilotEngine.ts';
import { retrieveGraphContextForQuery } from '../engines/economicOntologyEngine.ts';

export const researchCopilotRouter = Router();
const researchLimiter = createRateLimiter('ai-research-copilot', 15, 60_000);

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

// ---------------------------------------------------------------------------
// 1. AI GOVERNANCE, REGISTRY & TOOL LOGS
// ---------------------------------------------------------------------------

researchCopilotRouter.get('/governance', (_req: Request, res: Response) => {
  try {
    const agents = db.prepare(`SELECT * FROM ai_agent_registry ORDER BY category, agent_code`).all().map((a: any) => ({
      ...a,
      allowedTools: JSON.parse(a.allowed_tools_json || '[]'),
    }));
    const models = db.prepare(`SELECT * FROM ai_model_registry ORDER BY model_type, model_id`).all();
    const prompts = db.prepare(`SELECT * FROM ai_prompt_versions ORDER BY created_at DESC`).all();
    const recentToolLogs = db
      .prepare(`SELECT * FROM ai_tool_execution_logs ORDER BY created_at DESC LIMIT 40`)
      .all();

    const projects = db.prepare(`SELECT token_usage_json, status, review_status FROM ai_research_projects`).all() as any[];
    let totalTokensUsed = 0;
    for (const p of projects) {
      const tu = JSON.parse(p.token_usage_json || '{}');
      totalTokensUsed += Number(tu.totalTokens || 0);
    }

    res.json({
      agents,
      models,
      prompts,
      recentToolLogs,
      governanceSummary: {
        totalAgents: agents.length,
        totalModels: models.length,
        totalProjects: projects.length,
        completedProjects: projects.filter((p) => p.status === 'COMPLETED').length,
        approvedProjects: projects.filter((p) => p.review_status === 'APPROVED').length,
        totalTokensUsed,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat metadata AI Governance.' });
  }
});

// ---------------------------------------------------------------------------
// 2. RESEARCH PROJECTS & WORKSPACE CRUD + ASYNC EXECUTION
// ---------------------------------------------------------------------------

researchCopilotRouter.get('/projects', (_req: Request, res: Response) => {
  try {
    const rows = db
      .prepare(`
        SELECT
          p.*,
          (SELECT question_text FROM ai_research_questions q WHERE q.project_id = p.id ORDER BY q.sequence_no DESC LIMIT 1) AS latest_question,
          (SELECT COUNT(*) FROM ai_research_questions q WHERE q.project_id = p.id) AS question_count,
          (SELECT COUNT(*) FROM ai_research_evidence e WHERE e.project_id = p.id) AS evidence_count,
          (SELECT citation_coverage_pct FROM ai_research_reports r WHERE r.project_id = p.id ORDER BY r.version_no DESC LIMIT 1) AS citation_coverage_pct,
          (SELECT hallucination_check_status FROM ai_research_reports r WHERE r.project_id = p.id ORDER BY r.version_no DESC LIMIT 1) AS hallucination_check_status
        FROM ai_research_projects p
        ORDER BY p.updated_at DESC
      `)
      .all()
      .map((p: any) => ({
        ...p,
        tokenUsage: JSON.parse(p.token_usage_json || '{}'),
      }));

    res.json({ count: rows.length, projects: rows });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat daftar proyek riset.' });
  }
});

researchCopilotRouter.post('/projects', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const shell = createResearchProjectShell({
      question: String(req.body?.question || ''),
      title: req.body?.title ? String(req.body.title) : undefined,
      entityId: req.body?.entityId ? String(req.body.entityId) : 'ALL',
      countryIso3: req.body?.countryIso3 ? String(req.body.countryIso3) : 'IDN',
      regionCode: req.body?.regionCode ? String(req.body.regionCode) : 'IDN-NAT',
      actorRole,
    });
    res.status(201).json(shell);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membuat proyek riset.' });
  }
});

researchCopilotRouter.post('/query', requireRoleWrite, researchLimiter, async (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const body = req.body || {};
  const asyncMode = Boolean(body.asyncMode);

  try {
    const shell = createResearchProjectShell({
      question: String(body.question || ''),
      title: body.title ? String(body.title) : undefined,
      entityId: body.entityId ? String(body.entityId) : 'ALL',
      countryIso3: body.countryIso3 ? String(body.countryIso3) : 'IDN',
      regionCode: body.regionCode ? String(body.regionCode) : 'IDN-NAT',
      actorRole,
    });

    db.prepare(`UPDATE ai_research_projects SET status = 'RUNNING', updated_at = ? WHERE id = ?`).run(
      new Date().toISOString(),
      shell.projectId
    );

    if (asyncMode) {
      setImmediate(() => {
        executeMultiAgentResearchPipeline({
          projectId: shell.projectId,
          questionId: shell.questionId,
          questionText: shell.cleanQuestion,
          entityId: String(body.entityId || 'ALL'),
          countryIso3: shell.classification.countryIso3,
          regionCode: shell.classification.regionCode,
          actorRole,
        }).catch(() => {});
      });

      return res.status(202).json({
        projectId: shell.projectId,
        projectCode: shell.projectCode,
        status: 'RUNNING',
        classification: shell.classification,
      });
    }

    const result = await executeMultiAgentResearchPipeline({
      projectId: shell.projectId,
      questionId: shell.questionId,
      questionText: shell.cleanQuestion,
      entityId: String(body.entityId || 'ALL'),
      countryIso3: shell.classification.countryIso3,
      regionCode: shell.classification.regionCode,
      actorRole,
    });

    res.status(201).json({ ...result, projectCode: shell.projectCode, classification: shell.classification });
  } catch (err: any) {
    const msg = err?.message || 'Gagal menjalankan AI Economic Research Copilot.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : msg.includes('minimal') ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});

// ---------------------------------------------------------------------------
// 3. PROJECT DETAIL, TASKS, EVIDENCE, REPORT, CONTINUATION & EXPORT
// ---------------------------------------------------------------------------

researchCopilotRouter.get('/projects/:id', (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const project = db.prepare(`SELECT * FROM ai_research_projects WHERE id = ?`).get(id) as any;
    if (!project) return res.status(404).json({ error: 'Proyek riset tidak ditemukan.' });

    const questions = db.prepare(`SELECT * FROM ai_research_questions WHERE project_id = ? ORDER BY sequence_no ASC`).all(id);
    const planRow = db.prepare(`SELECT * FROM ai_research_plans WHERE project_id = ? ORDER BY version_no DESC LIMIT 1`).get(id) as any;
    const tasks = db.prepare(`SELECT * FROM ai_research_tasks WHERE project_id = ? ORDER BY created_at ASC`).all(id);
    const agentRuns = db
      .prepare(`
        SELECT r.*, a.agent_name, a.category
        FROM ai_agent_runs r
        JOIN ai_agent_registry a ON a.agent_code = r.agent_code
        WHERE r.project_id = ?
        ORDER BY r.execution_order ASC, r.created_at ASC
      `)
      .all(id)
      .map((r: any) => ({ ...r, findings: JSON.parse(r.findings_json || '{}'), assumptions: JSON.parse(r.assumptions_json || '[]') }));

    const evidence = db.prepare(`SELECT * FROM ai_research_evidence WHERE project_id = ? ORDER BY created_at ASC`).all(id);
    const claims = db.prepare(`SELECT * FROM ai_research_claims WHERE project_id = ? ORDER BY claim_code ASC`).all(id);
    const citations = db.prepare(`SELECT * FROM ai_research_citations WHERE project_id = ?`).all(id);
    const reportRow = db.prepare(`SELECT * FROM ai_research_reports WHERE project_id = ? ORDER BY version_no DESC LIMIT 1`).get(id) as any;
    const versions = db.prepare(`SELECT * FROM ai_research_versions WHERE project_id = ? ORDER BY created_at DESC`).all(id);
    const annotations = db.prepare(`SELECT * FROM ai_research_annotations WHERE project_id = ? ORDER BY created_at DESC`).all(id);
    const toolLogs = db.prepare(`SELECT * FROM ai_tool_execution_logs WHERE project_id = ? ORDER BY created_at DESC`).all(id);

    const latestQ = (questions[questions.length - 1] as any)?.question_text || project.title;
    const graphContext = retrieveGraphContextForQuery(latestQ, 10);

    res.json({
      project: { ...project, tokenUsage: JSON.parse(project.token_usage_json || '{}') },
      questions,
      plan: planRow ? { ...planRow, stages: JSON.parse(planRow.stages_json || '[]') } : null,
      tasks,
      agentRuns,
      evidence,
      claims,
      citations,
      report: reportRow ? { ...reportRow, sections: JSON.parse(reportRow.report_json || '{}') } : null,
      versions,
      annotations,
      toolLogs,
      graphContext,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat detail proyek riset.' });
  }
});

researchCopilotRouter.get('/projects/:id/tasks', (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const planRow = db.prepare(`SELECT * FROM ai_research_plans WHERE project_id = ? ORDER BY version_no DESC LIMIT 1`).get(id) as any;
    const tasks = db.prepare(`SELECT * FROM ai_research_tasks WHERE project_id = ? ORDER BY created_at ASC`).all(id);
    const agentRuns = db.prepare(`SELECT * FROM ai_agent_runs WHERE project_id = ? ORDER BY execution_order ASC`).all(id);
    const toolLogs = db.prepare(`SELECT * FROM ai_tool_execution_logs WHERE project_id = ? ORDER BY created_at DESC`).all(id);
    res.json({
      projectId: id,
      stages: planRow ? JSON.parse(planRow.stages_json || '[]') : [],
      tasks,
      agentRuns,
      toolLogs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat tasks proyek riset.' });
  }
});

researchCopilotRouter.get('/projects/:id/evidence', (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const evidence = db.prepare(`SELECT * FROM ai_research_evidence WHERE project_id = ? ORDER BY created_at ASC`).all(id);
    const claims = db.prepare(`SELECT * FROM ai_research_claims WHERE project_id = ? ORDER BY claim_code ASC`).all(id);
    const citations = db.prepare(`SELECT * FROM ai_research_citations WHERE project_id = ?`).all(id);
    res.json({ projectId: id, evidence, claims, citations });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat evidence & sitasi.' });
  }
});

researchCopilotRouter.get('/projects/:id/report', (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const reportRow = db.prepare(`SELECT * FROM ai_research_reports WHERE project_id = ? ORDER BY version_no DESC LIMIT 1`).get(id) as any;
    if (!reportRow) return res.status(404).json({ error: 'Laporan riset belum tersedia.' });
    const versions = db.prepare(`SELECT * FROM ai_research_versions WHERE project_id = ? ORDER BY created_at DESC`).all(id);
    res.json({
      ...reportRow,
      sections: JSON.parse(reportRow.report_json || '{}'),
      versions,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat laporan riset.' });
  }
});

researchCopilotRouter.post('/projects/:id/continue', requireRoleWrite, researchLimiter, async (req: Request, res: Response) => {
  const actorRole = getActorRole(req);
  const projectId = String(req.params.id);
  const followUp = String(req.body?.question || '').trim();
  const asyncMode = Boolean(req.body?.asyncMode);

  try {
    const project = db.prepare(`SELECT * FROM ai_research_projects WHERE id = ?`).get(projectId) as any;
    if (!project) return res.status(404).json({ error: 'Proyek riset tidak ditemukan.' });

    const { cleaned: cleanFollowUp } = sanitizePromptInput(followUp);
    if (!cleanFollowUp || cleanFollowUp.length < 5) {
      return res.status(400).json({ error: 'Pertanyaan lanjutan minimal 5 karakter.' });
    }

    const qCount = (db.prepare(`SELECT COUNT(*) as cnt FROM ai_research_questions WHERE project_id = ?`).get(projectId) as { cnt: number }).cnt;
    const latestReport = db.prepare(`SELECT version_no, report_json FROM ai_research_reports WHERE project_id = ? ORDER BY version_no DESC LIMIT 1`).get(projectId) as any;
    const nextVersionNo = (latestReport?.version_no || 1) + 1;
    const priorSummary = latestReport ? JSON.parse(latestReport.report_json).executiveSummary : project.title;

    const classification = classifyResearchIntent(cleanFollowUp, project.country_iso3, project.region_code);
    const questionId = `RQ-${Date.now()}-${qCount + 1}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO ai_research_questions (id, project_id, sequence_no, question_text, intent_classification, target_domains_json, asked_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(questionId, projectId, qCount + 1, cleanFollowUp, classification.intentClassification, JSON.stringify(classification.targetDomains), actorRole, now);

    db.prepare(`UPDATE ai_research_projects SET status = 'RUNNING', progress_pct = 15, updated_at = ? WHERE id = ?`).run(now, projectId);

    if (asyncMode) {
      setImmediate(() => {
        executeMultiAgentResearchPipeline({
          projectId,
          questionId,
          questionText: cleanFollowUp,
          entityId: project.entity_id,
          countryIso3: project.country_iso3,
          regionCode: project.region_code,
          actorRole,
          priorSummaryContext: priorSummary,
          versionNo: nextVersionNo,
        }).catch(() => {});
      });

      return res.status(202).json({ projectId, questionId, versionNo: nextVersionNo, status: 'RUNNING' });
    }

    const result = await executeMultiAgentResearchPipeline({
      projectId,
      questionId,
      questionText: cleanFollowUp,
      entityId: project.entity_id,
      countryIso3: project.country_iso3,
      regionCode: project.region_code,
      actorRole,
      priorSummaryContext: priorSummary,
      versionNo: nextVersionNo,
    });

    res.json(result);
  } catch (err: any) {
    const msg = err?.message || 'Gagal melanjutkan proyek riset.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

researchCopilotRouter.post('/projects/:id/annotations', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const projectId = String(req.params.id);
    const project = db.prepare(`SELECT id FROM ai_research_projects WHERE id = ?`).get(projectId);
    if (!project) return res.status(404).json({ error: 'Proyek riset tidak ditemukan.' });

    const annType = ['ANALYST_NOTE', 'REVIEW_SIGNOFF', 'FOLLOW_UP_TASK', 'ASSUMPTION_OVERRIDE'].includes(req.body?.annotationType)
      ? req.body.annotationType
      : 'ANALYST_NOTE';
    const content = String(req.body?.content || '').trim();
    if (!content) return res.status(400).json({ error: 'Isi anotasi atau keputusan review wajib diisi.' });

    const id = `RANN-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO ai_research_annotations (id, project_id, annotation_type, content, status, author_role, created_at)
      VALUES (?, ?, ?, ?, 'OPEN', ?, ?)
    `).run(id, projectId, annType, content, actorRole, now);

    if (annType === 'REVIEW_SIGNOFF') {
      const nextReview = req.body?.reviewDecision === 'REVISION_REQUESTED' ? 'REVISION_REQUESTED' : 'APPROVED';
      db.prepare(`UPDATE ai_research_projects SET review_status = ?, updated_at = ? WHERE id = ?`).run(nextReview, now, projectId);
      writeAuditLog({
        actorRole,
        action: 'AI_RESEARCH_HUMAN_REVIEW',
        objectType: 'AIResearchProject',
        objectId: projectId,
        newValue: { reviewStatus: nextReview, content },
        reason: 'Persetujuan Human-in-the-Loop atas laporan riset AI',
      });
    }

    res.status(201).json({ id, projectId, annotationType: annType, content, authorRole: actorRole, createdAt: now });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menyimpan anotasi riset.' });
  }
});

researchCopilotRouter.post('/projects/:id/export', (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const fmt = (['markdown', 'pdf', 'docx'].includes(String(req.body?.format || '').toLowerCase())
      ? String(req.body?.format).toLowerCase()
      : 'markdown') as 'markdown' | 'pdf' | 'docx';
    const artifact = buildResearchExportArtifact(id, fmt);
    res.json(artifact);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mengekspor laporan riset.' });
  }
});
