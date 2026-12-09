# Economic Intelligence OS (EIOS) — Full Audit, Architecture & Operations Guide

## 1. Initial Repository Audit (10 Mandatory Inventories)

### 1.1 Architecture & Runtime Stack Inventory
- **Frontend**: React 19 + Vite 8 + TypeScript 5 + Tailwind CSS v4 (`@custom-variant dark`) + Recharts 3.11 + ECharts 6.1 (`src/App.tsx`, `src/components/charts/*`, `src/components/centers/*`).
- **Backend**: Express 4 TypeScript server (`server.ts`, `server/routes.ts`, `server/routes/economicRoutes.ts`) mounted on `/api/v1` with SQLite WAL persistence (`node:sqlite`, `database/eios.db`).
- **AI Layer**: Server-side `@google/genai` (`gemini-4-hydrogen`) strictly grounded on live SQLite snapshots and deterministic engine outputs (`server/routes.ts#/ai/ask`, `server/services/economicAiOrchestrator.ts`).

### 1.2 Database & Migration Inventory
- **Enterprise Core Tables (Domains 01–09 + Platform)**: `legal_entities`, `departments`, `cost_centers`, `accounting_periods`, `coa_accounts`, `exchange_rates`, `journal_entries`, `journal_lines`, `ap_ar_invoices`, `closing_checklist`, `cost_drivers_abc`, `product_costing`, `budgets`, `suppliers`, `purchase_requisitions`, `purchase_orders`, `fixed_assets`, `asset_maintenance_orders`, `lease_contracts`, `bank_accounts`, `cash_forecasts`, `debt_facilities`, `tax_filings`, `fiscal_reconciliations`, `enterprise_risks`, `executive_insights`, `decisions`, `action_plans`, `ontology_types`, `object_relationships`, `data_sources`, `ingestion_batches`, `workflow_approvals`, `audit_logs`, `workspace_meta`.
- **Synthetic Engine Tables**: `synthetic_datasets`, `synthetic_benchmarks`, `synthetic_scenario_runs`.
- **Economic Intelligence Tables (Domains 10–26)**: `schema_migrations`, `economic_countries`, `economic_regions`, `economic_data_sources`, `economic_data_connectors`, `economic_ingestion_jobs`, `economic_indicators`, `economic_observations`, `economic_data_revisions`, `economic_data_quality`, `economic_models`, `economic_model_versions`, `economic_forecasts`, `economic_transmission_channels`, `economic_business_exposures`, `economic_scenarios`, `economic_scenario_runs`, `economic_events`, `economic_research_docs`, `economic_citations`, `economic_alerts`, `economic_watchlists`, `economic_reports`.

### 1.3 API & Route Inventory
- **Enterprise Core (`/api/v1/*`)**: `/health`, `/context`, `/executive/*`, `/financial/*`, `/cost/*`, `/budget/*`, `/procurement/*`, `/fixed-assets/*`, `/leases/*`, `/treasury/*`, `/tax/*`, `/risk/*`, `/ontology/graph`, `/platform/overview`, `/workflows/*`, `/ai/ask`, `/workspace/*`, `/master/*`, `/input/import-batch`, `/synthetic/*`.
- **Economic Intelligence (`/api/v1/economic/*`)**: `/overview`, `/series`, `/connectors/:id/sync`, `/connectors/sync-public-all`, `/connectors/:id/test`, `/observations`, `/observations/import-batch`, `/observations/:id`, `/revisions`, `/calculate`, `/econometrics/analyze`, `/scenarios`, `/scenarios/simulate`, `/industries-and-regional`, `/events`, `/alerts/:id/acknowledge`, `/watchlists`, `/research-docs`, `/reports`, `/impact/convert-to-decision`, `/ai/research`, `/governance/status`.

### 1.4 Business Logic & Calculation Engine Inventory
- `server/engines.ts`: Double-entry GL trial balance, financial ratios (`calculateFinancialRatios`), ABC cost rates, product costing, budget available/burn-rate, straight-line/double-declining asset depreciation (`calculateAssetDepreciationSchedule`), PSAK 116 / IFRS 16 present value & amortization (`calculateLeaseSchedule`), Indonesian fiscal tax reconciliation (`calculateFiscalTax`), Ontology multi-hop traversal (`queryObjectGraph`), immutable audit logging (`writeAuditLog`).
- `server/engines/economicCalculationEngine.ts`: Versioned Formula Registry + YoY/MoM/QoQ growth, CAGR, real GDP adjustment, Fisher exact real interest rate (`((1+i)/(1+π))-1`), purchasing power erosion, FX annualized volatility, REER proxy, productivity per worker & Unit Labor Cost (ULC), RMSE/MAE/MAPE forecast accuracy, built-in unit test runner.
- `server/engines/econometricEngine.ts`: Descriptive statistics (mean, median, IQR, skewness, kurtosis), Pearson correlation matrix, Multiple OLS regression solver (`(X^T X)^-1 X^T y`), AR(1) stationarity heuristic, Holt Linear & ARIMA(1,1,0) differenced forecasting (80%/95% CI), EWMA & GARCH(1,1) volatility, Lead-Lag Granger precedence test.
- `server/engines/transmissionAndScenarioEngine.ts`: Macro-to-enterprise P&L/COGS/OPEX/Debt/Lease/Cash/Budget/Tax transmission, 6-factor Tornado sensitivity, 5x5 2D FX × BI Rate matrix, 500-run seeded Monte Carlo simulation.

### 1.5 Security & Access Control Audit Inventory
| Area | Audit Finding | Implemented Mitigation (`server/middleware/security.ts`) |
| :--- | :--- | :--- |
| RBAC Enforcement | Write/admin routes relied on header string without strict enforcement | Enforced `resolveValidatedRole`, `requireRoleWrite`, `requireAdminRole`, `canRoleApprove` across Economic and critical Enterprise mutations |
| AI Prompt Injection | User queries passed directly to Gemini prompts | Added `sanitizePromptInput` redacting instruction-override patterns and capping prompt length |
| Outbound Connector SSRF | Connector HTTP calls need strict destination checks | Added `assertSafeConnectorUrl` enforcing HTTPS and official public host allowlist (`api.worldbank.org`, `api.frankfurter.app`, `webapi.bps.go.id`, `api.eia.gov`) |
| Rate Limiting | Expensive AI and external REST sync endpoints unthrottled | Added sliding-window `createRateLimiter` on `/ai/ask`, `/economic/ai/research`, and `/economic/connectors/*` |
| Calculation Bugs | `entityScorecard` mixed tax account `7100` into OPEX; `/treasury/overview` hardcoded `DIO=38.0` | Fixed `CASE WHEN c.account_code = '7100' THEN 'TAX_EXPENSE'` and dynamic `DIO = roundFinancial((invBalance / dailyCogs), 1)` |

### 1.6 Feature Status Matrix
| Module | Feature | Existing Status | Technical Problem | Required Action |
| :--- | :--- | :--- | :--- | :--- |
| Financial & Treasury | P&L Scorecard & Working Capital DIO | Fixed & Verified | `7100` tax previously counted in OPEX; DIO hardcoded | Fixed SQL classification & dynamic inventory-to-COGS DIO |
| Macro & Monetary | Global Overview, Watchlists, Cycle Monitor, Fisher Calculator, ECB FX | Complete | Previously lacked enterprise macro module | Built `MacroAndMonetaryCenters.tsx` + live World Bank & ECB sync + Watchlists |
| Commodity, Trade & Labor | 6 Commodity Profiles, Dedicated Trend Detail, ULC & Trade Bar Charts | Complete | Licensed commodity prices cannot be invented | Added dedicated detail view + drivers/transmission + verified input link |
| Industry & Regional | 20 Industry Profiles + Indonesia -> Kalimantan Selatan (`6300`) -> Banjarbaru (`6372`) | Complete | Sub-national BPS API requires private key | Seeded official taxonomy/codes + verified observation upsert & batch import |
| Econometric & Scenario Lab | OLS Scatter, Correlation Heatmap, ARIMA/Holt Fan Chart, Tornado, Monte Carlo, Model Registry | Complete | Single-equation stats had no visual diagnostics | Added `EnterpriseScatterChart`, Pearson matrix grid & `economic_model_versions` table |
| Impact, Market & Research | Macro-to-Domain Bridge, WACC/Cost of Capital, Research Search, Saved AI Reports, Decision Escalation | Complete | Needed formal Domain 22/23/26 workflows | Added Cost of Capital KPIs, Decision Escalation (`ESCALATES_TO` ontology edge), & saved reports archive |
| AI Orchestration | 7 Specialist Economic Research Agents (12-section structured output) | Complete | Single general analyst previously | Added `economicAiOrchestrator.ts` + auto-persistence to `economic_reports` |

---

## 2. Database Entity-Relationship Diagram (ASCII ERD)

```text
+--------------------+       +---------------------+       +----------------------+
| economic_countries |1----* | economic_regions    |1----* | economic_observations|
| (iso3 PK, name)    |       | (code PK, bps_code) |       | (id PK, val, class)  |
+--------------------+       +---------------------+       +----------------------+
         |                                                            |
         |                                                            | 1..*
         |                                                            v
+--------------------+       +---------------------+       +----------------------+
|economic_indicators |1----* |economic_data_quality|       |economic_data_revisions
| (code PK, domain)  |       | (completeness,score)|       | (old_val -> new_val) |
+--------------------+       +---------------------+       +----------------------+
         |
         +-----------------> economic_models ---> economic_model_versions ---> economic_forecasts
         |
         +-----------------> economic_transmission_channels ---> object_relationships ---> Enterprise Domains
                                                                      |
                                                                      v
                             executive_insights ---> decisions ---> action_plans
```

---

## 3. Epistemic Classification & Anti-Fabrication Standard
Every numeric series in EIOS MUST carry one of the explicit provenance tags:
1. **`ACTUAL`**: Official statistical releases retrieved live (World Bank API v2, ECB Frankfurter) or entered from verified BPS/BI/ESDM sources.
2. **`ESTIMATED`**: Preliminary or proxy calculations derived via deterministic formulas.
3. **`FORECAST`**: Future out-of-sample projections produced by Holt Linear or ARIMA(1,1,0) with 80%/95% confidence bounds.
4. **`SYNTHETIC`**: Isolated stress/scale datasets generated for throughput/QA benchmarking.
5. **`USER_INPUT`** / **`SCENARIO_ASSUMPTION`**: Analyst-entered observations or scenario shock simulations.

**Causal Separation Rule**: Statistical correlations (`STATISTICAL_CORRELATION`) and Granger precedence tests are explicitly flagged as associative only and never presented as causal proof.

---

## 4. Environment Variables & Verification Guide
- **Required Server Secret**: `GEMINI_API_KEY` (stored server-side via environment/Secrets; never exposed to browser JS).
- **Optional Connector Keys**: `BPS_WEBAPI_KEY` (for automated BPS WebAPI sync), `EIA_API_KEY` (for EIA energy feed). Without these keys, public connectors (`World Bank` + `ECB Frankfurter`) still sync live, and BPS/BI/commodity data is imported via verified single-entry or CSV/JSON batch import.
- **Automated Test Suite**: Run `npx tsx scripts/verify-eios.ts` to verify migrations, regional BPS codes (`6300`/`6372`), deterministic economic formulas, OLS/ARIMA/GARCH/Monte Carlo math, ontology macro bridges, batch import validation, SSRF allowlisting, prompt sanitization, and RBAC permission boundaries.

---

## 5. Macro Transmission Map (`Economic Transmission & Impact Intelligence Engine`)
- **Database Schema (`server/migrations/transmissionMigration.ts`)**: Adds 13 domain tables (`transmission_variables`, `transmission_channels`, `transmission_relationships`, `transmission_coefficients`, `transmission_models`, `transmission_model_versions`, `industry_exposures`, `company_exposures`, `transmission_calculations`, `transmission_results`, `transmission_paths`, `transmission_evidence`, `transmission_reports`) referencing shared `economic_indicators` and `economic_observations` without duplicating master time-series.
- **Sectoral Differentiation**: Distinct pass-through, FX import share, debt float, wage share, demand elasticity, and time-lag weights (`T+0` to `T+12M`) across all 14 industries (`Manufacturing`, `Mining`, `Agriculture`, `Plantation`, `Construction`, `Transportation`, `Logistics`, `Retail`, `Wholesale`, `Energy`, `Banking`, `Real Estate`, `Healthcare`, `Technology`).
- **API Endpoints (`/api/v1/transmission`)**: `GET /overview`, `GET /graph`, `POST /calculate`, `POST /coefficients`, `POST /relationships` (strictly enforces causal evidence requirement for `CAUSES` edges), `POST /company-exposures`, `GET /reports`, `POST /reports`.

---

## 6. Economic Scenario Lab (`Enterprise Economic Scenario Planning & Simulation Engine`)
- **Database Schema (`server/migrations/scenarioLabMigration.ts`)**: Adds all 13 isolated scenario tables (`scenarios`, `scenario_versions`, `scenario_variables`, `scenario_assumptions`, `scenario_shocks`, `scenario_paths`, `scenario_templates`, `scenario_simulation_jobs`, `scenario_simulation_results`, `scenario_probabilities`, `scenario_comparisons`, `scenario_approvals`, `scenario_reports`) without altering `economic_observations` or actual GL records.
- **Simulation Capabilities (`server/engines/scenarioLabEngine.ts`)**: 8 scenario types (`BASE_CASE`..`CUSTOM`), 17 macro/financial variables, 7 modeling modes (`STATIC`, `DYNAMIC`, `MULTI_VARIABLE`, `LINKED`, `PROBABILISTIC`, `PATH_BASED`, `CONDITIONAL`), 8 simulation methods including reproducible seeded PRNG Monte Carlo across 6 distributions (`NORMAL`, `LOGNORMAL`, `UNIFORM`, `TRIANGULAR`, `EMPIRICAL`, `USER_DEFINED`), Reverse Stress Testing, Tornado Sensitivity, and Multi-Period trajectories (`3, 6, 12, 24, 36M`).
- **API Endpoints (`/api/v1/scenarios`)**: `GET /`, `GET /templates`, `GET /:id`, `POST /`, `PUT /:id`, `POST /:id/run`, `POST /:id/clone`, `POST /:id/approve`, `POST /:id/archive`, `POST /compare`, `GET /:id/results`, `POST /:id/report`.

---

## 7. Economic Sensitivity Matrix (`Enterprise Economic & Financial Sensitivity Analysis Engine`)
- **Database Schema (`server/migrations/sensitivityMigration.ts`)**: Adds all 11 isolated sensitivity tables (`sensitivity_models`, `sensitivity_model_versions`, `sensitivity_inputs`, `sensitivity_outputs`, `sensitivity_parameters`, `sensitivity_runs`, `sensitivity_results`, `sensitivity_matrix_cells`, `sensitivity_thresholds`, `sensitivity_elasticities`, `sensitivity_reports`).
- **Analytical Scope (`server/engines/sensitivityEngine.ts`)**: Evaluates 10 Economic Variables + 13 Business Variables across 15 Financial Outputs (`EBITDA`, `REVENUE`, `COGS`, `GROSS_PROFIT`, `GROSS_MARGIN`, `OPEX`, `EBIT`, `EBT`, `NET_INCOME`, `OPERATING_CASH_FLOW`, `FREE_CASH_FLOW`, `WORKING_CAPITAL`, `CURRENT_RATIO`, `INTEREST_COVERAGE`, `DEBT_SERVICE_COVERAGE`) with nonlinear convexity, FX × Commodity cross-interaction isolation (no double counting), partial derivatives (`∂Y/∂X`), finite difference approximations, Tornado rankings, OLS regression elasticity, policy-configurable thresholds + reverse threshold breach solver, and 10-question diagnostic reports.
- **API Endpoints (`/api/v1/sensitivity`)**: `GET /overview`, `POST /calculate`, `POST /matrix`, `POST /thresholds`, `POST /parameters`, `GET /reports`, `POST /reports`.

---

## 8. Economic Ontology Graph (`Enterprise Economic Knowledge Graph & Relationship Intelligence`)
- **Unified Abstraction Layer**: Preserves legacy platform ERP graph (`ontology_types`, `object_relationships`, `queryObjectGraph`) non-destructively while introducing the temporal 8-domain Economic Knowledge Graph across 12 dedicated tables (`ontology_entity_types`, `ontology_entities`, `ontology_entity_aliases`, `ontology_relationship_types`, `ontology_sources`, `ontology_evidence`, `ontology_relationships`, `ontology_attributes`, `ontology_graph_versions`, `ontology_graph_snapshots`, `ontology_graph_queries`, `ontology_communities`).
- **8 Ontology Domains & 25 Controlled Relationship Types**: Maps 65 entity subtypes (`GEOGRAPHIC`, `ECONOMIC`, `INDUSTRY`, `COMMODITY`, `CORPORATE`, `FINANCIAL`, `EVENT`, `DATA`) with strict governance enforcement (`CAUSES` and `REGULATED_BY` require documented empirical methodology & evidence), canonical entity resolution + alias deduplication, and `valid_from`/`valid_to` temporal filtering.
- **Graph Analytics & Cross-Module Intelligence (`server/engines/economicOntologyEngine.ts`)**: Computes Degree (`In/Out`), Brandes Betweenness Centrality, Harmonic Closeness, 25-iteration PageRank, Local Clustering Coefficient, Connected Components, Label Propagation Communities, 10 Economic Dependency Dimensions (including Supplier HHI), Multi-Hop BFS Traversal, DFS Path Discovery, Temporal Snapshot Diffing, and feeds `retrieveGraphContextForQuery` directly into the AI Research Copilot (`server/services/economicAiOrchestrator.ts`).
- **API Endpoints (`/api/v1/ontology`)**: `GET /graph`, `GET /entities`, `GET /entities/:id`, `POST /entities`, `POST /entities/check-duplicate`, `GET /relationships`, `POST /relationships`, `POST /graph/query`, `POST /graph/traverse`, `POST /graph/path`, `GET /analytics`, `GET /dependencies`, `GET /graph/snapshot`, `POST /graph/snapshot`, `POST /graph/snapshot/compare`, `GET /cross-module/:module`.

---

## 9. AI Economic Research Copilot (`Multi-Agent Economic Research, Analysis & Decision Intelligence`)
- **Non-Redundant Upgrade Rule**: Preserves `POST /api/v1/ai/ask` (Enterprise 9-Domain) and `POST /api/v1/economic/ai/research` (Quick 12-Section) inside `AiExecutiveAnalyst.tsx` while introducing the full 11-agent Institutional Research Copilot Terminal.
- **Database Schema (`server/migrations/researchCopilotMigration.ts`)**: Adds 15 domain & governance tables (`ai_agent_registry`, `ai_model_registry`, `ai_prompt_versions`, `ai_research_projects`, `ai_research_questions`, `ai_research_plans`, `ai_agent_runs`, `ai_research_tasks`, `ai_research_evidence`, `ai_research_claims`, `ai_research_citations`, `ai_research_reports`, `ai_research_versions`, `ai_research_annotations`, `ai_tool_execution_logs`).
- **11-Agent & 12-Stage Pipeline (`server/engines/researchCopilotEngine.ts`)**: Orchestrates `USER_QUESTION -> INTENT_CLASSIFICATION -> RESEARCH_PLAN -> DATA_RETRIEVAL -> DATA_VALIDATION -> GRAPH_CONTEXT_RETRIEVAL -> CALCULATION -> MODEL_EXECUTION -> AGENT_ANALYSIS -> CROSS_AGENT_REVIEW -> CITATION_VALIDATION -> FINAL_REPORT` using verified EIOS calculation/econometric/transmission/sensitivity/graph engines, causal separation checks, explicit missing-data disclosure, 17-section institutional reporting, follow-up continuation, human-in-the-loop sign-off, and Markdown/HTML-PDF/Word export.
- **API Endpoints (`/api/v1/research`)**: `GET /governance`, `GET /projects`, `POST /projects`, `POST /query`, `GET /projects/:id`, `GET /projects/:id/tasks`, `GET /projects/:id/evidence`, `GET /projects/:id/report`, `POST /projects/:id/continue`, `POST /projects/:id/annotations`, `POST /projects/:id/export`.



