import { formatCurrency } from '../../../types/eios';

export type InvestmentTabId =
  | 'overview'
  | 'capital-market'
  | 'investment-climate'
  | 'fdi-intelligence'
  | 'domestic-investment'
  | 'capital-formation'
  | 'project-economics'
  | 'investment-feasibility'
  | 'capital-allocation'
  | 'wacc-cost-capital'
  | 'valuation-env'
  | 'investment-scenario'
  | 'investment-risk'
  | 'executive-briefing'
  | 'economic-outlook'
  | 'industry-outlook'
  | 'country-risk'
  | 'business-impact'
  | 'scenario-report'
  | 'report-builder'
  | 'automated-reporting'
  | 'decision-memo'
  | 'board-presentation'
  | 'intelligence-dashboard'
  | 'decision-register'
  | 'recommendation-tracker'
  | 'outcome-monitoring'
  | 'ai-copilot';

export interface InvestmentTabMeta {
  id: InvestmentTabId;
  num: string;
  label: string;
  group: 'Overview' | 'Domain A · Investment (01–12)' | 'Domain B · Executive (13–28)';
}

export const INVESTMENT_TABS: InvestmentTabMeta[] = [
  { id: 'overview', num: '00', label: 'Investment Overview', group: 'Overview' },
  { id: 'intelligence-dashboard', num: '23', label: 'Intelligence Dashboard', group: 'Overview' },
  { id: 'capital-market', num: '01', label: 'Capital Market Outlook', group: 'Domain A · Investment (01–12)' },
  { id: 'investment-climate', num: '02', label: 'Investment Climate', group: 'Domain A · Investment (01–12)' },
  { id: 'fdi-intelligence', num: '03', label: 'FDI Intelligence', group: 'Domain A · Investment (01–12)' },
  { id: 'domestic-investment', num: '04', label: 'Domestic Investment', group: 'Domain A · Investment (01–12)' },
  { id: 'capital-formation', num: '05', label: 'Capital Formation', group: 'Domain A · Investment (01–12)' },
  { id: 'project-economics', num: '06', label: 'Project Economics', group: 'Domain A · Investment (01–12)' },
  { id: 'investment-feasibility', num: '07', label: 'Investment Feasibility', group: 'Domain A · Investment (01–12)' },
  { id: 'capital-allocation', num: '08', label: 'Capital Allocation', group: 'Domain A · Investment (01–12)' },
  { id: 'wacc-cost-capital', num: '09', label: 'WACC & Cost of Capital', group: 'Domain A · Investment (01–12)' },
  { id: 'valuation-env', num: '10', label: 'Valuation Environment', group: 'Domain A · Investment (01–12)' },
  { id: 'investment-scenario', num: '11', label: 'Investment Scenario', group: 'Domain A · Investment (01–12)' },
  { id: 'investment-risk', num: '12', label: 'Investment Risk', group: 'Domain A · Investment (01–12)' },
  { id: 'executive-briefing', num: '13', label: 'Executive Briefing', group: 'Domain B · Executive (13–28)' },
  { id: 'economic-outlook', num: '14', label: 'Economic Outlook Report', group: 'Domain B · Executive (13–28)' },
  { id: 'industry-outlook', num: '15', label: 'Industry Outlook Report', group: 'Domain B · Executive (13–28)' },
  { id: 'country-risk', num: '16', label: 'Country Risk Report', group: 'Domain B · Executive (13–28)' },
  { id: 'business-impact', num: '17', label: 'Business Impact Report', group: 'Domain B · Executive (13–28)' },
  { id: 'scenario-report', num: '18', label: 'Scenario Report', group: 'Domain B · Executive (13–28)' },
  { id: 'report-builder', num: '19', label: 'Research Report Builder', group: 'Domain B · Executive (13–28)' },
  { id: 'automated-reporting', num: '20', label: 'Automated Reporting', group: 'Domain B · Executive (13–28)' },
  { id: 'decision-memo', num: '21', label: 'Decision Memo', group: 'Domain B · Executive (13–28)' },
  { id: 'board-presentation', num: '22', label: 'Board Presentation', group: 'Domain B · Executive (13–28)' },
  { id: 'decision-register', num: '24', label: 'Decision Register', group: 'Domain B · Executive (13–28)' },
  { id: 'recommendation-tracker', num: '25', label: 'Recommendation Tracker', group: 'Domain B · Executive (13–28)' },
  { id: 'outcome-monitoring', num: '26', label: 'Outcome Monitoring', group: 'Domain B · Executive (13–28)' },
  { id: 'ai-copilot', num: '28', label: 'AI Investment Copilot', group: 'Domain B · Executive (13–28)' },
];

export interface InvestmentWorkspacePayload {
  entityId: string;
  marketOutlook: any[];
  climateScores: any[];
  fdiObservations: any[];
  domesticInvestments: any[];
  capitalFormation: any[];
  investmentPolicy: any;
  opportunities: any[];
  projects: any[];
  capitalBudget: any;
  capitalAllocations: any[];
  waccModels: any[];
  valuationModels: any[];
  investmentRisks: any[];
  briefings: any[];
  reports: any[];
  automatedSchedules: any[];
  decisionMemos: any[];
  boardPresentations: any[];
  recommendations: any[];
  outcomes: any[];
  formulaRegistry: any[];
  formulaVerification: any[];
  copilotAgents: Array<{ id: string; name: string; domain: string; responsibility: string }>;
  enterpriseBaseline: any;
  macroContext: any[];
  auditLogs: any[];
  sharedStats: { decisionsCount: number; pendingApprovalsCount: number; enterpriseRisksCount: number };
}

export function triggerBase64Download(payload: { filename: string; mimeType: string; base64: string }) {
  const binary = atob(payload.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: payload.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = payload.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadPrintableHtml(title: string, meta: string, sections: Array<{ heading: string; body: string }>) {
  const safe = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const html = `<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><title>${safe(title)}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:840px;margin:40px auto;padding:0 24px;color:#0f172a;line-height:1.55}h1{font-size:22px;margin-bottom:4px}p.meta{color:#475569;font-size:12px;border-bottom:1px solid #cbd5e1;padding-bottom:12px;margin-bottom:24px}h2{font-size:15px;margin-top:20px;color:#0369a1}pre{white-space:pre-wrap;font-family:inherit;font-size:13px;background:#f8fafc;padding:12px;border:1px solid #e2e8f0;border-radius:6px}</style>
</head>
<body>
<h1>${safe(title)}</h1>
<p class="meta">${safe(meta)}</p>
${sections.map((s) => `<h2>${safe(s.heading)}</h2><pre>${safe(s.body)}</pre>`).join('\n')}
</body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48)}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function fmtAmt(amountIdr: number, currency: 'IDR' | 'USD', usdRate: number, compact = true) {
  return formatCurrency(Number(amountIdr || 0), currency, usdRate, compact);
}
