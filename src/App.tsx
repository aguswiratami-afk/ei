import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  CheckSquare,
  Cpu,
  Database,
  DollarSign,
  Factory,
  FilePlus2,
  FileSpreadsheet,
  FlaskConical,
  GitBranch,
  Globe2,
  Grid3x3,
  Landmark,
  Layers,
  LineChart,
  Link2,
  Menu,
  Moon,
  Network,
  PackageSearch,
  Receipt,
  Scale,
  Search,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Sun,
  Wallet,
  Workflow,
  X,
} from 'lucide-react';
import { apiRequest } from './lib/api';
import { CenterId, GlobalContextData, PERSONA_ROLES, PersonaRole } from './types/eios';
import { ExecutiveIntelligenceCenter } from './components/centers/ExecutiveIntelligenceCenter';
import { OntologyGraphExplorer } from './components/centers/OntologyGraphExplorer';
import { AiExecutiveAnalyst } from './components/centers/AiExecutiveAnalyst';
import { FinancialControlCenter } from './components/centers/FinancialControlCenter';
import { BudgetManagementCenter, CostIntelligenceCenter } from './components/centers/CostAndBudgetCenters';
import { FixedAssetCenter, ProcurementControlCenter } from './components/centers/ProcurementAndAssetCenters';
import { LeaseAccountingCenter, TreasuryLiquidityCenter } from './components/centers/LeaseAndTreasuryCenters';
import { EnterpriseRiskCenter, TaxComplianceCenter } from './components/centers/TaxAndRiskCenters';
import { PlatformGovernanceView } from './components/centers/PlatformGovernanceViews';
import { FrameworkAndWorkflowsView } from './components/centers/FrameworkAndWorkflowsView';
import { DataInputCenter } from './components/centers/DataInputCenter';
import { SyntheticDataCenter } from './components/centers/SyntheticDataCenter';
import {
  CommodityTradeLaborCenter,
  EconomicOverviewCenter,
  MonetaryInflationFxCenter,
} from './components/centers/economic/MacroAndMonetaryCenters';
import { IndustryAndRegionalCenter } from './components/centers/economic/IndustryAndRegionalCenter';
import { EconometricAndScenarioLab } from './components/centers/economic/EconometricAndScenarioLab';
import {
  BusinessImpactMarketCenter,
  EconomicConnectorsCenter,
} from './components/centers/economic/ImpactMarketAndConnectors';
import { MacroTransmissionMapCenter } from './components/centers/economic/MacroTransmissionMapCenter';
import { EconomicScenarioLabCenter } from './components/centers/economic/EconomicScenarioLabCenter';
import { EconomicSensitivityMatrixCenter } from './components/centers/economic/EconomicSensitivityMatrixCenter';
import { EconomicOntologyGraphCenter } from './components/centers/economic/EconomicOntologyGraphCenter';
import { EconomicKnowledgeCenter } from './components/centers/economic/EconomicKnowledgeCenter';
import { DemographicRegionalCenter } from './components/centers/economic/DemographicRegionalCenter';
import { InvestmentDecisionCenter } from './components/centers/economic/InvestmentDecisionCenter';

interface NavGroup {
  label: string;
  items: Array<{ id: CenterId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Decision Intelligence',
    items: [
      { id: 'executive', label: 'Executive Overview', icon: BarChart3 },
      { id: 'data-input', label: 'Input Data', icon: FilePlus2 },
      { id: 'synthetic-data', label: 'Synthetic Data', icon: FlaskConical },
      { id: 'graph', label: 'Ontology Graph', icon: GitBranch },
      { id: 'ai-analyst', label: 'AI Research & Ask', icon: Sparkles },
      { id: 'blueprint', label: 'Blueprint & Flow', icon: Workflow },
    ],
  },
  {
    label: 'Economic Intelligence',
    items: [
      { id: 'econ-overview', label: 'Macro Overview', icon: Globe2 },
      { id: 'econ-monetary-fx', label: 'Monetary, CPI & FX', icon: DollarSign },
      { id: 'econ-commodity-trade', label: 'Commodity & Labor', icon: PackageSearch },
      { id: 'econ-industry-regional', label: 'Industry & Regional', icon: Factory },
      { id: 'econ-demographic-regional', label: 'Demographic & Spatial', icon: Globe2 },
      { id: 'econ-lab-sim', label: 'Econometrics & Sim', icon: LineChart },
      { id: 'econ-impact-market', label: 'Business Impact', icon: Link2 },
      { id: 'econ-transmission-map', label: 'Transmission Map', icon: GitBranch },
      { id: 'econ-scenario-lab', label: 'Scenario Lab', icon: FlaskConical },
      { id: 'econ-sensitivity-matrix', label: 'Sensitivity Matrix', icon: Grid3x3 },
      { id: 'econ-ontology-graph', label: 'Knowledge Graph', icon: Network },
      { id: 'econ-research-center', label: 'Research & Knowledge', icon: BookOpen },
      { id: 'econ-investment-executive', label: 'Investment & Executive', icon: Landmark },
      { id: 'econ-connectors', label: 'Econ Data & Sync', icon: Database },
    ],
  },
  {
    label: 'Domain Centers (01–09)',
    items: [
      { id: 'financial', label: '01. Financial Control', icon: BookOpen },
      { id: 'cost', label: '02. Cost Intelligence', icon: Activity },
      { id: 'budget', label: '03. Budget Control', icon: Wallet },
      { id: 'procurement', label: '04. Procurement', icon: ShoppingCart },
      { id: 'fixed-assets', label: '05. Fixed Assets', icon: Cpu },
      { id: 'leases', label: '06. Lease PSAK 116', icon: FileSpreadsheet },
      { id: 'treasury', label: '07. Treasury & Cash', icon: Landmark },
      { id: 'tax', label: '08. Tax (ID)', icon: Receipt },
      { id: 'risk', label: '09. Enterprise Risk', icon: ShieldAlert },
    ],
  },
  {
    label: 'Governance',
    items: [
      { id: 'data-foundation', label: 'Data Foundation', icon: Database },
      { id: 'calculations', label: 'Rules & Calc', icon: Calculator },
      { id: 'workflows', label: 'Approvals (SoD)', icon: CheckSquare },
      { id: 'audit', label: 'Audit Trail', icon: Scale },
    ],
  },
];

export default function App() {
  const [activeCenter, setActiveCenter] = useState<CenterId>('executive');
  const [entityId, setEntityId] = useState<string>('ALL');
  const [role, setRole] = useState<PersonaRole>('CFO');
  const [currency, setCurrency] = useState<'IDR' | 'USD'>('IDR');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('eios-theme');
      if (saved === 'light') return false;
      if (saved === 'dark') return true;
    }
    return true;
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [contextData, setContextData] = useState<GlobalContextData>({
    entities: [],
    departments: [],
    costCenters: [],
    periods: [],
    exchangeRates: [],
    coaAccounts: [],
    workspaceMode: 'clean',
    searchResults: [],
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalContextData['searchResults']>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('eios-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('eios-theme', 'light');
    }
  }, [darkMode]);

  const refreshContext = useCallback(async () => {
    try {
      const res = await apiRequest<GlobalContextData>('/context', { role });
      setContextData(res);
    } catch {
      // Ignore context fetch errors on initial mount
    }
  }, [role]);

  useEffect(() => {
    refreshContext();
  }, [refreshContext]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<GlobalContextData>(`/context?q=${encodeURIComponent(q)}`, { role })
        .then((res) => setSearchResults(res.searchResults || []))
        .catch(() => setSearchResults([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, role]);

  const usdRate = contextData.exchangeRates.find((r) => r.from_currency === 'USD')?.rate ?? 15850;

  function navigateTo(center: CenterId) {
    setActiveCenter(center);
    setMobileMenuOpen(false);
    setSearchQuery('');
    setSearchResults([]);
  }

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-3.5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
        <div className="w-6 h-6 rounded-md bg-sky-700 text-white flex items-center justify-center shrink-0">
          <Layers className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
            EIOS Platform
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {contextData.entities.find((e) => e.entity_type === 'HOLDING')?.name ||
              contextData.entities[0]?.name ||
              'Workspace Bersih'}
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-2 mb-1 text-[10px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeCenter === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-sky-600/10 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#090E1A] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-56 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-[#0D1322] border-r border-slate-200 dark:border-slate-800 h-full">
            <div className="flex justify-end p-1.5 border-b border-slate-200 dark:border-slate-800">
              <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-500" aria-label="Tutup menu">
                <X className="w-4 h-4" />
              </button>
            </div>
            {sidebarContent}
          </div>
          <div className="flex-1 bg-slate-950/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0D1322]/95 backdrop-blur px-4 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              aria-label="Buka navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Global Ontology Search */}
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari entitas, aset, anggaran, risiko..."
                className="w-full pl-8 pr-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] shadow-xl z-40 divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {searchResults.map((res) => (
                    <button
                      key={`${res.type}-${res.id}`}
                      onClick={() => navigateTo(res.domain)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{res.label}</div>
                        <div className="font-mono text-[11px] text-slate-500">{res.type} · {res.code}</div>
                      </div>
                      <span className="text-[11px] text-sky-600 dark:text-sky-400 shrink-0">Buka</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Context Selectors & Dark Mode */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 bg-slate-50 dark:bg-slate-900">
              <Building2 className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                aria-label="Pilih Entitas Hukum"
                className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none max-w-[160px]"
              >
                <option value="ALL" className="dark:bg-slate-900">Semua Entitas</option>
                {contextData.entities.map((ent) => (
                  <option key={ent.id} value={ent.id} className="dark:bg-slate-900">
                    {ent.name}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'IDR' | 'USD')}
              aria-label="Mata Uang Tampilan"
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs font-mono font-medium text-slate-800 dark:text-slate-200"
            >
              <option value="IDR">IDR</option>
              <option value="USD">USD</option>
            </select>

            <select
              value={role}
              onChange={(e) => setRole(e.target.value as PersonaRole)}
              aria-label="Konteks Peran Aktif"
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[130px]"
            >
              {PERSONA_ROLES.map((r) => (
                <option key={r} value={r} className="dark:bg-slate-900">
                  {r}
                </option>
              ))}
            </select>

            <button
              onClick={() => setDarkMode(!darkMode)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              aria-label={darkMode ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
            >
              {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-700" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        {/* Conditional Synthetic Data Isolation Notice (hidden when workspace is clean) */}
        {(contextData.syntheticRecordCount || 0) > 0 && (
          <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-1 flex items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-1.5 truncate">
              <FlaskConical className="w-3 h-3 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="font-mono font-semibold">DATA SIMULASI</span>
              <span className="hidden sm:inline font-mono">
                · {(contextData.syntheticRecordCount || 0).toLocaleString('id-ID')} record ({contextData.activeSyntheticScenario || 'BASE_CASE'})
              </span>
            </div>
            <button
              onClick={() => navigateTo('synthetic-data')}
              className="text-[11px] font-medium underline hover:opacity-80 whitespace-nowrap shrink-0"
            >
              Kelola / Reset
            </button>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 p-3.5 sm:p-5 max-w-[1600px] w-full mx-auto">
          {activeCenter === 'executive' && (
            <ExecutiveIntelligenceCenter
              entityId={entityId}
              onSelectEntity={setEntityId}
              role={role}
              currency={currency}
              usdRate={usdRate}
              onNavigate={navigateTo}
            />
          )}
          {activeCenter === 'data-input' && (
            <DataInputCenter
              contextData={contextData}
              selectedEntityId={entityId}
              role={role}
              currency={currency}
              usdRate={usdRate}
              onRefreshContext={refreshContext}
              onNavigate={navigateTo}
            />
          )}
          {activeCenter === 'synthetic-data' && (
            <SyntheticDataCenter
              contextData={contextData}
              entityId={entityId}
              role={role}
              currency={currency}
              usdRate={usdRate}
              onRefreshContext={refreshContext}
            />
          )}
          {activeCenter === 'graph' && (
            <OntologyGraphExplorer entityId={entityId} role={role} onNavigate={navigateTo} />
          )}
          {activeCenter === 'ai-analyst' && <AiExecutiveAnalyst entityId={entityId} role={role} />}
          {activeCenter === 'blueprint' && <FrameworkAndWorkflowsView onNavigate={navigateTo} />}
          {activeCenter === 'econ-overview' && <EconomicOverviewCenter entityId={entityId} role={role} onNavigate={navigateTo} />}
          {activeCenter === 'econ-monetary-fx' && <MonetaryInflationFxCenter entityId={entityId} role={role} onNavigate={navigateTo} />}
          {activeCenter === 'econ-commodity-trade' && <CommodityTradeLaborCenter entityId={entityId} role={role} onNavigate={navigateTo} />}
          {activeCenter === 'econ-industry-regional' && <IndustryAndRegionalCenter role={role} onNavigate={navigateTo} />}
          {activeCenter === 'econ-demographic-regional' && (
            <DemographicRegionalCenter role={role} onNavigate={navigateTo} />
          )}
          {activeCenter === 'econ-lab-sim' && <EconometricAndScenarioLab entityId={entityId} role={role} />}
          {activeCenter === 'econ-impact-market' && <BusinessImpactMarketCenter entityId={entityId} role={role} onNavigate={navigateTo} />}
          {activeCenter === 'econ-transmission-map' && <MacroTransmissionMapCenter entityId={entityId} role={role} />}
          {activeCenter === 'econ-scenario-lab' && <EconomicScenarioLabCenter entityId={entityId} role={role} />}
          {activeCenter === 'econ-sensitivity-matrix' && <EconomicSensitivityMatrixCenter entityId={entityId} role={role} />}
          {activeCenter === 'econ-ontology-graph' && (
            <EconomicOntologyGraphCenter entityId={entityId} role={role} onNavigate={navigateTo} />
          )}
          {activeCenter === 'econ-research-center' && (
            <EconomicKnowledgeCenter entityId={entityId} role={role} onNavigate={navigateTo} />
          )}
          {activeCenter === 'econ-investment-executive' && (
            <InvestmentDecisionCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {activeCenter === 'econ-connectors' && <EconomicConnectorsCenter role={role} />}
          {activeCenter === 'financial' && (
            <FinancialControlCenter
              entityId={entityId}
              entities={contextData.entities}
              role={role}
              currency={currency}
              usdRate={usdRate}
            />
          )}
          {activeCenter === 'cost' && (
            <CostIntelligenceCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {activeCenter === 'budget' && (
            <BudgetManagementCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {activeCenter === 'procurement' && (
            <ProcurementControlCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {activeCenter === 'fixed-assets' && (
            <FixedAssetCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {activeCenter === 'leases' && (
            <LeaseAccountingCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {activeCenter === 'treasury' && (
            <TreasuryLiquidityCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {activeCenter === 'tax' && (
            <TaxComplianceCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {activeCenter === 'risk' && (
            <EnterpriseRiskCenter entityId={entityId} role={role} currency={currency} usdRate={usdRate} />
          )}
          {(activeCenter === 'data-foundation' ||
            activeCenter === 'calculations' ||
            activeCenter === 'workflows' ||
            activeCenter === 'audit') && (
            <PlatformGovernanceView role={role} currency={currency} usdRate={usdRate} mode={activeCenter} />
          )}
        </main>
      </div>
    </div>
  );
}
