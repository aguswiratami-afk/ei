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

---

## 10. Economic Research & Knowledge Intelligence Center (`Master Prompt 01`)

### 10.1 Architecture & Database Schema (`server/migrations/knowledgeCenterMigration.ts`)
- **29 Relational Domain Tables** integrated into SQLite (`database/eios.db`) alongside shared EIOS `economic_indicators`, `economic_observations`, and `ontology_entities`:
  - **Repository & Governance**: `research_collections`, `research_institutions` (16 official registries with transparent API/web status), `research_documents`, `document_versions`, `research_tags`, `research_document_tags`, `research_access_logs`.
  - **Document Intelligence Extraction**: `document_sections`, `document_tables`, `document_figures`, `document_extractions`, `research_variables`, `research_methodologies`, `research_findings`, `research_evidence_claims`, `document_embeddings`.
  - **Synthesis, Citation & Discovery**: `research_comparisons`, `literature_reviews`, `literature_items`, `research_gaps`, `research_citations_library`, `citation_relationships`.
  - **Notebooks, Experiments & Publication**: `research_notebooks`, `research_hypotheses`, `research_notes`, `research_experiments`, `research_publications`, `research_publication_versions`, `research_approvals`.

### 10.2 Core Engines & Security Controls
- **Document Intelligence (`server/engines/documentIntelligenceEngine.ts`)**: Real multi-format parsing (`unpdf` for PDF with Gemini `gemini-4-hydrogen` OCR fallback for scanned PDFs/images, `jszip` OOXML parser for DOCX/XLSX text & structured tables, plus CSV/Markdown/TXT), SHA-256 duplicate prevention, 8-part structured extraction, Crossref DOI lookup, and SSRF-hardened `assertSafeResearchUrl` (HTTPS + trusted institutional host allowlist).
- **Hybrid Semantic Search & Review (`server/engines/knowledgeSearchAndReviewEngine.ts`)**: 128-dim semantic hash vectors + bilingual ID/EN economic concept expansion + lexical & citation-boost ranking, classification RBAC gate (`PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED`), context-aware 2–10 study comparison matrix, and researcher-verified Systematic Literature Review gap tracking.
- **Citations, Notebooks, Graph Sync & Copilot (`server/engines/knowledgePublicationAndGraphEngine.ts`)**: Multi-style formatting (`APA7`, `HARVARD`, `CHICAGO`, `MLA`, `IEEE`, `VANCOUVER`) + BibTeX export, one-click sync into shared EIOS `ontology_entities` / `ontology_relationships` / `ontology_evidence`, reproducible notebook experiments (`OLS_REGRESSION`, `CORRELATION_MATRIX`, `HOLT_FORECAST`, `TRANSMISSION_MAP`) with SHA-256 reproducibility hashes, Markdown/HTML/Print-PDF/DOCX exports, and grounded AI Research Copilot (`gemini-4-hydrogen`).

### 10.3 REST API Reference (`/api/v1/knowledge`)
- `GET /overview` · `GET /institutions` · `GET /documents` · `GET /documents/:id`
- `POST /documents/upload` (RBAC write + classification tagging) · `POST /documents/import-url` (SSRF allowlist) · `POST /documents/doi-lookup` · `PATCH /documents/:id` · `DELETE /documents/:id` (soft delete)
- `POST /search` · `POST /compare` · `GET /literature-reviews` · `PATCH /literature-reviews/items/:id` · `POST /literature-reviews/gaps/:gapId/verify`
- `GET /citations` · `POST /citations/validate-doi` · `POST /documents/:id/sync-ontology`
- `GET /notebooks` · `POST /notebooks` · `POST /notebooks/:id/notes` · `POST /notebooks/:id/hypotheses` · `POST /notebooks/:id/experiments`
- `GET /publications` · `POST /publications` · `POST /publications/:id/export` · `POST /copilot/ask` (rate-limited, prompt-sanitized)

### 10.4 Quick User Guide & Implementation Checklist
1. **Unggah / Impor Riset**: Buka tab `Research Library` untuk drag-and-drop PDF/DOCX/XLSX/CSV/TXT, ambil metadata via DOI Crossref, atau impor URL HTTPS terverifikasi.
2. **Ekstraksi & Pencarian Semantik**: Tinjau struktur 18-elemen di `Academic Research`, tabel/variabel hasil parsing di `Doc Intelligence`, atau cari lintas konsep di `Semantic Search`.
3. **Komparasi, SLR & Ontologi**: Bandingkan hingga 10 studi di `Comparison`, verifikasi kandidat kesenjangan di `Literature Review`, jalankan regresi/korelasi reprodusibel di `Research Notebook`, sinkronkan klaim ke `Knowledge Graph`, dan ekspor naskah akhir di `Publication`.
- **Checklist Status**: 29 tabel DB ter-migrasi (`v8`), 16 institusi + 6 studi baseline ter-seed, parser PDF/DOCX/XLSX nyata terpasang (`0` CVE), RBAC klasifikasi dokumen aktif, dan lolos uji otomatis (`scripts/verify-eios.ts` Bagian 13).

---

## 11. Demographic, Consumer & Regional Spatial Economic Intelligence (`Master Prompt 02`)

### 11.1 Architecture & Integrated Database Schema (`server/migrations/demographicRegionalMigration.ts`)
- **25 Domain Tables (`v9`)** wired into `database/eios.db` and foreign-keyed directly to existing `economic_countries` and `economic_regions` (`Region Code` + `BPS Code` consistency):
  - **Geography & Closure Hierarchy**: `geographic_entities`, `geographic_hierarchy` (5 Indonesia admin tiers: `COUNTRY -> ISLAND_CORRIDOR -> PROVINCE -> REGENCY_CITY -> DISTRICT -> VILLAGE` plus ASEAN peers `SGP`/`MYS`), `geographic_boundaries`, `geographic_aliases`.
  - **Domain A (Demographic, Consumer & Labor)**: `population_observations`, `demographic_observations`, `household_income_observations`, `purchasing_power_observations`, `household_expenditure_observations`, `consumer_confidence_observations`, `poverty_observations`, `labor_market_observations`.
  - **Domain B (Regional, Spatial, Infrastructure & Trade)**: `regional_gdp_observations`, `regional_industry_observations`, `regional_inflation_observations`, `regional_investment_observations`, `infrastructure_assets`, `transportation_networks`, `regional_trade_flows` (`INTERREGIONAL_DOMESTIC` vs `INTERNATIONAL_EXPORT`), `spatial_weights_matrices`.
  - **Forecasting, Scenarios & Governance**: `regional_forecasts`, `demand_forecasts`, `regional_scenarios`, `demographic_formula_registry`, `regional_access_logs`.

### 11.2 Quantitative Engines, Spatial Econometrics & Security (`server/engines/demographicRegional*.ts`)
- **Deterministic Traceable Formulas**: Population Growth Rate, Dependency Ratio, Real & Disposable Household Income, Fisher Exact Real Wage Growth, MPC, Income & Price Elasticities, Grouped Quintile Gini Coefficient, Location Quotient (`LQ`), Shift-Share Decomposition (`NS + IM + RS`), and Geodesic Haversine Distance.
- **Spatial Econometrics**: Row-standardized `INVERSE_DISTANCE` & `KNN_3` weight matrices $W$, Global Moran's I, Geary's C, Moran Scatterplot / LISA clusters (`HIGH_HIGH`, `LOW_LOW`, `HIGH_LOW`, `LOW_HIGH`), OLS vs SAR ($\rho W y$) vs SEM ($\lambda W \varepsilon$) vs Spatial Durbin (`SDM`), Geographically Weighted Regression (`GWR`), and Beta/Sigma Convergence (2020–2025) with explicit non-causality warnings.
- **Governance & Privacy**: Statistical Disclosure Control (`validateStatisticalDisclosure`) automatically blocks individual PII and micro-cells `< 5` households, logs access in `regional_access_logs`, and preserves strict granularity caveats on `DISTRICT` / `VILLAGE` tiers without fabricating sub-city PDRB/Gini estimates.
- **12-Agent Grounded AI Regional Copilot**: Runs on server-side `gemini-4-hydrogen` (`POST /api/v1/demographic-regional/copilot/ask`) with prompt-injection sanitization, strict DB payload grounding, and one-click cross-module sync into `Economic Ontology Graph` and `Executive / Business Impact Insights`.

### 11.3 REST API Reference (`/api/v1/demographic-regional`)
- `GET /workspace?geoId=...` · `GET /kalsel-diagnostics` (Kalimantan Selatan & Banjarbaru 10-question template)
- `POST /spatial` · `POST /location-score` · `POST /forecast`
- `POST /scenarios` (`requireRoleWrite`) · `POST /observations` (`requireRoleWrite` + Statistical Disclosure Control) · `POST /sync-eios` (`requireRoleWrite`) · `POST /copilot/ask` (rate-limited, sanitized)

### 11.4 Quick User Guide & 30-Item Deliverable Verification Checklist
1. Pilih hierarki geografis di dropdown atas (default: `Kota Banjarbaru [6372]`), atau klik langsung simpul pada Peta SVG / `Navigasi Sub-Wilayah Turunan`.
2. Telusuri seluruh 24 sub-modul melalui pita `Domain A · 01–12` (Demografi, Piramida Penduduk, Daya Beli, Pengeluaran, IKK, Kemiskinan, Tenaga Kerja, Potensi Pasar) dan `Domain B · 13–24` (PDRB, LQ/Shift-Share, Inflasi, Investasi, Infrastruktur, Spatial Econometrics, Arus Perdagangan, Location Intelligence, Holt Forecast, Skenario, AI Regional Copilot).
3. Klik **`Template Kalsel 10-Q`** untuk membuka ringkasan diagnostik Kalimantan Selatan & Banjarbaru, atau dorong sinyal wilayah langsung ke `Knowledge Graph` & `Business Impact` dari tab `12. Demand Intelligence`.
- **Implementation Status (`30/30` Verified)**:
  - `[x]` 25 relational spatial/demographic tables (`v9`) + closure hierarchy + zero duplicate EIOS core tables
  - `[x]` 16 regional profiles (`IDN`, `JAVA`, `KAL`, `Kalsel 6300`, `Banjarbaru 6372`, `Banjarmasin 6371`, `Banjar 6303`, `Tanah Laut 6301`, `Landasan Ulin`, `Syamsudin Noor`, `Kaltim`, `Jakarta`, `Jabar`, `Jatim`, `Singapura`, `Malaysia`)
  - `[x]` All 24 frontend submodules + Population Pyramid + SVG Choropleth/Bubble Map + OD Trade Map + Moran Scatterplot + 95% CI Forecast
  - `[x]` Statistical Disclosure Control (`<5` HH / PII block), RBAC write guards, and automated verification (`scripts/verify-eios.ts` Bagian 14).

---

## 12. Investment, Capital Allocation & Executive Decision Intelligence Center (`Master Prompt 03`)

### 12.1 Architecture & Integrated Database Schema (`server/migrations/investmentDecisionMigration.ts`)
- **25 Domain Tables (`v10`)** integrated into `database/eios.db` alongside core EIOS `legal_entities`, `decisions`, `action_plans`, `workflow_approvals`, `enterprise_risks`, `economic_observations`, and `audit_logs`:
  - **Macro Capital & Climate**: `market_outlook_observations` (`ACTUAL`/`DELAYED`/`HISTORICAL`/`FORECAST`), `investment_climate_scores`, `fdi_observations` (`ANNOUNCED` vs `COMMITTED` vs `REALIZED`), `domestic_investment_observations`, `capital_formation_observations` (`NATIONAL_GFCF` vs `CORPORATE_CAPEX`).
  - **Corporate Investment & Feasibility**: `investment_profiles`, `investment_opportunities`, `investment_projects`, `investment_assumptions` (versioned `v1.x`), `project_cashflow_schedules`, `investment_appraisals`, `capital_budgets`, `capital_allocations`, `wacc_models`, `valuation_models`, `investment_scenarios`, `investment_risks`, `investment_formula_registry`.
  - **Executive Reporting, Governance & Outcome Tracking**: `executive_briefings`, `intelligence_reports` (`actual_data_json`, `forecasts_json`, `assumptions_json`, `analyst_interpretations_json`), `automated_report_schedules`, `decision_memos` (17-field governance), `board_presentations` (10 slide categories), `recommendation_trackers`, `outcome_monitoring`.

### 12.2 Quantitative Calculation, Export & Copilot Engines (`server/engines/investment*.ts`, `executiveDecisionAndCopilotEngine.ts`)
- **Traceable Investment & Corporate Finance**: NPV, Multi-Sign-Aware IRR (`UNIQUE` / `MULTIPLE_SIGN_CHANGES` / `NO_REAL_IRR`), MIRR, Payback & Discounted Payback, Profitability Index, Break-Even Analysis, and versioned `NOMINAL`/`REAL` (Fisher parity), `AFTER_TAX`/`PRE_TAX`, and `UNLEVERED`/`LEVERED` evaluation modes.
- **Constrained Capital Allocation**: Exact 0/1 Knapsack integer optimizer with dependency checks vs `PI_RANKING`, `MCDA_BALANCED`, and `IRR_BENCHMARK`.
- **WACC & DCF EV-to-Equity Bridge**: CAPM, Build-Up, and Dividend Growth Cost of Equity, Nominal/Real WACC with 5×5 sensitivity matrix, plus EV vs Net Debt vs Equity Value waterfall separation.
- **Deterministic Seeded Monte Carlo & 11-Category Risk Register**: Reproducible PRNG (`mulberry32`) quantile/histogram distribution (`P5`, `P25`, `P50`, `P75`, `P95`, Prob NPV < 0) and documented 5×5 Inherent/Residual risk scoring.
- **Real Document & Presentation Exports**: Server-side `JSZip` OOXML generators producing valid `.pptx` (10-slide Board Decks), `.xlsx` (formula-injection protected workbooks), `.docx` (Intelligence Reports & Decision Memos), `.csv`, and Printable HTML.
- **Human Governance & 13-Agent AI Copilot**: Enforces RBAC, Segregation of Duties (`created_by_role !== approverRole`), explicit block against AI auto-approval (`HTTP 403`), and server-side Gemini (`gemini-4-hydrogen`) evidence-grounded consultation across 13 specialist agents.

### 12.3 REST API Reference (`/api/v1/investment-decision`)
- `GET /workspace?entityId=...` — Unified 28-module workspace payload + formula verification + macro context + audit trail.
- `POST /projects` · `POST /projects/:id/appraise` · `POST /projects/:id/scenarios` — Project CRUD, versioned re-appraisal, scenario + Monte Carlo runs.
- `POST /capital-allocation/optimize` · `POST /wacc` · `POST /valuation` · `POST /risks` · `POST /sync-macro-assumptions`.
- `POST /briefings/generate` · `POST /reports/generate` · `POST /automated-schedules/:id/run` · `POST /presentations` · `POST /export` (`.pptx`, `.xlsx`, `.docx`, `.csv`).
- `POST /memos` · `POST /memos/:id/approve` (Human-only SoD) · `POST /recommendations` · `PATCH /recommendations/:id` · `POST /outcomes` · `POST /copilot/ask` (rate-limited).

### 12.4 Testing Documentation, Quick User Guide & 32-Deliverable Checklist
- **Automated Verification (`scripts/verify-eios.ts` Bagian 15)**: Covers all **23 mandated test criteria** (data ingestion, FDI stage separation, National GFCF vs Corporate CAPEX, NPV, multi-sign IRR, MIRR, Payback, CAPM/Build-Up WACC, EV-Equity bridge, Knapsack vs IRR optimization, Scenario & seeded Monte Carlo, Risk scoring, Briefing/Report separation, real `.pptx`/`.xlsx`/`.docx` OOXML verification, SoD + AI-block approval tests, RBAC 403 check, multi-entity filter, and 13-agent copilot registry).
- **Quick User Guide**:
  1. Buka menu **Economic Intelligence -> Investment & Executive** di sidebar kiri.
  2. Gunakan pita **00–28** untuk menjelajah Ringkasan, **Domain A (01–12)** (Pasar Modal, Iklim, FDI, PMDN, Capital Formation, Project Economics, Kelayakan, Alokasi Modal Knapsack, WACC, Valuasi EV/Equity, Skenario Monte Carlo, Risiko), dan **Domain B (13–28)** (Briefing, 5 Laporan Prospek/Risiko/Dampak, Report Builder, Jadwal Otomatis, Decision Memo 17-field dengan persetujuan SoD, Board Deck `.pptx`, Dashboard Konfigurabel, Decision Register, Recommendation Tracker, Outcome Monitoring, serta 13-Agent AI Copilot).
- **32-Deliverable Checklist (`32/32` Verified)**:
  - `[x]` `01–12` Domain A Modules (`Capital Market Outlook` through `Investment Risk`)
  - `[x]` `13–26` Domain B Modules (`Executive Briefing` through `Outcome Monitoring`)
  - `[x]` `27` 13-Agent `AI Investment & Executive Decision Copilot`
  - `[x]` `28–32` Database migrations (`v10`), API documentation, Testing documentation (`verify-eios.ts` Sec 15), User documentation, and Implementation checklist.




