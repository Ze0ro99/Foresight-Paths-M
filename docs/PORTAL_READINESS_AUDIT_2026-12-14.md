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
