import { db } from './db.ts';

export const RESEARCH_WORKFLOW_STAGES = [
  { code: 'USER_QUESTION', label: '1. User Question Ingestion & Sanitization' },
  { code: 'INTENT_CLASSIFICATION', label: '2. Intent & Domain Classification' },
  { code: 'RESEARCH_PLAN', label: '3. Structured Research Plan Generation' },
  { code: 'DATA_RETRIEVAL', label: '4. Authoritative Macro & ERP Data Retrieval' },
  { code: 'DATA_VALIDATION', label: '5. Data Completeness & Provenance Validation' },
  { code: 'GRAPH_CONTEXT_RETRIEVAL', label: '6. Economic Ontology Knowledge Graph Retrieval' },
  { code: 'CALCULATION', label: '7. Deterministic Financial & Macro Calculations' },
  { code: 'MODEL_EXECUTION', label: '8. Econometric, Transmission, Scenario & Sensitivity Execution' },
  { code: 'AGENT_ANALYSIS', label: '9. Multi-Agent Specialist Synthesis' },
  { code: 'CROSS_AGENT_REVIEW', label: '10. Cross-Agent Consistency Review' },
  { code: 'CITATION_VALIDATION', label: '11. Citation Verification & Hallucination Control' },
  { code: 'FINAL_REPORT', label: '12. 17-Section Institutional Report & Versioning' },
] as const;

export const AI_AGENT_CATALOG = [
  ['CHIEF_ORCHESTRATOR', 'Chief Research Orchestrator', 'ORCHESTRATOR', 'ALL', ['classifyIntent', 'buildPlan', 'dispatchAgents', 'synthesizeFindings'], 'Memahami pertanyaan, menyusun research plan 12 tahap, membagi tugas ke 10 agent spesialis, dan mengorkestrasi validasi akhir.'],
  ['MACRO_AGENT', 'Macroeconomic Research Agent', 'DOMAIN_SPECIALIST', 'MACROECONOMIC', ['queryEconomicObservations', 'computeDescriptiveStats'], 'Menganalisis PDB, inflasi CPI/PPI, kebijakan fiskal, tenaga kerja, daya beli, dan siklus bisnis Indonesia & global.'],
  ['MONETARY_AGENT', 'Monetary Policy Agent', 'DOMAIN_SPECIALIST', 'MONETARY', ['queryEconomicObservations', 'calcRealInterestRateFisher'], 'Menganalisis BI Rate, Fed Funds Rate, suku bunga kredit, likuiditas M2, kurva imbal hasil, dan kondisi kredit.'],
  ['FX_COMMODITY_AGENT', 'FX & Commodity Agent', 'DOMAIN_SPECIALIST', 'FX_COMMODITY', ['queryEconomicObservations', 'calcFxVolatilityAndReturn'], 'Menganalisis kurs USD/IDR, eksposur valas, minyak mentah Brent, batu bara termal, CPO, nikel, dan pasokan-permintaan komoditas.'],
  ['INDUSTRY_AGENT', 'Industry Research Agent', 'DOMAIN_SPECIALIST', 'INDUSTRY', ['queryIndustryExposures', 'runMacroTransmissionMap'], 'Menganalisis struktur 14 industri, rantai nilai, driver biaya, margin, dan sensitivitas permintaan sektoral.'],
  ['REGIONAL_AGENT', 'Regional Economic Agent', 'DOMAIN_SPECIALIST', 'REGIONAL', ['queryRegionalObservations', 'queryBpsMetadata'], 'Menganalisis ekonomi nasional & regional (Kalimantan Selatan 6300, Kalimantan Timur, Banjarbaru 6372, DKI Jakarta), PDRB, UMP, dan infrastruktur.'],
  ['ECONOMETRIC_AGENT', 'Econometric Agent', 'QUANTITATIVE', 'ECONOMETRIC', ['runMultipleOlsRegression', 'forecastHoltAndArimaProxy', 'computeCorrelationMatrix', 'computeEwmaAndGarchVolatility'], 'Menjalankan regresi OLS, korelasi Pearson, uji stasioneritas, peramalan Holt/ARIMA, proxy VAR/VECM, volatilitas EWMA/GARCH, dan evaluasi akurasi.'],
  ['BUSINESS_IMPACT_AGENT', 'Business Impact Agent', 'QUANTITATIVE', 'CORPORATE_FINANCE', ['loadEnterpriseBaseline', 'runMacroTransmissionMap', 'runScenarioSimulation', 'runSensitivityMatrix'], 'Menghubungkan variabel makro ke Revenue, COGS, OPEX, EBITDA, Cash Flow, Working Capital, Budget, Debt, dan Enterprise Risk EIOS.'],
  ['GEOPOLITICAL_AGENT', 'Geopolitical Agent', 'DOMAIN_SPECIALIST', 'GEOPOLITICAL', ['queryEconomicEvents', 'traverseOntologyGraph'], 'Menganalisis kebijakan tarif/TKDN, hambatan dagang, risiko negara, sanksi, dan disrupsi rantai pasok maritim.'],
  ['VALIDATION_AGENT', 'Research Validation Agent', 'GOVERNANCE_VALIDATION', 'GOVERNANCE', ['validateCompleteness', 'checkCausalSeparation'], 'Memvalidasi keandalan sumber, konsistensi rumus, pemisahan korelasi vs kausalitas, asumsi skenario, dan keterbatasan data.'],
  ['CITATION_VERIFIER', 'Citation Verification Agent', 'GOVERNANCE_VALIDATION', 'CITATIONS', ['verifyClaimEvidenceBindings', 'auditSourceUrls'], 'Memeriksa bahwa setiap klaim faktual memiliki Evidence ID, URL sumber resmi, periode data, dan tidak ada angka/sumber fiktif.'],
] as const;

export function seedResearchCopilotMetadata() {
  const now = new Date().toISOString();

  // 1. Seed 11 Agents
  const insAgent = db.prepare(`
    INSERT OR IGNORE INTO ai_agent_registry (agent_code, agent_name, category, domain_scope, allowed_tools_json, description, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const [code, name, cat, dom, tools, desc] of AI_AGENT_CATALOG) {
    insAgent.run(code, name, cat, dom, JSON.stringify(tools), desc, now);
  }

  // 2. Seed AI Model Registry
  const insModel = db.prepare(`
    INSERT OR IGNORE INTO ai_model_registry (model_id, provider, model_type, version_tag, is_free_tier, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
  `);
  insModel.run('gemini-4-hydrogen', 'Google Gemini', 'LLM', '4.0-hydrogen', 1, 'Model sintesis riset utama dengan schema terstruktur & thinkingLevel adaptif.', now);
  insModel.run('ECON-CALC-v2', 'EIOS Deterministic Engine', 'ECONOMETRIC', 'v2.4.0', 1, 'Fisher real rate, FX log-return/volatility, Holt-Linear & ARIMA proxy, EWMA/GARCH.', now);
  insModel.run('TRANSMISSION-v2', 'EIOS Transmission Map', 'SIMULATION', 'v2.0.0', 1, 'Pemetaan 14 industri, lag T+0..T+12M, dan transmisi makro ke 10 akun finansial.', now);
  insModel.run('SENSITIVITY-SCENARIO-v2', 'EIOS Scenario & Sensitivity', 'SIMULATION', 'v2.3.0', 1, 'Monte Carlo ter-seed, stres reversibel, sensitivitas non-linear, dan ambang batas.', now);
  insModel.run('ONTOLOGY-GRAPH-v2', 'EIOS Knowledge Graph', 'ONTOLOGY_GRAPH', 'v2.0.0', 1, 'Graf temporal 8 domain, traversal multi-hop, shortest path, & Brandes betweenness.', now);

  // 3. Seed Prompt Versions
  const insPrompt = db.prepare(`
    INSERT OR IGNORE INTO ai_prompt_versions (id, agent_code, version_tag, system_prompt, governance_constraints_json, is_active, created_by_role, created_at)
    VALUES (?, ?, ?, ?, ?, 1, 'CHIEF_ECONOMIST', ?)
  `);
  insPrompt.run(
    'PRM-ORCH-V3',
    'CHIEF_ORCHESTRATOR',
    'v3.0.0-institutional',
    'Institutional Economic Research Copilot: synthesize ONLY verified EIOS observations, deterministic model outputs, and Knowledge Graph evidence. Strictly tag ACTUAL vs STATISTICAL_CORRELATION vs MODEL_ESTIMATE vs SCENARIO_ASSUMPTION.',
    JSON.stringify([
      'NO_SOURCE_FABRICATION',
      'NO_NUMBER_FABRICATION',
      'EXPLICIT_MISSING_DATA_DISCLOSURE',
      'CORRELATION_NOT_CAUSATION',
      'RBAC_ENFORCED',
    ]),
    now
  );

  // 4. Seed 1 Exemplary Reference Institutional Research Project (if table empty) so Research Library is immediately rich
  const projCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM ai_research_projects`).get() as { cnt: number }).cnt;
  if (projCnt === 0) {
    const pid = 'PRJ-DEMO-FX-MFG';
    const qid = 'RQ-DEMO-1';
    db.prepare(`
      INSERT INTO ai_research_projects (
        id, project_code, title, status, primary_domain, entity_id, country_iso3, region_code,
        model_id, prompt_version_id, current_stage, progress_pct, confidence_score,
        review_status, reproducibility_hash, token_usage_json, created_by_role, created_at, updated_at
      ) VALUES (?, ?, ?, 'COMPLETED', 'FX_COMMODITY', 'ALL', 'IDN', 'IDN-NAT', 'gemini-4-hydrogen', 'PRM-ORCH-V3', 'FINAL_REPORT', 100, 0.91, 'APPROVED', 'SHA256-EIOS-FXMFG-2026', ?, 'CHIEF_ECONOMIST', ?, ?)
    `).run(
      pid,
      'RSH-2026-001',
      'Analisis Transmisi Pelemahan Rupiah terhadap Industri Manufaktur Impor & Margin EIOS',
      JSON.stringify({ promptTokens: 2840, candidateTokens: 1620, totalTokens: 4460, source: 'BASELINE_VERIFIED' }),
      now,
      now
    );

    db.prepare(`
      INSERT INTO ai_research_questions (id, project_id, sequence_no, question_text, intent_classification, target_domains_json, asked_by_role, created_at)
      VALUES (?, ?, 1, 'Bagaimana pelemahan rupiah memengaruhi industri manufaktur yang bergantung pada bahan baku impor dan struktur margin EIOS?', 'FX_TRANSMISSION_INDUSTRY_IMPACT', ?, 'CHIEF_ECONOMIST', ?)
    `).run(qid, pid, JSON.stringify(['FX', 'INDUSTRY', 'CORPORATE_FINANCE', 'ONTOLOGY_GRAPH']), now);

    const stages = RESEARCH_WORKFLOW_STAGES.map((s) => ({
      ...s,
      status: 'COMPLETED',
      summary: 'Terverifikasi pada repositori riset institusional EIOS.',
      timestamp: now,
    }));
    db.prepare(`
      INSERT INTO ai_research_plans (id, project_id, version_no, stages_json, methodology_notes, created_at, updated_at)
      VALUES ('RPLN-DEMO-1', ?, 1, ?, 'OLS FX elasticity + Macro Transmission Map + Ontology Graph 2-Hop Traversal', ?, ?)
    `).run(pid, JSON.stringify(stages), now, now);

    db.prepare(`
      INSERT INTO ai_research_evidence (
        id, project_id, evidence_code, source_name, source_category, source_url,
        publication_date, retrieval_date, data_period, extract_text, related_claim,
        reliability_assessment, verification_status, created_at
      ) VALUES
      ('EVID-DEMO-1', ?, 'EVID-FX-01', 'Bank Indonesia & ECB Frankfurter Feed', 'PRIMARY_OFFICIAL', 'https://api.frankfurter.app', '2026-12-01', '2026-12-09', '2025-2026', 'Kurs referensi USD/IDR dan volatilitas log-return tahunan tercatat pada tabel economic_observations.', 'Pergerakan USD/IDR meneruskan tekanan langsung ke landed cost bahan baku impor.', 'HIGH', 'VERIFIED', ?),
      ('EVID-DEMO-2', ?, 'EVID-GL-02', 'EIOS General Ledger & Procurement Matrix', 'INTERNAL_LEDGER', 'internal://eios/sensitivity', '2026-12-01', '2026-12-09', '2026-Q4', 'Komponen impor manufaktur sebesar 35% dari COGS dengan utang floating rate 60%.', 'Sensitivitas depresiasi FX +5% menekan COGS dan rasio EBITDA manufaktur.', 'HIGH', 'VERIFIED', ?)
    `).run(pid, now, pid, now);

    db.prepare(`
      INSERT INTO ai_research_claims (id, project_id, claim_code, section_key, claim_text, epistemic_tag, requires_citation, verification_status, created_at)
      VALUES
      ('CLM-DEMO-1', ?, 'CLM-01', 'currentConditions', 'Data kurs USD/IDR aktual bersumber dari feed resmi Frankfurter/BI pada basis data economic_observations.', 'ACTUAL', 1, 'SUPPORTED', ?),
      ('CLM-DEMO-2', ?, 'CLM-02', 'businessImpact', 'Simulasi depresiasi USD/IDR +5% menaikkan beban COGS manufaktur melalui porsi bahan baku impor 35%.', 'MODEL_ESTIMATE', 1, 'SUPPORTED', ?)
    `).run(pid, now, pid, now);

    db.prepare(`
      INSERT INTO ai_research_citations (id, project_id, claim_id, evidence_id, support_score, verifier_note, created_at)
      VALUES
      ('CIT-DEMO-1', ?, 'CLM-DEMO-1', 'EVID-DEMO-1', 0.98, 'Evidence terverifikasi cocok dengan observasi aktual SQLite.', ?),
      ('CIT-DEMO-2', ?, 'CLM-DEMO-2', 'EVID-DEMO-2', 0.96, 'Didukung koefisien struktur biaya GL & parameter sensitivitas.', ?)
    `).run(pid, now, pid, now);

    const demoReport = {
      title: 'Riset Transmisi Pelemahan Rupiah terhadap Industri Manufaktur Impor & Margin EIOS',
      executiveSummary: 'Pelemahan USD/IDR menyalurkan tekanan biaya langsung ke sektor manufaktur berbahan baku impor (porsi impor 35% COGS). Kombinasi transmisi kurs dan suku bunga memerlukan strategi lindung nilai selektif dan penyesuaian harga jual bertahap.',
      researchQuestion: 'Bagaimana pelemahan rupiah memengaruhi industri manufaktur yang bergantung pada bahan baku impor dan struktur margin EIOS?',
      scopeAndMethodology: 'Menggabungkan observasi resmi USD/IDR (Bank Indonesia / ECB), struktur GL & Procurement EIOS, jalur graf ontologi (CORP-MFG -> CMD-RESIN -> FIN-COGS), dan simulasi Sensitivity Matrix.',
      currentConditions: '[ACTUAL] Nilai tukar USD/IDR dan indeks inflasi IHK dipantau langsung pada economic_observations; profil struktur biaya manufaktur menunjukkan ketergantungan impor resin petrokimia dari koridor Asia Timur.',
      historicalAnalysis: '[ACTUAL] Seri waktu historis FX menunjukkan episode volatilitas berkumpul (EWMA/GARCH) pada fase pengetatan moneter global.',
      keyDrivers: ['Nilai Tukar USD/IDR (FX Pass-Through 0.35x COGS)', 'Harga Resin Petrokimia & Minyak Brent', 'Biaya Logistik Maritim & Asuransi Impor'],
      statisticalEvidence: '[MODEL_ESTIMATE] Estimasi sensitivitas kuartalan menunjukkan setiap depresiasi USD/IDR +5% berinteraksi non-linier dengan kenaikan komoditas +10% dalam menekan marjin kotor.',
      economicRelationships: '[STATISTICAL_CORRELATION] Graf ontologi menunjukkan simpul ECON-FX-USDIDR memiliki tautan kausal terdokumentasi ke FIN-COGS (OEV-FX-IMPORT) serta eksposur ke CORP-MFG.',
      industryImplications: 'Sektor Manufaktur dan Logistik menghadapi kompresi margin lebih cepat dibanding sektor komoditas ekspor (Energy/Plantation) yang menikmati natural hedge pendapatan USD.',
      businessImpact: '[SCENARIO_ASSUMPTION] Pada skenario stres FX +5% dan BI Rate +75 bps, COGS manufaktur meningkat disertai kenaikan beban bunga fasilitas utang floating 60%.',
      forecast: '[FORECAST] Proyeksi Holt-Linear PDB dan kurs mempertahankan band proyeksi moderat 12 bulan dengan kewaspadaan risiko eksternal.',
      scenarioAnalysis: '[SCENARIO_ASSUMPTION] Dibandingkan dengan Base Case, skenario Stagflation menuntut cadangan kas likuiditas tambahan dan pengetatan pagu OPEX non-esensial.',
      risksAndOpportunities: 'Risiko utama: konsentrasi pemasok petrokimia impor (34% spend share). Peluang: substitusi bertahap material domestik (TKDN) dan kontrak forward FX berjangka.',
      strategicConsiderations: ['Terapkan hedging bertahap 40-60% kewajiban impor USD jangka pendek.', 'Diversifikasi pemasok bahan baku domestik untuk menekan HHI konsentrasi.', 'Negosiasikan klausul fuel/FX pass-through bertahap dengan segmen pelanggan B2B.'],
      limitations: 'Korelasi historis antarvariabel makro bersifat asosiatif dan dapat bergeser saat rezim kebijakan moneter berubah.',
      references: ['[EVID-FX-01] Bank Indonesia & ECB Frankfurter Daily FX Series', '[EVID-GL-02] EIOS Internal GL, Sensitivity & Ontology Knowledge Graph (OEV-FX-IMPORT)'],
    };

    db.prepare(`
      INSERT INTO ai_research_reports (id, project_id, version_no, title, report_json, markdown_content, citation_coverage_pct, hallucination_check_status, created_by_role, created_at)
      VALUES ('RREP-DEMO-1', ?, 1, ?, ?, '# Riset Transmisi Pelemahan Rupiah\n\nRingkasan terverifikasi dalam repositori EIOS.', 100, 'PASSED', 'CHIEF_ECONOMIST', ?)
    `).run(pid, demoReport.title, JSON.stringify(demoReport), now);

    db.prepare(`
      INSERT INTO ai_research_versions (id, project_id, version_tag, change_summary, assumptions_snapshot_json, model_outputs_snapshot_json, reproducibility_hash, created_by_role, created_at)
      VALUES ('RVER-DEMO-1', ?, 'v1.0.0', 'Publikasi awal riset terverifikasi EIOS', '{}', '{}', 'SHA256-EIOS-FXMFG-2026', 'CHIEF_ECONOMIST', ?)
    `).run(pid, now);
  }
}
