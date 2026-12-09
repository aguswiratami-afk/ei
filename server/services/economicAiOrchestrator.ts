import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../db.ts';
import { writeAuditLog } from '../engines.ts';
import { sanitizePromptInput } from '../middleware/security.ts';
import {
  calcFxVolatilityAndReturn,
  calcRealInterestRateFisher,
} from '../engines/economicCalculationEngine.ts';
import {
  computeDescriptiveStats,
  forecastHoltAndArimaProxy,
} from '../engines/econometricEngine.ts';
import {
  loadEnterpriseFinancialBaseline,
  runMacroToEnterpriseTransmission,
} from '../engines/transmissionAndScenarioEngine.ts';
import { retrieveGraphContextForQuery } from '../engines/economicOntologyEngine.ts';

export type EconomicResearchAgent =
  | 'Macro Economist'
  | 'Monetary & FX Strategist'
  | 'Inflation & Commodity Analyst'
  | 'Supply Chain & Trade Analyst'
  | 'Labor & Regional Analyst'
  | 'Quantitative Econometrician'
  | 'Corporate Impact & Risk Officer';

export function classifyEconomicResearchAgent(question: string, requestedAgent?: string): EconomicResearchAgent {
  if (
    requestedAgent &&
    [
      'Macro Economist',
      'Monetary & FX Strategist',
      'Inflation & Commodity Analyst',
      'Supply Chain & Trade Analyst',
      'Labor & Regional Analyst',
      'Quantitative Econometrician',
      'Corporate Impact & Risk Officer',
    ].includes(requestedAgent)
  ) {
    return requestedAgent as EconomicResearchAgent;
  }

  const q = question.toLowerCase();
  if (/kurs|usd|idr|bi rate|suku bunga|moneter|yield|obligasi|fed|ecb/.test(q)) {
    return 'Monetary & FX Strategist';
  }
  if (/inflasi|ihk|cpi|minyak|batu bara|cpo|nikel|emas|beras|komoditas/.test(q)) {
    return 'Inflation & Commodity Analyst';
  }
  if (/ekspor|impor|rantai pasok|logistik|pelabuhan|perdagangan|tarif/.test(q)) {
    return 'Supply Chain & Trade Analyst';
  }
  if (/tenaga kerja|upah|ump|pengangguran|kalimantan|banjarbaru|kalsel|regional|pdrb/.test(q)) {
    return 'Labor & Regional Analyst';
  }
  if (/regresi|korelasi|arima|forecast|proyeksi|monte carlo|volatilitas|ekonometrika/.test(q)) {
    return 'Quantitative Econometrician';
  }
  if (/dampak|margin|laba|anggaran|risiko|kas|perusahaan|utang|pajak/.test(q)) {
    return 'Corporate Impact & Risk Officer';
  }
  return 'Macro Economist';
}

export async function runEconomicResearchOrchestrator(input: {
  question: string;
  entityId: string;
  countryIso3?: string;
  regionCode?: string;
  requestedAgent?: string;
  actorRole: string;
}) {
  const { cleaned: cleanQuestion, flagged } = sanitizePromptInput(input.question);
  if (!cleanQuestion) {
    throw new Error('Pertanyaan riset ekonomi tidak valid atau kosong.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada server environment (Settings > Secrets).');
  }

  const agent = classifyEconomicResearchAgent(cleanQuestion, input.requestedAgent);
  const countryIso3 = String(input.countryIso3 || 'IDN').toUpperCase();
  const regionCode = String(input.regionCode || 'IDN-NAT').toUpperCase();

  // Step 1: Deterministic Database Retrieval
  const latestObservations = db.prepare(`
    SELECT o.indicator_code, i.name as indicator_name, o.country_iso3, o.region_code, o.period_code, o.period_date, o.value, o.unit, o.data_classification, o.source_name
    FROM economic_observations o
    JOIN economic_indicators i ON i.code = o.indicator_code
    WHERE o.country_iso3 IN (?, 'IDN', 'USA', 'CHN')
       OR o.region_code IN (?, 'IDN-NAT', 'IDN-KS', 'IDN-KS-BJB')
    ORDER BY o.period_date DESC
    LIMIT 90
  `).all(countryIso3, regionCode) as any[];

  const regionInfo = db.prepare(`SELECT * FROM economic_regions WHERE code = ?`).get(regionCode) as any;
  const channels = db.prepare(`SELECT * FROM economic_transmission_channels`).all() as any[];
  const researchDocs = db.prepare(`SELECT code, title, author_org, publish_year, methodology_note, source_url FROM economic_research_docs`).all() as any[];
  const recentEvents = db.prepare(`SELECT event_date, title, severity, summary, source_name FROM economic_events ORDER BY event_date DESC LIMIT 8`).all() as any[];
  const alerts = db.prepare(`SELECT indicator_code, severity, title, metric_value, threshold_value, message FROM economic_alerts WHERE status = 'OPEN' LIMIT 10`).all() as any[];

  // Step 2: Deterministic Calculation Engines
  const fxSeries = latestObservations
    .filter((o) => o.indicator_code === 'FX_USD_IDR')
    .sort((a, b) => a.period_date.localeCompare(b.period_date))
    .map((o) => Number(o.value));

  const gdpSeriesIdn = latestObservations
    .filter((o) => o.indicator_code === 'GDP_GROWTH_YOY' && o.country_iso3 === 'IDN')
    .sort((a, b) => a.period_date.localeCompare(b.period_date))
    .map((o) => Number(o.value));

  const cpiSeriesIdn = latestObservations
    .filter((o) => o.indicator_code === 'CPI_INFLATION_YOY' && o.country_iso3 === 'IDN')
    .sort((a, b) => a.period_date.localeCompare(b.period_date))
    .map((o) => Number(o.value));

  const latestCpiIdn = cpiSeriesIdn.length > 0 ? cpiSeriesIdn[cpiSeriesIdn.length - 1] : null;
  const latestPolicyRateRow = latestObservations.find((o) => o.indicator_code === 'POLICY_RATE' && o.country_iso3 === 'IDN');
  const fisherRealRate =
    latestPolicyRateRow && latestCpiIdn !== null
      ? calcRealInterestRateFisher(Number(latestPolicyRateRow.value), latestCpiIdn)
      : null;

  const fxStats = fxSeries.length >= 2 ? calcFxVolatilityAndReturn(fxSeries, 52) : null;
  const gdpForecast = gdpSeriesIdn.length >= 3 ? forecastHoltAndArimaProxy(gdpSeriesIdn, 3, 'HOLT_TREND') : null;
  const gdpDescriptive = gdpSeriesIdn.length > 0 ? computeDescriptiveStats(gdpSeriesIdn) : null;

  const enterpriseBaseline = loadEnterpriseFinancialBaseline(input.entityId);
  const stressSim = runMacroToEnterpriseTransmission({
    entityId: input.entityId,
    gdpGrowthDeltaPct: -1.0,
    cpiDeltaPct: 1.5,
    biRateDeltaBps: 75,
    usdIdrDeltaPct: 5.0,
    oilDeltaPct: 15.0,
    wageDeltaPct: 4.5,
    monteCarloIterations: 300,
  });

  const groundedBundle = {
    queryContext: {
      assignedAgent: agent,
      entityScope: input.entityId,
      countryFocus: countryIso3,
      regionFocus: regionInfo || { code: regionCode, name: regionCode },
      actorRole: input.actorRole,
      promptInjectionSanitized: flagged,
      observationCountAvailable: latestObservations.length,
    },
    observedData: latestObservations.slice(0, 45),
    deterministicAnalytics: {
      gdpDescriptiveIdn: gdpDescriptive,
      gdpHoltForecastIdn: gdpForecast,
      fxVolatilitySummary: fxStats,
      fisherRealInterestRate: fisherRealRate,
    },
    enterpriseBaseline,
    stressTransmissionBenchmark: {
      note: 'SCENARIO_ASSUMPTION (+5% USD/IDR, +75 bps BI Rate, +1.5% CPI, -1.0% GDP)',
      baselineSource: stressSim.baselineSource,
      netProfitDeltaIdr: stressSim.simulated.netProfitDeltaIdr,
      simNetMarginPct: stressSim.simulated.simNetMarginPct,
      topTornadoDriver: stressSim.tornado[0] || null,
      monteCarloP5ToP95: [stressSim.monteCarlo.p5, stressSim.monteCarlo.p95],
    },
    transmissionChannels: channels,
    ontologyKnowledgeContext: retrieveGraphContextForQuery(cleanQuestion, 10),
    recentEvents,
    openEconomicAlerts: alerts,
    verifiedMethodologyRefs: researchDocs,
  };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Pertanyaan Riset (${input.actorRole} -> ${agent}): "${cleanQuestion}"

Bundle Data Terotorisasi & Hasil Kalkulasi Deterministik (JSON):
${JSON.stringify(groundedBundle, null, 2)}`,
    config: {
      systemInstruction: `Anda adalah ${agent} pada Economic Intelligence OS (EIOS).
ATURAN NON-FABRIKASI & TATA KELOLA KETAT:
1. DILARANG KERAS mengarang angka ekonomi, data regional (seperti Kalimantan Selatan / Banjarbaru), atau statistik perusahaan di luar JSON di atas.
2. Jika data suatu wilayah/indikator berjumlah 0 atau tidak tersedia pada 'observedData' (misalnya observasi BPS lokal belum diinput/disinkronkan), nyatakan secara tegas dan eksplisit bahwa data aktual belum tersedia pada basis data EIOS dan perlu sinkronisasi/impor resmi.
3. Pisahkan dengan tegas antara: ACTUAL (data resmi terobservasi), STATISTICAL_CORRELATION (korelasi statistik non-kausal), MODEL_ESTIMATE / FORECAST (hasil estimasi/proyeksi model), dan SCENARIO_ASSUMPTION (simulasi shock).
4. Jangan pernah mengklaim korelasi statistik sebagai kausalitas absolut.
5. Gunakan Bahasa Indonesia korporat-ekonomis yang terstruktur, objektif, dan bernilai keputusan eksekutif.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING, description: '1. Ringkasan Eksekutif langsung atas pertanyaan.' },
          currentConditions: { type: Type.STRING, description: '2. Kondisi Ekonomi Terkini berdasarkan observedData (sebutkan tanggal & sumber).' },
          historicalContext: { type: Type.STRING, description: '3. Konteks Historis & Tren seri waktu yang tersedia.' },
          keyDrivers: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4. Penggerak Utama ekonomi/pasar yang teridentifikasi.',
          },
          statisticalEvidence: { type: Type.STRING, description: '5. Bukti Statistik & Kuantitatif (mean, volatilitas, R2/forecast, dengan batasan non-kausal).' },
          economicTransmission: { type: Type.STRING, description: '6. Mekanisme Transmisi Makro-ke-Bisnis antar domain.' },
          businessImpact: { type: Type.STRING, description: '7. Dampak Bisnis Terkuantifikasi pada P&L, COGS, Kas, Anggaran, dan Utang EIOS.' },
          scenarioAnalysis: { type: Type.STRING, description: '8. Analisis Skenario & Sensitivitas (tandai jelas sebagai SCENARIO_ASSUMPTION).' },
          risksAndOpportunities: { type: Type.STRING, description: '9. Risiko Utama dan Peluang Strategis.' },
          strategicConsiderations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '10. Pertimbangan Strategis untuk keputusan manajemen (Human-in-the-Loop).',
          },
          sourcesAndMethodology: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '11. Daftar sumber observasi aktual, kode indikator, serta metodologi kalkulasi yang dikutip.',
          },
          confidenceAndLimitations: { type: Type.STRING, description: '12. Tingkat keyakinan, kesenjangan data (jika ada), dan batasan model.' },
        },
        required: [
          'executiveSummary',
          'currentConditions',
          'historicalContext',
          'keyDrivers',
          'statisticalEvidence',
          'economicTransmission',
          'businessImpact',
          'scenarioAnalysis',
          'risksAndOpportunities',
          'strategicConsiderations',
          'sourcesAndMethodology',
          'confidenceAndLimitations',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text || '{}').trim());

  const reportId = `ERPT-${Date.now()}`;
  const nowTs = new Date().toISOString();
  db.prepare(`
    INSERT INTO economic_reports (id, title, agent_name, question, country_iso3, region_code, report_json, observations_grounded, model_name, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'gemini-4-hydrogen', ?, ?)
  `).run(
    reportId,
    `${agent}: ${cleanQuestion.slice(0, 72)}`,
    agent,
    cleanQuestion,
    countryIso3,
    regionCode,
    JSON.stringify(parsed),
    latestObservations.length,
    input.actorRole,
    nowTs
  );

  writeAuditLog({
    actorRole: input.actorRole,
    action: 'ECONOMIC_AI_RESEARCH',
    objectType: 'EconomicAIAgent',
    objectId: reportId,
    newValue: { question: cleanQuestion, countryIso3, regionCode, obsUsed: latestObservations.length },
    reason: 'Eksekusi Multi-Agent Economic Research Orchestrator dengan grounding deterministik',
  });

  return {
    reportId,
    agent,
    report: parsed,
    metadata: {
      countryIso3,
      regionCode,
      entityScope: input.entityId,
      observationsGrounded: latestObservations.length,
      model: 'gemini-4-hydrogen',
      timestamp: nowTs,
    },
  };
}
