import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api';
import { PersonaRole } from '../../../types/eios';
import {
  FeedbackBanner,
  LoadingState,
  PageHeader,
} from '../../ui/SharedPrimitives';
import {
  INVESTMENT_TABS,
  InvestmentTabId,
  InvestmentWorkspacePayload,
  triggerBase64Download,
} from './investmentShared';
import { InvestmentDomainAViews } from './InvestmentDomainAViews';
import { InvestmentDomainBViews } from './InvestmentDomainBViews';

const DOMAIN_A_SET = new Set<InvestmentTabId>([
  'overview',
  'capital-market',
  'investment-climate',
  'fdi-intelligence',
  'domestic-investment',
  'capital-formation',
  'project-economics',
  'investment-feasibility',
  'capital-allocation',
  'wacc-cost-capital',
  'valuation-env',
  'investment-scenario',
  'investment-risk',
]);

export function InvestmentDecisionCenter({
  entityId,
  role,
  currency,
  usdRate,
}: {
  entityId: string;
  role: PersonaRole;
  currency: 'IDR' | 'USD';
  usdRate: number;
}) {
  const [activeTab, setActiveTab] = useState<InvestmentTabId>('overview');
  const [data, setData] = useState<InvestmentWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<InvestmentWorkspacePayload>(
        `/investment-decision/workspace?entityId=${encodeURIComponent(entityId)}`,
        { role }
      );
      setData(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Gagal memuat Investment & Executive Decision Center.' });
    } finally {
      setLoading(false);
    }
  }, [entityId, role]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  async function runAction(fn: () => Promise<string | void>) {
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await fn();
      await loadWorkspace();
      if (msg) setFeedback({ type: 'success', message: msg });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Operasi gagal diproses.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(target: string, format: string, id?: string) {
    setBusy(true);
    try {
      const res = await apiRequest<{ filename: string; mimeType: string; base64: string }>('/investment-decision/export', {
        method: 'POST',
        role,
        body: { target, format, id },
      });
      triggerBase64Download(res);
      setFeedback({ type: 'success', message: `Berkas ${res.filename} berhasil diunduh.` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Gagal mengekspor berkas.' });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return <LoadingState label="Memuat Investment, Capital Allocation & Executive Decision Center..." />;
  }

  if (!data) {
    return (
      <FeedbackBanner
        type="error"
        message="Workspace Investment & Executive Decision belum tersedia."
      />
    );
  }

  const overviewTabs = INVESTMENT_TABS.filter((t) => t.group === 'Overview');
  const domainATabs = INVESTMENT_TABS.filter((t) => t.group === 'Domain A · Investment (01–12)');
  const domainBTabs = INVESTMENT_TABS.filter((t) => t.group === 'Domain B · Executive (13–28)');

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic & Executive Decision Intelligence · 28 Sub-Modul Terintegrasi"
        title="Investment, Capital Allocation & Executive Decision Center"
        subtitle="Menghubungkan pasar modal, iklim investasi, FDI/PMDN, kelayakan proyek, optimasi alokasi modal, WACC, valuasi, skenario Monte Carlo, risiko, pelaporan direksi (.pptx/.xlsx/.docx), dan pemantauan hasil."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              disabled={busy}
              onClick={() =>
                runAction(async () => {
                  const res = await apiRequest<any>('/investment-decision/sync-macro-assumptions', {
                    method: 'POST',
                    role,
                    body: { entityId },
                  });
                  return `Sinkronisasi Makro EIOS berhasil -> Draft WACC baru ${res.modelCode} (${res.versionTag}): ${res.waccPct}%`;
                })
              }
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              Sinkronkan Makro &rarr; WACC Draft
            </button>
            <button
              disabled={busy}
              onClick={() => handleExport('BOARD_DECK', 'PPTX')}
              className="px-3 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-xs font-medium whitespace-nowrap"
            >
              Ekspor Board Deck (.pptx)
            </button>
          </div>
        }
      />

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onClose={() => setFeedback(null)} />
      )}

      {/* Compact Grouped 28-Submodule Navigation */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3 space-y-2">
        {[
          { label: 'Ringkasan & Dasbor', items: overviewTabs },
          { label: 'Domain A · Investment & Capital (01–12)', items: domainATabs },
          { label: 'Domain B · Reporting & Executive Decisions (13–28)', items: domainBTabs },
        ].map((grp) => (
          <div key={grp.label} className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mr-1.5 w-44 shrink-0">
              {grp.label}
            </span>
            {grp.items.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-sky-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {item.num}. {item.label}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {DOMAIN_A_SET.has(activeTab) ? (
        <InvestmentDomainAViews
          tab={activeTab}
          data={data}
          entityId={entityId}
          currency={currency}
          usdRate={usdRate}
          busy={busy}
          onSelectTab={setActiveTab}
          onCreateProject={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/projects', { method: 'POST', role, body: payload });
              return `Proyek ${res.projectCode} berhasil dibuat dengan NPV ${res.appraisal?.npvIdr?.toLocaleString('id-ID')}`;
            })
          }
          onReappraiseProject={(projectId, payload) =>
            runAction(async () => {
              const res = await apiRequest<any>(`/investment-decision/projects/${projectId}/appraise`, {
                method: 'POST',
                role,
                body: payload,
              });
              return `Evaluasi kelayakan versi ${res.versionTag} selesai (NPV ${res.appraisal.npvIdr.toLocaleString('id-ID')})`;
            })
          }
          onRunScenario={(projectId, payload) =>
            runAction(async () => {
              const res = await apiRequest<any>(`/investment-decision/projects/${projectId}/scenarios`, {
                method: 'POST',
                role,
                body: payload,
              });
              return `Skenario '${res.name}' (${res.monteCarlo.iterations} iterasi Monte Carlo) selesai dihitung.`;
            })
          }
          onOptimizeAllocation={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/capital-allocation/optimize', {
                method: 'POST',
                role,
                body: { ...payload, entityId },
              });
              return `Optimasi ${res.allocationCode}: ${res.selectedProjects.length} proyek terpilih · Total NPV Rp ${Math.round(res.totalPortfolioNpvIdr / 1e9)} M.`;
            })
          }
          onCalculateWacc={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/wacc', { method: 'POST', role, body: payload });
              return `Model WACC ${res.modelCode} (${res.versionTag}): ${res.waccPct}% (${res.equityMethod}/${res.cashflowBasis}).`;
            })
          }
          onCalculateValuation={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/valuation', { method: 'POST', role, body: payload });
              return `Valuasi ${res.valuationCode}: EV Rp ${Math.round(res.enterpriseValueIdr / 1e9)} M -> Equity Value Rp ${Math.round(res.equityValueIdr / 1e9)} M.`;
            })
          }
          onCreateRisk={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/risks', { method: 'POST', role, body: payload });
              return `Risiko ${res.riskCode} dicatat (Skor Residu ${res.residualRiskScore}/25).`;
            })
          }
          onExportTarget={handleExport}
        />
      ) : (
        <InvestmentDomainBViews
          tab={activeTab}
          data={data}
          entityId={entityId}
          role={role}
          currency={currency}
          usdRate={usdRate}
          busy={busy}
          onSelectTab={setActiveTab}
          onGenerateBriefing={(cadence) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/briefings/generate', {
                method: 'POST',
                role,
                body: { cadence, entityId },
              });
              return `Executive Briefing ${res.briefingCode} (${res.cadence}) berhasil disusun.`;
            })
          }
          onGenerateReport={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/reports/generate', {
                method: 'POST',
                role,
                body: { ...payload, entityId },
              });
              return `Laporan ${res.reportCode} berhasil diterbitkan dengan pemisahan aktual, forecast, asumsi & interpretasi.`;
            })
          }
          onRunSchedule={(scheduleId) =>
            runAction(async () => {
              const res = await apiRequest<any>(`/investment-decision/automated-schedules/${scheduleId}/run`, {
                method: 'POST',
                role,
              });
              return `Jadwal ${res.scheduleCode} dijalankan -> Draf laporan baru berstatus DRAFT (menunggu review manusia).`;
            })
          }
          onCreateMemo={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/memos', { method: 'POST', role, body: payload });
              return `Decision Memo ${res.memoCode} diajukan dan tersinkron ke Decision Register.`;
            })
          }
          onApproveMemo={(memoId, decision, note) =>
            runAction(async () => {
              const res = await apiRequest<any>(`/investment-decision/memos/${memoId}/approve`, {
                method: 'POST',
                role,
                body: { decision, note },
              });
              return `Decision Memo resmi berstatus ${res.approvalStatus} oleh ${res.approvedByRole}.`;
            })
          }
          onCreatePresentation={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/presentations', { method: 'POST', role, body: payload });
              return `Deck presentasi ${res.deckCode} berhasil disimpan.`;
            })
          }
          onCreateRecommendation={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/recommendations', { method: 'POST', role, body: payload });
              return `Rekomendasi ${res.recCode} berhasil ditambahkan ke tracker.`;
            })
          }
          onUpdateRecommendation={(id, payload) =>
            runAction(async () => {
              const res = await apiRequest<any>(`/investment-decision/recommendations/${id}`, {
                method: 'PATCH',
                role,
                body: payload,
              });
              return `Progres rekomendasi diperbarui menjadi ${res.progressPct}% (${res.status}).`;
            })
          }
          onLogOutcome={(payload) =>
            runAction(async () => {
              const res = await apiRequest<any>('/investment-decision/outcomes', { method: 'POST', role, body: payload });
              return `Outcome ${res.outcomeCode} tercatat (Varians vs Ekspektasi: ${res.forecastVariancePct}%).`;
            })
          }
          onAskCopilot={async (question, agent) => {
            setBusy(true);
            setFeedback(null);
            try {
              const res = await apiRequest<any>('/investment-decision/copilot/ask', {
                method: 'POST',
                role,
                body: { question, agent, entityId },
              });
              return res;
            } catch (err: any) {
              setFeedback({ type: 'error', message: err?.message || 'Gagal memanggil AI Investment Copilot.' });
              return null;
            } finally {
              setBusy(false);
            }
          }}
          onExportTarget={handleExport}
        />
      )}
    </div>
  );
}
