# Mainnet release checklist

## Identity and network isolation
- [ ] Pi Developer Portal app is independently registered as **Pi Network (Mainnet)**; network selection is immutable.
- [ ] Production domain is configured on that exact Mainnet app.
- [ ] Pi SDK v2 loads from the official SDK CDN and initializes with `sandbox: false`.
- [ ] The frontend requests only the `username` scope.
- [ ] The backend verifies the access token with the official Platform API `GET /v2/me` using `Authorization: Bearer`.
- [ ] The returned UID and username are encrypted into a Secure, HttpOnly, SameSite cookie.
- [ ] The Server API Key is not required for identity verification and is never exposed to the browser.

## Backend and data
- [ ] This deployment uses Supabase project `foresight-paths-mainnet` only.
- [ ] Public data tables have RLS enabled and public access is read-only.
- [ ] Private user data is service-role-only; no browser-side privileged key.
- [ ] No Testnet ledger, payment intent, Testnet Horizon endpoint, wallet, or validation key is imported.

## Financial safety
- [ ] Pi payments: disabled.
- [ ] A2U payouts: disabled.
- [ ] Wallet signing and transfers: disabled.
- [ ] Subscription billing and paid entitlements: disabled.
- [ ] x402 settlement: disabled.
- [ ] No financial release flag may be enabled without separate written approval, complete reconciliation/refund/idempotency design, security review, and end-to-end Mainnet tests.

## Verification gates
- [ ] GitHub Actions lint, unit tests, TypeScript and production build pass on the exact PR head SHA.
- [ ] Vercel Preview is READY for the same SHA.
- [ ] `/api/health`, `/api/pi/verify`, `/api/news`, and `/api/global-sense` respond as expected.
- [ ] Pi Browser sign-in is verified against the registered Mainnet app and domain.
- [ ] Supabase security and performance advisors have no unresolved critical findings.
- [ ] Owner reviews the exact production deployment before promotion.
