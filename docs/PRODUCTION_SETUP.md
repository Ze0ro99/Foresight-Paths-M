# Mainnet production setup

This repository is the independent **Pi Network Mainnet** edition of Foresight Paths. It must use only the separately registered Mainnet Pi app and the isolated Supabase project `foresight-paths-mainnet`. Do not connect it to the Testnet app, Testnet database, Testnet payment ledger, or Testnet validation material.

## Pi identity

- Confirm the Pi Developer Portal app is registered as **Pi Network (Mainnet)** and that its production domain exactly matches the Vercel production domain.
- Load the official Pi SDK v2 and initialize it with `sandbox: false`.
- Request only the `username` scope for sign-in.
- Send the Pi access token to the server; the server verifies it with the official Platform API `GET https://api.minepi.com/v2/me`.
- Trust only the UID and username returned by Pi. Never accept identity fields supplied by the browser.
- The server encrypts the session using `PI_APP_SESSION_SECRET` and issues a Secure, HttpOnly, SameSite=None cookie for Pi Browser/PiNet embedding.
- Set `PI_APP_VALIDATION_KEY` to the exact validation key issued for this Mainnet app. The application serves it as plain text at `/validation-key.txt`; do not place the key in source control.
- Optional OAuth requires the exact client ID and redirect URI registered in the same Mainnet app.

## Vercel environment variables

Configure Preview and Production independently as appropriate. Keep every server secret out of `NEXT_PUBLIC_*` variables.

| Variable | Purpose |
| --- | --- |
| `PI_NETWORK` | Must be exactly `Pi Network`. |
| `PI_MAINNET_APP_ENABLED` | Must be `true` for Mainnet identity readiness. |
| `PI_SANDBOX_MODE` | Must be `false`. |
| `NEXT_PUBLIC_PI_SANDBOX_MODE` | Must be `false` and match the server setting. |
| `PI_APP_SESSION_SECRET` | Server-only random secret, at least 32 characters. |
| `PI_APP_VALIDATION_KEY` | Exact validation key for the registered Mainnet app. |
| `PI_API_KEY` / `PINETWORK_API_KEY` | Server-only Pi Platform credential. Both names are accepted; the key is not needed to verify identity with a user access token. |
| `NEXT_PUBLIC_PI_OAUTH_CLIENT_ID` | Optional Mainnet OAuth client ID for sign-in outside Pi Browser. |
| `NEXT_PUBLIC_PI_OAUTH_REDIRECT_URI` | Optional exact registered Mainnet OAuth redirect URI. |
| `SUPABASE_URL` | Server-side URL for the isolated Mainnet Supabase project. |
| `NEXT_PUBLIC_SUPABASE_URL` | Public URL for the same isolated Mainnet Supabase project. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public Supabase key; RLS restricts public database access to read-only operations. |
| `SUPABASE_SECRET_KEY` | Preferred server-only elevated key for private RPCs and write operations. |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy server-only elevated-key name, supported only when it contains a real service-role credential. |
| `GEMINI_API_KEY` | Server-only key for Gemini analysis features. |
| `GEMINI_MODEL` | Model selection; defaults to `gemini-3.8-flash`. |
| `PLATFORM_FEE_BPS` | Optional platform service-fee rate in basis points (100 = 1%); defaults to 0 and is capped at 100% of the entered amount. Preview only while payments are disabled. |

The Mainnet release flags must remain `PI_PAYMENTS_ENABLED=false`, `PI_PAYMENT_INTENT_LEDGER_READY=false`, `PI_ENTITLEMENT_LEDGER_ENABLED=false`, and `PI_MAINNET_PAYMENTS_APPROVED=false`. Do not enable them as part of identity setup.

## Supabase and data isolation

- The Mainnet application uses only project `foresight-paths-mainnet`.
- Eight Mainnet migrations are applied.
- Public tables have RLS enabled; public/anonymous roles have no write policies.
- Private writes and RPCs require an elevated server-side credential.
- The `news-refresh` and `agent-workbench` Edge Functions are deployed in this project. They use Supabase's server-injected secret material inside the Edge Function runtime; do not copy those internal secrets into client-side code.
- Do not copy Testnet users, balances, payment intents, entitlements, validation keys, or transaction records into Mainnet.

## Current release gates

- GitHub Actions must pass on the exact PR head SHA.
- Vercel Preview must be READY for that same SHA before runtime checks are accepted.
- Verify `/api/health`, `/api/pi/verify`, `/api/news`, and `/api/global-sense`.
- Test Pi Browser sign-in against the exact registered Mainnet app and production domain.
- Confirm Supabase security/performance advisors and inspect application logs.
- Have the owner review the exact production deployment before any production promotion.

## Financial safety

Pi payments, A2U payouts, wallet signing, transfers, paid subscriptions, entitlement grants, and x402 settlement are disabled. The Pi verification endpoint is identity-only. The x402 endpoint exposes read-only tool discovery and rejects paid execution. Any future financial release requires separate written owner approval, official current Pi documentation review, an isolated payment/entitlement ledger, idempotency and replay protection, refund/recovery design, security review, and end-to-end Mainnet testing.
