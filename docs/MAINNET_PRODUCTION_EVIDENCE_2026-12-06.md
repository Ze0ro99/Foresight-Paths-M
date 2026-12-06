# Mainnet Production Evidence — 2026-12-06

## Release commit and CI

- Merged source commit: `dda339dba212673ab465defddb761562f5e31dffbad2123a0ab0d0a5d7e787c6`.
- Mainnet CI: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47589548563 — conclusion success.
- Unit tests: 377 passed, 0 failed.
- Dependency audit, ESLint, TypeScript, Deno/Supabase Edge Function checks and Next.js production build passed.
- Official SoloHost package validator was skipped by the workflow; it is not a passing result.

## Vercel Production

- Current functional Production runtime remains on the exact source SHA below. Later PR #86 was metadata/documentation/test-only and did not change app runtime code.
- Deployment: `dpl_AH3mfNhNPjpcYGHczBkPXNKaFZq4`
- State: READY.
- Exact source SHA: `dda339dba212673ab465defddb761562f5e31dffbad2123a0ab0d0a5d7e787c6`.
- Workflow: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47589696959 — conclusion success.
- Staged smoke tests passed; exact candidate promoted; canonical-domain post-promotion smoke tests passed.

Canonical route checks after promotion:
- `GET /api/health`: HTTP 200.
- `GET /api/agent-catalog?limit=1&offset=0`: HTTP 200, total 30,000, catalogue mode `draft_only`, `testnet=false`, `mainnet=false`.
- `GET /api/pi/feature-readiness`: HTTP 200, U2A `checkoutEnabled=true`, Supabase ledger reachable, no missing requirements, `livePiBrowserTransactionVerified=false`.
- `GET /agents/catalog`: HTTP 200; the JSON blueprint-reference import UI is present.
- `GET /api/pi/subscriptions/status` without a Pi session: expected HTTP 401 signed-out response, with `paymentsReady=true`.

## Release metadata and daily quota incident

- PR #86 merged as main commit `d27925316b9d846ff8119aec85e3b75f31fd0a87c00b3c48cf99087445b83c77`; package.json/package-lock.json are version `2.0.9`; Mainnet CI passed 378/378 tests and the full production build.
- Its Vercel Production prebuilt build succeeded, but Vercel rejected deployment upload with `api-deployments-free-per-day` because the account exceeded 100 deployments in the daily window. No deployment was created/promoted for `d279253`; the last functional runtime remains the READY `dda339d` deployment above.
- GitHub Release `v2.0.9` was not published; the automated release workflow correctly skipped tag creation without verified promotion evidence. The existing published tag is still `v2.0.8`.
- PR #87 limits automatic Vercel deployment triggers to `main` and requires manual dispatch for branch Preview, with per-branch coalescing/cancellation. This reduces future Preview churn; it does not bypass the current Vercel quota.

## Supabase Mainnet

- Project: `zbnhrfndkonltgvwsiev`.
- The private `pi_subscription_payment_intents` table is present.
- RLS is enabled.
- anon and authenticated cannot execute `record_pi_subscription_payment_intent`.
- service_role can execute the private RPC.
- `pi_subscription_ledger_ready()` returns true.

## Cloudflare backup Worker

- Workflow for PR #85 runtime commit: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47589696973 — conclusion success.
- Worker was built from the exact merge commit, candidate uploaded, smoke-tested, promoted and checked on the stable Worker hostname.
- Worker refresh for PR #86 metadata/docs commit `d279253`: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47591048069 — conclusion success; candidate built, uploaded, smoke-tested, promoted and stable-host smoke-tested.
- This is a separate backup origin. The canonical Pi Developer Portal app URL remains on Vercel.
- Worker uses a host-isolated session secret and keeps payment flags disabled; do not treat it as a second U2A payment merchant.

## Boundaries

- No real Pioneer Pi Browser transaction was submitted during this audit. The first live payment and entitlement confirmation remains an owner-side check.
- The enabled U2A product is only a one-time 0.0001 Pi / 30-day Premium pass with manual renewal.
- PFO purchases/top-ups, PFO marketplace settlement, PFO transfers, token redemption, A2U payouts and native recurring subscriptions are not enabled.
- Agent import/export transfers reviewed profiles or draft catalogue references only. It does not run arbitrary scripts or deploy smart contracts.
- The 30,000 catalogue entries are disabled draft references, not running agents or deployed contracts.
- Hermes heartbeat liveness is not proof of a hosted 24/7 compute worker; task rewards remain fail-closed pending independent attestation.
