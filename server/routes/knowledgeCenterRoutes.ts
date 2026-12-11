import { Router, Request, Response } from 'express';
import { db } from '../db.ts';
import { writeAuditLog } from '../engines.ts';
import {
  createRateLimiter,
  requireRoleWrite,
  resolveValidatedRole,
} from '../middleware/security.ts';
import {
  assertSafeResearchUrl,
  ingestAndProcessDocument,
  lookupDoiMetadata,
} from '../engines/documentIntelligenceEngine.ts';
import {
  canRoleAccessClassification,
  compareResearchStudies,
  computeLiteratureMappings,
  hybridSemanticSearch,
  logDocumentAccess,
  verifyResearchGap,
} from '../engines/knowledgeSearchAndReviewEngine.ts';
import {
  askKnowledgeCopilot,
  buildPublicationExport,
  CitationStyle,
  getCitationsAndNetwork,
  runNotebookExperiment,
  syncDocumentKnowledgeToOntology,
} from '../engines/knowledgePublicationAndGraphEngine.ts';
import { buildDeterministicVector } from '../seedKnowledgeCenter.ts';

export const knowledgeCenterRouter = Router();
const copilotLimiter = createRateLimiter('knowledge-copilot', 15, 60_000);

function getActorRole(req: Request): string {
  return resolveValidatedRole(req).role;
}

// ---------------------------------------------------------------------------
// 1. RESEARCH OVERVIEW & INSTITUTIONS DIRECTORY
// ---------------------------------------------------------------------------

knowledgeCenterRouter.get('/overview', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const allDocs = db.prepare(`SELECT * FROM research_documents WHERE soft_deleted = 0 ORDER BY created_at DESC`).all() as any[];
    const docs = allDocs.filter((d) => canRoleAccessClassification(actorRole, d.access_classification));

    const collections = db.prepare(`SELECT * FROM research_collections WHERE soft_deleted = 0 ORDER BY collection_code`).all();
    const institutions = db.prepare(`SELECT * FROM research_institutions ORDER BY reliability_score DESC, short_name`).all();
    const notebooks = db.prepare(`SELECT id, notebook_code, title, status FROM research_notebooks WHERE status = 'ACTIVE'`).all();
    const reviews = db.prepare(`SELECT id, review_code, title, status, workflow_step FROM literature_reviews ORDER BY updated_at DESC`).all();
    const gaps = db.prepare(`SELECT * FROM research_gaps ORDER BY created_at DESC`).all() as any[];
    const citations = db.prepare(`SELECT COUNT(*) as cnt FROM research_citations_library`).get() as { cnt: number };
    const citationEdges = db.prepare(`SELECT COUNT(*) as cnt FROM citation_relationships`).get() as { cnt: number };
    const recentAccess = db.prepare(`SELECT * FROM research_access_logs ORDER BY created_at DESC LIMIT 12`).all();

    const mappings = computeLiteratureMappings();

    res.json({
      kpis: {
        totalDocuments: docs.length,
        academicPapers: docs.filter((d) => d.research_track === 'ACADEMIC').length,
        institutionalReports: docs.filter((d) => d.research_track === 'INSTITUTIONAL').length,
        internalStudies: docs.filter((d) => d.research_track === 'INTERNAL').length,
        collectionsCount: collections.length,
        pendingVerification: docs.filter((d) => d.verification_status !== 'VERIFIED').length,
        activeNotebooks: notebooks.length,
        totalCitations: citations.cnt,
        citationEdges: citationEdges.cnt,
        candidateGaps: gaps.length,
        verifiedGaps: gaps.filter((g) => g.verification_status === 'RESEARCHER_VERIFIED').length,
      },
      distributions: mappings,
      collections,
      institutions,
      recentDocuments: docs.slice(0, 6).map((d) => ({
        id: d.id,
        docCode: d.doc_code,
        title: d.title,
        institutionName: d.institution_name,
        publicationYear: d.publication_year,
        publicationType: d.publication_type,
        researchTrack: d.research_track,
        verificationStatus: d.verification_status,
        accessClassification: d.access_classification,
      })),
      recentGaps: gaps.slice(0, 5),
      activeReviews: reviews,
      recentAccessLogs: recentAccess,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat ringkasan Research & Knowledge Center.' });
  }
});

knowledgeCenterRouter.get('/institutions', (_req: Request, res: Response) => {
  try {
    const institutions = db.prepare(`
      SELECT i.*, (SELECT COUNT(*) FROM research_documents d WHERE d.institution_id = i.id AND d.soft_deleted = 0) as doc_count
      FROM research_institutions i
      ORDER BY i.institution_type, i.short_name
    `).all();
    res.json({ institutions });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat direktori institusi.' });
  }
});

knowledgeCenterRouter.get('/collections', (_req: Request, res: Response) => {
  try {
    const collections = db.prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM research_documents d WHERE d.collection_id = c.id AND d.soft_deleted = 0) as doc_count
      FROM research_collections c
      WHERE c.soft_deleted = 0
      ORDER BY c.collection_code
    `).all();
    res.json({ collections });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat koleksi riset.' });
  }
});

knowledgeCenterRouter.post('/collections', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Nama koleksi wajib diisi.' });
    const id = `COL-${Date.now()}`;
    const code = `COL-${String(Math.floor(10 + Math.random() * 89))}`;
    const now = new Date().toISOString();
    const cls = ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'].includes(String(req.body?.accessClassification || ''))
      ? String(req.body.accessClassification)
      : 'INTERNAL';
    db.prepare(`
      INSERT INTO research_collections (id, collection_code, name, description, access_classification, owner_role, entity_id, soft_deleted, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'ALL', 0, ?, ?)
    `).run(id, code, name, String(req.body?.description || name), cls, actorRole, now, now);
    res.status(201).json({ id, collectionCode: code, name, accessClassification: cls });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membuat koleksi.' });
  }
});

// ---------------------------------------------------------------------------
// 2. RESEARCH LIBRARY, ACADEMIC EXPLORER & DOCUMENT INTELLIGENCE
// ---------------------------------------------------------------------------

knowledgeCenterRouter.get('/documents', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const track = String(req.query.track || 'ALL').toUpperCase();
    const country = String(req.query.country || 'ALL').toUpperCase();
    const status = String(req.query.status || 'ALL').toUpperCase();
    const collectionId = String(req.query.collectionId || 'ALL');
    const q = String(req.query.q || '').trim().toLowerCase();

    const where = [`d.soft_deleted = 0`];
    const params: any[] = [];
    if (track !== 'ALL') {
      where.push(`d.research_track = ?`);
      params.push(track);
    }
    if (country !== 'ALL') {
      where.push(`d.country_iso3 = ?`);
      params.push(country);
    }
    if (status !== 'ALL') {
      where.push(`d.verification_status = ?`);
      params.push(status);
    }
    if (collectionId !== 'ALL') {
      where.push(`d.collection_id = ?`);
      params.push(collectionId);
    }
    if (q) {
      where.push(`(LOWER(d.title) LIKE ? OR LOWER(d.abstract) LIKE ? OR LOWER(d.research_topic) LIKE ? OR LOWER(d.methodology) LIKE ?)`);
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const rows = db.prepare(`
      SELECT d.*,
        (SELECT COUNT(*) FROM research_variables v WHERE v.document_id = d.id) as variable_count,
        (SELECT COUNT(*) FROM research_findings f WHERE f.document_id = d.id) as finding_count,
        (SELECT COUNT(*) FROM document_tables t WHERE t.document_id = d.id) as table_count
      FROM research_documents d
      WHERE ${where.join(' AND ')}
      ORDER BY d.publication_year DESC, d.updated_at DESC
    `).all(...params) as any[];

    const filtered = rows
      .filter((d) => canRoleAccessClassification(actorRole, d.access_classification))
      .map((d) => ({
        ...d,
        authors: JSON.parse(d.authors_json || '[]'),
        keywords: JSON.parse(d.keywords_json || '[]'),
        structuredSummary: JSON.parse(d.structured_summary_json || '{}'),
        academicStructure: JSON.parse(d.academic_structure_json || '{}'),
      }));

    res.json({ count: filtered.length, documents: filtered });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat daftar dokumen penelitian.' });
  }
});

knowledgeCenterRouter.get('/documents/:id', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const id = String(req.params.id);
    const doc = db.prepare(`SELECT * FROM research_documents WHERE id = ? AND soft_deleted = 0`).get(id) as any;
    if (!doc) return res.status(404).json({ error: 'Dokumen penelitian tidak ditemukan.' });

    if (!canRoleAccessClassification(actorRole, doc.access_classification)) {
      logDocumentAccess(id, 'VIEW_DOCUMENT_DENIED', actorRole, doc.access_classification, false, `Peran ${actorRole} ditolak mengakses klasifikasi ${doc.access_classification}`);
      return res.status(403).json({
        error: `Akses ditolak: dokumen berklasifikasi ${doc.access_classification} memerlukan peran berotorisasi lebih tinggi.`,
      });
    }

    logDocumentAccess(id, 'VIEW_DOCUMENT', actorRole, doc.access_classification, true, `Membaca detail dokumen ${doc.doc_code}`);

    const sections = db.prepare(`SELECT * FROM document_sections WHERE document_id = ? ORDER BY section_order`).all(id);
    const tables = db.prepare(`SELECT * FROM document_tables WHERE document_id = ? ORDER BY table_index`).all(id).map((t: any) => ({
      ...t,
      headers: JSON.parse(t.headers_json || '[]'),
      rows: JSON.parse(t.rows_json || '[]'),
    }));
    const figures = db.prepare(`SELECT * FROM document_figures WHERE document_id = ? ORDER BY figure_index`).all(id);
    const variables = db.prepare(`SELECT * FROM research_variables WHERE document_id = ? ORDER BY id`).all(id);
    const findings = db.prepare(`SELECT * FROM research_findings WHERE document_id = ? ORDER BY finding_code`).all(id);
    const methodologies = db.prepare(`SELECT * FROM research_methodologies WHERE document_id = ?`).all(id);
    const evidenceClaims = db.prepare(`SELECT * FROM research_evidence_claims WHERE document_id = ?`).all(id);
    const extractions = db.prepare(`SELECT * FROM document_extractions WHERE document_id = ? ORDER BY created_at DESC`).all(id);
    const versions = db.prepare(`SELECT * FROM document_versions WHERE document_id = ? ORDER BY version_no DESC`).all(id);
    const notes = db.prepare(`SELECT * FROM research_notes WHERE document_id = ? ORDER BY created_at DESC`).all(id);
    const citationRow = db.prepare(`SELECT * FROM research_citations_library WHERE document_id = ?`).get(id);

    res.json({
      document: {
        ...doc,
        authors: JSON.parse(doc.authors_json || '[]'),
        keywords: JSON.parse(doc.keywords_json || '[]'),
        structuredSummary: JSON.parse(doc.structured_summary_json || '{}'),
        academicStructure: JSON.parse(doc.academic_structure_json || '{}'),
      },
      sections,
      tables,
      figures,
      variables,
      findings,
      methodologies,
      evidenceClaims,
      extractions,
      versions,
      notes,
      citation: citationRow,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat detail dokumen.' });
  }
});

knowledgeCenterRouter.post('/documents/lookup-doi', async (req: Request, res: Response) => {
  try {
    const meta = await lookupDoiMetadata(String(req.body?.doi || ''));
    res.json(meta);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mengambil metadata DOI.' });
  }
});

knowledgeCenterRouter.post('/documents/upload', requireRoleWrite, async (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const result = await ingestAndProcessDocument({
      title: String(body.title || body.fileName || ''),
      authors: Array.isArray(body.authors)
        ? body.authors
        : String(body.authors || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      institutionName: body.institutionName,
      institutionId: body.institutionId,
      publicationYear: body.publicationYear ? Number(body.publicationYear) : undefined,
      publicationType: body.publicationType,
      researchTrack: body.researchTrack,
      doi: body.doi || null,
      issnIsbn: body.issnIsbn || null,
      sourceUrl: body.sourceUrl || null,
      researchDomain: body.researchDomain,
      researchTopic: body.researchTopic,
      countryIso3: body.countryIso3,
      economicSector: body.economicSector,
      industryCode: body.industryCode,
      methodology: body.methodology,
      dataPeriod: body.dataPeriod,
      language: body.language,
      abstract: body.abstract,
      keywords: Array.isArray(body.keywords)
        ? body.keywords
        : String(body.keywords || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      collectionId: body.collectionId || null,
      accessClassification: body.accessClassification,
      copyrightLicense: body.copyrightLicense,
      fileName: body.fileName,
      mimeType: body.mimeType,
      base64Content: body.base64Content,
      textContent: body.textContent,
      runAiExtraction: Boolean(body.runAiExtraction),
      actorRole,
      entityId: body.entityId || 'ALL',
    });
    res.status(result.duplicateDetected ? 200 : 201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal memproses dokumen.' });
  }
});

knowledgeCenterRouter.post('/documents/bulk-upload', requireRoleWrite, async (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const items = Array.isArray(req.body?.documents) ? req.body.documents.slice(0, 20) : [];
    if (items.length === 0) return res.status(400).json({ error: 'Daftar dokumen bulk upload kosong.' });

    const results: any[] = [];
    for (const item of items) {
      try {
        const r = await ingestAndProcessDocument({ ...item, actorRole });
        results.push({ title: item.title || item.fileName, status: r.duplicateDetected ? 'DUPLICATE' : 'INGESTED', ...r });
      } catch (e: any) {
        results.push({ title: item.title || item.fileName, status: 'FAILED', error: e?.message });
      }
    }
    res.status(201).json({ processed: results.length, results });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal memproses bulk upload.' });
  }
});

knowledgeCenterRouter.post('/documents/import-url', requireRoleWrite, async (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const safeUrl = assertSafeResearchUrl(String(req.body?.url || ''));
    const resp = await fetch(safeUrl.toString(), {
      headers: { 'User-Agent': 'EIOS-KnowledgeCenter/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return res.status(400).json({ error: `Gagal mengunduh URL sumber (HTTP ${resp.status}).` });
    }
    const contentType = resp.headers.get('content-type') || 'text/plain';
    let textContent = '';
    let base64Content: string | undefined;
    if (contentType.includes('pdf')) {
      const buf = Buffer.from(await resp.arrayBuffer());
      base64Content = buf.toString('base64');
    } else {
      const rawHtmlOrText = await resp.text();
      textContent = rawHtmlOrText.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 35000);
    }

    const result = await ingestAndProcessDocument({
      title: String(req.body?.title || safeUrl.hostname + safeUrl.pathname.slice(0, 40)),
      sourceUrl: safeUrl.toString(),
      institutionName: req.body?.institutionName || safeUrl.hostname,
      publicationYear: Number(req.body?.publicationYear || new Date().getFullYear()),
      researchDomain: req.body?.researchDomain || 'Institutional Economic Research',
      fileName: contentType.includes('pdf') ? 'imported.pdf' : 'imported.txt',
      mimeType: contentType,
      base64Content,
      textContent,
      runAiExtraction: Boolean(req.body?.runAiExtraction),
      actorRole,
    });
    res.status(result.duplicateDetected ? 200 : 201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mengimpor dokumen dari URL.' });
  }
});

knowledgeCenterRouter.patch('/documents/:id', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const id = String(req.params.id);
    const doc = db.prepare(`SELECT * FROM research_documents WHERE id = ? AND soft_deleted = 0`).get(id) as any;
    if (!doc) return res.status(404).json({ error: 'Dokumen tidak ditemukan.' });

    const title = req.body?.title ? String(req.body.title).trim() : doc.title;
    const abstract = req.body?.abstract ? String(req.body.abstract).trim() : doc.abstract;
    const methodology = req.body?.methodology ? String(req.body.methodology).trim() : doc.methodology;
    const researchDomain = req.body?.researchDomain ? String(req.body.researchDomain).trim() : doc.research_domain;
    const verificationStatus = ['VERIFIED', 'PENDING', 'NEEDS_REVIEW', 'FLAGGED'].includes(String(req.body?.verificationStatus || ''))
      ? String(req.body.verificationStatus)
      : doc.verification_status;
    const accessClassification = ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'].includes(String(req.body?.accessClassification || ''))
      ? String(req.body.accessClassification)
      : doc.access_classification;

    const nextVer = Number(doc.doc_version || 1) + 1;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE research_documents
      SET title = ?, abstract = ?, methodology = ?, research_domain = ?, verification_status = ?, access_classification = ?, doc_version = ?, updated_at = ?
      WHERE id = ?
    `).run(title, abstract, methodology, researchDomain, verificationStatus, accessClassification, nextVer, now, id);

    db.prepare(`
      INSERT INTO document_versions (id, document_id, version_no, change_summary, duplicate_hash, metadata_snapshot_json, created_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(`DVER-${Date.now()}`, id, nextVer, String(req.body?.changeSummary || 'Metadata & verification update'), doc.duplicate_hash, JSON.stringify({ title, methodology, verificationStatus }), actorRole, now);

    const { vector, topTerms } = buildDeterministicVector(`${title} ${abstract} ${doc.full_text}`);
    db.prepare(`UPDATE document_embeddings SET vector_json = ?, lexical_terms_json = ?, updated_at = ? WHERE document_id = ?`)
      .run(JSON.stringify(vector), JSON.stringify(topTerms), now, id);

    writeAuditLog({
      actorRole,
      action: 'UPDATE_RESEARCH_DOCUMENT',
      objectType: 'ResearchDocument',
      objectId: id,
      previousValue: { title: doc.title, verification_status: doc.verification_status },
      newValue: { title, verification_status: verificationStatus, docVersion: nextVer },
      reason: 'Pembaruan metadata dokumen penelitian & riwayat versi',
    });

    res.json({ ok: true, id, docVersion: nextVer, verificationStatus });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal memperbarui dokumen.' });
  }
});

knowledgeCenterRouter.delete('/documents/:id', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const id = String(req.params.id);
    const doc = db.prepare(`SELECT id, doc_code FROM research_documents WHERE id = ? AND soft_deleted = 0`).get(id) as any;
    if (!doc) return res.status(404).json({ error: 'Dokumen tidak ditemukan.' });

    db.prepare(`UPDATE research_documents SET soft_deleted = 1, updated_at = ? WHERE id = ?`).run(new Date().toISOString(), id);
    writeAuditLog({
      actorRole,
      action: 'SOFT_DELETE_RESEARCH_DOCUMENT',
      objectType: 'ResearchDocument',
      objectId: id,
      reason: `Soft deletion dokumen ${doc.doc_code}`,
    });
    res.json({ ok: true, id, softDeleted: true });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menghapus dokumen.' });
  }
});

knowledgeCenterRouter.post('/documents/:id/sync-ontology', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const out = syncDocumentKnowledgeToOntology(String(req.params.id), actorRole);
    res.json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menyinkronkan pengetahuan dokumen ke Ontology Graph.' });
  }
});

// ---------------------------------------------------------------------------
// 3. SEMANTIC SEARCH & MULTI-STUDY COMPARISON
// ---------------------------------------------------------------------------

knowledgeCenterRouter.post('/search', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const body = req.body || {};
    const out = hybridSemanticSearch({
      query: String(body.query || ''),
      actorRole,
      countryIso3: body.countryIso3,
      researchDomain: body.researchDomain,
      methodology: body.methodology,
      industryCode: body.industryCode,
      institutionId: body.institutionId,
      yearFrom: body.yearFrom ? Number(body.yearFrom) : undefined,
      yearTo: body.yearTo ? Number(body.yearTo) : undefined,
      variableQuery: body.variableQuery,
      limit: body.limit ? Number(body.limit) : 12,
    });
    res.json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Pencarian semantik gagal dijalankan.' });
  }
});

knowledgeCenterRouter.get('/comparisons', (_req: Request, res: Response) => {
  const rows = db.prepare(`SELECT * FROM research_comparisons ORDER BY created_at DESC LIMIT 20`).all().map((r: any) => ({
    ...r,
    documentIds: JSON.parse(r.document_ids_json || '[]'),
    matrix: JSON.parse(r.comparison_matrix_json || '[]'),
    consistencyAudit: JSON.parse(r.consistency_audit_json || '{}'),
  }));
  res.json({ comparisons: rows });
});

knowledgeCenterRouter.post('/compare', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const docIds = Array.isArray(req.body?.documentIds) ? req.body.documentIds : [];
    const result = compareResearchStudies({
      documentIds: docIds,
      title: req.body?.title,
      topic: req.body?.topic,
      actorRole,
      persist: req.body?.persist !== false,
    });
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Perbandingan studi gagal dijalankan.' });
  }
});

// ---------------------------------------------------------------------------
// 4. SYSTEMATIC LITERATURE REVIEWS & CANDIDATE RESEARCH GAPS
// ---------------------------------------------------------------------------

knowledgeCenterRouter.get('/literature-reviews', (_req: Request, res: Response) => {
  try {
    const reviews = db.prepare(`SELECT * FROM literature_reviews ORDER BY updated_at DESC`).all().map((r: any) => {
      const items = db.prepare(`
        SELECT li.*, d.doc_code, d.title, d.institution_name, d.publication_year, d.methodology, d.country_iso3
        FROM literature_items li
        JOIN research_documents d ON d.id = li.document_id
        WHERE li.review_id = ? AND d.soft_deleted = 0
      `).all(r.id);
      const gaps = db.prepare(`SELECT * FROM research_gaps WHERE review_id = ? ORDER BY gap_code`).all(r.id).map((g: any) => ({
        ...g,
        supportingDocumentIds: JSON.parse(g.supporting_document_ids_json || '[]'),
      }));
      const mapping = computeLiteratureMappings(r.id);
      return {
        ...r,
        researchQuestions: JSON.parse(r.research_questions_json || '[]'),
        inclusionCriteria: JSON.parse(r.inclusion_criteria_json || '[]'),
        exclusionCriteria: JSON.parse(r.exclusion_criteria_json || '[]'),
        thematicClusters: JSON.parse(r.thematic_clusters_json || '[]'),
        conceptualFramework: JSON.parse(r.conceptual_framework_json || '{}'),
        items,
        gaps,
        mapping,
      };
    });
    res.json({ reviews });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat literature reviews.' });
  }
});

knowledgeCenterRouter.post('/literature-reviews', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const title = String(req.body?.title || '').trim();
    const topic = String(req.body?.researchTopic || '').trim();
    if (!title || !topic) return res.status(400).json({ error: 'Judul dan topik literature review wajib diisi.' });
    const id = `SLR-${Date.now()}`;
    const code = `SLR-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO literature_reviews (
        id, review_code, title, research_topic, research_questions_json, search_strategy,
        inclusion_criteria_json, exclusion_criteria_json, thematic_clusters_json,
        synthesis_text, conceptual_framework_json, theoretical_framework, workflow_step,
        status, owner_role, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, '{}', ?, 3, 'IN_PROGRESS', ?, ?, ?)
    `).run(
      id,
      code,
      title,
      topic,
      JSON.stringify(req.body?.researchQuestions || [topic]),
      String(req.body?.searchStrategy || 'Hybrid semantic & metadata screening across Knowledge Library'),
      JSON.stringify(req.body?.inclusionCriteria || ['Verified source', 'Explicit methodology']),
      JSON.stringify(req.body?.exclusionCriteria || ['Duplicate or unverified opinion']),
      String(req.body?.synthesisText || ''),
      String(req.body?.theoreticalFramework || 'Applied Economic Synthesis'),
      actorRole,
      now,
      now
    );
    res.status(201).json({ id, reviewCode: code });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membuat literature review.' });
  }
});

knowledgeCenterRouter.post('/literature-reviews/:id/items', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const reviewId = String(req.params.id);
    const documentId = String(req.body?.documentId || '');
    const screeningStatus = ['CANDIDATE', 'INCLUDED', 'EXCLUDED'].includes(String(req.body?.screeningStatus || ''))
      ? String(req.body.screeningStatus)
      : 'INCLUDED';
    if (!documentId) return res.status(400).json({ error: 'Document ID wajib diisi.' });
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO literature_items (id, review_id, document_id, screening_status, exclusion_reason, theme_label, extracted_evidence_note, quality_rating, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'HIGH', ?)
      ON CONFLICT(review_id, document_id) DO UPDATE SET screening_status = excluded.screening_status, exclusion_reason = excluded.exclusion_reason, theme_label = excluded.theme_label
    `).run(
      `SLRI-${Date.now()}`,
      reviewId,
      documentId,
      screeningStatus,
      req.body?.exclusionReason || null,
      String(req.body?.themeLabel || 'Macroeconomic Transmission'),
      String(req.body?.note || 'Screened inside systematic literature review.'),
      now
    );
    db.prepare(`UPDATE literature_reviews SET updated_at = ? WHERE id = ?`).run(now, reviewId);
    res.status(201).json({ ok: true, reviewId, documentId, screeningStatus });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menyaring dokumen ke literature review.' });
  }
});

knowledgeCenterRouter.patch('/literature-reviews/gaps/:gapId', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const decision = req.body?.decision === 'REJECTED' ? 'REJECTED' : 'RESEARCHER_VERIFIED';
    const out = verifyResearchGap(String(req.params.gapId), decision, actorRole);
    res.json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal memverifikasi research gap.' });
  }
});

// ---------------------------------------------------------------------------
// 5. CITATION MANAGER & CITATION NETWORK
// ---------------------------------------------------------------------------

knowledgeCenterRouter.get('/citations', (req: Request, res: Response) => {
  try {
    const style = (['APA7', 'HARVARD', 'CHICAGO', 'MLA', 'IEEE', 'VANCOUVER'].includes(String(req.query.style || 'APA7').toUpperCase())
      ? String(req.query.style || 'APA7').toUpperCase()
      : 'APA7') as CitationStyle;
    res.json(getCitationsAndNetwork(style));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat pustaka sitasi.' });
  }
});

knowledgeCenterRouter.post('/citations/relationships', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const { citingDocumentId, citedDocumentId, relationshipType, contextNote } = req.body || {};
    if (!citingDocumentId || !citedDocumentId || citingDocumentId === citedDocumentId) {
      return res.status(400).json({ error: 'Pilih dua dokumen berbeda untuk relasi sitasi.' });
    }
    const relType = ['CITES', 'EXTENDS', 'REPLICATES', 'CONTRADICTS', 'VALIDATES'].includes(String(relationshipType || ''))
      ? String(relationshipType)
      : 'CITES';
    const id = `CREL-${Date.now()}`;
    db.prepare(`
      INSERT OR IGNORE INTO citation_relationships (id, citing_document_id, cited_document_id, relationship_type, context_note, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, citingDocumentId, citedDocumentId, relType, String(contextNote || 'Hubungan sitasi terverifikasi'), new Date().toISOString());
    res.status(201).json({ id, citingDocumentId, citedDocumentId, relationshipType: relType });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menambah relasi sitasi.' });
  }
});

// ---------------------------------------------------------------------------
// 6. RESEARCH NOTEBOOK & REPRODUCIBLE EXPERIMENTS
// ---------------------------------------------------------------------------

knowledgeCenterRouter.get('/notebooks', (_req: Request, res: Response) => {
  try {
    const notebooks = db.prepare(`SELECT * FROM research_notebooks ORDER BY updated_at DESC`).all().map((n: any) => ({
      ...n,
      researchQuestions: JSON.parse(n.research_questions_json || '[]'),
      linkedDocumentIds: JSON.parse(n.linked_document_ids_json || '[]'),
      linkedEiosDatasets: JSON.parse(n.linked_eios_datasets_json || '[]'),
      variables: JSON.parse(n.variables_json || '[]'),
      hypotheses: db.prepare(`SELECT * FROM research_hypotheses WHERE notebook_id = ? ORDER BY hypothesis_code`).all(n.id),
      notes: db.prepare(`SELECT * FROM research_notes WHERE notebook_id = ? ORDER BY created_at DESC`).all(n.id),
      experiments: db.prepare(`SELECT * FROM research_experiments WHERE notebook_id = ? ORDER BY executed_at DESC`).all(n.id).map((e: any) => ({
        ...e,
        parameters: JSON.parse(e.parameters_json || '{}'),
        results: JSON.parse(e.results_json || '{}'),
      })),
    }));
    res.json({ notebooks });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat Research Notebook.' });
  }
});

knowledgeCenterRouter.post('/notebooks', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Judul notebook riset wajib diisi.' });
    const id = `NB-${Date.now()}`;
    const code = `NB-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO research_notebooks (
        id, notebook_code, title, research_objective, research_questions_json,
        linked_document_ids_json, linked_eios_datasets_json, variables_json,
        owner_role, entity_id, version_no, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'ACTIVE', ?, ?)
    `).run(
      id, code, title, String(req.body?.researchObjective || title),
      JSON.stringify(req.body?.researchQuestions || [title]),
      JSON.stringify(req.body?.linkedDocumentIds || []),
      JSON.stringify(req.body?.linkedEiosDatasets || ['FX_USD_IDR', 'CPI_INFLATION_YOY']),
      JSON.stringify(req.body?.variables || []),
      actorRole, String(req.body?.entityId || 'ALL'), now, now
    );
    res.status(201).json({ id, notebookCode: code });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membuat notebook riset.' });
  }
});

knowledgeCenterRouter.post('/notebooks/:id/hypotheses', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const nbId = String(req.params.id);
    const statement = String(req.body?.statement || '').trim();
    if (!statement) return res.status(400).json({ error: 'Pernyataan hipotesis wajib diisi.' });
    const count = (db.prepare(`SELECT COUNT(*) as cnt FROM research_hypotheses WHERE notebook_id = ?`).get(nbId) as { cnt: number }).cnt;
    const id = `NHYP-${Date.now()}`;
    const code = `H${count + 1}`;
    db.prepare(`
      INSERT INTO research_hypotheses (id, notebook_id, hypothesis_code, statement, null_hypothesis, variables_involved_json, test_status, evidence_note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, nbId, code, statement, String(req.body?.nullHypothesis || 'Tidak terdapat efek signifikan secara statistik.'),
      JSON.stringify(req.body?.variablesInvolved || []), String(req.body?.testStatus || 'UNTESTED'),
      String(req.body?.evidenceNote || ''), new Date().toISOString()
    );
    res.status(201).json({ id, hypothesisCode: code });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menambahkan hipotesis.' });
  }
});

knowledgeCenterRouter.post('/notebooks/:id/notes', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const nbId = String(req.params.id);
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    if (!title || !content) return res.status(400).json({ error: 'Judul dan isi catatan wajib diisi.' });
    const id = `RNOTE-${Date.now()}`;
    db.prepare(`
      INSERT INTO research_notes (id, notebook_id, document_id, note_type, title, content, page_ref, author_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, nbId, req.body?.documentId || null, String(req.body?.noteType || 'ANALYTICAL_NOTE'), title, content, req.body?.pageRef || null, actorRole, new Date().toISOString());
    res.status(201).json({ id, title });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menyimpan catatan riset.' });
  }
});

knowledgeCenterRouter.post('/notebooks/:id/experiments', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const out = runNotebookExperiment({
      notebookId: String(req.params.id),
      experimentName: String(req.body?.experimentName || 'EIOS Quantitative Verification Run'),
      engineUsed: (['OLS_REGRESSION', 'CORRELATION_MATRIX', 'HOLT_FORECAST', 'TRANSMISSION_MAP', 'SCENARIO_LAB'].includes(String(req.body?.engineUsed || ''))
        ? req.body.engineUsed
        : 'CORRELATION_MATRIX') as any,
      indicatorCodes: Array.isArray(req.body?.indicatorCodes) ? req.body.indicatorCodes : undefined,
      industryCode: req.body?.industryCode,
      actorRole,
    });
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menjalankan eksperimen notebook.' });
  }
});

// ---------------------------------------------------------------------------
// 7. RESEARCH PUBLICATIONS, APPROVALS & EXPORTS
// ---------------------------------------------------------------------------

knowledgeCenterRouter.get('/publications', (_req: Request, res: Response) => {
  try {
    const pubs = db.prepare(`SELECT * FROM research_publications ORDER BY updated_at DESC`).all().map((p: any) => ({
      ...p,
      sections: JSON.parse(p.sections_json || '[]'),
      referencedDocumentIds: JSON.parse(p.referenced_document_ids_json || '[]'),
      includedTableIds: JSON.parse(p.included_table_ids_json || '[]'),
      approvals: db.prepare(`SELECT * FROM research_approvals WHERE publication_id = ? ORDER BY created_at DESC`).all(p.id),
      versions: db.prepare(`SELECT id, version_no, change_summary, created_by_role, created_at FROM research_publication_versions WHERE publication_id = ? ORDER BY version_no DESC`).all(p.id),
    }));
    res.json({ publications: pubs });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat publikasi riset.' });
  }
});

knowledgeCenterRouter.post('/publications', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Judul publikasi wajib diisi.' });
    const id = `PUB-${Date.now()}`;
    const pubCode = `PUB-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
    const now = new Date().toISOString();
    const sections = Array.isArray(req.body?.sections) && req.body.sections.length > 0
      ? req.body.sections
      : [{ heading: '1. Executive Summary', content: String(req.body?.summaryContent || title) }];
    db.prepare(`
      INSERT INTO research_publications (
        id, pub_code, title, publication_type, citation_style, sections_json,
        referenced_document_ids_json, included_table_ids_json, included_chart_specs_json,
        notebook_id, review_id, version_no, status, author_role, entity_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, 1, 'DRAFT', ?, 'ALL', ?, ?)
    `).run(
      id,
      pubCode,
      title,
      String(req.body?.publicationType || 'ECONOMIC_RESEARCH_REPORT'),
      String(req.body?.citationStyle || 'APA7'),
      JSON.stringify(sections),
      JSON.stringify(req.body?.referencedDocumentIds || []),
      JSON.stringify(req.body?.includedTableIds || []),
      req.body?.notebookId || null,
      req.body?.reviewId || null,
      actorRole,
      now,
      now
    );
    db.prepare(`
      INSERT INTO research_publication_versions (id, publication_id, version_no, change_summary, sections_snapshot_json, created_by_role, created_at)
      VALUES (?, ?, 1, 'Initial draft created', ?, ?, ?)
    `).run(`PVER-${Date.now()}`, id, JSON.stringify(sections), actorRole, now);
    res.status(201).json({ id, pubCode });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal membuat publikasi riset.' });
  }
});

knowledgeCenterRouter.post('/publications/:id/approve', requireRoleWrite, (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const id = String(req.params.id);
    const pub = db.prepare(`SELECT * FROM research_publications WHERE id = ?`).get(id) as any;
    if (!pub) return res.status(404).json({ error: 'Publikasi tidak ditemukan.' });

    const decision = ['APPROVED', 'REVISION_REQUESTED', 'REJECTED'].includes(String(req.body?.decision || ''))
      ? String(req.body.decision)
      : 'APPROVED';
    const nextStatus = decision === 'APPROVED' ? 'PUBLISHED' : decision === 'REVISION_REQUESTED' ? 'DRAFT' : 'ARCHIVED';
    const now = new Date().toISOString();

    db.prepare(`INSERT INTO research_approvals (id, publication_id, decision, reviewer_role, comments, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(`PAPP-${Date.now()}`, id, decision, actorRole, String(req.body?.comments || 'Reviewed via EIOS Publication Workflow'), now);
    db.prepare(`UPDATE research_publications SET status = ?, updated_at = ? WHERE id = ?`).run(nextStatus, now, id);
    writeAuditLog({
      actorRole,
      action: 'APPROVE_RESEARCH_PUBLICATION',
      objectType: 'ResearchPublication',
      objectId: id,
      newValue: { decision, nextStatus },
      reason: String(req.body?.comments || 'Workflow persetujuan publikasi riset'),
    });
    res.json({ ok: true, id, status: nextStatus, decision });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal memproses persetujuan publikasi.' });
  }
});

knowledgeCenterRouter.post('/publications/:id/export', (req: Request, res: Response) => {
  try {
    const fmt = (['markdown', 'html', 'pdf', 'docx'].includes(String(req.body?.format || '').toLowerCase())
      ? String(req.body?.format).toLowerCase()
      : 'markdown') as 'markdown' | 'html' | 'pdf' | 'docx';
    const artifact = buildPublicationExport(String(req.params.id), fmt);
    res.json(artifact);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mengekspor publikasi riset.' });
  }
});

// ---------------------------------------------------------------------------
// 8. GROUNDED AI KNOWLEDGE COPILOT & EVIDENCE-TO-CLAIM REGISTRY
// ---------------------------------------------------------------------------

knowledgeCenterRouter.get('/knowledge-claims', (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const rows = db.prepare(`
      SELECT ec.*, d.doc_code, d.title as document_title, d.access_classification
      FROM research_evidence_claims ec
      LEFT JOIN research_documents d ON d.id = ec.document_id
      WHERE d.soft_deleted = 0 OR ec.document_id IS NULL
      ORDER BY ec.created_at DESC
    `).all() as any[];
    const accessible = rows.filter((r) => !r.access_classification || canRoleAccessClassification(actorRole, r.access_classification));
    res.json({ claims: accessible });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal memuat pemetaan bukti dan klaim.' });
  }
});

knowledgeCenterRouter.post('/copilot/ask', requireRoleWrite, copilotLimiter, async (req: Request, res: Response) => {
  try {
    const actorRole = getActorRole(req);
    const out = await askKnowledgeCopilot({
      question: String(req.body?.question || ''),
      actorRole,
      focusDocumentIds: Array.isArray(req.body?.focusDocumentIds) ? req.body.focusDocumentIds : undefined,
    });
    res.json(out);
  } catch (err: any) {
    const msg = err?.message || 'Gagal menjalankan AI Knowledge Copilot.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : msg.includes('minimal') ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});
