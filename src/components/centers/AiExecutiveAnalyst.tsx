import React, { useState } from 'react';
import { Send, ShieldCheck, Database, Sparkles } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { PersonaRole } from '../../types/eios';
import { FeedbackBanner, PageHeader, Panel, StatusLabel } from '../ui/SharedPrimitives';

interface Props {
  entityId: string;
  role: PersonaRole;
}

const AGENTS = [
  'Executive Orchestrator',
  'Financial Analyst Agent',
  'Cost & Budget Analyst Agent',
  'Procurement & Supply Agent',
  'Fixed Asset & Lease Agent',
  'Treasury & Liquidity Agent',
  'Tax & Risk Analyst Agent',
];

const QUICK_PROMPTS = [
  'Evaluasi kinerja keuangan, margin laba, dan posisi kas bebas seluruh entitas hukum yang tercatat saat ini.',
  'Analisis struktur anggaran, komitmen pengadaan (PR/PO), dan potensi varians biaya di tiap cost center.',
  'Ringkas kewajiban sewa PSAK 116, fasilitas utang, serta status kepatuhan pelaporan pajak SPT Masa.',
  'Identifikasi risiko enterprise dengan skor tertinggi beserta efektivitas kontrol internal dan rencana mitigasinya.',
];

export function AiExecutiveAnalyst({ entityId, role }: Props) {
  const [agentMode, setAgentMode] = useState(AGENTS[0]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  async function handleAsk(e?: React.FormEvent, customQuestion?: string) {
    if (e) e.preventDefault();
    const q = (customQuestion ?? question).trim();
    if (!q) return;
    if (customQuestion) setQuestion(customQuestion);

    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest('/ai/ask', {
        method: 'POST',
        role,
        body: { question: q, entityId, agentMode },
      });
      setResult(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Platform · AI Multi-Agent Intelligence"
        title="Ask Enterprise — AI Analyst"
        subtitle="Analisis berbasis SQLite & Calculation Engine dengan sitasi objek sumber dan batas otorisasi."
      />

      {error && <FeedbackBanner type="error" message={error} onClose={() => setError(null)} />}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-5 space-y-4">
          <Panel title="Konfigurasi Agent & Kueri" subtitle={`Otorisasi: ${role}`}>
            <form onSubmit={(e) => handleAsk(e)} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Domain Agent
                </label>
                <select
                  value={agentMode}
                  onChange={(e) => setAgentMode(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  {AGENTS.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Pertanyaan Eksekutif
                </label>
                <textarea
                  rows={3}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Tanyakan kinerja keuangan, varians biaya, risiko, atau kelayakan CAPEX..."
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-sky-700 hover:bg-sky-800 text-white disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {loading ? 'Menganalisis...' : 'Jalankan Analisis AI'}
              </button>
            </form>
          </Panel>

          <Panel title="Prompt Siap Pakai" subtitle="Klik untuk analisis cepat">
            <div className="space-y-1.5">
              {QUICK_PROMPTS.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => handleAsk(undefined, p)}
                  disabled={loading}
                  className="w-full text-left px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 dark:hover:border-sky-400/60 text-[11px] text-slate-700 dark:text-slate-300 transition-colors leading-snug"
                >
                  {p}
                </button>
              ))}
            </div>
          </Panel>
        </div>

        <div className="xl:col-span-7">
          <Panel
            title="Hasil Analisis & Sitasi"
            subtitle={result?.metadata ? `${result.metadata.agent} · ${result.metadata.scope} · ${result.metadata.period}` : 'Menunggu kueri'}
            rightSlot={result?.confidenceLevel ? <StatusLabel status={`Keyakinan: ${result.confidenceLevel}`} tone="info" /> : null}
          >
            {!result && !loading && (
              <div className="py-8 text-center space-y-1.5">
                <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400 mx-auto" />
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  AI Executive Analyst Siap
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Jawaban berbasis snapshot SQLite real-time dan tidak mengubah data tanpa otorisasi manusia.
                </p>
              </div>
            )}

            {loading && (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Mengambil snapshot lintas 9 domain...
              </div>
            )}

            {result && !loading && (
              <div className="space-y-4 text-xs">
                <div className="p-3 rounded-lg border border-sky-500/20 bg-sky-500/5">
                  <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 mb-0.5">
                    Ringkasan Eksekutif
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                    {result.executiveSummary}
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    Fakta Terobservasi (Data Deterministik)
                  </div>
                  <ul className="space-y-1.5">
                    {(result.observedFacts || []).map((f: string, i: number) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    Analisis Sebab-Akibat & Dampak Lintas Domain
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {result.rootCauseAndAnalysis}
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    Rekomendasi Tindakan (Memerlukan Persetujuan Manajemen)
                  </div>
                  <ul className="space-y-1.5">
                    {(result.recommendations || []).map((r: string, i: number) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-slate-800 dark:text-slate-200">
                        <ShieldCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Asumsi & Batasan Data
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{result.assumptionsAndLimitations}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Objek Sumber Terkait
                    </div>
                    <div className="font-mono text-[11px] text-sky-700 dark:text-sky-400">
                      {(result.sourceObjects || []).join(' · ')}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
