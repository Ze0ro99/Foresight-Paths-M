# Mainnet release checklist — live verification 2026-12-03

This checklist separates verified production behavior from code-level configuration and owner-side approvals. A successful HTTP response does not by itself prove every upstream service or external account is ready.

## Public application and production deployment

- [x] The public production domain `https://foresight-paths-mainnet.vercel.app` responds with HTTP 200.
- [x] Vercel Production deployment `dpl_9h2gNfFtJqVuwAWZgfS4ckr8SuYB` is `READY` for exact `main` SHA `bf41ef9ff77bd74c6aa6c20f3095a4621bb6b15885b85b0bdf093dc5a76a7489`.
- [x] The canonical production alias is attached to that deployment.
- [x] `GET /api/health` returns HTTP 200 and accurately reports restricted feature status.
- [x] `GET /api/pi/verify`, `GET /api/news`, `GET /api/global-sense`, and `GET /api/intelligence/overview` respond successfully.
- [x] `GET /validation-key.txt` responds with HTTP 200. The returned value has not been compared against the Pi Developer Portal value.
- [x] `GET /api/mcp` returns 405 with `Allow: POST, OPTIONS`, which is consistent with this Streamable HTTP endpoint. A protocol-level POST handshake has not been independently tested.
- [ ] A READY Vercel Preview for the exact open PR #29 head SHA `7634dac96cc59f35b751ff2f9d52bea84cf46607dadbc5e22d961d5e880f2ee4` is still required by that PR's stated merge gate.
- [ ] Vercel's GitHub status checks currently report a build-rate-limit failure even though the SHA-256-safe prebuilt Production workflow completed successfully. The Vercel project API also reports `live: false`; the owner should reconcile this metadata in the Vercel dashboard despite the READY production target and working alias.

## Pi Network identity

- [x] The code loads the official Pi SDK v2 with `sandbox: false`.
- [x] The frontend requests only the `username` scope.
- [x] The backend verifies the Pioneer access token with Pi's `GET /v2/me` endpoint and does not trust browser-supplied UID/username fields.
- [x] The server issues an encrypted, Secure, HttpOnly, SameSite=None session cookie after successful verification.
- [x] Production environment metadata contains records for the Mainnet app enablement, validation key, and session secret. Secret values are intentionally not read or exposed in this audit.
- [ ] Confirm the separate Pi Developer Portal app is registered as **Pi Network (Mainnet)** and that its exact production domain matches the canonical Vercel domain.
- [ ] Compare the deployed `/validation-key.txt` response with the value shown in the Pi Developer Portal.
- [ ] Complete a real Pi Browser sign-in and verify the resulting session end to end.

## Supabase and live data

- [x] `GET /api/intelligence/overview` reports the isolated `foresight-paths-mainnet` data backend as connected and returns the configured source registry.
- [x] `GET /api/news` returns a cached response with explicit partial-coverage metadata. Source availability varies; the endpoint must not be represented as exhaustive or guaranteed real-time coverage.
- [x] `GET /api/global-sense` returned USGS and NASA EONET records and reported successful persistence of 8 USGS and 6 NASA EONET records at the time of the check.
- [ ] The Supabase administrative/control-plane connection is not currently authorized in this session: project listing returned no projects and project/schema/migration/function/advisor reads were denied. Production public-data routes are responding, but this does **not** replace a current RLS, migration-drift, Edge Function, or security-advisor audit.
- [ ] Re-run Supabase security, performance, health, migration, and Edge Function checks after restoring project-level Supabase access.

## AI and advanced features

- [ ] Run a successful authenticated Gemini analysis request and verify provider response, quotas, timeout, and error handling. A Vercel environment-variable record alone is not proof that the secret is valid.
- [ ] Pi-authenticated private workbench writes must be verified with a real Pi Browser session.
- [ ] SoloHost/Hermes integration remains package/configuration readiness only until the official validator and the target runtime have been exercised.

## Financial safety boundary

- [x] Pi payments remain disabled.
- [x] A2U payouts remain disabled.
- [x] Wallet signing and transfers remain disabled.
- [x] Subscription billing and paid entitlements remain disabled.
- [x] x402 settlement remains disabled.
- [ ] No financial release flag may be enabled until the required Pi Mainnet approvals, isolated payment/entitlement ledger, reconciliation, refund/recovery, idempotency/replay protection, security review, and end-to-end tests are complete.

## Release decision

The public observatory and read-only data surfaces are reachable. This is a **restricted operational release**, not a fully approved Pi Mainnet financial launch. Keep financial operations disabled and do not describe Pi Browser authentication, Gemini analysis, Supabase administrative security review, or exact-head PR Preview as complete until the unchecked gates above are verified.
