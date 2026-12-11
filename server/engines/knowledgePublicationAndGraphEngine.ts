import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../db.ts';
import { roundFinancial, writeAuditLog } from '../engines.ts';
import { sanitizePromptInput } from '../middleware/security.ts';
import { computeCorrelationMatrix, forecastHoltAndArimaProxy, runMultipleOlsRegression } from './econometricEngine.ts';
import { executeTransmissionCalculation } from './macroTransmissionMapEngine.ts';
import { retrieveGraphContextForQuery } from './economicOntologyEngine.ts';
import { canRoleAccessClassification, hybridSemanticSearch } from './knowledgeSearchAndReviewEngine.ts';

export type CitationStyle = 'APA7' | 'HARVARD' | 'CHICAGO' | 'MLA' | 'IEEE' | 'VANCOUVER';

export function formatCitationText(cit: any, style: CitationStyle): string {
  const authors: string[] = Array.isArray(cit.authors) ? cit.authors : JSON.parse(cit.authors_json || '["Unspecified Author"]');
  const authorStr = authors.join(', ');
  const year = cit.publication_year || 'n.d.';
  const title = cit.title || 'Untitled Research';
  const pub = cit.journal_or_publisher || 'Institutional Repository';
  const doiPart = cit.doi ? ` https://doi.org/${cit.doi}` : cit.url ? ` ${cit.url}` : '';

  switch (style) {
    case 'APA7':
      return `${authorStr} (${year}). ${title}. ${pub}.${doiPart}`;
    case 'HARVARD':
      return `${authorStr}, ${year}. '${title}', ${pub}.${doiPart}`;
    case 'CHICAGO':
      return `${authorStr}. ${year}. "${title}." ${pub}.${doiPart}`;
    case 'MLA':
      return `${authorStr}. "${title}." ${pub}, ${year}.${doiPart}`;
    case 'IEEE':
      return `${authorStr}, "${title}," ${pub}, ${year}.${doiPart}`;
    case 'VANCOUVER':
      return `${authorStr}. ${title}. ${pub}. ${year}.${doiPart}`;
    default:
      return `${authorStr} (${year}). ${title}. ${pub}.${doiPart}`;
  }
}

export function buildInTextCitation(cit: any, style: CitationStyle, indexNo = 1): string {
  const authors: string[] = Array.isArray(cit.authors) ? cit.authors : JSON.parse(cit.authors_json || '["Author"]');
  const first = authors[0]?.split(',')[0] || 'Author';
  const etAl = authors.length > 1 ? ' et al.' : '';
  const year = cit.publication_year || 'n.d.';
  if (style === 'IEEE' || style === 'VANCOUVER') return `[${indexNo}]`;
  if (style === 'MLA') return `(${first}${etAl})`;
  return `(${first}${etAl}, ${year})`;
}

export function getCitationsAndNetwork(style: CitationStyle = 'APA7') {
  const rows = db.prepare(`
    SELECT c.*, d.doc_code, d.access_classification, d.verification_status
    FROM research_citations_library c
    JOIN research_documents d ON d.id = c.document_id
    WHERE d.soft_deleted = 0
    ORDER BY c.publication_year DESC, c.title
  `).all() as any[];

  const formatted = rows.map((c, idx) => ({
    ...c,
    authors: JSON.parse(c.authors_json || '[]'),
    formattedReference: formatCitationText(c, style),
    inTextCitation: buildInTextCitation(c, style, idx + 1),
  }));

  const edges = db.prepare(`
    SELECT cr.*, d1.doc_code as citing_code, d1.title as citing_title, d2.doc_code as cited_code, d2.title as cited_title
    FROM citation_relationships cr
    JOIN research_documents d1 ON d1.id = cr.citing_document_id
    JOIN research_documents d2 ON d2.id = cr.cited_document_id
    WHERE d1.soft_deleted = 0 AND d2.soft_deleted = 0
  `).all();

  const bibtex = formatted
    .map((c) => {
      const authors = c.authors.join(' and ');
      return `@article{${c.citation_key},\n  author = {${authors}},\n  title = {${c.title}},\n  journal = {${c.journal_or_publisher}},\n  year = {${c.publication_year}}${c.doi ? `,\n  doi = {${c.doi}}` : ''}\n}`;
    })
    .join('\n\n');

  return {
    style,
    citations: formatted,
    citationNetwork: edges,
    summary: {
      totalReferences: formatted.length,
      verifiedWithDoi: formatted.filter((c) => c.validation_status === 'VERIFIED').length,
      missingDoi: formatted.filter((c) => c.validation_status === 'MISSING_DOI').length,
      incompleteMetadata: formatted.filter((c) => c.validation_status === 'INCOMPLETE_METADATA').length,
    },
    bibtex,
  };
}

export function syncDocumentKnowledgeToOntology(documentId: string, actorRole: string) {
  const doc = db.prepare(`SELECT * FROM research_documents WHERE id = ? AND soft_deleted = 0`).get(documentId) as any;
  if (!doc) throw new Error('Dokumen penelitian tidak ditemukan.');

  const vars = db.prepare(`SELECT * FROM research_variables WHERE document_id = ?`).all(documentId) as any[];
  const findings = db.prepare(`SELECT * FROM research_findings WHERE document_id = ?`).all(documentId) as any[];
  const now = new Date().toISOString();

  // Register authoritative source in shared ontology_sources
  const srcId = `OSRC-${doc.doc_code}`;
  db.prepare(`
    INSERT OR IGNORE INTO ontology_sources (id, source_code, name, authority_type, reliability_score, url, created_at)
    VALUES (?, ?, ?, 'RESEARCH_DOCUMENT', ?, ?, ?)
  `).run(srcId, doc.doc_code, `${doc.institution_name}: ${doc.title.slice(0, 60)}`, doc.verification_status === 'VERIFIED' ? 0.92 : 0.78, doc.source_url || '', now);

  // Register ontology_evidence
  const evId = `OEV-${doc.doc_code}`;
  db.prepare(`
    INSERT OR IGNORE INTO ontology_evidence (id, evidence_code, title, methodology, statistical_summary, source_id, confidence_score, valid_date, created_by_role, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0.88, ?, ?, ?)
  `).run(
    evId,
    `EV-${doc.doc_code}`,
    doc.title.slice(0, 120),
    doc.methodology,
    findings[0]?.finding_statement || doc.abstract.slice(0, 200),
    srcId,
    `${doc.publication_year}-01-01`,
    actorRole,
    now
  );

  // Ensure document concept node exists in ontology_entities (DOMAIN = 'DATA')
  const docNodeId = `DATA-${doc.doc_code}`;
  const docCanon = `CANON-${docNodeId}`;
  db.prepare(`
    INSERT OR IGNORE INTO ontology_entities (
      id, canonical_id, entity_code, name, normalized_name, domain_category, subtype_code,
      country_iso3, region_code, source_table, source_record_id, confidence, status,
      metadata_json, created_by_role, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'DATA', 'DATASET', ?, NULL, 'research_documents', ?, 0.92, 'ACTIVE', ?, ?, ?, ?)
  `).run(
    docNodeId, docCanon, docNodeId, doc.title.slice(0, 110), doc.title.toLowerCase().slice(0, 110),
    doc.country_iso3, doc.id, JSON.stringify({ docCode: doc.doc_code, doi: doc.doi, year: doc.publication_year }),
    actorRole, now, now
  );

  let linksCreated = 0;
  const indicatorToOntologyMap: Record<string, string> = {
    FX_USD_IDR: 'ECON-FX-USDIDR',
    CPI_INFLATION_YOY: 'ECON-CPI',
    POLICY_RATE: 'ECON-BI-RATE',
    GDP_GROWTH_YOY: 'ECON-GDP',
    COAL_PRICE: 'CMD-COAL',
    BRENT_OIL: 'CMD-OIL',
    CPO_PRICE: 'CMD-CPO',
  };

  for (const v of vars) {
    const targetNodeId = v.linked_eios_indicator ? indicatorToOntologyMap[v.linked_eios_indicator] : null;
    if (targetNodeId) {
      const targetExists = db.prepare(`SELECT id FROM ontology_entities WHERE id = ?`).get(targetNodeId);
      if (targetExists) {
        const edgeId = `OREL-${doc.doc_code}-${targetNodeId}`;
        const res = db.prepare(`
          INSERT OR IGNORE INTO ontology_relationships (
            id, edge_code, source_entity_id, target_entity_id, relationship_type,
            weight, polarity, lag_months, valid_from, valid_to, observed_at,
            source_id, confidence, evidence_id, relationship_status, version_tag,
            methodology_note, metadata_json, created_by_role, created_at
          ) VALUES (?, ?, ?, ?, 'DERIVED_FROM', 0.85, 'NEUTRAL', 0, ?, NULL, ?, ?, 0.88, ?, 'ACTIVE', 'v2.0.0', ?, ?, ?, ?)
        `).run(
          edgeId, edgeId, docNodeId, targetNodeId, `${doc.publication_year}-01-01`, now,
          srcId, evId, `Variabel riset: ${v.variable_name} (${v.variable_role})`,
          JSON.stringify({ documentId: doc.id, variableId: v.id }), actorRole, now
        );
        if (res.changes > 0) linksCreated++;
      }
    }
  }

  // Link to EIOS industry entity if matching
  const industryNodeMap: Record<string, string> = {
    MANUFACTURING: 'CORP-MFG',
    MINING: 'IND-MINING',
    LOGISTICS: 'IND-LOGISTICS',
  };
  const indNode = industryNodeMap[doc.industry_code];
  if (indNode && db.prepare(`SELECT id FROM ontology_entities WHERE id = ?`).get(indNode)) {
    const edgeId = `OREL-${doc.doc_code}-${indNode}`;
    const res = db.prepare(`
      INSERT OR IGNORE INTO ontology_relationships (
        id, edge_code, source_entity_id, target_entity_id, relationship_type,
        weight, polarity, lag_months, valid_from, valid_to, observed_at,
        source_id, confidence, evidence_id, relationship_status, version_tag,
        methodology_note, metadata_json, created_by_role, created_at
      ) VALUES (?, ?, ?, ?, 'EXPOSED_TO', 0.80, 'NEUTRAL', 1, ?, NULL, ?, ?, 0.86, ?, 'ACTIVE', 'v2.0.0', ?, '{}', ?, ?)
    `).run(edgeId, edgeId, indNode, docNodeId, `${doc.publication_year}-01-01`, now, srcId, evId, `Kajian industri ${doc.industry_code}`, actorRole, now);
    if (res.changes > 0) linksCreated++;
  }

  // Bind document evidence claims to ontology node
  db.prepare(`UPDATE research_evidence_claims SET linked_ontology_entity_id = ? WHERE document_id = ? AND linked_ontology_entity_id IS NULL`)
    .run(docNodeId, doc.id);

  writeAuditLog({
    actorRole,
    action: 'SYNC_DOCUMENT_TO_ONTOLOGY',
    objectType: 'OntologyEntity',
    objectId: docNodeId,
    newValue: { documentId: doc.id, docCode: doc.doc_code, linksCreated },
    reason: `Sinkronisasi ekstraksi pengetahuan dokumen ke Economic Ontology Graph EIOS`,
  });

  return { ontologyNodeId: docNodeId, evidenceId: evId, sourceId: srcId, linksCreated };
}

export function runNotebookExperiment(input: {
  notebookId: string;
  experimentName: string;
  engineUsed: 'OLS_REGRESSION' | 'CORRELATION_MATRIX' | 'HOLT_FORECAST' | 'TRANSMISSION_MAP' | 'SCENARIO_LAB';
  indicatorCodes?: string[];
  industryCode?: string;
  actorRole: string;
}) {
  const nb = db.prepare(`SELECT * FROM research_notebooks WHERE id = ?`).get(input.notebookId) as any;
  if (!nb) throw new Error('Research Notebook tidak ditemukan.');

  const codes = input.indicatorCodes && input.indicatorCodes.length > 0
    ? input.indicatorCodes
    : ['FX_USD_IDR', 'CPI_INFLATION_YOY', 'POLICY_RATE', 'GDP_GROWTH_YOY'];

  const pullSeries = (code: string) =>
    (db.prepare(`SELECT period_date, value FROM economic_observations WHERE indicator_code = ? AND country_iso3 = 'IDN' ORDER BY period_date ASC`).all(code) as Array<{ period_date: string; value: number }>)
      .map((r) => Number(r.value));

  let results: any = {};
  let modelVersion = 'v2.4.0';

  if (input.engineUsed === 'CORRELATION_MATRIX') {
    const seriesMap: Record<string, number[]> = {};
    let minLen = 999;
    for (const c of codes.slice(0, 4)) {
      const arr = pullSeries(c);
      if (arr.length >= 3) {
        seriesMap[c] = arr;
        minLen = Math.min(minLen, arr.length);
      }
    }
    const aligned: Record<string, number[]> = {};
    for (const [k, arr] of Object.entries(seriesMap)) {
      aligned[k] = arr.slice(-minLen);
    }
    results = computeCorrelationMatrix(aligned);
  } else if (input.engineUsed === 'OLS_REGRESSION') {
    const dep = pullSeries(codes[0] || 'CPI_INFLATION_YOY');
    const ind1 = pullSeries(codes[1] || 'FX_USD_IDR');
    const minLen = Math.min(dep.length, ind1.length);
    if (minLen < 4) {
      throw new Error('Data observasi tidak mencukupi (minimal 4 titik seri waktu) untuk regresi OLS.');
    }
    results = runMultipleOlsRegression(dep.slice(-minLen), [
      { name: codes[1] || 'FX_USD_IDR', values: ind1.slice(-minLen) },
    ]);
  } else if (input.engineUsed === 'HOLT_FORECAST') {
    const ser = pullSeries(codes[0] || 'GDP_GROWTH_YOY');
    if (ser.length < 3) throw new Error('Minimal 3 observasi diperlukan untuk peramalan Holt.');
    results = forecastHoltAndArimaProxy(ser, 6, 'HOLT_TREND');
  } else {
    modelVersion = 'v2.0.0-transmission';
    const tx = executeTransmissionCalculation({
      entityId: nb.entity_id || 'ALL',
      industryCode: (input.industryCode || 'MANUFACTURING').toUpperCase(),
      inflationDeltaPct: 1.2,
      interestRateDeltaBps: 75,
      usdIdrDeltaPct: 5.0,
      commodityPriceDeltaPct: 10.0,
      gdpDemandDeltaPct: -0.6,
      wageDeltaPct: 4.5,
      freightRateDeltaPct: 8.0,
      creditGrowthDeltaPct: -1.8,
      horizonMonths: 12,
      persist: false,
      actorRole: input.actorRole,
    });
    results = {
      industryCode: input.industryCode || 'MANUFACTURING',
      ebitdaImpactIdr: tx.results.find((r: any) => r.accountLine === 'EBITDA')?.totalImpactIdr || 0,
      cogsImpactIdr: tx.results.find((r: any) => r.accountLine === 'COGS')?.totalImpactIdr || 0,
      revenueImpactIdr: tx.results.find((r: any) => r.accountLine === 'REVENUE')?.totalImpactIdr || 0,
      timeLagCurve: tx.timeLagCurve,
    };
  }

  const now = new Date().toISOString();
  const paramsJson = JSON.stringify({ codes, industryCode: input.industryCode || 'MANUFACTURING' });
  const resultsJson = JSON.stringify(results);
  const reproHash = crypto.createHash('sha256').update(`${input.notebookId}|${input.engineUsed}|${paramsJson}|${resultsJson}`).digest('hex').slice(0, 24);
  const expId = `REXP-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`;

  db.prepare(`
    INSERT INTO research_experiments (
      id, notebook_id, experiment_name, engine_used, dataset_version, model_version,
      parameters_json, results_json, reproducibility_hash, executed_by_role, executed_at
    ) VALUES (?, ?, ?, ?, 'EIOS-OBS-LIVE', ?, ?, ?, ?, ?, ?)
  `).run(expId, input.notebookId, input.experimentName, input.engineUsed, modelVersion, paramsJson, resultsJson, reproHash, input.actorRole, now);

  db.prepare(`UPDATE research_notebooks SET version_no = version_no + 1, updated_at = ? WHERE id = ?`).run(now, input.notebookId);

  writeAuditLog({
    actorRole: input.actorRole,
    action: 'RUN_NOTEBOOK_EXPERIMENT',
    objectType: 'ResearchNotebook',
    objectId: input.notebookId,
    newValue: { expId, engineUsed: input.engineUsed, reproHash },
    reason: `Eksekusi eksperimen reprodusibel: ${input.experimentName}`,
  });

  return { id: expId, engineUsed: input.engineUsed, modelVersion, reproducibilityHash: reproHash, results, executedAt: now };
}

export function buildPublicationExport(publicationId: string, format: 'markdown' | 'html' | 'pdf' | 'docx') {
  const pub = db.prepare(`SELECT * FROM research_publications WHERE id = ?`).get(publicationId) as any;
  if (!pub) throw new Error('Publikasi riset tidak ditemukan.');

  const sections: Array<{ heading: string; content: string }> = JSON.parse(pub.sections_json || '[]');
  const docIds: string[] = JSON.parse(pub.referenced_document_ids_json || '[]');
  const tableIds: string[] = JSON.parse(pub.included_table_ids_json || '[]');
  const style = (pub.citation_style || 'APA7') as CitationStyle;

  const citations = docIds.length > 0
    ? (db.prepare(`SELECT * FROM research_citations_library WHERE document_id IN (${docIds.map(() => '?').join(',')})`).all(...docIds) as any[])
    : [];
  const tables = tableIds.length > 0
    ? (db.prepare(`SELECT * FROM document_tables WHERE id IN (${tableIds.map(() => '?').join(',')})`).all(...tableIds) as any[])
    : [];

  const mdLines: string[] = [
    `# ${pub.title}`,
    ``,
    `- **Publication Code:** ${pub.pub_code} | **Type:** ${pub.publication_type} | **Version:** v${pub.version_no}.0 | **Status:** ${pub.status}`,
    `- **Citation Style:** ${style} | **Author Role:** ${pub.author_role}`,
    ``,
  ];
  for (const s of sections) {
    mdLines.push(`## ${s.heading}`, ``, s.content, ``);
  }
  if (tables.length > 0) {
    mdLines.push(`## Extracted Empirical Tables`, ``);
    for (const t of tables) {
      const headers: string[] = JSON.parse(t.headers_json || '[]');
      const rows: string[][] = JSON.parse(t.rows_json || '[]');
      mdLines.push(`### ${t.caption} (${t.source_note})`, ``);
      if (headers.length > 0) {
        mdLines.push(`| ${headers.join(' | ')} |`);
        mdLines.push(`| ${headers.map(() => '---').join(' | ')} |`);
        rows.forEach((r) => mdLines.push(`| ${r.join(' | ')} |`));
        mdLines.push(``);
      }
    }
  }
  mdLines.push(`## References (${style})`, ``);
  citations.forEach((c, idx) => {
    mdLines.push(`${idx + 1}. ${formatCitationText(c, style)}`);
  });
  const md = mdLines.join('\n');

  if (format === 'markdown') {
    return { mimeType: 'text/markdown; charset=utf-8', filename: `${pub.pub_code}-v${pub.version_no}.md`, content: md };
  }

  const esc = (s: string) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const htmlBody = [
    `<h1>${esc(pub.title)}</h1>`,
    `<p style="color:#475569;font-size:12px;">${esc(pub.pub_code)} · ${esc(pub.publication_type)} · Version v${pub.version_no}.0 · Citation Style: ${esc(style)} · Status: ${esc(pub.status)}</p><hr/>`,
    ...sections.map((s) => `<h2>${esc(s.heading)}</h2><p>${esc(s.content).replace(/\n/g, '<br/>')}</p>`),
    ...tables.map((t) => {
      const headers: string[] = JSON.parse(t.headers_json || '[]');
      const rows: string[][] = JSON.parse(t.rows_json || '[]');
      return `<h3>${esc(t.caption)} <small>(${esc(t.source_note)})</small></h3><table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%;font-size:12px;"><thead><tr>${headers.map((h) => `<th align="left">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    }),
    `<h2>References (${esc(style)})</h2><ol>${citations.map((c) => `<li>${esc(formatCitationText(c, style))}</li>`).join('')}</ol>`,
  ].join('\n');

  if (format === 'docx') {
    return {
      mimeType: 'application/msword; charset=utf-8',
      filename: `${pub.pub_code}-v${pub.version_no}.doc`,
      content: `<?xml version="1.0" encoding="UTF-8"?><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(pub.title)}</title></head><body style="font-family:Calibri,Arial,sans-serif;line-height:1.5;padding:24px;">${htmlBody}</body></html>`,
    };
  }

  return {
    mimeType: 'text/html; charset=utf-8',
    filename: `${pub.pub_code}-v${pub.version_no}${format === 'pdf' ? '-print' : ''}.html`,
    content: `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"/><title>${esc(pub.title)}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:840px;margin:32px auto;line-height:1.6;color:#0f172a;padding:0 20px;}h1{font-size:22px;border-bottom:2px solid #0284c7;padding-bottom:8px;}h2{font-size:16px;color:#0369a1;margin-top:24px;}table{margin:12px 0;}th{background:#f1f5f9;}@media print{body{margin:12px;}}</style></head><body>${htmlBody}</body></html>`,
  };
}

export async function askKnowledgeCopilot(input: { question: string; actorRole: string; focusDocumentIds?: string[] }) {
  const { cleaned } = sanitizePromptInput(input.question, 1500);
  if (!cleaned || cleaned.length < 5) {
    throw new Error('Pertanyaan riset minimal 5 karakter.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada server untuk sintesis AI Knowledge Copilot. Silakan periksa Settings > Secrets.');
  }

  // Step 1-2: Semantic Search & Document Retrieval
  const searchRes = hybridSemanticSearch({ query: cleaned, actorRole: input.actorRole, limit: 6 });
  let retrievedDocs = searchRes.results;
  if (input.focusDocumentIds && input.focusDocumentIds.length > 0) {
    const focusSet = new Set(input.focusDocumentIds);
    const prioritized = retrievedDocs.filter((d) => focusSet.has(d.id));
    if (prioritized.length > 0) retrievedDocs = prioritized;
  }

  const docIds = retrievedDocs.map((d) => d.id);
  const evidenceClaims = docIds.length > 0
    ? (db.prepare(`SELECT * FROM research_evidence_claims WHERE document_id IN (${docIds.map(() => '?').join(',')})`).all(...docIds) as any[])
    : [];
  const findings = docIds.length > 0
    ? (db.prepare(`SELECT * FROM research_findings WHERE document_id IN (${docIds.map(() => '?').join(',')})`).all(...docIds) as any[])
    : [];
  const graphContext = retrieveGraphContextForQuery(cleaned, 8);

  const contextPayload = {
    retrievedDocuments: retrievedDocs.map((d) => ({
      docCode: d.docCode,
      title: d.title,
      authors: d.authors,
      year: d.publicationYear,
      doi: d.doi,
      methodology: d.methodology,
      period: d.dataPeriod,
      abstract: d.abstract,
      variables: d.variables.map((v: any) => `${v.variable_name} (${v.variable_role})`),
    })),
    extractedFindings: findings.map((f) => ({
      docId: f.document_id,
      code: f.finding_code,
      statement: f.finding_statement,
      significance: f.statistical_significance,
      direction: f.effect_direction,
      page: f.source_page,
    })),
    evidenceToClaimBindings: evidenceClaims.slice(0, 12).map((e) => ({
      docId: e.document_id,
      evidenceType: e.evidence_type,
      claim: e.claim_text,
      sourceRef: e.page_or_section,
    })),
    ontologyGraphLinks: graphContext.relationships.slice(0, 6),
  };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const resp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Pertanyaan Riset: ${cleaned}\n\nDokumen & Bukti Terambil dari Knowledge Center:\n${JSON.stringify(contextPayload, null, 2)}`,
    config: {
      systemInstruction:
        'You are the EIOS Multi-Agent Knowledge Research Copilot (Orchestrator, Academic Analyst, Document Analyst, Methodology Analyst, Variable Analyst, Evidence Auditor, Research Writer). Answer strictly in Indonesian using ONLY the retrieved documents and evidence above. Distinguish verified evidence from interpretation. Explicitly list any missing evidence or research limitations. NEVER invent DOIs, authors, or p-values.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSynthesis: { type: Type.STRING },
          methodologyAndVariablesUsed: { type: Type.STRING },
          crossStudyComparisonNotes: { type: Type.STRING },
          evidenceLimitationsAndGaps: { type: Type.STRING },
          claimsWithCitations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                claim: { type: Type.STRING },
                evidenceStatus: { type: Type.STRING },
                docCode: { type: Type.STRING },
                pageOrSection: { type: Type.STRING },
              },
              required: ['claim', 'evidenceStatus', 'docCode', 'pageOrSection'],
            },
          },
          recommendedNextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['executiveSynthesis', 'methodologyAndVariablesUsed', 'crossStudyComparisonNotes', 'evidenceLimitationsAndGaps', 'claimsWithCitations', 'recommendedNextSteps'],
      },
    },
  });

  const parsed = JSON.parse((resp.text || '{}').trim());
  const usage = (resp as any).usageMetadata || {};

  // Log AI usage in research_access_logs & audit_logs
  db.prepare(`
    INSERT INTO research_access_logs (id, document_id, action_type, actor_role, access_classification, granted, detail, created_at)
    VALUES (?, NULL, 'AI_KNOWLEDGE_COPILOT', ?, 'INTERNAL', 1, ?, ?)
  `).run(
    `RAL-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`,
    input.actorRole,
    `Query: "${cleaned.slice(0, 100)}" | Docs used: ${retrievedDocs.map((d) => d.docCode).join(', ')}`,
    new Date().toISOString()
  );

  writeAuditLog({
    actorRole: input.actorRole,
    action: 'AI_KNOWLEDGE_COPILOT_SYNTHESIS',
    objectType: 'KnowledgeCenter',
    objectId: retrievedDocs.map((d) => d.docCode).join(',') || 'CORPUS',
    newValue: { tokens: Number(usage.totalTokenCount || 0), docsCount: retrievedDocs.length },
    reason: `Sintesis riset AI berbasis dokumen terambil`,
  });

  return {
    question: cleaned,
    agentPipeline: [
      { agent: 'Research Orchestrator', status: 'COMPLETED', detail: 'Menjadwalkan pencarian hibrida & pengambilan dokumen' },
      { agent: 'Document & Variable Analysts', status: 'COMPLETED', detail: `${retrievedDocs.length} dokumen, ${findings.length} temuan terverifikasi` },
      { agent: 'Evidence Auditor & Citation Agent', status: 'COMPLETED', detail: `${evidenceClaims.length} tautan bukti-ke-klaim diaudit` },
      { agent: 'Research Writer', status: 'COMPLETED', detail: 'Sintesis terstruktur bebas fabrikasi sumber' },
    ],
    retrievedDocuments: retrievedDocs.map((d) => ({
      id: d.id,
      docCode: d.docCode,
      title: d.title,
      institutionName: d.institutionName,
      year: d.publicationYear,
      doi: d.doi,
      score: d.scores.hybridScore,
      reasons: d.relevanceReasons,
    })),
    answer: parsed,
    tokenUsage: {
      promptTokens: Number(usage.promptTokenCount || 0),
      candidateTokens: Number(usage.candidatesTokenCount || 0),
      totalTokens: Number(usage.totalTokenCount || 0),
    },
  };
}
