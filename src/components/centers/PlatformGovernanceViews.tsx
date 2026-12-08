import React, { useEffect, useState, useCallback } from 'react';
import { Check, X, Play, Database } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatCurrency, PersonaRole } from '../../types/eios';
import { FeedbackBanner, KpiCard, LoadingState, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';

interface Props {
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
  mode: 'data-foundation' | 'calculations' | 'workflows' | 'audit';
}

export function PlatformGovernanceView({ role, currency, usdRate, mode }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

  // Ingestion form
  const [sourceId, setSourceId] = useState('');
  const [idempKey, setIdempKey] = useState('');
  const [recCount, setRecCount] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/platform/overview', { role });
      setData(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function runIngestion(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/platform/ingest', {
        method: 'POST',
        role,
        body: { sourceId, idempotencyKey: idempKey, recordsCount: Number(recCount) },
      });
      setFeedback({ type: 'success', message: `Batch ${res.id} berhasil dipublikasikan (${res.records_processed} record).` });
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function decideWorkflow(wfId: string, decision: 'APPROVED' | 'REJECTED') {
    setFeedback(null);
    try {
      const res = await apiRequest<any>(`/workflows/${wfId}/decide`, {
        method: 'POST',
        role,
        body: { decision, note: `Diproses oleh ${role} melalui Workflow Engine` },
      });
      setFeedback({ type: 'success', message: `Tiket workflow ${decision} oleh ${res.decided_by_role}. Budget & Audit Log diperbarui.` });
      loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  if (loading && !data) return <LoadingState label="Memuat Platform Governance Engine..." />;

  const formulaTests: any[] = data?.formulaTests || [];
  const passedCount = formulaTests.filter((f) => f.test_passed).length;

  return (
    <div className="space-y-4">
      {mode === 'data-foundation' && (
        <>
          <PageHeader
            domainLabel="Platform · Data Foundation & Lineage"
            title="Data Sources & Idempotent Ingestion"
            subtitle="Konektor terkelola (ERP, Banking, e-Faktur, SCADA) dengan validasi kualitas dan proteksi duplikasi."
          />
          {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            <Panel className="xl:col-span-8" title="Registered Data Sources & Pipeline Health" subtitle="Monitoring konektor sumber dan skor kualitas data">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 px-2 text-left">Sumber Data</th>
                      <th className="py-2 px-2 text-left">Tipe</th>
                      <th className="py-2 px-2 text-left">Frekuensi</th>
                      <th className="py-2 px-2 text-right">Records</th>
                      <th className="py-2 px-2 text-right">Kualitas</th>
                      <th className="py-2 px-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {(data?.dataSources || []).map((ds: any) => (
                      <tr key={ds.id}>
                        <td className="py-1.5 px-2">
                          <div className="font-medium">{ds.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{ds.source_code} · {ds.domain}</div>
                        </td>
                        <td className="py-1.5 px-2 font-mono text-[11px]">{ds.source_type}</td>
                        <td className="py-1.5 px-2 font-mono text-[11px]">{ds.sync_frequency}</td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">{ds.records_ingested.toLocaleString('id-ID')}</td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">{ds.quality_score}%</td>
                        <td className="py-1.5 px-2"><StatusLabel status={ds.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel className="xl:col-span-4" title="Jalankan Batch Ingestion (Idempotent)" subtitle="Uji idempotency: kunci yang sama akan ditolak (409 Conflict)">
              <form onSubmit={runIngestion} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium mb-1">Sumber Data</label>
                  <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} required className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                    <option value="">-- Pilih Sumber Data --</option>
                    {(data?.dataSources || []).map((ds: any) => (
                      <option key={ds.id} value={ds.id}>{ds.source_code} — {ds.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Idempotency Key</label>
                  <input value={idempKey} onChange={(e) => setIdempKey(e.target.value)} placeholder="Contoh: IDEMP-BATCH-001" className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" required />
                </div>
                <div>
                  <label className="block font-medium mb-1">Jumlah Record</label>
                  <input type="number" value={recCount} onChange={(e) => setRecCount(e.target.value)} placeholder="0" required className="w-full font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2" />
                </div>
                <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded bg-sky-700 hover:bg-sky-800 text-white font-semibold">
                  <Database className="w-3.5 h-3.5" />
                  Proses & Validasi Batch
                </button>
              </form>
            </Panel>
          </div>

          <Panel title="Data Lineage & Ingestion History" subtitle="Jejak transformasi sumber ke objek ontologi">
            <div className="space-y-2">
              {(data?.ingestionBatches || []).map((b: any) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded border border-slate-200 dark:border-slate-800 text-xs">
                  <div>
                    <div className="font-mono font-semibold">{b.idempotency_key} · {b.source_name} → {b.target_ontology_type}</div>
                    <div className="text-slate-600 dark:text-slate-400">{b.lineage_note}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono">{b.records_processed} OK / {b.records_rejected} Rejected</span>
                    <StatusLabel status={b.status} />
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </>
      )}

      {mode === 'calculations' && (
        <>
          <PageHeader
            domainLabel="Platform · Rules & Calculation Engine"
            title="Formula Registry & Live Test Harness"
            subtitle="Kalkulasi deterministik teruji untuk akuntansi, depresiasi, PSAK 116, biaya, anggaran, dan pajak."
            actions={
              <button onClick={loadData} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-sky-700 hover:bg-sky-800 text-white whitespace-nowrap">
                <Play className="w-3.5 h-3.5" />
                Uji Ulang ({passedCount}/{formulaTests.length})
              </button>
            }
          />
          {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiCard label="Formula Terverifikasi" value={`${passedCount} / ${formulaTests.length}`} meta="100% Lulus Uji Deterministik" tone={passedCount === formulaTests.length ? 'positive' : 'danger'} />
            <KpiCard label="Business Rules Aktif" value={`${(data?.businessRules || []).length} Aturan`} meta="Double-Entry, Period Lock, Budget, 3-Way Match, SoD" />
            <KpiCard label="Presisi Kalkulasi" value="Deterministik" meta="AI Dilarang Menentukan Angka Jurnal/Pajak" />
          </div>

          <Panel title="Formula Registry & Automated Test Harness" subtitle="Verifikasi langsung Expected Output vs Actual Output di backend">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 px-2 text-left">Kode & Nama Formula</th>
                    <th className="py-2 px-2 text-left">Ekspresi Matematis</th>
                    <th className="py-2 px-2 text-left">Pembulatan</th>
                    <th className="py-2 px-2 text-right">Expected</th>
                    <th className="py-2 px-2 text-right">Actual Engine</th>
                    <th className="py-2 px-2 text-left">Hasil Uji</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {formulaTests.map((f) => (
                    <tr key={f.id}>
                      <td className="py-1.5 px-2">
                        <div className="font-medium">{f.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{f.formula_code} · {f.version} · {f.domain}</div>
                      </td>
                      <td className="py-1.5 px-2 font-mono text-[11px] text-sky-700 dark:text-sky-400">{f.expression}</td>
                      <td className="py-1.5 px-2">{f.rounding_rule}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">{Number(f.expected_output).toLocaleString('id-ID')}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">{Number(f.actual_output).toLocaleString('id-ID')}</td>
                      <td className="py-1.5 px-2"><StatusLabel status={f.test_passed ? 'PASSED' : 'FAILED'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Business Rules Registry" subtitle="Aturan validasi & pengendalian internal yang dieksekusi oleh API server">
            <div className="space-y-2.5">
              {(data?.businessRules || []).map((r: any) => (
                <div key={r.id} className="p-3 rounded border border-slate-200 dark:border-slate-800 text-xs flex flex-wrap justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-sky-700 dark:text-sky-400">{r.rule_code} · {r.trigger_event} ({r.version})</div>
                    <div className="font-medium text-sm mt-0.5">{r.name}</div>
                    <div className="text-slate-600 dark:text-slate-400 mt-0.5">Kondisi: <span className="font-mono">{r.condition_desc}</span> → Aksi: {r.action_desc}</div>
                  </div>
                  <StatusLabel status={r.status} />
                </div>
              ))}
            </div>
          </Panel>
        </>
      )}

      {mode === 'workflows' && (
        <>
          <PageHeader
            domainLabel="Platform · Workflow & SoD Engine"
            title="Approval Queue & Segregation of Duties"
            subtitle={`Peran aktif: ${role} · RULE-SEC-001 mencegah self-approval oleh pengaju.`}
          />
          {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />}

          <Panel title="Antrian Otorisasi Lintas Domain" subtitle="Ganti peran di Top Bar untuk menguji Segregation of Duties (SoD)">
            <div className="space-y-3">
              {(data?.workflows || []).map((wf: any) => (
                <div key={wf.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-mono text-slate-500">
                      <span className="font-semibold text-sky-700 dark:text-sky-400">{wf.workflow_code}</span>
                      <span>·</span>
                      <span>{wf.domain}</span>
                      <span>·</span>
                      <span>{wf.entity_name}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{wf.object_label}</div>
                    <div className="text-slate-600 dark:text-slate-400">
                      Requester: <span className="font-medium">{wf.requester_role}</span> · Approver Wajib: <span className="font-medium">{wf.required_approver_role}</span> · Nilai: <span className="font-mono font-semibold">{formatCurrency(wf.amount_idr, currency, usdRate, true)}</span>
                    </div>
                    {wf.decision_note && (
                      <div className="text-slate-500">Catatan: {wf.decision_note} (oleh {wf.decided_by_role})</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusLabel status={wf.status} />
                    {wf.status === 'PENDING' && (
                      <>
                        <button
                          onClick={() => decideWorkflow(wf.id, 'APPROVED')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-medium"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          onClick={() => decideWorkflow(wf.id, 'REJECTED')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-rose-500/40 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 font-medium"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </>
      )}

      {mode === 'audit' && (
        <>
          <PageHeader
            domainLabel="Platform · Governance & Audit Trail"
            title="Immutable Append-Only Audit Trail"
            subtitle="Jejak kronologis perubahan jurnal, anggaran, workflow, pajak, risiko, dan kueri AI."
          />
          <Panel title="Audit Log Chronology" subtitle={`${(data?.auditLogs || []).length} entri audit terbaru`}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 px-2 text-left">Waktu (UTC)</th>
                    <th className="py-2 px-2 text-left">Aktor (Role)</th>
                    <th className="py-2 px-2 text-left">Aksi</th>
                    <th className="py-2 px-2 text-left">Objek</th>
                    <th className="py-2 px-2 text-left">Alasan / Deskripsi</th>
                    <th className="py-2 px-2 text-left">Correlation ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {(data?.auditLogs || []).map((log: any) => (
                    <tr key={log.id}>
                      <td className="py-2 px-2 font-mono text-[11px] whitespace-nowrap">{log.created_at.slice(0, 19).replace('T', ' ')}</td>
                      <td className="py-2 px-2 font-medium">{log.actor_role}</td>
                      <td className="py-2 px-2 font-mono text-sky-700 dark:text-sky-400">{log.action}</td>
                      <td className="py-2 px-2 font-mono">{log.object_type} · {log.object_id}</td>
                      <td className="py-2 px-2 text-slate-600 dark:text-slate-400 max-w-md">{log.reason}</td>
                      <td className="py-2 px-2 font-mono text-[11px] text-slate-500">{log.correlation_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
