# Mainnet Release Checklist — 2026-12-06 verified state

This is the current Mainnet release snapshot after PRs #91–#94. It distinguishes server-verified payment evidence from a present user's Pi Browser session and marks each gated financial capability separately.

## Exact deployed source

- [x] Mainnet repository: `Ze0ro99/Foresight-Paths-M`.
- [x] Canonical Production domain: https://foresight-paths-mainnet.vercel.app
- [x] Current Production source SHA: `f33f58b58fcc99aa9c044e667f37138fac0d8a55cfbaf3d02db472a4e2a5d937`.
- [x] Vercel Production deployment: `dpl_3bKGAqZ8wG5WTUEm33X6JfiPJzBD`, state READY.
- [x] Mainnet CI run `47654985924`: 405 tests passed, dependency audit, lint, TypeScript, Deno/Supabase Edge checks and production build passed; optional SoloHost validator skipped.
- [x] Vercel workflow `47655138394`: candidate build, candidate smoke tests, promotion and canonical-domain smoke tests passed.
- [x] Cloudflare backup workflow `47655138384`: exact-source Worker build, candidate smoke test, promotion and stable-host smoke test passed. It is a separate backup origin, not the canonical Pi Developer Portal URL.
- [x] GitHub Release `v2.0.9` is published. The deployed hotfix source is later than that release tag; no newer release tag is claimed.
- [x] Normal Pi identity sign-in requests only `username`; `payments` scope is requested only after the Pioneer explicitly chooses checkout or manual renewal.
- [ ] Owner verifies the canonical domain opens from the registered Mainnet Pi Developer Portal listing on the actual Pi Browser device.

## Production Pi U2A — one product enabled

- [x] Owner reports the Pi Developer Portal Production/Mainnet Incoming Wallet is connected and verified, KYC verified, with a 10,000 Pi U2A cap.
- [x] Vercel Production has the public Mainnet receiving address and server-only Pi Platform API key configured; no secret values or signing material are disclosed.
- [x] Mainnet U2A and entitlement flags are enabled for the single manual-renewal Premium plan.
- [x] Supabase Mainnet private payment-intent and entitlement ledgers are ready; RLS is enabled; anon/authenticated roles cannot execute privileged payment RPCs; service role is authorized.
- [x] Production `GET /api/pi/feature-readiness`: HTTP 200, `checkoutEnabled=true`, no missing requirements, `livePiBrowserTransactionVerified=true`, `completedMainnetPaymentRecorded=true`. The flag derives from a private completed-payment ledger record, not a current visitor session.
- [x] Production `GET /api/health`: HTTP 200, reports `mainnet_u2a_payment_recorded` and `manual_monthly_pass_with_completed_record`.
- [x] Supabase aggregate: two completed Mainnet U2A payment records (1000 stroops, `monthly-30d`, transaction IDs present) and two active/unexpired 30-day entitlements.
- [x] The current offer is one-time **0.0001 Pi / 30 days**, manual renewal. It is not native recurring Pi Subscription-contract billing.
- [ ] Owner verifies Pi sign-in and their own entitlement on the current Pi Browser device; do not make another payment merely to repeat an already recorded settlement.
- [ ] Exercise cancellation, rejection, stale/incomplete transaction, duplicate callback, timeout and reconciliation with safe controlled fixtures.

## PFO economy, Horizon, payouts and contract execution

- [x] Premium U2A does not credit PFO.
- [x] Public readiness reports micro-economy as `simulation_only`; live PFO balances, transfers and Pi top-ups are disabled.
- [ ] PFO top-up needs a separately approved Pi-to-PFO rate, private purchase/credit ledger, refunds/reconciliation and owner authorization. No exchange rate is invented.
- [ ] Marketplace rentals and permanent sales need their own verified Pi/PFO settlement path and creator-rights review.
- [x] Horizon is used for read-only Mainnet ledger/fee observation and fee previews. Pi U2A approval/completion uses Pi Platform API.
- [x] `PLATFORM_FEE_BPS=0`; no app service fee is charged in this release. Network-fee estimates are quote-only.
- [x] A2U payouts, Outgoing Wallet, signing, transfers and x402 settlement remain disabled; an Incoming Wallet does not authorize payouts.
- [x] Native recurring Pi Subscription-contract billing remains disabled; this app's Premium product is one-off U2A with manual renewal.
- [x] PFO tokenization/redemption is not live. Future PiDEX/AMM/Launchpad expectations must not be treated as currently available.

## Agent and smart-contract capabilities

- [x] Five vetted Mainnet templates are available for bounded read-only simulation; uploaded executable scripts and arbitrary external actions are not accepted.
- [x] User-owned reviewed agent profiles and catalogue references support versioned JSON import/export.
- [x] 30,000 catalogue entries exist (10,000 each AI agents, smart-contract blueprints and smart-contract agents), all draft-only and Mainnet/Testnet disabled. They are not 30,000 running agents or deployed contracts.
- [x] Direct calls to the public `agent-workbench` Edge Function now require a current paid Pi or verified Hermes entitlement before any action dispatch; ledger errors fail closed.
- [ ] Hosted arbitrary cloud-agent execution requires a trusted Hermes/SoloHost worker bridge, resource limits, monitoring, independent task attestations and owner approval.
- [ ] Smart-contract compilation, signing, deployment and Mainnet invocation require reviewed artifacts, reproducible builds, network-specific tests and signer/custody approval.
- [x] Hermes heartbeat is liveness-only; automatic PFO rewards remain disabled pending independently verified compute attestations and approval.
- [ ] Marketplace listings/sales/rentals remain unavailable for settlement until pricing, creator consent and payment release gates are implemented and verified.

## Links

- Repository: https://github.com/Ze0ro99/Foresight-Paths-M
- PR #91: https://github.com/Ze0ro99/Foresight-Paths-M/pull/91
- PR #92: https://github.com/Ze0ro99/Foresight-Paths-M/pull/92
- PR #93: https://github.com/Ze0ro99/Foresight-Paths-M/pull/93
- PR #94: https://github.com/Ze0ro99/Foresight-Paths-M/pull/94
- Latest Vercel deployment: https://vercel.com/ze0ro99s-projects/foresight-paths-mainnet/3NyFaY9WFNR2Xb84PxyeyHYgjoSE
- Pi payment readiness: https://foresight-paths-mainnet.vercel.app/api/pi/feature-readiness
- Agent / contract catalogue: https://foresight-paths-mainnet.vercel.app/agents/catalog
- U2A readiness: [MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md](MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md)
- PFO/Hermes economy: [PFO_HERMES_PRODUCT_ECONOMY.md](PFO_HERMES_PRODUCT_ECONOMY.md)
