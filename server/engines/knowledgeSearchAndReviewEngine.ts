import { db } from '../db.ts';
import { roundFinancial, writeAuditLog } from '../engines.ts';
import { buildDeterministicVector } from '../seedKnowledgeCenter.ts';

const ELEVATED_ACCESS_ROLES = new Set(['CEO', 'CFO', 'COO', 'CHIEF_ECONOMIST', 'CONTROLLER', 'INTERNAL_AUDITOR', 'SYSTEM_ADMIN', 'RISK_MANAGER']);
const RESTRICTED_ONLY_ROLES = new Set(['CEO', 'CFO', 'CHIEF_ECONOMIST', 'INTERNAL_AUDITOR', 'SYSTEM_ADMIN']);

export function canRoleAccessClassification(role: string, classification: string): boolean {
  const r = role.toUpperCase().replace(/\s+/g, '_');
  const cls = (classification || 'INTERNAL').toUpperCase();
  if (cls === 'PUBLIC' || cls === 'INTERNAL') return true;
  if (cls === 'CONFIDENTIAL') return ELEVATED_ACCESS_ROLES.has(r);
  if (cls === 'RESTRICTED') return RESTRICTED_ONLY_ROLES.has(r);
  return true;
}

export function logDocumentAccess(documentId: string | null, actionType: string, actorRole: string, classification: string, granted: boolean, detail: string) {
  db.prepare(`
    INSERT INTO research_access_logs (id, document_id, action_type, actor_role, access_classification, granted, detail, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `RAL-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
    documentId,
    actionType,
    actorRole,
    classification,
    granted ? 1 : 0,
    detail.slice(0, 300),
    new Date().toISOString()
  );
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export interface SemanticSearchParams {
  query: string;
  actorRole: string;
  countryIso3?: string;
  researchDomain?: string;
  methodology?: string;
  industryCode?: string;
  institutionId?: string;
  yearFrom?: number;
  yearTo?: number;
  variableQuery?: string;
  limit?: number;
}

export function hybridSemanticSearch(params: SemanticSearchParams) {
  const q = (params.query || '').trim();
  const limit = Math.min(30, Math.max(1, Number(params.limit || 12)));

  const whereClauses = [`d.soft_deleted = 0`];
  const args: any[] = [];

  if (params.countryIso3 && params.countryIso3 !== 'ALL') {
    whereClauses.push(`d.country_iso3 = ?`);
    args.push(params.countryIso3.toUpperCase());
  }
  if (params.researchDomain && params.researchDomain !== 'ALL') {
    whereClauses.push(`LOWER(d.research_domain) LIKE ?`);
    args.push(`%${params.researchDomain.toLowerCase()}%`);
  }
  if (params.methodology && params.methodology !== 'ALL') {
    whereClauses.push(`LOWER(d.methodology) LIKE ?`);
    args.push(`%${params.methodology.toLowerCase()}%`);
  }
  if (params.industryCode && params.industryCode !== 'ALL') {
    whereClauses.push(`(d.industry_code = ? OR d.industry_code = 'ALL')`);
    args.push(params.industryCode.toUpperCase());
  }
  if (params.institutionId && params.institutionId !== 'ALL') {
    whereClauses.push(`d.institution_id = ?`);
    args.push(params.institutionId);
  }
  if (params.yearFrom) {
    whereClauses.push(`d.publication_year >= ?`);
    args.push(Number(params.yearFrom));
  }
  if (params.yearTo) {
    whereClauses.push(`d.publication_year <= ?`);
    args.push(Number(params.yearTo));
  }

  const docs = db.prepare(`
    SELECT
      d.id, d.doc_code, d.title, d.authors_json, d.institution_name, d.publication_year,
      d.publication_type, d.research_track, d.doi, d.source_url, d.research_domain,
      d.research_topic, d.country_iso3, d.economic_sector, d.industry_code, d.methodology,
      d.data_period, d.abstract, d.keywords_json, d.access_classification, d.verification_status,
      d.citation_count, d.full_text, e.vector_json, e.lexical_terms_json
    FROM research_documents d
    LEFT JOIN document_embeddings e ON e.document_id = d.id
    WHERE ${whereClauses.join(' AND ')}
  `).all(...args) as any[];

  const accessibleDocs = docs.filter((d) => canRoleAccessClassification(params.actorRole, d.access_classification));

  // Fetch variables per doc for variable-aware matching
  const varRows = db.prepare(`SELECT document_id, variable_name, variable_role, linked_eios_indicator FROM research_variables`).all() as any[];
  const varMap = new Map<string, any[]>();
  for (const v of varRows) {
    const arr = varMap.get(v.document_id) || [];
    arr.push(v);
    varMap.set(v.document_id, arr);
  }

  const { vector: qVec } = buildDeterministicVector(q || 'economic research');
  const qTokens = q
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  // Concept expansion map for semantic matching even when words differ
  const conceptPairs: Array<[RegExp, string[]]> = [
    [/pelemahan|depresiasi|kurs|rupiah|mata uang|exchange rate|valas/, ['usd/idr', 'fx', 'exchange rate', 'pass-through', 'rupiah', 'impor']],
    [/inflasi|harga|cost|biaya produksi|cogs|margin/, ['ppi', 'cpi', 'inflation', 'cogs', 'margin', 'cost']],
    [/suku bunga|moneter|kredit|bi rate|utang|investasi|capex/, ['policy rate', 'interest', 'floating', 'debt', 'capex', 'investment']],
    [/komoditas|energi|batu bara|sawit|cpo|logistik|rantai pasok/, ['coal', 'cpo', 'commodity', 'freight', 'supply chain', 'hhi']],
    [/regional|kalimantan|banjarbaru|daerah|pdrb/, ['kalimantan', 'regional', 'provincial', 'pdrb']],
  ];
  const expandedTerms = new Set<string>(qTokens);
  for (const [rx, adds] of conceptPairs) {
    if (rx.test(q.toLowerCase())) adds.forEach((a) => expandedTerms.add(a));
  }

  const scored = accessibleDocs
    .map((d) => {
      const docVars = varMap.get(d.id) || [];
      const docVec: number[] = d.vector_json ? JSON.parse(d.vector_json) : buildDeterministicVector(`${d.title} ${d.abstract}`).vector;
      const semScore = q ? Math.max(0, cosineSimilarity(qVec, docVec)) : 0.5;

      const haystack = `${d.title} ${d.abstract} ${d.research_topic} ${d.methodology} ${d.keywords_json} ${d.full_text}`.toLowerCase();
      const matchedTokens: string[] = [];
      let lexicalHits = 0;
      for (const tok of expandedTerms) {
        if (haystack.includes(tok)) {
          lexicalHits += qTokens.includes(tok) ? 1.5 : 0.9;
          matchedTokens.push(tok);
        }
      }
      const lexScore = expandedTerms.size > 0 ? Math.min(1, lexicalHits / Math.max(2, expandedTerms.size * 0.7)) : 0.4;

      const matchedVars = docVars
        .filter((v) => {
          const vn = `${v.variable_name} ${v.linked_eios_indicator || ''}`.toLowerCase();
          if (params.variableQuery && !vn.includes(params.variableQuery.toLowerCase())) return false;
          return Array.from(expandedTerms).some((t) => vn.includes(t));
        })
        .map((v) => v.variable_name);

      if (params.variableQuery) {
        const hasRequestedVar = docVars.some((v) => v.variable_name.toLowerCase().includes(params.variableQuery!.toLowerCase()));
        if (!hasRequestedVar) return null;
      }

      const citBoost = Math.min(0.12, (Number(d.citation_count || 0) * 0.03));
      const verifBoost = d.verification_status === 'VERIFIED' ? 0.06 : 0;
      const hybridScore = q
        ? roundFinancial(Math.min(0.99, semScore * 0.52 + lexScore * 0.35 + citBoost + verifBoost), 3)
        : roundFinancial(0.65 + citBoost + verifBoost, 3);

      const relevanceReasons: string[] = [];
      if (semScore >= 0.25) relevanceReasons.push(`Semantic vector match ${(semScore * 100).toFixed(0)}%`);
      if (matchedVars.length > 0) relevanceReasons.push(`Variabel cocok: ${matchedVars.slice(0, 3).join(', ')}`);
      if (matchedTokens.length > 0) relevanceReasons.push(`Konsep terdeteksi: ${Array.from(new Set(matchedTokens)).slice(0, 5).join(', ')}`);
      if (d.verification_status === 'VERIFIED') relevanceReasons.push('Sumber terverifikasi');

      return {
        id: d.id,
        docCode: d.doc_code,
        title: d.title,
        authors: JSON.parse(d.authors_json || '[]'),
        institutionName: d.institution_name,
        publicationYear: d.publication_year,
        publicationType: d.publication_type,
        researchTrack: d.research_track,
        doi: d.doi,
        sourceUrl: d.source_url,
        researchDomain: d.research_domain,
        researchTopic: d.research_topic,
        countryIso3: d.country_iso3,
        industryCode: d.industry_code,
        methodology: d.methodology,
        dataPeriod: d.data_period,
        abstract: d.abstract,
        accessClassification: d.access_classification,
        verificationStatus: d.verification_status,
        variables: docVars,
        scores: {
          hybridScore,
          semanticScore: roundFinancial(semScore, 3),
          lexicalScore: roundFinancial(lexScore, 3),
          citationBoost: roundFinancial(citBoost, 3),
        },
        relevanceReasons,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((a, b) => b.scores.hybridScore - a.scores.hybridScore)
    .slice(0, limit);

  return {
    query: q,
    totalMatches: scored.length,
    results: scored,
  };
}

export function compareResearchStudies(input: { documentIds: string[]; title?: string; topic?: string; actorRole: string; persist?: boolean }) {
  const uniqueIds = Array.from(new Set(input.documentIds.filter(Boolean))).slice(0, 10);
  if (uniqueIds.length < 2) {
    throw new Error('Pilih minimal 2 dokumen penelitian untuk melakukan perbandingan.');
  }

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const docs = db.prepare(`SELECT * FROM research_documents WHERE id IN (${placeholders}) AND soft_deleted = 0`).all(...uniqueIds) as any[];
  const accessible = docs.filter((d) => canRoleAccessClassification(input.actorRole, d.access_classification));
  if (accessible.length < 2) {
    throw new Error('Dokumen yang dapat diakses kurang dari 2 untuk perbandingan.');
  }

  const matrix = accessible.map((d) => {
    const vars = db.prepare(`SELECT variable_name, variable_role, unit FROM research_variables WHERE document_id = ?`).all(d.id) as any[];
    const finds = db.prepare(`SELECT finding_code, finding_statement, effect_direction, statistical_significance, effect_magnitude, source_page FROM research_findings WHERE document_id = ?`).all(d.id) as any[];
    const acad = JSON.parse(d.academic_structure_json || '{}');

    return {
      documentId: d.id,
      docCode: d.doc_code,
      title: d.title,
      institution: d.institution_name,
      year: d.publication_year,
      researchObjective: Array.isArray(acad.researchObjectives) && acad.researchObjectives[0] ? acad.researchObjectives[0] : d.research_topic,
      researchPeriod: d.data_period,
      country: d.country_iso3,
      sample: acad.sampleAndData || d.data_period,
      methodology: d.methodology,
      variables: vars.map((v) => `${v.variable_name} [${v.variable_role}]`),
      findings: finds.map((f) => ({
        code: f.finding_code,
        statement: f.finding_statement,
        direction: f.effect_direction,
        significance: f.statistical_significance,
        magnitude: f.effect_magnitude,
        page: f.source_page,
      })),
      limitations: acad.limitations || JSON.parse(d.structured_summary_json || '{}').limitations || 'Tidak dirinci secara eksplisit',
      conclusion: d.abstract.slice(0, 260),
    };
  });

  // Context-aware conflict & consistency analysis
  const methodologies = new Set(matrix.map((m) => m.methodology));
  const countries = new Set(matrix.map((m) => m.country));
  const periods = new Set(matrix.map((m) => m.researchPeriod));
  const allDirs = matrix.flatMap((m) => m.findings.map((f) => f.direction));
  const hasPos = allDirs.includes('POSITIVE');
  const hasNeg = allDirs.includes('NEGATIVE');

  const contextualDifferences: string[] = [];
  if (methodologies.size > 1) contextualDifferences.push(`Perbedaan metodologi (${Array.from(methodologies).slice(0, 3).join(' vs ')})`);
  if (countries.size > 1) contextualDifferences.push(`Perbedaan cakupan geografis (${Array.from(countries).join(' vs ')})`);
  if (periods.size > 1) contextualDifferences.push(`Perbedaan periode observasi (${Array.from(periods).slice(0, 3).join(' vs ')})`);

  const consistentFindings: string[] = [];
  const apparentDivergences: Array<{ summary: string; contextualExplanation: string }> = [];

  if (hasPos && !hasNeg) {
    consistentFindings.push('Seluruh studi terpilih melaporkan arah dampak positif atau searah pada variabel utama yang diteliti.');
  } else if (hasNeg && !hasPos) {
    consistentFindings.push('Seluruh studi terpilih mengonfirmasi arah tekanan negatif pada indikator dependen.');
  } else if (hasPos && hasNeg) {
    apparentDivergences.push({
      summary: 'Sebagian temuan mengarah positif sementara studi lain menunjukkan arah negatif.',
      contextualExplanation:
        contextualDifferences.length > 0
          ? `Perbedaan arah tidak serta-merta merupakan kontradiksi langsung karena terdapat perbedaan konteks: ${contextualDifferences.join('; ')} serta perbedaan definisi variabel dependen (mis. biaya input PPI naik vs marjin EBITDA tertekan).`
          : 'Periksa definisi variabel dependen masing-masing studi: kenaikan biaya (positif) secara ekonomi sejalan dengan penurunan marjin/CAPEX (negatif).',
    });
  }

  const consistencyAudit = {
    studyCount: matrix.length,
    methodologiesCompared: Array.from(methodologies),
    countriesCompared: Array.from(countries),
    periodsCompared: Array.from(periods),
    consistentFindings,
    apparentDivergences,
    contextualDifferences,
  };

  let comparisonId = `CMP-${Date.now()}`;
  if (input.persist !== false) {
    db.prepare(`
      INSERT INTO research_comparisons (id, title, topic, document_ids_json, comparison_matrix_json, consistency_audit_json, created_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      comparisonId,
      input.title || `Perbandingan ${matrix.length} Studi Ekonomi`,
      input.topic || matrix[0].title.slice(0, 80),
      JSON.stringify(uniqueIds),
      JSON.stringify(matrix),
      JSON.stringify(consistencyAudit),
      input.actorRole,
      new Date().toISOString()
    );
  }

  return { comparisonId, matrix, consistencyAudit };
}

export function computeLiteratureMappings(reviewId?: string) {
  const docs = reviewId
    ? (db.prepare(`
        SELECT d.*, li.screening_status, li.theme_label
        FROM literature_items li
        JOIN research_documents d ON d.id = li.document_id
        WHERE li.review_id = ? AND d.soft_deleted = 0
      `).all(reviewId) as any[])
    : (db.prepare(`SELECT * FROM research_documents WHERE soft_deleted = 0`).all() as any[]);

  const byMethod: Record<string, number> = {};
  const byCountry: Record<string, number> = {};
  const byYear: Record<string, number> = {};
  const byTheme: Record<string, number> = {};

  for (const d of docs) {
    if (reviewId && d.screening_status === 'EXCLUDED') continue;
    const m = String(d.methodology || 'Other').split('(')[0].trim();
    byMethod[m] = (byMethod[m] || 0) + 1;
    byCountry[d.country_iso3 || 'IDN'] = (byCountry[d.country_iso3 || 'IDN'] || 0) + 1;
    const yr = String(d.publication_year || 2025);
    byYear[yr] = (byYear[yr] || 0) + 1;
    const th = d.theme_label || d.research_domain || 'Macroeconomics';
    byTheme[th] = (byTheme[th] || 0) + 1;
  }

  const toList = (obj: Record<string, number>) =>
    Object.entries(obj)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

  // Detect candidate gaps across the reviewed corpus
  const gapsCandidate: Array<{ category: string; title: string; description: string; question: string }> = [];
  if (Object.keys(byCountry).length === 1) {
    gapsCandidate.push({
      category: 'GEOGRAPHIC_GAP',
      title: `Keterbatasan Cakupan Geografis (${Object.keys(byCountry)[0]})`,
      description: 'Seluruh literatur terinklusi berfokus pada satu wilayah/negara sehingga validitas eksternal lintas kawasan perlu diuji.',
      question: 'Apakah mekanisme transmisi yang sama berlaku pada negara ASEAN pembanding atau provinsi non-Jawa?',
    });
  }
  const hasHighFreq = docs.some((d) => /2026|2025/.test(String(d.data_period)));
  if (!hasHighFreq) {
    gapsCandidate.push({
      category: 'PERIOD_GAP',
      title: 'Kesenjangan Data Periode Terkini (2025–2026)',
      description: 'Sebagian besar studi berakhir sebelum siklus pengetatan moneter terbaru 2025–2026.',
      question: 'Apakah elastisitas historis tetap stabil pada rezim suku bunga dan logistik periode 2025–2026?',
    });
  }

  return {
    totalAnalyzed: docs.filter((d) => !reviewId || d.screening_status !== 'EXCLUDED').length,
    methodologyDistribution: toList(byMethod),
    geographicDistribution: toList(byCountry),
    timelineDistribution: Object.entries(byYear).map(([year, count]) => ({ year, count })).sort((a, b) => a.year.localeCompare(b.year)),
    topicClusters: toList(byTheme),
    candidateGapHints: gapsCandidate,
  };
}

export function verifyResearchGap(gapId: string, decision: 'RESEARCHER_VERIFIED' | 'REJECTED', actorRole: string) {
  const existing = db.prepare(`SELECT * FROM research_gaps WHERE id = ?`).get(gapId) as any;
  if (!existing) throw new Error('Kandidat research gap tidak ditemukan.');
  db.prepare(`UPDATE research_gaps SET verification_status = ?, verified_by_role = ? WHERE id = ?`).run(decision, actorRole, gapId);
  writeAuditLog({
    actorRole,
    action: 'VERIFY_RESEARCH_GAP',
    objectType: 'ResearchGap',
    objectId: gapId,
    previousValue: { verification_status: existing.verification_status },
    newValue: { verification_status: decision },
    reason: `Verifikasi peneliti atas kandidat research gap ${existing.gap_code}`,
  });
  return { id: gapId, verificationStatus: decision, verifiedByRole: actorRole };
}
