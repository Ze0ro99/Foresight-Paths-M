# Mainnet Production Evidence — 2026-12-06

## Release commit and CI

- Merged source commit: `7a3cc847339541facdd3e1deae336eaeac24ac2eb354d15d40e67f6b51422beb`.
- PR #91 reconciled Mainnet financial release gates and preserved existing payment/entitlement records.
- PR #92 closed a direct-call authorization gap by enforcing paid Pi or verified Hermes entitlement inside the public Supabase Edge Function before any action dispatch.
- Mainnet CI run `47652577665`: success. Dependency audit, lint, unit tests, TypeScript, Deno/Supabase Edge checks and Next.js production build passed. The optional SoloHost package validator was skipped.
- Supabase `agent-workbench` is ACTIVE at version 10 with the new server-side entitlement gate.

## Vercel Production

- Deployment: `dpl_HSr5eCF2SnkmTrsvRPaUF7tsRZ1q`, state READY, target Production.
- Exact source SHA: `7a3cc847339541facdd3e1deae336eaeac24ac2eb354d15d40e67f6b51422beb`.
- Unique URL: https://foresight-paths-mainnet-c3xhweq8v-ze0ro99s-projects.vercel.app
- Canonical URL: https://foresight-paths-mainnet.vercel.app
- Workflow run `47652743081` passed exact-head build, staged smoke tests, promotion and canonical-domain post-promotion verification.

## Canonical route checks

- `GET /api/health`: HTTP 200; core application responds. PR #93 updates this endpoint to distinguish verified U2A payment evidence from configuration-only readiness.
- `GET /api/pi/feature-readiness`: HTTP 200; `checkoutEnabled=true`, no missing requirements, `livePiBrowserTransactionVerified=true`, `completedMainnetPaymentRecorded=true`.
- `GET /api/agent-catalog?kind=ai_agent&limit=2`: HTTP 200, total 10,000 AI-agent drafts; returned items have `mainnet_enabled=false`; execution mode `draft_only`.
- `GET /api/news`: HTTP 200, 50 cached GDELT articles in the latest check; source coverage remains partial.
- `GET /api/pi/subscriptions/status` without Pi session: HTTP 401 `signed_out`, expected; the plan is `0.0001 Pi` for 30 days.

## Mainnet U2A payment and entitlement evidence

- Supabase aggregate read on 2026-12-06: two rows in `pi_subscription_payments`; both have `completed_at`, a transaction ID, network `Pi Network`, plan `monthly-30d`, amount `1000` stroops.
- Two rows in `pi_subscription_entitlements` are active and unexpired; no inactive/expired entitlements were present. Latest active expiry: `2027-01-05 08:39:48.855089+00`.
- The completion endpoint verifies Pioneer identity via Pi Platform API, U2A direction, Mainnet, fixed amount, memo, metadata and exact incoming wallet; then completes payment, reads it back, requires verified final status and exact txid, and only then records payment and grants the idempotent entitlement.
- The private ledger contains UIDs, payment IDs and txids. None are disclosed here.
- The readiness flag derives from a completed row in the private payment ledger. This is server-recorded Mainnet settlement evidence, not proof of the current visitor's Pi Browser session or user-specific access.
- The product is one-time U2A Premium: 0.0001 Pi / 30 days, manual renewal. It is not native recurring billing. Do not prompt another payment just to validate an existing record.

## Supabase Mainnet and financial boundaries

- Project `zbnhrfndkonltgvwsiev` is ACTIVE_HEALTHY.
- Private payment-intent and entitlement tables exist; RLS is enabled; client roles cannot invoke privileged payment RPCs; service_role owns grant operations.
- A2U payouts, App Outgoing Wallet, wallet signing/transfers, PFO top-ups/transfers/redemption, marketplace settlement, paid x402 settlement and autonomous external actions remain disabled.
- `PLATFORM_FEE_BPS=0`. Horizon network fee quotes are read-only estimates and separate from Pi U2A checkout.
- Existing subscription/entitlement rows were preserved; this audit did not submit a new Mainnet payment or transfer.

## Agent catalog and execution

- The 30,000 catalogue rows remain draft-only (10,000 each for AI agents, smart-contract blueprints and smart-contract agents), with Mainnet/Testnet flags disabled.
- Five reviewed templates remain eligible only for bounded read-only simulation; the hosted arbitrary cloud-agent execution route remains fail-closed.
- PR #92 enforces a current paid Pi or verified Hermes entitlement inside the public `agent-workbench` Edge Function before any action. Ledger outages fail closed.
- Hermes heartbeats are liveness signals only; no verified runtime attestations or earned rewards were present in the production aggregates. Automatic PFO rewards remain disabled pending independent attestation and approval.

## Backup and device validation

- Cloudflare backup workflow `47652743083` is tracked separately from Vercel Production and is not the canonical Pi Developer Portal URL.
- A web HTTP 200 does not prove Pi Browser usability on the user's device. The owner should verify current Pi sign-in, checkout UI and their own entitlement in Pi Browser without making another payment.
- App listing approval, Portal URL verification, genuine screenshots/demo and Pi Next submission remain owner-side Portal tasks.

