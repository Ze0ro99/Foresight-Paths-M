# Repository Split — Source Migration Map

**Inventory snapshot:** 13 December 2026.  
**Source:** `Ze0ro99/Foresight-Paths-M`, default branch `main`.  
**Purpose:** map current implementation to the nine specialist repositories without losing provenance or changing production behavior.

## 1. Source repository inventory

- Repository: public Mainnet repository; default branch: `main`.
- Default-branch tree: 727 paths; 54 SQL migration files.
- Branch inventory: 261 branches.
- Pull request inventory: 256 PRs across all three API pages: 206 merged, 50 closed without merge, 0 open. Five closed PRs were marked draft.
- Latest README snapshot on the default branch: v2.0.27, dated 13 December 2026.
- Latest merged PR in the inspected range: #256, restoring entitled map forecasts and separating customer presentation from developer diagnostics.

The inventory above is a point-in-time repository listing. A branch being present does not mean its code is production-ready. A closed, unmerged PR is not treated as merged. Preserve all source refs until every relevant path has a verified destination and a replacement test passes.

## 2. Path-to-repository ownership map

| Destination | Primary source paths/components | API and data candidates |
|---|---|---|
| `pfo-wallet` | `app/portals/wallet/**`, `components/WalletCenter.tsx`, `components/PiMicroEconomyPanel.tsx`, relevant wallet/account panels | Read-only wallet summary and point ledger contracts; existing wallet/PFO tables and migrations must be ownership-reviewed before extraction |
| `foresight-intelligence` | `components/FullScreenMapCanvas.tsx`, `MapLibreCanvas.tsx`, `TrajectoryMap.tsx`, `MarketIndicatorsPanel.tsx`, `RiskAgentGeneratorView.tsx`, map/observatory views | `/api/global-sense`, `/api/news`, `/api/market-indicators`, `/api/intelligence/overview`; `news-refresh`, `hazard-refresh`; API source registry |
| `foresight-link-sentinel` | `components/LinkScannerPanel.tsx`, link analysis UI and remediation previews | `/api/links/analyze`, `/api/links/ideas`; link analyzer roadmap and defensive scanner tests |
| `foresight-scenario-studio` | `components/FilmScenarioView.tsx`, `ScenarioDetailDrawer.tsx`, `PlanEconomicsEstimator.tsx`, `AgentContractStudioPortal.tsx`, `RiskAgentGeneratorView.tsx`, Obsidian Canvas idea tools | `/api/analyze-event`, `/api/links/ideas`; scenario evidence/uncertainty docs; local Canvas exports |
| `pi-neural-4d-observatory` | `components/PiNeuralNetwork.tsx`, `PiTransactionFlowGraph.tsx`, `Neural4DEngine.tsx`, `NeuralFilamentsCanvas.tsx`, 4D observatory views | `/api/pi/mainnet-activity`, `/api/pi/mainnet-heartbeat`; `pi-mainnet-indexer`; chain analytics tables/views; 4D graph docs |
| `pfo-agent-economy` | `components/AgentCatalogPage.tsx`, `AgentMarketplacePanel.tsx`, agent rental/sale/creator-rights interfaces | `agent-workbench` marketplace modules, catalogue/creator-rights migrations, PFO pricing and ledger documentation |
| `foresight-cyber-defense` | `components/CyberDefensePlaybooks.tsx`, KEV and contract security views | `/api/cyber/kev`; CISA refresh function; post-quantum envelope primitive and PQC readiness docs |
| `hermes-hosting` | `components/CloudAgentView.tsx`, Hermes status and local runtime onboarding UI, SoloHost package | `/api/hermes/status`, `/api/cloud-agent/run`; `hermes-runtime`; `solohost/hermes/**`; local runtime and pairing docs |
| `foresight-community` | New implementation: chat, translated chat, teams, collaboration spaces and moderation | New service-owned schema/API; integration to platform profile, entitlement check and central payment gateway |

## 3. Keep in the platform host

Do not move these during the first extraction wave:

- `app/api/pi/auth/**`, Pi token verification, encrypted sessions and `PiAppStudioSignIn`.
- `app/api/pi/subscriptions/**`, payment approval/completion/reconciliation and entitlement status.
- Middleware, app shell, navigation, portal resolver, `PortalFrame`, common theme/language preferences and shared design tokens.
- Mainnet validation endpoint, Pi SDK bootstrap, app metadata and deployment/network configuration.
- Global privacy/terms/legal pages, central Ads entry point, profile/settings shell and service registry.
- Canonical payment and subscription data, existing receipt references and already active entitlements.

Portals integrate with these host APIs rather than duplicating them. The host must expose only minimal user-scoped data. A service must not receive Pi Server API keys, private signing material or another service's service-role key.

## 4. Branch and closed-PR preservation queue

The full branch inventory contains 261 branch refs. The following closed/unmerged PRs are especially relevant to the split and require review at extraction time:

| PR | Topic | Migration treatment |
|---|---|---|
| #249 | Public Mainnet observatory data and map forecast separation | Compare against merged #250–#256 before taking any code; branch is closed/unmerged |
| #247 | Entitled map layers and public observatory aggregates | Closed/unmerged; compare commit-by-commit with merged security and map fixes |
| #198 | Bundled workflows, local WebGL 4D, marketplace/cyber/link/Hermes changes | Closed/unmerged; do not cherry-pick the bundle blindly; split individual files and tests by destination |
| #197 | Local WebGL 4D Engine | Closed/unmerged; map the renderer/tests to `pi-neural-4d-observatory` only after current-main comparison |
| #196 | Economics, governance, cyber and Pi network workflows | Closed/unmerged; split domain-specific work, keep no financial flag or production activation |
| #195 | Actionable Pi network analysis and agent/contract drafts | Closed/unmerged; route chain analytics to 4D repo and proposals to Agent Economy/Scenario Studio |
| #194 | CISA indicator-based cyber defense drafts | Closed/unmerged; evaluate as defensive-only content in Cyber Defense |
| #192 | Link roadmap and idea/economics fallbacks | Closed/unmerged; split link code and idea/economics UI to their domain repos |
| #156 | Pi Mainnet chain indexer and data migrations | Closed/unmerged; compare with the current canonical `pi-mainnet-indexer` and latest merged Mainnet data model before extracting anything |
| #159 | Pi transaction neural graph | Closed/unmerged; compare with current Mainnet's later graph and privacy/security corrections |

No branch or closed PR should be deleted merely because its PR is closed. Current `main` remains the release source until a destination repository has a tested replacement.

## 5. Database migration ownership

Do not copy all 54 Supabase migrations into every repository.

Assign one owner per domain, then move migrations through a controlled extraction plan:

- Platform host: Pi identity, payment intents/receipts, subscription entitlements, cross-portal profile/session and global settings.
- Wallet: wallet display projections and internal PFOs/FPO accounting. The canonical payment receipt remains platform-owned.
- Intelligence: normalized event/news observations, source registry, forecast evidence, cached market indicators.
- 4D: Pi index cursor, operation metadata, public activity aggregates and retention, subject to current Mainnet source-of-truth controls.
- Agent Economy: catalogue, creator ownership/permissions, listing/pricing, rental entitlement and PFO accounting; settlement remains disabled until independent release gate.
- Cyber Defense: vulnerability evidence cache, playbook provenance and contract-host lifecycle metadata.
- Hermes: device pairing metadata and runtime health only; provider keys stay with the owner.
- Community: messages, teams, membership snapshots, moderation records and translation entitlement references.

Migration extraction must be additive and backward-compatible first. Use explicit schema ownership, RLS, least privilege, exact production dataset checks, and rollback. Do not apply a Testnet migration to Mainnet without an independent Mainnet migration plan and owner approval.

## 6. Migration sequence

1. Provision all nine repositories and define visibility/owner access.
2. Create each repository from a minimal template and import its mapped code with source SHAs and licenses preserved.
3. Run existing tests for each imported domain, then add independent CI and service contract tests.
4. Add Testnet-only Supabase resources and deploy candidate services to Testnet.
5. Run contract tests against the Mainnet host with mock/read-only data; verify that user IDs and entitlements are server-verified.
6. Enable Mainnet read-only routes one portal at a time.
7. Extract domain-owned SQL only after query/read/write contracts and rollback are tested.
8. Move write paths or paid features only under separate issue/PR/review/release gates.
9. Update the host's service registry and route each portal to its service deployment.
10. Archive—not delete—obsolete source modules only after a release and rollback evidence exist.

## 7. Acceptance checklist per repository

- [ ] Repository exists with approved name, README, license, security policy and CODEOWNERS.
- [ ] All migrated source files have origin commit/PR provenance.
- [ ] No `.env`, secret, seed phrase, user UID, payment ID or transaction private metadata is committed.
- [ ] CI: lint, typecheck, unit tests, contract tests, dependency audit and build.
- [ ] Separate Testnet/Mainnet configuration with no shared keys or database writes.
- [ ] Pi auth consumed only from the platform's server-verified session.
- [ ] Domain data has RLS, data minimization, documented ownership and retention.
- [ ] User UI is responsive, localized, RTL-aware and uses the shared icon/design system.
- [ ] Mainnet payment, rewards, signing, external execution and contract deployment default off.
- [ ] Health, freshness, provenance, error state and rollback are observable.
- [ ] Testnet acceptance evidence exists before Mainnet rollout.
