import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Link2, BookMarked, ShieldAlert, PlusCircle, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { CenterId, formatIdr } from '../../../types/eios';
import {
  ActionMessage,
  DataTable,
  EmptyState,
  KpiCard,
  LoadingBlock,
  PageHeader,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';

// ============================================================================
// 6. CROSS-DOMAIN BUSINESS IMPACT, MARKETS, GEOPOLITICS & RESEARCH LIBRARY
// ============================================================================
export function BusinessImpactMarketCenter({
  entityId,
  role,
  onNavigate,
}: {
  entityId: string;
  role: string;
  onNavigate: (c: CenterId) => void;
}) {
  const [impactSim, setImpactSim] = useState<any>(null);
  const [channels, setChannels] = useState<any[]>([]);
  const [docs, setDocs] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [savedReports, setSavedReports] = useState<any[]>([]);
  const [capitalContext, setCapitalContext] = useState<any>(null);
  const [biRateObs, setBiRateObs] = useState<any>(null);
  const [docSearch, setDocSearch] = useState('');
  const [selectedReport, setSelectedReport] = useState<any>(null);
  const [equityCostPct, setEquityCostPct] = useState(11.5);
  const [taxRatePct, setTaxRatePct] = useState(22);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  // New event form
  const [evtDate, setEvtDate] = useState(new Date().toISOString().slice(0, 10));
  const [evtTitle, setEvtTitle] = useState('');
  const [evtSummary, setEvtSummary] = useState('');
  const [evtSource, setEvtSource] = useState('');
  const [evtSeverity, setEvtSeverity] = useState('MEDIUM');

  // New research doc form
  const [docTitle, setDocTitle] = useState('');
  const [docOrg, setDocOrg] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [docUrl, setDocUrl] = useState('');

  // Decision escalation modal/form
  const [escalating, setEscalating] = useState(false);
  const [decOption, setDecOption] = useState('Hedging kurs parsial 50% eksposur USD dan pembekuan sementara belanja non-kritis 10%');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sc, indReg, ov, rep, sim] = await Promise.all([
        apiRequest<{ channels: any[] }>('/economic/scenarios', { role }),
        apiRequest<{ researchDocs: any[]; events: any[] }>('/economic/industries-and-regional', { role }),
        apiRequest<any>(`/economic/overview?country=IDN&entityId=${encodeURIComponent(entityId)}`, { role }),
        apiRequest<{ reports: any[] }>('/economic/reports', { role }),
        apiRequest<any>('/economic/scenarios/simulate', {
          method: 'POST',
          role,
          body: {
            scenarioId: 'SCN-STAG',
            entityId,
            gdpGrowthDeltaPct: -1.0,
            cpiDeltaPct: 1.5,
            biRateDeltaBps: 75,
            usdIdrDeltaPct: 5.0,
            oilDeltaPct: 15.0,
            wageDeltaPct: 4.5,
            monteCarloIterations: 300,
          },
        }),
      ]);
      setChannels(sc.channels || []);
      setDocs(indReg.researchDocs || []);
      setEvents(indReg.events || []);
      setSavedReports(rep.reports || []);
      setCapitalContext(ov.capitalCostContext || null);
      const policyRate = (ov.latestByIndicator || []).find((o: any) => o.indicator_code === 'BI_RATE' && o.country_iso3 === 'IDN');
      setBiRateObs(policyRate || null);
      setImpactSim(sim);
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [entityId, role]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function escalateToDecision() {
    if (!impactSim) return;
    setEscalating(true);
    setNotice(null);
    try {
      const res = await apiRequest<any>('/economic/impact/convert-to-decision', {
        method: 'POST',
        role,
        body: {
          title: `Mitigasi Stress Test Makro (${entityId === 'ALL' ? 'Konsolidasi' : entityId})`,
          chosenOption: decOption,
          entityId,
          financialImpactIdr: impactSim.simulated?.netProfitDeltaIdr || 0,
          scenarioId: 'SCN-STAG',
          summary: `Dampak stress test +5% USD/IDR, +75 bps BI Rate, +1.5% CPI terhadap laba & likuiditas.`,
        },
      });
      setNotice({
        tone: 'success',
        message: `Keputusan Eksekutif ${res.decisionCode} & Action Plan ${res.actionCode} berhasil dibuat pada Executive Center & Ontology Graph.`,
      });
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setEscalating(false);
    }
  }

  async function submitResearchDoc(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    try {
      await apiRequest('/economic/research-docs', {
        method: 'POST',
        role,
        body: { title: docTitle, authorOrg: docOrg, summary: docSummary, sourceUrl: docUrl },
      });
      setDocTitle('');
      setDocOrg('');
      setDocSummary('');
      setDocUrl('');
      setNotice({ tone: 'success', message: 'Catatan metodologi / referensi riset berhasil ditambahkan ke Research Library.' });
      await loadAll();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    }
  }

  async function submitEvent(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    try {
      await apiRequest('/economic/events', {
        method: 'POST',
        role,
        body: {
          eventDate: evtDate,
          title: evtTitle,
          summary: evtSummary,
          sourceName: evtSource,
          severity: evtSeverity,
        },
      });
      setEvtTitle('');
      setEvtSummary('');
      setEvtSource('');
      setNotice({ tone: 'success', message: 'Kejadian kebijakan / geopolitik tercatat dalam basis intelijen ekonomi.' });
      await loadAll();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Enterprise Impact & Research · Macro-to-Domain Bridge"
        title="Business Impact Bridge, Geopolitical Events & Research Library"
        subtitle="Menghubungkan variabel makro ke 9 domain EIOS (Akuntansi, Biaya, Anggaran, Pengadaan, Aset, Sewa, Treasury, Pajak, Risiko) serta pustaka metodologi terverifikasi."
        actions={
          <button
            onClick={() => onNavigate('econ-lab-sim')}
            className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium cursor-pointer"
          >
            Ubah Parameter Shock di Scenario Lab
          </button>
        }
      />

      {notice && <ActionMessage tone={notice.tone} message={notice.message} />}
      {loading && !impactSim ? (
        <LoadingBlock label="Menghubungkan saluran transmisi makro ke domain enterprise..." />
      ) : (
        <>
          {impactSim && (
            <Panel
              title="Dampak Stress Test Makro (+5% USD/IDR, +75 bps BI Rate, +1.5% CPI) ke Domain EIOS"
              subtitle={`Sumber Basis: ${impactSim.baselineSource}`}
            >
              <DataTable
                columns={[
                  { key: 'domain', label: 'Domain Enterprise EIOS' },
                  { key: 'metric', label: 'Metrik Terdampak' },
                  {
                    key: 'deltaIdr',
                    label: 'Estimasi Dampak (IDR)',
                    align: 'right',
                    render: (r) => (
                      <span className={`font-mono font-semibold ${r.deltaIdr < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {r.deltaIdr >= 0 ? '+' : ''}
                        {formatIdr(r.deltaIdr, true)}
                      </span>
                    ),
                  },
                  { key: 'note', label: 'Mekanisme Transmisi' },
                ]}
                rows={impactSim.domainImpacts || []}
              />
              <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center gap-2 text-xs">
                <input
                  type="text"
                  value={decOption}
                  onChange={(e) => setDecOption(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  placeholder="Rencana mitigasi strategis..."
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={escalateToDecision}
                    disabled={escalating}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-medium cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {escalating ? 'Mengeskalasi...' : 'Eskalasi ke Executive Decision Register'}
                  </button>
                  <button
                    onClick={() => onNavigate('executive')}
                    className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                  >
                    Buka Decision Register
                  </button>
                </div>
              </div>
            </Panel>
          )}

          {/* Domain 22: Market, Sovereign Yield & Enterprise Cost of Capital */}
          <Panel
            title="Pasar Modal, Suku Bunga Acuan & Enterprise Cost of Capital"
            subtitle="Menghitung biaya utang efektif pasca-pajak, IBR sewa PSAK 116, dan indikasi WACC perusahaan dari buku Treasury & Leases"
          >
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-3">
              <KpiCard
                label="Rata-Rata Bunga Utang"
                value={capitalContext ? `${capitalContext.avgDebtRatePct}%` : '-'}
                meta={`${capitalContext?.debtFacilityCount || 0} fasilitas aktif`}
              />
              <KpiCard
                label="Rata-Rata IBR Sewa (PSAK 116)"
                value={capitalContext ? `${capitalContext.avgLeaseIbrPct}%` : '-'}
                meta={`${capitalContext?.leaseContractCount || 0} kontrak sewa`}
              />
              <KpiCard
                label="BI Rate Referensi"
                value={biRateObs ? `${biRateObs.value}%` : 'Belum Diinput'}
                meta={biRateObs ? `${biRateObs.period_code} · ${biRateObs.source_name}` : 'Input via Connectors'}
              />
              <KpiCard
                label="Biaya Utang Setelah Pajak"
                value={capitalContext ? `${(capitalContext.avgDebtRatePct * (1 - taxRatePct / 100)).toFixed(2)}%` : '-'}
                meta={`Tarif PPh ${taxRatePct}%`}
              />
              <KpiCard
                label="Indikasi WACC (Asumsi 40% Debt)"
                value={
                  capitalContext
                    ? `${(0.4 * capitalContext.avgDebtRatePct * (1 - taxRatePct / 100) + 0.6 * equityCostPct).toFixed(2)}%`
                    : '-'
                }
                meta={`Cost of Equity ${equityCostPct}%`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span>Asumsi Cost of Equity (%):</span>
                <input type="number" step="0.5" value={equityCostPct} onChange={(e) => setEquityCostPct(Number(e.target.value))} className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span>Tarif Pajak Efektif (%):</span>
                <input type="number" step="1" value={taxRatePct} onChange={(e) => setTaxRatePct(Number(e.target.value))} className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
              </label>
              <span className="text-[11px] text-slate-500">
                Total Pokok Utang Enterprise: <strong className="font-mono">{formatIdr(capitalContext?.totalDebtPrincipalIdr || 0, true)}</strong>
              </span>
            </div>
          </Panel>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Panel title="Katalog Saluran Transmisi Makro-ke-Bisnis" subtitle="Memisahkan tegas Hubungan Ekonomi, Estimasi Kausal Model, dan Korelasi Statistik">
              <DataTable
                columns={[
                  { key: 'code', label: 'Kode' },
                  { key: 'macro_variable', label: 'Variabel Makro' },
                  { key: 'enterprise_domain', label: 'Domain Target' },
                  { key: 'elasticity_coeff', label: 'Elastisitas', align: 'right', render: (r) => <span className="font-mono">{r.elasticity_coeff}x (Lag {r.lag_months}b)</span> },
                  { key: 'classification', label: 'Klasifikasi Epistemik', render: (r) => <StatusLabel status={r.classification} /> },
                ]}
                rows={channels}
              />
            </Panel>

            <Panel title="Catatan Kejadian Kebijakan & Geopolitik Terverifikasi" subtitle="Rekam peristiwa resmi (FOMC, RDG BI, tarif ekspor, disrupsi logistik)">
              <form onSubmit={submitEvent} className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <input type="date" value={evtDate} onChange={(e) => setEvtDate(e.target.value)} required className="px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <select value={evtSeverity} onChange={(e) => setEvtSeverity(e.target.value)} className="px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
                <input type="text" placeholder="Judul peristiwa resmi..." value={evtTitle} onChange={(e) => setEvtTitle(e.target.value)} required className="px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 sm:col-span-2" />
                <input type="text" placeholder="Ringkasan dampak ekonomi..." value={evtSummary} onChange={(e) => setEvtSummary(e.target.value)} required className="px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <div className="flex gap-2">
                  <input type="text" placeholder="Sumber (mis. Rilis BI / Reuters)" value={evtSource} onChange={(e) => setEvtSource(e.target.value)} required className="flex-1 px-2 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                  <button type="submit" className="px-3 py-1.5 rounded-md bg-sky-600 text-white font-medium cursor-pointer shrink-0">Catat</button>
                </div>
              </form>
              {events.length > 0 ? (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {events.map((ev) => (
                    <div key={ev.id} className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{ev.title}</span>
                        <StatusLabel status={ev.severity} />
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{ev.summary}</p>
                      <div className="text-[10px] text-slate-400 mt-1">{ev.event_date} · Sumber: {ev.source_name}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Belum Ada Event Tercatat" message="Gunakan formulir di atas untuk mencatat kejadian kebijakan/geopolitik terverifikasi." />
              )}
            </Panel>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Panel
              title="Pustaka Metodologi & Glosarium Ekonomi"
              subtitle="Pencarian dokumen rujukan & tambah catatan riset terverifikasi"
              rightSlot={
                <input
                  type="text"
                  placeholder="Cari judul / lembaga..."
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-44"
                />
              }
            >
              <form onSubmit={submitResearchDoc} className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <input type="text" placeholder="Judul catatan / publikasi..." value={docTitle} onChange={(e) => setDocTitle(e.target.value)} required className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <input type="text" placeholder="Lembaga (mis. Bank Indonesia)" value={docOrg} onChange={(e) => setDocOrg(e.target.value)} required className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <input type="text" placeholder="Ringkasan metodologi..." value={docSummary} onChange={(e) => setDocSummary(e.target.value)} required className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <div className="flex gap-2">
                  <input type="text" placeholder="URL / Referensi sumber" value={docUrl} onChange={(e) => setDocUrl(e.target.value)} className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                  <button type="submit" className="px-3 py-1 rounded bg-sky-600 text-white font-medium cursor-pointer">Tambah</button>
                </div>
              </form>
              <DataTable
                columns={[
                  { key: 'code', label: 'Kode' },
                  { key: 'title', label: 'Judul Metodologi' },
                  { key: 'author_org', label: 'Lembaga' },
                  { key: 'publish_year', label: 'Tahun' },
                ]}
                rows={docs.filter(
                  (d) =>
                    !docSearch ||
                    d.title.toLowerCase().includes(docSearch.toLowerCase()) ||
                    d.author_org.toLowerCase().includes(docSearch.toLowerCase()) ||
                    d.methodology_note.toLowerCase().includes(docSearch.toLowerCase())
                )}
              />
            </Panel>

            <Panel
              title="Arsip Laporan Riset AI Ekonomi (12 Bagian)"
              subtitle="Laporan yang diproduksi oleh Multi-Agent Economic Research Orchestrator tersimpan otomatis"
            >
              {savedReports.length > 0 ? (
                <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
                  {savedReports.map((rep) => (
                    <div key={rep.id} className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{rep.title}</span>
                        <button
                          onClick={() => setSelectedReport(selectedReport?.id === rep.id ? null : rep)}
                          className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
                        >
                          {selectedReport?.id === rep.id ? 'Tutup' : 'Lihat Ringkasan'}
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {rep.agent_name} · {rep.country_iso3}/{rep.region_code} · {rep.observations_grounded} observasi · {rep.created_at.slice(0, 10)}
                      </div>
                      {selectedReport?.id === rep.id && rep.report && (
                        <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                          <div><strong>Ringkasan:</strong> {rep.report.executiveSummary}</div>
                          <div><strong>Bukti Data:</strong> {(rep.report.dataEvidence || []).slice(0, 3).join(' | ')}</div>
                          <div><strong>Batasan Data:</strong> {rep.report.dataLimitationsAndGaps}</div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="Belum Ada Arsip Laporan AI"
                  message="Jalankan analisis pada AI Executive Analyst dengan mode Multi-Agent Economic Research untuk menyimpan laporan 12 bagian."
                  action={
                    <button onClick={() => onNavigate('ai-analyst')} className="px-3 py-1.5 rounded bg-sky-600 text-white text-xs font-medium cursor-pointer">
                      Buka AI Economic Research
                    </button>
                  }
                />
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// 7. ECONOMIC DATA CONNECTORS, VERIFIED INPUT & QUALITY GOVERNANCE
// ============================================================================
export function EconomicConnectorsCenter({ role }: { role: string }) {
  const [overview, setOverview] = useState<any>(null);
  const [revisions, setRevisions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  // Verified Manual Observation Input State (for BPS Kalsel / Banjarbaru / BI Rate / Commodity)
  const [obsForm, setObsForm] = useState({
    indicatorCode: 'PDRB_GROWTH_YOY',
    countryIso3: 'IDN',
    regionCode: 'IDN-KS-BJB',
    periodCode: '2025',
    periodDate: '2025-12-31',
    value: '',
    dataClassification: 'ACTUAL',
    sourceName: 'BPS Kota Banjarbaru (Publikasi Resmi)',
    sourceUrl: 'https://banjarbarukota.bps.go.id',
    reason: 'Input statistik resmi daerah terverifikasi',
  });

  const [testingId, setTestingId] = useState<string | null>(null);
  const [batchRaw, setBatchRaw] = useState('');
  const [batchImporting, setBatchImporting] = useState(false);

  const parsedBatchPreview = React.useMemo(() => {
    const trimmed = batchRaw.trim();
    if (!trimmed) return [];
    try {
      if (trimmed.startsWith('[')) {
        const arr = JSON.parse(trimmed);
        return Array.isArray(arr) ? arr.slice(0, 100) : [];
      }
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
      return lines
        .filter((l) => !l.toLowerCase().startsWith('indicatorcode,'))
        .map((line) => {
          const [indicatorCode, countryIso3, regionCode, periodCode, periodDate, value, dataClassification, sourceName] = line
            .split(',')
            .map((s) => (s || '').trim());
          return {
            indicatorCode,
            countryIso3: countryIso3 || 'IDN',
            regionCode: regionCode || 'IDN-NAT',
            periodCode,
            periodDate,
            value: Number(value),
            dataClassification: dataClassification || 'ACTUAL',
            sourceName: sourceName || 'Batch CSV Terverifikasi',
          };
        });
    } catch {
      return [];
    }
  }, [batchRaw]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, rev] = await Promise.all([
        apiRequest<any>('/economic/overview?country=IDN', { role }),
        apiRequest<{ revisions: any[] }>('/economic/revisions', { role }),
      ]);
      setOverview(ov);
      setRevisions(rev.revisions || []);
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function testConnection(connectorId: string) {
    setTestingId(connectorId);
    setNotice(null);
    try {
      const res = await apiRequest<any>(`/economic/connectors/${connectorId}/test`, { method: 'POST', role });
      setNotice({
        tone: res.reachable ? 'success' : 'error',
        message: `[${connectorId} · ${res.latencyMs}ms] ${res.message}`,
      });
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setTestingId(null);
    }
  }

  async function submitBatchImport() {
    if (parsedBatchPreview.length === 0) return;
    setBatchImporting(true);
    setNotice(null);
    try {
      const res = await apiRequest<any>('/economic/observations/import-batch', {
        method: 'POST',
        role,
        body: { rows: parsedBatchPreview },
      });
      setNotice({
        tone: 'success',
        message: `Batch Import selesai: ${res.inserted} baru, ${res.updated} revisi, ${res.rejected} ditolak.`,
      });
      setBatchRaw('');
      await loadAll();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setBatchImporting(false);
    }
  }

  async function triggerSync(connectorId: string) {
    setSyncingId(connectorId);
    setNotice(null);
    try {
      const res = await apiRequest<any>(`/economic/connectors/${connectorId}/sync`, {
        method: 'POST',
        role,
      });
      setNotice({ tone: 'success', message: res.message || 'Sinkronisasi konektor selesai.' });
      await loadAll();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    } finally {
      setSyncingId(null);
    }
  }

  async function submitObservation(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    try {
      const res = await apiRequest<any>('/economic/observations', {
        method: 'POST',
        role,
        body: {
          ...obsForm,
          value: Number(obsForm.value),
        },
      });
      setNotice({
        tone: 'success',
        message: `Observasi ${obsForm.indicatorCode} (${obsForm.regionCode} · ${obsForm.periodCode}) berhasil ${res.action === 'UPDATED' ? 'direvisi & dicatat pada log revisi' : 'disimpan'} (Quality Score: ${res.quality.qualityScore}/100).`,
      });
      setObsForm((p) => ({ ...p, value: '' }));
      await loadAll();
    } catch (err: any) {
      setNotice({ tone: 'error', message: err.message });
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Data Foundation & Ingestion · External Economic Connectors"
        title="Economic Connectors, Verified Input & Data Quality"
        subtitle="Sinkronkan API publik resmi (World Bank & ECB Frankfurter), masukkan rilis terverifikasi (BI, BPS Kalsel, BPS Banjarbaru, Komoditas), dan pantau kualitas serta riwayat revisi."
      />

      {notice && <ActionMessage tone={notice.tone} message={notice.message} />}
      {loading && !overview ? (
        <LoadingBlock label="Memuat status konektor & tata kelola data..." />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Total Observasi Ekonomi" value={String(overview?.totalObservations || 0)} meta="Terindeks di SQLite" />
            <KpiCard label="Konektor Aktif" value={String(overview?.connectors?.length || 0)} meta="World Bank & ECB Live REST" />
            <KpiCard label="Formula Teruji" value={`${overview?.formulaVerification?.passedCount || 0}/${overview?.formulaVerification?.totalTests || 0}`} meta="Unit test deterministik" tone="positive" />
            <KpiCard label="Peringatan Terbuka" value={String((overview?.alerts || []).filter((a: any) => a.status === 'OPEN').length)} meta="Threshold CPI / FX Spike" />
          </div>

          <Panel title="Konektor Data Ekonomi Resmi & Status Otentikasi" subtitle="Status ditampilkan jujur: LIVE_PUBLIC_API dapat disinkronkan langsung; sumber berbayar/terproteksi menuntut API key atau input terverifikasi">
            <DataTable
              columns={[
                { key: 'name', label: 'Nama Konektor' },
                { key: 'api_status', label: 'Tipe Akses', render: (r) => <StatusLabel status={r.api_status} /> },
                { key: 'last_status', label: 'Status Terakhir', render: (r) => <StatusLabel status={r.last_status} /> },
                { key: 'records_synced', label: 'Tersinkron', align: 'right', render: (r) => <span className="font-mono">{r.records_synced}</span> },
                {
                  key: 'action',
                  label: 'Aksi & Uji Koneksi',
                  render: (r) => (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => testConnection(r.id)}
                        disabled={testingId === r.id}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium cursor-pointer"
                      >
                        <Link2 className="w-3 h-3" />
                        {testingId === r.id ? 'Uji...' : 'Test'}
                      </button>
                      {r.api_status === 'LIVE_PUBLIC_API' ? (
                        <button
                          onClick={() => triggerSync(r.id)}
                          disabled={syncingId === r.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-[11px] font-medium cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${syncingId === r.id ? 'animate-spin' : ''}`} />
                          {syncingId === r.id ? 'Syncing...' : 'Sync Live'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500">Input / Batch ↓</span>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={overview?.connectors || []}
            />
          </Panel>

          <Panel
            title="Input Observasi Ekonomi Terverifikasi (BPS Daerah / Bank Indonesia / Komoditas)"
            subtitle="Mendukung pembaruan revisi otomatis jika periode yang sama diinput ulang dengan sumber baru"
          >
            <form onSubmit={submitObservation} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Indikator Ekonomi</label>
                <select
                  value={obsForm.indicatorCode}
                  onChange={(e) => setObsForm((p) => ({ ...p, indicatorCode: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {(overview?.indicators || []).map((ind: any) => (
                    <option key={ind.code} value={ind.code}>
                      {ind.name} ({ind.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Wilayah / Daerah</label>
                <select
                  value={obsForm.regionCode}
                  onChange={(e) => setObsForm((p) => ({ ...p, regionCode: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {(overview?.regions || []).map((reg: any) => (
                    <option key={reg.code} value={reg.code}>
                      {reg.name} [{reg.code}]
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Kode Periode (Mis. 2025 atau 2026-11)</label>
                <input
                  type="text"
                  value={obsForm.periodCode}
                  onChange={(e) => setObsForm((p) => ({ ...p, periodCode: e.target.value }))}
                  required
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Tanggal Periode (YYYY-MM-DD)</label>
                <input
                  type="date"
                  value={obsForm.periodDate}
                  onChange={(e) => setObsForm((p) => ({ ...p, periodDate: e.target.value }))}
                  required
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Nilai Observasi</label>
                <input
                  type="number"
                  step="any"
                  placeholder="Mis. 5.12"
                  value={obsForm.value}
                  onChange={(e) => setObsForm((p) => ({ ...p, value: e.target.value }))}
                  required
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Klasifikasi Data</label>
                <select
                  value={obsForm.dataClassification}
                  onChange={(e) => setObsForm((p) => ({ ...p, dataClassification: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="ACTUAL">ACTUAL (Publikasi Resmi)</option>
                  <option value="ESTIMATED">ESTIMATED (Estimasi Awal)</option>
                  <option value="USER_INPUT">USER_INPUT (Internal Terverifikasi)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Nama Sumber Resmi</label>
                <input
                  type="text"
                  value={obsForm.sourceName}
                  onChange={(e) => setObsForm((p) => ({ ...p, sourceName: e.target.value }))}
                  required
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Simpan Observasi
                </button>
              </div>
            </form>
          </Panel>

          {/* Bulk CSV / JSON Verified Batch Import with Live Preview */}
          <Panel
            title="Impor Batch Observasi Terverifikasi (CSV / JSON) dengan Preview Validasi"
            subtitle="Format CSV per baris: indicatorCode,countryIso3,regionCode,periodCode,periodDate,value,dataClassification,sourceName"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <textarea
                  rows={4}
                  value={batchRaw}
                  onChange={(e) => setBatchRaw(e.target.value)}
                  placeholder="indicatorCode,countryIso3,regionCode,periodCode,periodDate,value,dataClassification,sourceName&#10;PDRB_GROWTH_YOY,IDN,IDN-KS-BJB,2025,2025-12-31,5.12,ACTUAL,BPS Kota Banjarbaru"
                  className="w-full px-2.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    Baris terparsing: <strong className="font-mono">{parsedBatchPreview.length}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={submitBatchImport}
                    disabled={batchImporting || parsedBatchPreview.length === 0}
                    className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-medium cursor-pointer"
                  >
                    {batchImporting ? 'Mengimpor...' : 'Impor Batch Terverifikasi'}
                  </button>
                </div>
              </div>
              <div>
                {parsedBatchPreview.length > 0 ? (
                  <DataTable
                    columns={[
                      { key: 'indicatorCode', label: 'Indikator' },
                      { key: 'regionCode', label: 'Wilayah' },
                      { key: 'periodCode', label: 'Periode' },
                      { key: 'value', label: 'Nilai', align: 'right', render: (r) => <span className="font-mono">{Number.isFinite(r.value) ? r.value : 'Invalid'}</span> },
                      { key: 'dataClassification', label: 'Tipe' },
                    ]}
                    rows={parsedBatchPreview.slice(0, 6)}
                  />
                ) : (
                  <EmptyState title="Preview Kosong" message="Tempelkan baris CSV atau array JSON di sebelah kiri untuk memvalidasi sebelum impor." />
                )}
              </div>
            </div>
          </Panel>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Panel title="Skor Kualitas Seri Ekonomi (Data Quality Engine)" subtitle="Evaluasi kelengkapan, duplikasi, celah frekuensi & deteksi outlier (Z-score > 3.2)">
              {(overview?.qualityScores || []).length > 0 ? (
                <DataTable
                  columns={[
                    { key: 'indicator_code', label: 'Indikator' },
                    { key: 'country_iso3', label: 'Negara' },
                    { key: 'total_points', label: 'Titik', align: 'right' },
                    { key: 'outlier_count', label: 'Outlier', align: 'right' },
                    { key: 'completeness_pct', label: 'Kelengkapan', align: 'right', render: (r) => `${r.completeness_pct}%` },
                    { key: 'quality_score', label: 'Skor', align: 'right', render: (r) => <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{r.quality_score}</span> },
                  ]}
                  rows={(overview.qualityScores || []).slice(0, 10)}
                />
              ) : (
                <EmptyState title="Belum Ada Evaluasi Kualitas" message="Jalankan sinkronisasi konektor atau simpan observasi untuk menghasilkan skor kualitas." />
              )}
            </Panel>

            <Panel title="Riwayat Revisi Data Ekonomi (Data Revision Lineage)" subtitle="Jejak perubahan angka antar-revisi rilis statistik">
              {revisions.length > 0 ? (
                <DataTable
                  columns={[
                    { key: 'indicator_code', label: 'Indikator' },
                    { key: 'period_code', label: 'Periode' },
                    { key: 'old_value', label: 'Nilai Lama', align: 'right' },
                    { key: 'new_value', label: 'Nilai Baru', align: 'right' },
                    { key: 'revised_by', label: 'Aktor' },
                    { key: 'reason', label: 'Alasan Revisi' },
                  ]}
                  rows={revisions.slice(0, 10)}
                />
              ) : (
                <EmptyState title="Belum Ada Revisi" message="Revisi tercatat otomatis apabila observasi pada periode & klasifikasi yang sama diperbarui." />
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
