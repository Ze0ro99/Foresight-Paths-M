# Changelog

## [2.0.13] — 2026-12-06

### Added
- Added private, Pi-UID-scoped Pro analysis history for authenticated subscribers, with bounded field allow-listing, sensitive-data redaction, and a 30-day retention window.
- Added a localized history panel and authenticated history API for English, Arabic, French, Indonesian and Vietnamese.

### Security and operations
- Stored history in the non-exposed Supabase private schema. Only service_role-backed RPCs can read or write; anonymous and authenticated database roles have no direct access.
- Added daily physical expiry cleanup using pg_cron. Existing payment intents, Pi balances, entitlements, marketplace records and PFO ledgers were not modified.
- Deployed from commit 3ab331248ca0b40e9fcb47ad69b02c26ef9a20f9c3ccd5c082dc74d82b27ab08 to Vercel Production and the Cloudflare backup Worker after CI and route smoke tests passed.

## [2.0.12] — 2026-12-06

### Added
- Added a read-only Pi Mainnet protocol readiness endpoint that reports the protocol version observed from the newest Pi Horizon ledger, without claiming that upstream Stellar capabilities are enabled on the Pi fork.
- Added a compatibility checklist for Protocol 28/29/30, XDR/address handling, and future Soroban integration gates.

### Improved
- Added a localized deterministic roadmap fallback when Gemini cannot complete a passive-scan recommendation request. Supported requested locales are English, Arabic, French, Indonesian and Vietnamese.

### Safety
- The protocol readiness route is read-only. It does not enable Soroban deployment, wallet signing, A2U transfers, or x402 settlement.
- Existing Pi Mainnet U2A subscriptions, payment intents, entitlements, and user financial records are unchanged. No API secrets or provider quotas were consumed by these changes.

## [2.0.11] — 2026-12-06

### Improved
- Updated the default Gemini fallback from `gemini-3.1-flash-lite` to the current stable `gemini-3.5-flash-lite` model, preserving the primary `gemini-3.8-flash` model and bounded single retry behavior.
- Added/updated regression assertions so fallback configuration and retry routing stay aligned with the current model IDs.

### Safety
- This is a server-side model configuration improvement only. No API keys, billing settings, user records, Pi payment flows or Mainnet settlement gates are changed.
- A live Gemini API call still requires a configured server-side key and runtime verification; CI cannot prove the external provider credential or quota is valid.

## [2.0.10] — 2026-12-06

### Added
- Read-only Pi Mainnet Horizon `/fee_stats` estimate in the Premium checkout panel, localized in English, Arabic, French, Indonesian and Vietnamese. The estimate is displayed separately and is never added to the fixed 0.0001 Pi one-time pass or passed as a Pi SDK fee override.
- SHA-256-safe, exact-head CI-gated Vercel Preview deployment for the contribution branch, with Production deployment staged and smoke-tested before promotion.

### Fixed
- Pi verification status now distinguishes a prior Pi Platform-completed payment that was read back from Mainnet from the identity/session of the current visitor. An existing payment record no longer causes the endpoint to claim that a first live transaction is still unverified.

### Operations and limits
- Exact Mainnet CI for the deployed application commit `e06702b79b7c748d42566b3065daadc4ad0ce3a87ba82a0b7142ff2ed4f0cb61` passed 413 tests with 0 failures, dependency audit, ESLint, TypeScript, Deno, Supabase Edge checks and Next.js production build.
- Vercel Production deployment `dpl_6WNSQUxBYmd72kPCK6k6pAaC3q18` was promoted only after all staged route smoke tests returned HTTP 200; the canonical production domain passed post-promotion checks.
- Cloudflare backup Worker version `5eb91aa5-e634-464f-8909-98bc8e48b55c` was candidate-tested, promoted to 100% and passed stable-host smoke tests. Vercel remains the primary Pi Developer Portal origin.
- Production currently supports the one-time U2A Premium pass for 30 days with manual renewal. The network-fee value is an estimate; Pi Wallet remains authoritative for the final signing cost.
- A2U payouts, wallet signing/transfers, native recurring billing, x402 settlement, live marketplace settlement and PFO conversion remain disabled. Agent templates remain draft-only and the micro-economy remains simulation-only.

## [2.0.9] — 2026-12-06 (released)

### Added
- Pi Mainnet U2A checkout for a one-time Premium pass: 0.0001 Pi for 30 days, manually renewed. Approval, completion/read-back, private payment-intent ledger, and idempotent entitlement delivery are configured in Production.
- Versioned JSON import/export for user-owned reviewed agent profiles. Bundles contain only an approved template key, profile name, and mission; imports are rechecked against the Mainnet template allowlist.
- Versioned smart-contract/agent catalogue reference bundles. Imports are revalidated against the existing Mainnet catalogue and saved as private draft references only.
- Release and readiness evidence for the Incoming Wallet, Production payment flags, Supabase payment ledger, and canonical deployment.

### Fixed
- Hermes heartbeat receipts update liveness only and no longer consume task-work quotas or create PFO rewards.
- Payment intent approval/completion callbacks are durably recorded with UID, payment ID, exact plan/recipient/metadata and unique transaction ID; retries are idempotent and mismatches fail closed.

### Operations and limits
- Exact Mainnet CI passed: 377 tests, 0 failures; dependency audit, lint, TypeScript, Deno Edge Function checks and Next.js production build passed. The official SoloHost validator was skipped.
- Production commit `dda339dba212673ab465defddb761562f5e31dffbad2123a0ab0d0a5d7e787c6` was promoted on Vercel after staged smoke tests and canonical-domain verification. The Cloudflare backup Worker was separately built, smoke-tested and promoted.
- The first real Pioneer Pi Browser U2A payment remains unverified. PFO purchases/top-ups and marketplace PFO settlement remain simulation-only; A2U payouts, native recurring subscriptions, on-chain PFO mint/redemption and deployed smart-contract execution are not enabled.
- The 30,000 catalogue entries are draft references, not 30,000 running agents or deployed contracts.

## [2.0.8] — 2026-12-05 (released)

### Added
- Permanent sale of eligible user-owned saved agents using PFOs, with explicit Creator Rights `permanent_transfer` consent, independent algorithmic/seller sale pricing capped at +15%, active-rental blocking, idempotent settlement, ownership transfer, and audit history.
- Snapshot-change invalidation: editing an attested agent revokes its permissions, marks ownership disputed, and disables sale until the owner re-attests the changed snapshot.
- A buyer-facing permanent-purchase action separate from agent rental.

### Safety
- Permanent sale transfers only the saved-agent application record, not legal copyright, private source code, Pi, or on-chain assets. Previous seller permissions are removed; the new owner must grant their own permissions.
- Smart-contract sale/rental remains unavailable while contract items are draft templates rather than owner-verified deployed assets.


## [2.0.7] — 2026-12-06 (released)

### Added
- Hermes `task_progress` receipts award PFOs proportionally for unique, non-overlapping work segments; only distinct completed task references count toward the free three-month threshold.
- Each Hermes award is recorded as an idempotent positive PFO movement in the shared economy ledger with its attestation reference and digest.

## [2.0.6] — 2026-12-06 (released)

### Added
- Independently attested `task_progress` receipts award PFOs proportionally for unique, non-overlapping work segments; only distinct completed task references count toward the free three-month threshold.
- Each Hermes award is recorded as an idempotent positive PFO movement in the shared economy ledger with its attestation reference and digest.

### Fixed
- Premium entitlement resolution now accepts independently verified Hermes three-month rewards as well as a completed Pi monthly pass.
- The membership status API and UI identify earned Hermes Premium as free and expose the shared Premium feature set.
- Added tests for active, expired, and unavailable paid/Hermes entitlement ledgers.

## [2.0.5] — 2026-12-06 (released)

### Added
- Proportional Hermes rewards in PFOs based on independent compute attestation, with partial-work credit and a three-month subscription after 100 verified completed tasks. The programme remains disabled until an attestation provider and owner approval are in place.
- Server-side marketplace pricing for user-owned agent listings: algorithmic workload/demand reference pricing or seller-set pricing capped at 15% above the current reference.
- PFO point burning and separate creator PFO accounting credits, plus price history and a Hermes progress panel.

### Safety
- Pi U2A checkout, FPO minting/withdrawal, Hermes awards, and smart-contract asset trading remain disabled or unavailable pending their separate release gates.
- The current workload measure is a bounded data-processing proxy, not a physical CPU/GPU or energy meter.


## [2.0.4] — 2026-12-05

### Added
- Per-portal onboarding completion persistence: each portal guide is shown on the first visit to that portal, can be dismissed permanently for that portal, and can still be reopened manually.
- UTC solar apparent-longitude and mean lunar-phase context for events that contain complete ISO timestamps. Astronomical values are descriptive timing metadata only and do not affect scenario probabilities or establish causation.

### Improved
- Great-circle distances now retain millikilometre precision and validate WGS84 coordinates.
- Geodesic parent-event lookup uses an indexed map, avoiding repeated linear scans.
- Trajectory arcs expose elapsed-time propagation speed and omit malformed or non-chronological edges.
- Added regression coverage for portal guide persistence, antipodal geometry, invalid coordinates, lunar phase reference instants, solar equinox context, and incomplete timestamps.

### Operations
- Verified Mainnet CI, Vercel staged production smoke tests and promotion, and Cloudflare backup Worker candidate tests and promotion at 100% traffic.
- Pi Mainnet payments remain disabled pending a valid approved Incoming Multisig app wallet and a real Pi Browser U2A verification.
- Hermes PFO rewards remain disabled pending approved reward parameters and trusted external runtime attestation. No FPO awards are created by Hermes.
