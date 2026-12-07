# Mainnet Release Checklist — 2026-12-07 verified state

This snapshot records the latest read-only checks of GitHub, Vercel and Supabase Mainnet. It distinguishes a successful server-verified payment from the current owner's device-specific Pi Browser check and keeps each gated financial capability separate.

## Exact deployed source

- [x] Mainnet repository: `Ze0ro99/Foresight-Paths-M`.
- [x] Canonical Production domain: https://foresight-paths-mainnet.vercel.app (Vercel reports the domain verified and attached as an alias to the latest Production deployment).
- [x] Current Production source SHA: `78253b0606ffff2a8ad5e98375ab222cee3c74357fb60d33fca1bf6eaf42e36e`.
- [x] Vercel Production deployment: `dpl_Fq36eDevthVVjveYrhU79prSmBup`, state `READY`, built from the exact Mainnet SHA above.
- [x] Mainnet CI run #968 (`47841597964`) completed successfully for the current Mainnet SHA.
- [x] Cloudflare Mainnet backup workflow run `47841916551` completed successfully; it deploys the separate `foresight-paths-mainnet-backup` Worker and is not the canonical Pi Developer Portal URL or a payment failover.
- [x] Normal Pi identity sign-in requests only `username`; `payments` scope is requested only after the Pioneer explicitly chooses checkout or manual renewal.
- [ ] Owner verifies the canonical domain opens from the registered Mainnet Pi Developer Portal listing on the actual Pi Browser device.

## Production Pi U2A — one product enabled

- [x] Owner reports the Pi Developer Portal Production/Mainnet Incoming Wallet is connected and verified, KYC verified, with a 10,000 Pi U2A cap.
- [x] Vercel Production has the public Mainnet receiving address and server-only Pi Platform API key configured; no secret values or signing material are disclosed.
- [x] Mainnet U2A and entitlement flags are enabled for the single manual-renewal Premium plan.
- [x] Supabase Mainnet private payment-intent and entitlement ledgers are ready; RLS is enabled; anon/authenticated roles cannot execute privileged payment RPCs; service role is authorized.
- [x] Production readiness evidence records `checkoutEnabled=true`, no missing requirements, and server-recorded Mainnet payment evidence; this is aggregate readiness, not proof of the current visitor's session.
- [x] Live Supabase reconciliation: six completed Mainnet U2A receipts for `monthly-30d` at 1,000 stroops, six distinct transaction IDs, and six active/unexpired 30-day entitlements; all six entitlements link to matching completed receipts for the same Pioneer.
- [x] Two additional payment intents are `approved` but not `completed`; they are not payment receipts and do not grant entitlements.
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
- Current integration PR #147: https://github.com/Ze0ro99/Foresight-Paths-M/pull/147
- Current Hermes skill-pack PR #148: https://github.com/Ze0ro99/Foresight-Paths-M/pull/148
- Current payment provenance / health metadata PR #149: https://github.com/Ze0ro99/Foresight-Paths-M/pull/149
- Current Mainnet CI: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47841597964
- Mainnet backup Worker workflow: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47841916551
- Latest Vercel deployment: https://vercel.com/ze0ro99s-projects/foresight-paths-mainnet/3NyFaY9WFNR2Xb84PxyeyHYgjoSE
- Pi payment readiness: https://foresight-paths-mainnet.vercel.app/api/pi/feature-readiness
- Agent / contract catalogue: https://foresight-paths-mainnet.vercel.app/agents/catalog
- U2A readiness: [MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md](MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md)
- PFO/Hermes economy: [PFO_HERMES_PRODUCT_ECONOMY.md](PFO_HERMES_PRODUCT_ECONOMY.md)
