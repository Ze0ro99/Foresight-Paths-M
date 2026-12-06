# Mainnet Release Checklist — 2026-12-06 verified state

This document supersedes the older 2026-12-05 historical checklist. It separates the last functional Production deployment from later docs/release metadata and records the Vercel daily deployment quota incident.

## Exact deployed source

- [x] Mainnet repository: `Ze0ro99/Foresight-Paths-M`.
- [x] Canonical Production domain: https://foresight-paths-mainnet.vercel.app
- [x] Latest functional Vercel deployed source commit: `dda339dba212673ab465defddb761562f5e31dffbad2123a0ab0d0a5d7e787c6`.
- [x] Main branch docs/release metadata is newer at `d27925316b9d846ff8119aec85e3b75f31fd0a87c00b3c48cf99087445b83c77`; this docs/tests/package-only commit is not the current Vercel runtime.
- [x] Vercel Production deployment: `dpl_AH3mfNhNPjpcYGHczBkPXNKaFZq4`, state READY.
- [x] Mainnet CI passed on the exact merge commit: dependency audit, lint, 377 tests (377 passed / 0 failed), TypeScript, Supabase Edge Function / Deno checks and Next.js production build. The official SoloHost package validator was skipped and is not counted as a passing check.
- [x] Vercel staged production deployment reached READY; staged smoke tests, promotion and canonical-domain post-promotion smoke tests passed.
- [x] Cloudflare backup Worker was built from the same commit, its isolated candidate smoke-tested, promoted, and stable-host smoke-tested. The backup Worker is a separate origin; it does not replace the canonical Pi Developer Portal URL.
- [x] PR #86 package metadata and lockfile were advanced to `2.0.9`; CI passed 378/378.
- [ ] Vercel deployment for docs-only commit `d279253` remains blocked by the account's `api-deployments-free-per-day` quota (>100 deployments in the daily window). The existing `dda339d` Production deployment remains READY; no failed candidate was promoted.
- [ ] GitHub Release `v2.0.9` remains unpublished until an exact production deployment and canonical smoke test are recorded; published release remains `v2.0.8`.
- [ ] PR #87 reduces future Vercel Preview consumption by disabling automatic branch Preview pushes; Preview becomes explicit dispatch only.

## Production Pi U2A — configured and enabled for one product

- [x] Owner reports the Pi Developer Portal Production/Mainnet Incoming Wallet is connected and verified, KYC verified, and the Portal displays a U2A cap of 10,000 Pi.
- [x] Vercel Production has a public Mainnet receiving address configured. The private wallet seed/signing material was never requested or exposed.
- [x] Server-only Pi Platform API key is present in Production; its value remains secret.
- [x] `PI_MAINNET_APP_ENABLED=true`, `PI_MAINNET_PAYMENTS_APPROVED=true`, `PI_MAINNET_PAYMENTS_ENABLED=true`, `PI_PAYMENT_INTENT_LEDGER_READY=true`, and `PI_ENTITLEMENT_LEDGER_ENABLED=true`. Sandbox mode is false.
- [x] Supabase Mainnet project `zbnhrfndkonltgvwsiev` has the private payment-intent ledger. RLS is enabled; anonymous/authenticated roles cannot invoke its payment-intent RPC; service role is authorized; `pi_subscription_ledger_ready()` reports true.
- [x] Production `GET /api/pi/feature-readiness`: HTTP 200, `checkoutEnabled=true`, no missing requirements, while explicitly reporting `livePiBrowserTransactionVerified=false`.
- [x] Production `GET /api/health`: HTTP 200 and reports payment configuration without claiming a verified live transaction.
- [x] Production `GET /api/pi/subscriptions/status` without a Pi session returns expected HTTP 401 signed-out response and reports checkout readiness.
- [x] The only current U2A checkout product is an app-defined **0.0001 Pi / 30-day Premium pass**, renewed manually. It is not a native recurring Pi subscription.
- [ ] Owner completes the first small real Pi Browser Mainnet purchase and confirms the Pi Wallet prompt, Pioneer signature, server approval, Platform API completion/read-back, transaction verification and exactly-one 30-day entitlement.
- [ ] Exercise cancellation, rejection, stale/incomplete transaction and duplicate callback recovery with controlled test cases or audit records.

## PFO economy, Horizon, payouts and contract execution

- [x] The Premium U2A payment does not credit PFO.
- [x] Public readiness reports micro-economy as `simulation_only`; live PFO balances, transfers and Pi top-ups are disabled.
- [ ] PFO top-up requires a separately owner-approved fixed Pi-to-PFO rate, purchase order/ledger, idempotent server-side credit RPC, refund/cancellation policy, reconciliation and a separate UI/test gate. No conversion rate is invented in this release.
- [ ] Marketplace rentals and permanent sales require their own PFO purchase/settlement release; they are not automatically charged by the Premium U2A pass.
- [x] Horizon is used only for read-only Mainnet fee/ledger observation. Pi U2A approval/completion remains on the Pi Platform API; Horizon is not a compute runtime.
- [x] A2U payouts, Outgoing Wallet, signing, transfers and x402 settlement remain disabled. An Incoming Wallet does not authorize payouts.
- [x] Native recurring Pi Subscription contracts remain a separate Testnet simulation. This app's Premium plan is one-off U2A with manual renewal.
- [x] PFO tokenization/redemption is not live. PiDEX/AMM/Launchpad are future prerequisites; this app does not promise a cash value or yield.

## Agent and smart-contract portability

- [x] Five vetted Mainnet agent templates are eligible for bounded read-only simulation; no arbitrary uploaded scripts/tools are accepted.
- [x] PR #85 added versioned JSON import/export for user-owned agent profiles. Only reviewed template key, name and mission are exported; imported profile is rechecked against the Mainnet allowlist and saved to the importing Pioneer UID.
- [x] PR #85 added versioned catalogue reference bundles for AI-agent and smart-contract blueprints. The server rechecks the UUID, key, kind and draft status before saving a private draft reference.
- [x] Mainnet catalogue has 30,000 rows (10,000 each `ai_agent`, `smart_contract`, `smart_contract_agent`). All are draft references with Testnet/Mainnet disabled; these are not 30,000 live agents or deployed contracts.
- [x] Imported smart-contract references do not compile, sign, deploy or invoke a Soroban contract.
- [ ] Full smart-contract deployment requires separate audited artifacts, reproducible builds, network-specific tests, signer/custody and owner approval.
- [ ] The hosted cloud-agent execution route remains disabled until a trusted Hermes/SoloHost worker bridge, resource controls, observability and independent task attestation are deployed.
- [x] Hermes heartbeat is liveness-only and does not count toward task-work quotas or PFO rewards. Automatic PFO reward issuance remains fail-closed pending independent attestation and owner approval.

## Links

- Repository: https://github.com/Ze0ro99/Foresight-Paths-M
- Merged PR #85: https://github.com/Ze0ro99/Foresight-Paths-M/pull/85
- Latest Vercel deployment: https://vercel.com/ze0ro99s-projects/foresight-paths-mainnet/AH3mfNhNPjpcYGHczBkPXNKaFZq4
- Current Pi payment readiness: https://foresight-paths-mainnet.vercel.app/api/pi/feature-readiness
- Agent / contract catalogue: https://foresight-paths-mainnet.vercel.app/agents/catalog
- U2A implementation and gates: [MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md](MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md)
- Portable agent formats: [AGENT_IMPORT_EXPORT_INTEROPERABILITY.md](AGENT_IMPORT_EXPORT_INTEROPERABILITY.md)
- PFO/Hermes product economy: [PFO_HERMES_PRODUCT_ECONOMY.md](PFO_HERMES_PRODUCT_ECONOMY.md)
