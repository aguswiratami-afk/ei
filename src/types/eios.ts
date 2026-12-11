export type CenterId =
  | 'executive'
  | 'data-input'
  | 'synthetic-data'
  | 'graph'
  | 'ai-analyst'
  | 'blueprint'
  | 'econ-overview'
  | 'econ-monetary-fx'
  | 'econ-commodity-trade'
  | 'econ-industry-regional'
  | 'econ-demographic-regional'
  | 'econ-lab-sim'
  | 'econ-impact-market'
  | 'econ-transmission-map'
  | 'econ-scenario-lab'
  | 'econ-sensitivity-matrix'
  | 'econ-ontology-graph'
  | 'econ-research-center'
  | 'econ-investment-executive'
  | 'econ-connectors'
  | 'financial'
  | 'cost'
  | 'budget'
  | 'procurement'
  | 'fixed-assets'
  | 'leases'
  | 'treasury'
  | 'tax'
  | 'risk'
  | 'data-foundation'
  | 'calculations'
  | 'workflows'
  | 'audit';

export type PersonaRole =
  | 'CEO'
  | 'CFO'
  | 'COO'
  | 'CHIEF_ECONOMIST'
  | 'DATA_ANALYST'
  | 'Controller'
  | 'Department Manager'
  | 'Procurement Manager'
  | 'Asset Manager'
  | 'Lease Accountant'
  | 'Treasury Manager'
  | 'Tax Manager'
  | 'Risk Manager'
  | 'Internal Auditor'
  | 'Analyst';

export const PERSONA_ROLES: PersonaRole[] = [
  'CEO',
  'CFO',
  'COO',
  'CHIEF_ECONOMIST',
  'DATA_ANALYST',
  'Controller',
  'Department Manager',
  'Procurement Manager',
  'Asset Manager',
  'Lease Accountant',
  'Treasury Manager',
  'Tax Manager',
  'Risk Manager',
  'Internal Auditor',
  'Analyst',
];

export interface LegalEntity {
  id: string;
  code: string;
  name: string;
  entity_type: 'HOLDING' | 'SUBSIDIARY';
  currency: string;
  npwp: string;
  status: string;
}

export interface GlobalContextData {
  entities: LegalEntity[];
  departments: Array<{ id: string; code: string; name: string; entity_id: string; head_role: string }>;
  costCenters: Array<{ id: string; code: string; name: string; entity_id: string; department_id: string; cost_behavior: string }>;
  periods: Array<{ id: string; period_code: string; fiscal_year: number; start_date: string; end_date: string; is_locked: number }>;
  exchangeRates: Array<{ id: string; from_currency: string; to_currency: string; rate: number; effective_date: string }>;
  coaAccounts: Array<{ id: string; account_code: string; account_name: string; account_type: string; normal_balance: string; is_current: number }>;
  workspaceMode: 'clean' | 'template';
  syntheticRecordCount?: number;
  syntheticDatasetCount?: number;
  activeSyntheticScenario?: string;
  searchResults: Array<{ type: string; id: string; code: string; label: string; domain: CenterId }>;
}

export function formatIdr(amount: number, compact = false): string {
  if (!Number.isFinite(amount)) return 'Rp 0';
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (compact) {
    if (abs >= 1_000_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000_000).toFixed(2)} T`;
    if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(2)} M`;
    if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(1)} Jt`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString('id-ID')}`;
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return '$0';
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCurrency(amountIdr: number, displayCurrency: 'IDR' | 'USD', usdRate = 15850, compact = false): string {
  if (displayCurrency === 'USD') {
    const usd = amountIdr / usdRate;
    if (compact && Math.abs(usd) >= 1_000_000) {
      return `$${(usd / 1_000_000).toFixed(2)}M`;
    }
    if (compact && Math.abs(usd) >= 1_000) {
      return `$${(usd / 1_000).toFixed(1)}K`;
    }
    return `$${Math.round(usd).toLocaleString('en-US')}`;
  }
  return formatIdr(amountIdr, compact);
}
