# Mainnet security and evidence gates

Status: **fail-closed safeguards are implemented; production readiness is not established**. This document records engineering controls and observed configuration, not an independent security audit or proof of live Pi Browser behavior.

## Implemented safeguards

- The app is isolated from the Testnet Supabase project and uses the separate `foresight-paths-mainnet` project.
- Pi SDK initialization is configured for Mainnet (`sandbox: false`); sign-in requests only the `username` scope.
- `/api/pi/auth` and the optional OAuth path validate the supplied access token with the official Pi Platform API and ignore browser-supplied UID/username values.
- Pi sessions are encrypted server-side and stored in Secure, HttpOnly cookies.
- `/api/pi/verify` exposes identity/readiness information only; its POST handler rejects financial operations.
- `/api/agents/workbench` forwards the Pi bearer token to the isolated Edge Function, which verifies the token against Pi before accessing user-scoped records. Agent operations remain simulation-only.
- `/api/cloud-agent/run` fails closed; no cloud-agent execution or external action is enabled.
- `/api/x402/mcp` provides read-only tool discovery. Paid tool execution and settlement return an unavailable response.
- Payment, A2U, wallet signing, transfers, subscription billing, and paid entitlement flags are all set to false.
- Supabase public tables have RLS enabled, with no public write policies. Private writes are restricted to server-side elevated credentials.

## Data and provenance rules

- Keep observed source records, derived analysis, simulated scenarios, and symbolic interpretation clearly separated.
- Every external event or intelligence item must retain its source URL, capture/observation time, and provenance.
- Do not present GDELT observation timestamps as publisher publication times.
- Do not invent records when upstream sources are unavailable; return an explicit partial/unavailable state.
- Geographic proximity, symbolic decoding, gematria, π-based arithmetic, or visual adjacency do not establish causation, coordination, prediction, or operational threat severity.
- Do not let symbolic or simulated fields affect operational severity, emergency actions, payment eligibility, or automated execution.

## Remaining release blockers

1. The Mainnet app validation key is configured in Vercel; after deployment, verify `/validation-key.txt` against the Pi Portal value.
2. Confirm the exact production domain in the separately registered Mainnet Pi Developer Portal app. Optional OAuth Client ID/redirect URI are not required for native `Pi.authenticate`; configure them only if the OAuth redirect flow is intentionally enabled.
3. The elevated Supabase key and project URL are configured in Vercel. Verify private write paths against the isolated Mainnet database after a READY deployment.
4. `GEMINI_API_KEY` is configured for Production; verify Gemini-backed analysis and quotas after deployment.
5. Obtain a READY Vercel Preview for the exact GitHub head SHA and run the documented runtime smoke tests. Current deployment attempts fail during Git clone; the repository uses the SHA-256 Git object format, which is a strong compatibility lead. A free-tier deployment API limit also temporarily blocked an inline deployment attempt.
6. Complete Pi Browser end-to-end identity testing against the registered Mainnet app and domain.
7. Review privacy/retention policy, request rate limits, abuse controls, logs, and Supabase security/performance advisors.
8. Obtain an independent security review before production promotion.

## Financial release gate

Do not enable payments, A2U, signing, transfers, subscriptions, entitlement grants, or x402 settlement in this release. A future financial release requires separate explicit owner approval, current official Pi documentation, server-verified payment state, unique payment IDs, idempotency/replay protection, durable reconciliation/audit records, incomplete-payment recovery, refund handling, read-back verification, security review, and end-to-end Mainnet tests. No Mainnet transaction is authorized by this repository setup.
