import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../db.ts';
import { writeAuditLog } from '../engines.ts';
import { sanitizePromptInput } from '../middleware/security.ts';
import {
  computeLocationIntelligenceScore,
  computeSpatialEconometrics,
  getDemographicRegionalWorkspace,
} from './demographicRegionalEngine.ts';

export const REGIONAL_COPILOT_AGENTS = [
  { code: 'DEMOGRAPHIC_ANALYST', name: 'Demographic Analyst', responsibility: 'Struktur populasi, piramida umur, dependency ratio, migrasi & urbanisasi' },
  { code: 'HOUSEHOLD_ECONOMIST', name: 'Household Economist', responsibility: 'Pendapatan nominal, riil, disposable income & distribusi kuintil' },
  { code: 'CONSUMER_ECONOMIST', name: 'Consumer Economist', responsibility: 'Daya beli riil, keranjang belanja, MPC, Engel curve & elastisitas' },
  { code: 'LABOR_ECONOMIST', name: 'Labor Economist', responsibility: 'TPAK, pengangguran, sektor informal, keterampilan & produktivitas' },
  { code: 'POVERTY_ANALYST', name: 'Poverty Analyst', responsibility: 'Kemiskinan (P0/P1/P2), rasio Gini & ketimpangan multidimensional' },
  { code: 'REGIONAL_ECONOMIST', name: 'Regional Economist', responsibility: 'PDRB, struktur sektor, Location Quotient (LQ) & Shift-Share' },
  { code: 'SPATIAL_ANALYST', name: 'Spatial Analyst', responsibility: "Moran's I, Geary's C, klaster LISA, SAR/SEM/SDM & konvergensi wilayah" },
  { code: 'INFRASTRUCTURE_ANALYST', name: 'Infrastructure Analyst', responsibility: 'Pelabuhan, bandara, jalan, energi, logistik & konektivitas koridor' },
  { code: 'DEMAND_ANALYST', name: 'Demand Analyst', responsibility: 'Ukuran permintaan pasar lokal, segmen ritel/industri & location score' },
  { code: 'FORECASTING_ANALYST', name: 'Forecasting Analyst', responsibility: 'Proyeksi pertumbuhan, interval kepercayaan & metrik backtest RMSE/MAPE' },
  { code: 'EVIDENCE_AUDITOR', name: 'Evidence Auditor', responsibility: 'Verifikasi granularitas wilayah, provenance BPS/BI & anti-halusinasi' },
  { code: 'EXECUTIVE_ANALYST', name: 'Executive Analyst', responsibility: 'Sintesis rekomendasi strategis lintas modul EIOS' },
];

export function validateStatisticalDisclosure(input: {
  householdsCount?: number;
  containsIndividualPii?: boolean;
}) {
  if (input.containsIndividualPii) {
    throw new Error('Statistical Disclosure Control: EIOS melarang penyimpanan atau penampilan data individu/rumah tangga non-agregat.');
  }
  if (input.householdsCount !== undefined && input.householdsCount > 0 && input.householdsCount < 5) {
    throw new Error('Statistical Disclosure Control: Sel agregasi kurang dari 5 rumah tangga disupresi untuk mencegah identifikasi individu.');
  }
}

export function logRegionalAccess(geoId: string | null, moduleTab: string, actorRole: string, actionType: string, detail: string) {
  db.prepare(`
    INSERT INTO regional_access_logs (id, geo_id, module_tab, actor_role, action_type, disclosure_check_passed, detail, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
  `).run(`RGAL-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`, geoId, moduleTab, actorRole, actionType, detail.slice(0, 280), new Date().toISOString());
}

export function runCustomRegionalScenario(input: {
  geoId: string;
  name: string;
  commodityShockPct: number;
  inflationShockPct: number;
  infraCapexBoostPct: number;
  actorRole: string;
}) {
  const ws = getDemographicRegionalWorkspace(input.geoId);
  const isResourceHeavy = ws.industryLqAndShiftShare.some((s) => s.sectorCode === 'MINING_QUARRY' && s.locationQuotient > 1.2);
  const commodityBeta = isResourceHeavy ? 0.085 : 0.025;

  const baseGrowth = ws.kpis.pdrbGrowthPct;
  const projGrowth = Number(
    (baseGrowth + input.commodityShockPct * commodityBeta - input.inflationShockPct * 0.24 + input.infraCapexBoostPct * 0.14).toFixed(2)
  );
  const projPPDelta = Number(
    (-input.inflationShockPct * 0.92 + input.commodityShockPct * (commodityBeta * 0.65) + input.infraCapexBoostPct * 0.12).toFixed(2)
  );
  const projDemandDelta = Number((projPPDelta * ws.kpis.mpcEstimate * 1.45 + input.infraCapexBoostPct * 0.22).toFixed(2));

  const id = `RSC-USR-${Date.now()}`;
  const code = `SCN-REG-${Date.now().toString().slice(-4)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO regional_scenarios (
      id, scenario_code, geo_id, name, description, commodity_shock_pct, inflation_shock_pct, infra_capex_boost_pct,
      projected_pdrb_growth_pct, projected_purchasing_power_delta_pct, projected_demand_delta_pct, created_by_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    code,
    ws.activeGeo.id,
    input.name.trim().slice(0, 120),
    `Simulasi shock komoditas ${input.commodityShockPct}%, inflasi ${input.inflationShockPct}%, CAPEX infrastruktur +${input.infraCapexBoostPct}%`,
    input.commodityShockPct,
    input.inflationShockPct,
    input.infraCapexBoostPct,
    projGrowth,
    projPPDelta,
    projDemandDelta,
    input.actorRole,
    now
  );

  writeAuditLog({
    actorRole: input.actorRole,
    action: 'CREATE_REGIONAL_SCENARIO',
    objectType: 'RegionalScenario',
    objectId: id,
    newValue: { geoId: ws.activeGeo.id, projGrowth, projPPDelta, projDemandDelta },
    reason: `Simulasi skenario ekonomi regional pada ${ws.activeGeo.name}`,
  });

  return { id, scenarioCode: code, projectedPdrbGrowthPct: projGrowth, projectedPurchasingPowerDeltaPct: projPPDelta, projectedDemandDeltaPct: projDemandDelta };
}

export function syncDemographicSignalToEiosModule(input: {
  geoId: string;
  targetModule: 'ONTOLOGY_GRAPH' | 'BUSINESS_IMPACT_INSIGHT' | 'INDUSTRY_DEMAND';
  actorRole: string;
}) {
  const ws = getDemographicRegionalWorkspace(input.geoId);
  const g = ws.activeGeo;
  const now = new Date().toISOString();

  if (input.targetModule === 'ONTOLOGY_GRAPH') {
    const srcId = `OSRC-REG-${g.id}`;
    db.prepare(`
      INSERT OR IGNORE INTO ontology_sources (id, source_code, name, authority_type, reliability_score, url, created_at)
      VALUES (?, ?, ?, 'REGIONAL_STATISTICS', 0.94, 'https://www.bps.go.id', ?)
    `).run(srcId, `REG-${g.bps_code || g.id}`, `BPS & EIOS Regional Analytics (${g.name})`, now);

    const evId = `OEV-REG-${g.id}`;
    db.prepare(`
      INSERT OR IGNORE INTO ontology_evidence (id, evidence_code, title, methodology, statistical_summary, source_id, confidence_score, valid_date, created_by_role, created_at)
      VALUES (?, ?, ?, 'Regional PDRB, Purchasing Power & Location Quotient Analysis', ?, ?, 0.91, '2025-12-31', ?, ?)
    `).run(
      evId,
      `EV-REG-${g.id}`,
      `Profil Demografi & Daya Beli ${g.name}`,
      `Populasi ${ws.kpis.population2025.toLocaleString('id-ID')}, PPI ${ws.kpis.purchasingPowerIndex}, PDRB tumbuh ${ws.kpis.pdrbGrowthPct}%, Permintaan RT Rp ${ws.kpis.totalHouseholdDemandBillionIdr}M.`,
      srcId,
      input.actorRole,
      now
    );

    const subtypeCode =
      g.admin_level === 'COUNTRY'
        ? 'COUNTRY'
        : g.admin_level === 'ISLAND_CORRIDOR'
        ? 'REGION'
        : g.admin_level === 'PROVINCE'
        ? 'PROVINCE'
        : 'CITY';

    const nodeId = `GEO-NODE-${g.id}`;
    db.prepare(`
      INSERT OR IGNORE INTO ontology_entities (
        id, canonical_id, entity_code, name, normalized_name, domain_category, subtype_code,
        country_iso3, region_code, source_table, source_record_id, confidence, status,
        metadata_json, created_by_role, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'GEOGRAPHIC', ?, ?, ?, 'geographic_entities', ?, 0.95, 'ACTIVE', ?, ?, ?, ?)
    `).run(
      nodeId,
      `CANON-${nodeId}`,
      nodeId,
      g.name,
      g.name.toLowerCase(),
      subtypeCode,
      g.country_iso3,
      g.region_code,
      g.id,
      JSON.stringify({ bpsCode: g.bps_code, pdrbGrowthPct: ws.kpis.pdrbGrowthPct, ppi: ws.kpis.purchasingPowerIndex }),
      input.actorRole,
      now,
      now
    );

    let linksCreated = 0;
    const targets = [
      { target: 'CORP-MFG', rel: 'INFLUENCES', note: `Daya beli regional (PPI ${ws.kpis.purchasingPowerIndex}) memengaruhi permintaan manufaktur & ritel.` },
      { target: 'ECON-CPI', rel: 'CORRELATES_WITH', note: `Inflasi daerah (${ws.kpis.latestHeadlineInflationPct}% YoY) berko-pergerakan dengan IHK nasional.` },
      { target: 'IND-LOGISTICS', rel: 'TRANSMITS_THROUGH', note: `Aset infrastruktur & koridor distribusi pada ${g.name}.` },
    ];
    for (const t of targets) {
      if (db.prepare(`SELECT id FROM ontology_entities WHERE id = ?`).get(t.target)) {
        const eid = `OREL-${nodeId}-${t.target}`;
        const r = db.prepare(`
          INSERT OR IGNORE INTO ontology_relationships (
            id, edge_code, source_entity_id, target_entity_id, relationship_type,
            weight, polarity, lag_months, valid_from, valid_to, observed_at,
            source_id, confidence, evidence_id, relationship_status, version_tag,
            methodology_note, metadata_json, created_by_role, created_at
          ) VALUES (?, ?, ?, ?, ?, 0.78, 'POSITIVE', 1, '2025-01-01', NULL, ?, ?, 0.88, ?, 'ACTIVE', 'v2.0.0', ?, '{}', ?, ?)
        `).run(eid, eid, nodeId, t.target, t.rel, now, srcId, evId, t.note, input.actorRole, now);
        if (r.changes > 0) linksCreated++;
      }
    }

    writeAuditLog({
      actorRole: input.actorRole,
      action: 'SYNC_REGIONAL_TO_ONTOLOGY',
      objectType: 'OntologyEntity',
      objectId: nodeId,
      newValue: { geoId: g.id, linksCreated },
      reason: `Sinkronisasi indikator wilayah ${g.name} ke Economic Ontology Graph`,
    });

    return { targetModule: input.targetModule, ontologyNodeId: nodeId, linksCreated, message: `${g.name} tersinkron ke Economic Ontology Graph (${linksCreated} relasi baru).` };
  }

  // Push Purchasing Power & Demand signal into Enterprise Executive Insights
  const insId = `EINS-REG-${Date.now()}`;
  const title = input.targetModule === 'INDUSTRY_DEMAND'
    ? `Potensi Permintaan Pasar Regional: ${g.name} (Rp ${ws.kpis.totalHouseholdDemandBillionIdr.toLocaleString('id-ID')} Miliar/thn)`
    : `Sinyal Daya Beli & Struktur Biaya Regional: ${g.name} (PPI ${ws.kpis.purchasingPowerIndex})`;
  const summary = `Populasi ${ws.kpis.population2025.toLocaleString('id-ID')} jiwa (tumbuh ${ws.kpis.popGrowthPct}%), upah riil ${ws.kpis.realWageGrowthPct}%, MPC ${ws.kpis.mpcEstimate}, serta PDRB tumbuh ${ws.kpis.pdrbGrowthPct}% YoY. Granularitas: ${g.admin_level} (${g.bps_code}).`;

  db.prepare(`
    INSERT INTO executive_insights (id, entity_id, domain, severity, title, narrative, metric_value, recommendation, created_at)
    VALUES (?, 'ALL', 'ECONOMIC_REGIONAL', 'MEDIUM', ?, ?, ?, ?, ?)
  `).run(
    insId,
    title,
    summary,
    ws.kpis.totalHouseholdDemandBillionIdr,
    `Kalibrasikan target penjualan, alokasi stok regional, dan proyeksi permintaan di Business Impact / Scenario Lab untuk wilayah ${g.name}.`,
    now
  );

  writeAuditLog({
    actorRole: input.actorRole,
    action: 'PUSH_DEMOGRAPHIC_INSIGHT',
    objectType: 'ExecutiveInsight',
    objectId: insId,
    newValue: { geoId: g.id, targetModule: input.targetModule },
    reason: `Integrasi sinyal daya beli & permintaan ${g.name} ke EIOS Executive & Business Impact`,
  });

  return { targetModule: input.targetModule, insightId: insId, message: `Sinyal permintaan & daya beli ${g.name} berhasil dikirim ke Executive & Business Impact Intelligence.` };
}

export async function askDemographicRegionalCopilot(input: {
  question: string;
  geoId?: string;
  actorRole: string;
}) {
  const { cleaned } = sanitizePromptInput(input.question, 1600);
  if (!cleaned || cleaned.length < 5) {
    throw new Error('Pertanyaan riset regional minimal 5 karakter.');
  }

  // Detect if user asks specifically about Banjarbaru, Banjarmasin, Kalimantan Selatan, Jakarta, etc.
  const qLower = cleaned.toLowerCase();
  let resolvedGeoId = input.geoId || 'GEO-KS-BJB';
  if (qLower.includes('banjarbaru') || qLower.includes('syamsudin noor')) resolvedGeoId = 'GEO-KS-BJB';
  else if (qLower.includes('banjarmasin')) resolvedGeoId = 'GEO-KS-BJM';
  else if (qLower.includes('kalimantan selatan') || qLower.includes('kalsel')) resolvedGeoId = 'GEO-KS';
  else if (qLower.includes('kalimantan timur') || qLower.includes('kaltim') || qLower.includes('ikn')) resolvedGeoId = 'GEO-KI';
  else if (qLower.includes('tanah laut') || qLower.includes('jorong')) resolvedGeoId = 'GEO-KS-TALA';
  else if (qLower.includes('jakarta')) resolvedGeoId = 'GEO-JKT';
  else if (qLower.includes('jawa barat')) resolvedGeoId = 'GEO-JBR';
  else if (qLower.includes('jawa timur')) resolvedGeoId = 'GEO-JTM';

  const ws = getDemographicRegionalWorkspace(resolvedGeoId);
  const spatial = computeSpatialEconometrics({ metric: 'PDRB_PER_CAPITA', weightMethod: 'INVERSE_DISTANCE' });
  const locRank = computeLocationIntelligenceScore();

  const regionLoc = locRank.rankings.find((r) => r.geoId === ws.activeGeo.id);
  const regionLisa = spatial.regionsLisa.find((r) => r.geoId === ws.activeGeo.id);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('AI Regional Copilot membutuhkan GEMINI_API_KEY aktif pada sisi server.');
  }

  const evidencePayload = {
    focusGeography: {
      id: ws.activeGeo.id,
      name: ws.activeGeo.name,
      adminLevel: ws.activeGeo.admin_level,
      bpsCode: ws.activeGeo.bps_code,
      granularityNote: ws.activeGeo.granularity_note,
    },
    kpis2025: ws.kpis,
    topIndustrySpecialization: ws.industryLqAndShiftShare.slice(0, 5),
    demandSegments: ws.demandSegments,
    infrastructureAssetsHere: ws.assets.filter((a: any) => a.geo_id === ws.activeGeo.id).slice(0, 6),
    corridorsConnected: ws.corridors.filter((c: any) => c.origin_geo_id === ws.activeGeo.id || c.dest_geo_id === ws.activeGeo.id),
    spatialPosition: {
      globalMoranI: spatial.moranI,
      lisaQuadrant: regionLisa?.lisaQuadrant || 'N/A',
      nonCausalityNote: spatial.nonCausalityNote,
    },
    locationScore: regionLoc || null,
  };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const resp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Pertanyaan Pengguna: ${cleaned}\n\nData Terverifikasi EIOS (Population, Income, Purchasing Power, Consumption, Labor, PDRB, LQ, Infrastructure, Spatial):\n${JSON.stringify(evidencePayload, null, 2)}`,
    config: {
      systemInstruction:
        'You are the 12-Agent EIOS Regional & Consumer Economics Copilot (Demographic Analyst, Household Economist, Consumer Economist, Labor Economist, Poverty Analyst, Regional Economist, Spatial Analyst, Infrastructure Analyst, Demand Analyst, Forecasting Analyst, Evidence Auditor, Executive Analyst). Answer in Indonesian using ONLY numbers present in the supplied verified EIOS database payload. Always state administrative level, BPS code, and granularity caveats. Never fabricate regional numbers or present spatial correlation as causal proof.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSynthesis: { type: Type.STRING },
          demographicAndLaborView: { type: Type.STRING },
          incomePurchasingPowerAndDemandView: { type: Type.STRING },
          regionalStructureSpatialAndInfraView: { type: Type.STRING },
          evidenceAuditAndDataGaps: { type: Type.STRING },
          activatedAgents: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recommendedDecisions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      },
    },
  });

  const parsed = JSON.parse((resp.text || '{}').trim());
  logRegionalAccess(ws.activeGeo.id, 'ai-regional-copilot', input.actorRole, 'COPILOT_QUERY', cleaned);

  return {
    question: cleaned,
    resolvedGeoId: ws.activeGeo.id,
    resolvedGeoName: ws.activeGeo.name,
    bpsCode: ws.activeGeo.bps_code,
    evidenceSnapshot: evidencePayload,
    analysis: parsed,
  };
}
