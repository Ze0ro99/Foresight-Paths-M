# Mainnet release checklist

## Identity and network isolation
- [ ] Pi Developer Portal app is independently registered as **Pi Network (Mainnet)**; network selection is immutable.
- [ ] Production domain is configured on that exact Mainnet app.
- [x] Pi SDK v2 loads from the official SDK CDN and initializes with `sandbox: false` in the codebase.
- [x] The frontend requests only the `username` scope in the codebase.
- [x] The backend verifies the access token with the official Platform API `GET /v2/me` using `Authorization: Bearer`.
- [x] The returned UID and username are encrypted into a Secure, HttpOnly, SameSite cookie.
- [x] The Server API Key is not required for identity verification and is never exposed to the browser by the identity flow.

## Backend and data
- [x] The Mainnet environment configuration targets Supabase project `foresight-paths-mainnet` only.
- [x] The audited public tables have RLS enabled and no anonymous/authenticated public write policies were found.
- [x] Private user/agent data uses server-side elevated access; no browser-side privileged key is configured.
- [x] No Testnet ledger, payment intent, Testnet Horizon endpoint, wallet, or validation key is reused.

## Owner-side Mainnet portal tasks
- [ ] Generate the app-specific Mainnet App Wallet Keypair and complete the official **Connect App Wallet** step in Pi Developer Portal. Keep the seed/passphrase private; do not send it to ChatGPT or commit it.
- [ ] Register and verify the exact production domain for this Mainnet app.
- [ ] Apply for Incoming Multisig approval only when preparing the U2A payment release.

## Financial safety
- [x] Pi payments: disabled.
- [x] A2U payouts: disabled.
- [x] Wallet signing and transfers: disabled.
- [x] Subscription billing and paid entitlements: disabled.
- [x] x402 settlement: disabled.
- [ ] No financial release flag may be enabled without separate written approval, complete reconciliation/refund/idempotency design, security review, and end-to-end Mainnet tests.

## Verification gates
- [x] GitHub Actions passed dependency audit, lint, unit tests, TypeScript, Deno checks for all four Edge Functions, and production build on the exact PR head SHA.
- [ ] Vercel Preview is READY for the same SHA.
- [ ] `/api/health`, `/api/pi/verify`, `/api/news`, and `/api/global-sense` respond as expected.
- [ ] Pi Browser sign-in is verified against the registered Mainnet app and domain.
- [x] Supabase security and health checks currently report no findings; performance notices are informational.
- [ ] Owner reviews the exact production deployment before promotion.
