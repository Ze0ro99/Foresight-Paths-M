# Pi Mainnet Production Setup — verified state

Audit date: 2026-12-06 (UTC). This document records the configuration and deployment state; it does not claim a completed live Pi Browser transaction.

## Production target

- Repository: `Ze0ro99/Foresight-Paths-M`, default branch `main`.
- Vercel project: `foresight-paths-mainnet`.
- Canonical Pi Developer Portal Production URL: https://foresight-paths-mainnet.vercel.app
- Current deployed source: `dda339dba212673ab465defddb761562f5e31dffbad2123a0ab0d0a5d7e787c6`.
- Vercel deployment `dpl_AH3mfNhNPjpcYGHczBkPXNKaFZq4` is READY for that exact source SHA.
- Mainnet CI passed 377/377 tests, dependency audit, ESLint, TypeScript, Supabase Edge Function/Deno checks and Next.js production build. The official SoloHost validator was skipped.
- Vercel staged smoke tests, promotion and post-promotion canonical-domain smoke tests passed.
- Cloudflare backup Worker was separately built, candidate-tested, promoted and stable-host smoke-tested on the same source SHA. Vercel remains the canonical Pi Developer Portal URL.

## Pi identity and session

- Production uses `PI_NETWORK=Pi Network`, Mainnet mode, and Sandbox flags set to false.
- `PI_APP_SESSION_SECRET`, `PI_APP_VALIDATION_KEY` and the server-only Pi Platform API key exist as sensitive Production variables. Do not retrieve, paste, commit, log or rotate them merely to inspect their presence.
- The readiness endpoint confirms configuration but reports runtime Pi identity verification as unverified until an authenticated Pi Browser session is actually demonstrated.
- Normal Pi sign-in requests the username scope. The separate Premium checkout requests the payments scope only after the Pioneer explicitly chooses to purchase.

## Wallet separation and U2A checkout

There are three distinct wallet roles:

1. **Pioneer personal wallet** — the Pioneer signs/authorizes U2A payments from their own wallet in Pi Browser.
2. **App Incoming Wallet** — receives U2A payments. The owner reports that the Production/Mainnet Incoming Wallet is connected and verified in Pi Developer Portal, KYC verified, with the Portal showing a 10,000 Pi U2A cap.
3. **App Outgoing Wallet** — separate custody/payout route for A2U. It is not the Incoming Wallet and is not the Pioneer's personal wallet.

Vercel Production readiness confirms the exact public receiving address and server-only Pi API key are present. The secret values and wallet signing material are not exposed here.

### Current U2A product

- One app-defined Premium pass: **0.0001 Pi (1,000 stroops) for 30 days**, manual renewal.
- Pi SDK v2 `Pi.createPayment` approval and completion callbacks are implemented.
- The server validates the Pi-authenticated UID, U2A direction, Mainnet, fixed plan amount, memo, metadata and exact recipient before approving the payment through the Pi Platform API.
- After Pioneer signing, the server completes the payment, reads it back, verifies final transaction status/txid and records the payment intent before the idempotent entitlement grant.
- Private payment-intent and entitlement ledgers are applied to Supabase Mainnet. RLS is enabled; anon/authenticated cannot execute the private payment-intent RPC; service role is authorized.
- Production `GET /api/pi/feature-readiness` returns HTTP 200 with `checkoutEnabled=true`, no missing requirements and `livePiBrowserTransactionVerified=false`.
- Production `GET /api/health` returns HTTP 200 and correctly classifies payment configuration as configured but not transaction-verified.
- Production `GET /api/pi/subscriptions/status` without a Pioneer session returns the expected HTTP 401 signed-out response and reports payments readiness.

**Remaining owner-side check:** make one small, owner-approved Premium purchase inside Pi Browser and verify the wallet prompt, Pioneer signing, Platform API approval/completion/read-back and exactly one 30-day entitlement. No real transaction was submitted during this audit.

### Not enabled

- A2U payouts, Outgoing Wallet, wallet signing, transfers and x402 settlement remain disabled.
- Native recurring Pi Subscription-contract billing remains a separate Testnet simulation; this product is a one-off U2A payment with manual renewal.
- PFO top-ups, PFO credits from Pi, marketplace PFO settlement and PFO transfers remain simulation-only. Premium U2A payments do not credit PFO.
- PFO tokenization/redemption is not enabled.

## Supabase Mainnet

- Project: `foresight-paths-mainnet` (`zbnhrfndkonltgvwsiev`), configured and healthy during the latest audit.
- The monthly subscription entitlement tables and `pi_subscription_payment_intents` table exist.
- `pi_subscription_ledger_ready()` returns true.
- `pi_subscription_payment_intents` has RLS enabled; anon and authenticated roles cannot execute its RPC; service role can.
- The PFO micro-economy reports `simulation_only`: live balances, transfers and Pi top-ups are disabled.
- No PFO/Pi exchange rate was invented or enabled.

## Agents, smart contracts and compute

- Five vetted Mainnet agent templates are eligible for bounded read-only simulation. Uploaded executable scripts and arbitrary external actions are not accepted.
- PR #85 added versioned JSON agent-profile import/export and catalogue blueprint-reference import/export.
- Agent profile imports are rebound to the importing Pioneer UID and checked against the Mainnet template allowlist.
- The Mainnet catalogue contains 30,000 rows (10,000 each `ai_agent`, `smart_contract`, `smart_contract_agent`); all are draft references with Testnet/Mainnet disabled. They are not 30,000 running agents or deployed contracts.
- Imported smart-contract references remain private drafts; import does not compile, sign, deploy or invoke a Soroban contract.
- Hermes heartbeat is liveness-only and does not consume task-work quota or award PFO. Reward issuance remains fail-closed pending trusted independent task attestation and owner approval.
- The hosted cloud-agent runtime route is disabled until a trusted Hermes/SoloHost worker bridge, resource controls, observability and independent task attestation are deployed.

## Horizon and backup runtime

- Horizon is used only for read-only Mainnet ledger/fee observation and fee previews.
- U2A approval/completion is performed through the Pi Platform API, not Horizon.
- Horizon is not an agent runtime or a compute provider. Actual hosted compute requires trusted Hermes/SoloHost workers.
- Cloudflare backup Worker is a separate host. It uses an isolated session secret and keeps payment flags disabled; it is a recovery origin, not a second Pi payment merchant. Keep the Pi Developer Portal URL on the canonical Vercel host unless the owner approves a separate migration.

## Release links

- [Mainnet Production Evidence](MAINNET_PRODUCTION_EVIDENCE_2026-12-06.md)
- [Mainnet Release Checklist](MAINNET_RELEASE_CHECKLIST.md)
- [U2A Payment Readiness](MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md)
- [Pi Payment Release Gates](PI_MAINNET_PAYMENT_RELEASE_GATES.md)
- [Agent Import/Export Interoperability](AGENT_IMPORT_EXPORT_INTEROPERABILITY.md)
- [PFO/Hermes Product Economy](PFO_HERMES_PRODUCT_ECONOMY.md)
