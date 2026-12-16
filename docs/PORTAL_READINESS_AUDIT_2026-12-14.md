# Cross-Portal Readiness Audit — 14 December 2026

> This is a read-only deployment and repository audit. It is an addendum to older migration snapshots and does not promote code, change production settings, or modify financial records.

## Executive status

The nine specialist repositories now exist, are linked to separate Vercel projects, and their latest `main` CI runs completed successfully in the audit window. Their current production deployments report `READY`. A successful build/deployment is not evidence that every advertised capability is implemented, connected to Mainnet data, or approved for financial use.

The canonical Mainnet host remains `Ze0ro99/Foresight-Paths-M` at `https://foresight-paths-mainnet.vercel.app`. Its observed production deployment was `READY` on commit `f292f04c339d7b8121f12116cf27c1dacc5d8a088e242286419f1f4747ac6347`.

## Repository and deployment matrix

| Domain | Repository | Vercel deployment | Observed state | Readiness finding |
|---|---|---|---|---|
| PFO Wallet | `PFO-wallet` | [Mainnet portal](https://pfo-wallet-portal-8jmzrh8ep-ze0ro99s-projects.vercel.app/) | READY | Pi SDK identity request and read-only public Horizon account view exist. PFO/PFOs balances remain pending the authenticated internal-ledger projection. No signing, transfers, U2A checkout, A2U, or entitlement writes in this portal. |
| Global intelligence | `Foresight-intelligence` | [Intelligence portal](https://foresight-intelligence-portal-nxlz61h6h-ze0ro99s-projects.vercel.app/) | READY | Map, provider-health, KEV, market and news interface plus source-backed API boundary exist. Provider completeness and freshness must be verified at runtime; the interface correctly distinguishes unavailable/partial data. |
| URL/app scanner | `Foresight-link-sentinel` | [Link Sentinel portal](https://foresight-link-sentinel-portal-kus83ae9m-ze0ro99s-projects.vercel.app/) | READY | Passive local URL structure and redirect-signal analysis exists. This is not an active remote vulnerability scanner; no port scanning, exploitation, or unrestricted fetch is enabled. |
| Ideas and scenarios | `Foresight-scenario-studio` | [Scenario Studio portal](https://foresight-scenario-studio-portal-60z8x3sfo-ze0ro99s-projects.vercel.app/) | READY | Current page is a feature/roadmap shell. Scenario storage, calibrated probabilities, evidence-linked forecasting, no-code execution and agent/contract delivery are not yet live here. |
| Pi 4D Observatory | `Pi-neural-4d-observatory` | [4D portal](https://pi-neural-4d-observatory-portal-8yb1herjo-ze0ro99s-projects.vercel.app/) | READY | Neural 4D renderer and transaction-flow component exist. The current page initializes global telemetry and risk counters as unknown/zero; it explicitly says global source counts and calibrated risk values are not connected. Do not label the visualization as a complete real-time network-wide provenance feed. |
| Agent economy | `PFO-agent-economy` | [Agent economy portal](https://pfo-agent-economy-portal-3y50pmgb2-ze0ro99s-projects.vercel.app/) | READY | Plan/economics calculator and recommendation logic exist. Mainnet catalogue/pricing/rights schema exists, but marketplace listings, rental entitlements, completed sales and PFO earnings were zero in the audit snapshot. |
| Cyber defense | `Foresight-cyber-defense` | [Cyber defense portal](https://foresight-cyber-defense-portal-m3kzwadrj-ze0ro99s-projects.vercel.app/) | READY | Defensive KEV/playbook foundation exists. Post-quantum migration planning is not proof of deployed PQC protection; third-party scanning, contract execution and production hosting remain gated. |
| Hermes hosting | `Hermes-hosting` | [Hermes portal](https://hermes-hosting-portal-qhdznib6x-ze0ro99s-projects.vercel.app/) | READY | Current page is a starter/foundation. Local runtime installation, device pairing, health, scoped permissions and user-owned execution need end-to-end acceptance evidence before the portal is described as operational hosting. |
| Community | `Foresight-community` | [Community portal](https://foresight-community-portal-a6bcdtvzr-ze0ro99s-projects.vercel.app/) | READY | Current page is a starter/foundation. Chat persistence, translation, billing, teams, moderation, revenue sharing, reputation and rewards are not live capabilities yet. |

The separate wallet Testnet deployment is [PFO Wallet Testnet](https://pfo-wallet-testnet-portal-h1s4kuzi5-ze0ro99s-projects.vercel.app/). Its Vercel build configuration selects `testnet`; the separate Mainnet wallet project selects `mainnet`. Both are direct Pi network modes; Pi Sandbox mode is a separate setting and is not inferred from the word Testnet.

## CI and deployment verification

- Latest `main` GitHub Actions `Portal CI` run: success in all nine specialist repositories.
- Vercel commit/deployment status: success/READY for the inspected current `main` deployment on each specialist portal.
- The PFO Wallet CI suite includes checks for public-address validation, exact Mainnet/Testnet Horizon allow-listing, minimized account/operation output, malformed responses, no-signing/no-transfer policy and no-store API responses. The latest workflow run completed successfully.
- Historical failed runs on earlier portal-isolation branches are not the current `main` result; they remain historical evidence and are not represented as current failures.

## Runtime configuration gap

The Vercel environment inventory returned no configured variables for the eight non-wallet specialist projects: intelligence, link sentinel, scenario studio, 4D observatory, agent economy, cyber defense, Hermes hosting and community. The wallet projects each have two public network-selection variables. The Mainnet host has its own server-side configuration.

Therefore, the specialist portals are independently deployed, but they are not yet proven to have authenticated runtime connections to the canonical Mainnet identity, data, entitlements or payment services. Do not copy the Mainnet host's Pi Server API key, Supabase service-role credentials, session secret or other privileged values into specialist projects. Integrate through narrowly scoped, server-verified host APIs and service-specific credentials only where needed.

## Mainnet financial state — preserve unchanged

A read-only aggregate query on `foresight-paths-mainnet` at this audit found:

- 12 completed subscription payment records.
- 12 active, unexpired `monthly-30d` entitlement records.
- 8 payment intents in `approved` state; these are not `completed` and must not be granted or reconciled as paid without the official completion/read-back path.
- 9 recorded entitlement gifts.

The production subscription is a one-time U2A purchase of 0.0001 Pi for 30 days, manually renewed; it is not a native recurring subscription. The payment ledger and entitlement ledger remain platform-owned. Existing payment IDs, txids, entitlements and gifts must not be copied, re-keyed, backdated, deleted, recreated or modified during repository extraction.

All portal purchases must go through the central platform payment authority. A portal UI callback, an approved intent, a browser-provided Pioneer UID, or a PFO/PFOs point value is not proof of a completed Pi payment. The server must verify the Pi Platform API state, amount in integer stroops, network, direction, recipient, app metadata, UID and exact transaction ID; use idempotent durable writes and grant access only after completion/read-back.

A2U payouts, marketplace Pi settlement, PFO/PFOs top-ups/redemption/token issuance, x402 settlement and live smart-contract deployment remain disabled until separately authorized and tested.

## Mainnet and Testnet data separation

- Mainnet Supabase project: `foresight-paths-mainnet`, status `ACTIVE_HEALTHY`; 56 public tables were observed and all reported RLS enabled.
- Test/development Supabase project: `foresight-paths-dev`, status `ACTIVE_HEALTHY`; 40 public tables were observed and all reported RLS enabled.
- Both projects' Supabase health/security/performance checks returned complete with no warning issues in this audit.
- The production database includes the Pi chain index, intelligence feeds, subscription ledger, internal economy and creator-rights schema. Schema presence is not proof of live marketplace transactions, payouts, risk-calibrated predictions or agent execution.
- Every portal must have explicit Mainnet/Testnet configuration, distinct app registration and server-side project/data boundary. No cross-network fallback or record copying is permitted.

## Work required before declaring all portals fully operational

1. **Platform integration:** publish versioned, authenticated contracts for identity/session, entitlements, payment intent creation/status, points-ledger projections, profile, settings, ads and service registry. The platform host remains the only Pi payment authority.
2. **Per-portal backend:** add the minimum required environment configuration, service authentication, network binding, rate limits, audit records, RLS and data-retention rules. Do not provision paid resources without a cost review.
3. **Feature completion:** implement persistence and UX for scenario workspaces; verified live feed/telemetry for 4D; real marketplace listings/reviews/rentals with simulated settlement first; Hermes pairing and device health; community chat, original-preserving translation, teams and moderation; account/profile/preferences and legal pages.
4. **Payments:** implement new add-on products only through the host's U2A flow. Community translation pricing (including any per-day duration quote) is a separate product and is not enabled by this audit. Do not activate A2U, wallet signing or PFO cash-out as a shortcut.
5. **Acceptance:** Testnet end-to-end tests for success, cancellation, timeout, stale callback, duplicate/replay, network mismatch, unauthorized user, quota abuse, RLS isolation and rollback; then read-only Mainnet integration tests and owner release review.
6. **Release evidence:** attach commit SHA, CI run, deployment URL, API smoke results, data/RLS check, accessibility/mobile review and rollback target to each portal release. Do not promote a portal only because its static deployment is READY.

## Audit boundaries

This audit used repository source/README inspection, GitHub Actions results, Vercel deployment and environment metadata (without decrypting secrets), Supabase project/schema/advisor checks and aggregate-only financial counts. It did not modify code, database rows, payment settings, secrets, Pi Developer Portal registrations, Worker versions or production deployments. Feature behavior that requires a Pi Browser user session or a signed Pi transaction was not claimed as tested.


## Production re-verification addendum — 15 December 2026

This addendum supersedes the earlier production-host deployment SHA and payment snapshot above where newer values are stated. The original 14 December audit remains preserved as historical context.

### Mainnet application and release

- Current `main`: `f191a1e4c0cc8a1329afadf700733034cd529cef628c40ed1036cb946c48cc4a`.
- Current production release: `v2.0.29`.
- Latest Vercel production deployment for this commit reports `READY`.
- The refreshed MapLibre dark-vector situation-room map and five-language release notice are included.
- PR #283 (map refresh) and PR #284 (v2.0.29 release metadata) are merged. PR #279 (this audit document) remains open at time of this update.

### Payment and entitlement re-check (aggregate-only)

- Pi Mainnet / `monthly-30d`: **12 completed payment records**, across **12 unique payers**.
- Total paid: **12,000 stroops = 0.0012 Pi** at 0.0001 Pi per purchase.
- **12 active and currently unexpired paid entitlements**; all have source `pi_paid`.
- Latest recorded expiry: `2027-01-13 12:33:41.855804 UTC`.
- Last payment in this group: `2026-12-14 12:33:41.855804 UTC`.
- These values were obtained with aggregate SQL only. No payment IDs, txids, Pioneer UIDs, balances, entitlement rows or gifts were altered.

### Supabase linter findings

The current project issue scan completed across security, performance and health. It returned informational findings, including 18 RLS-enabled tables without policies and 33 unused-index candidates. RLS-without-policy commonly means direct client access is denied by default; it is not automatically an exposure. Review each table's intended access path (service-only, privileged RPC, or authenticated user policy) before changing policies. Do not add permissive policies simply to clear the lint warning. Unused-index reports are usage snapshots, not proof that an index is safe to drop; validate query plans and workload first.

### Current live global-signal coverage

The production map's latest checked global feed reported USGS 8, NASA EONET 6 and GDACS 12 observations at capture time, with **partial coverage**. These are dynamic counts, not fixed guarantees. News RSS/GDELT records without trustworthy coordinates are not plotted at guessed locations; OSINT relay remains unavailable in that check. Forecast weights remain heuristic and uncalibrated.

### Next safe implementation priorities

1. Refresh this readiness audit against all nine independent portal repositories and their live deployment SHAs; preserve the honest distinction between READY hosting and completed product features.
2. Complete authenticated portal-to-host identity and entitlement read paths using least-privilege, versioned APIs; keep the host as sole payment authority.
3. Improve map feed freshness/coverage indicators, source health and graceful fallback; do not invent geocoordinates, risk values or causal/network-traffic paths.
4. Add integration and replay/idempotency tests for completed U2A payment verification and subscription entitlement reconciliation without editing historical payment rows.
5. Continue feature work in isolated PRs with exact-head CI, preview smoke, read-only Mainnet verification, and explicit rollback evidence.

No Mainnet payment, entitlement, wallet signing, transfer, A2U, marketplace settlement, PFO/PFOs issuance or x402 activation is authorized by this audit update.


## Mainnet re-verification addendum — 16 December 2026

This addendum updates the host-repository status after the map, news and wallet improvements merged on 16 December. The 14–15 December specialist-portal inventory and aggregate financial snapshots above remain historical observations; they were not re-run for all nine independent deployments during this update.

### Canonical host repository and merged improvements

- Main branch at this audit: `5e7ba45c30403f1871cd80ef369ab6cd337fb1a9cc97ea96ad1075a4e21a6879`.
- Merged PRs: #291 (cache-first news), #292 (wallet privacy defaults), #293 (portal directory), #294 (responsive/fullscreen map), #295 (keep cached news visible on source-health failure), #296 (news source health/observation age), #297 (map source/event/observation timestamps), #298 (map source evidence panel), #299 (provider-specific record permalinks), and #300 (cached map record permalinks and RPC metadata).
- PR #300's bounded `get_recent_public_map_hazards()` RPC migration was tested in the separate Dev project and then applied to Mainnet only after final-head CI and Cloudflare Preview succeeded. The Mainnet function was rechecked: 50 rows returned; 35 GDACS rows had complete structured event identifiers; `SECURITY INVOKER` and empty search_path remain; EXECUTE is retained for `anon`, `authenticated`, and `service_role`, while `PUBLIC` cannot execute it.
- Mainnet Supabase project is `zbnhrfndkonltgvwsiev`; separate development project is `mlrbbnjoczpfmbgewgrm`. This migration does not touch payment, subscription, wallet, points, or entitlement tables.

### Production and live-feed status at re-verification

- The latest inspected Vercel Production deployment was `READY` on commit `9eb8ae26f4c49d1cd8024b4fc243b8b2f5aa7d741a7a79eb0dcccac1dfc8a951`. The newer Main branch commit `5e7ba45c30403f1871cd80ef369ab6cd337fb1a9cc97ea96ad1075a4e21a6879` had a Mainnet CI run in progress at the time of this addendum; do not treat the new commit as production-deployed until its own Vercel and both Cloudflare deployment workflows complete.
- The primary and backup Cloudflare Workers were both at 100% traffic on the inspected production version for commit `9eb8ae26f4c49d1cd8024b4fc243b8b2f5aa7d741a7a79eb0dcccac1dfc8a951`.
- `/api/health` returned HTTP 200 and `operational_with_restricted_features`; A2U, transfers, signing, x402 settlement and agent external actions remain disabled. Pi identity and data backends are configured but not independently runtime-verified by this endpoint.
- `/api/global-sense` returned HTTP 200, live mode, partial coverage and 38 signals. USGS, NASA EONET, GDACS and EMSC were reported `ok`; returned records separate source/event timestamps from platform observation time. EMSC and cached-source URLs now resolve to provider-specific HTTPS records rather than generic homepages.
- `/api/news` returned HTTP 200 with 50 cached articles and a recent observation timestamp. At the check it explicitly reported partial coverage and a `GDELT_TimeoutError`; cache-first delivery kept the news visible rather than presenting stale/partial content as fully fresh live data.

### Financial and deferred-feature status

- Existing Premium remains 0.0001 Pi (1,000 stroops) for a 30-day pass with manual renewal; no subscription pricing, payment lifecycle, wallet, signing, PFO/PFOs balance, reward policy, or entitlement records were changed by these merges.
- PR #290 still proposes 0.00003 Pi (300 stroops) per Link Sentinel use, but remains a draft with feature flags disabled. Production purchase/credits/approve/complete routes were not enabled. Do not activate it until Pi Testnet acceptance and server-side payment DTO/receipt read-back have been verified end-to-end in Pi Browser.
- PR #301 contains architecture and whitepaper documentation for community, teams, translated voice rooms and bounded user-configurable agent networks. These are design proposals, not deployed chat, voice, translation, reputation or autonomous agent services.
- PR #302 contains a quote-only versioned pricing design. It does not activate a tariff or payment route. Community translation and voice prices remain proposed/unapproved; never charge users from these draft figures.
- Pi Node compute and Stellar/Soroban interoperability are not claimed as implemented. Local Hermes remains opt-in and device-local; a heartbeat is not evidence of completed distributed compute.

### Remaining acceptance work

1. Complete and verify the Mainnet deployment workflow for commit `5e7ba45c30403f1871cd80ef369ab6cd337fb1a9cc97ea96ad1075a4e21a6879` before treating PR #300 as released.
2. Verify all nine independent portal repositories and current deployment SHAs again before claiming cross-portal runtime integration; static `READY` deployments remain distinct from completed backend capability.
3. Keep #290 gated on real Testnet payment/receipt evidence; keep #301/#302 clearly identified as documentation/specification until the actual services, tests and release approvals exist.
4. Perform Pi Browser mobile/accessibility review on a Pioneer device; no physical-device QA is claimed in this repository audit.

No financial setting, wallet operation, payment record, entitlement, production secret, or external billing provider was changed by this readiness-document update.


### Follow-up deployment verification — 16 December 2026

The earlier deployment check above was completed after this addendum was first drafted. The full Mainnet pipeline subsequently completed for the current commit `5e7ba45c30403f1871cd80ef369ab6cd337fb1a9cc97ea96ad1075a4e21a6879`:

- Mainnet CI run #49779132398: **success**.
- Vercel Production deployment: **READY**, SHA matches `5e7ba45c30403f1871cd80ef369ab6cd337fb1a9cc97ea96ad1075a4e21a6879`.
- Cloudflare primary Worker and backup Worker: **100% traffic each** on versions annotated with the same commit.
- Hermes Foresight MCP Production Smoke and GitHub release publication workflows: **success** for this commit.

The post-deployment live API check remains intentionally qualified:

- `/api/global-sense`: HTTP 200, 38 signals, `status=partial`, `dataMode=mixed`, `coverage=partial`. USGS, GDACS and EMSC were `ok`; NASA EONET was served from cache. This is not complete live-source coverage.
- `/api/news`: HTTP 200, 50 cached articles, `status=partial`, `coverage=partial`, with a `GDELT_TimeoutError` at the time of inspection. Cache-first delivery preserved the articles and disclosed the source failure.
- `/api/health`: HTTP 200, `operational_with_restricted_features`. A2U, transfers, signing, x402 and external agent actions remain disabled.

This follow-up supersedes the deployment-in-progress wording above. It does not change the financial or deferred-feature gates in the preceding sections.


### Documentation merge follow-up — 16 December 2026

After the preceding re-verification, the following documentation-only changes were merged:

- PR #302 — `docs/VERSIONED_SERVICE_PRICING_ENGINE.md` (merge commit `1edcb1d2fbe6a51ade568a8f00a508d03ec3f6e37a16b973ac4cae15d28d7807`).
- PR #301 — community/voice/agent architecture and whitepaper documentation (merge commit `36636a13c7ca5e44e7a860bbaaf9dabe6e6c165842a9b34a5289bd16daf8a15d`).

These merges add specifications and governance boundaries only. They do not deploy community chat, teams, translation, voice rooms, reputation, leaderboards, user-defined agent execution or new pricing/checkout functionality. Link Sentinel PR #290 remains a draft and is not a production service. The current Main branch after these documentation merges is `36636a13c7ca5e44e7a860bbaaf9dabe6e6c165842a9b34a5289bd16daf8a15d`; its Mainnet CI was still running at the time of this follow-up, so a new production deployment must not be assumed until that run and the corresponding deployment jobs complete.
