# Foresight Paths — Mainnet

Independent production-oriented deployment of Foresight Paths for the separately registered Pi Network Mainnet app.

## Network isolation

- This repository and its Supabase project are separate from the Testnet application.
- Pi SDK initialization is explicit: `Pi.init({ version: "2.0", sandbox: false })`.
- Sign-in requests the `username` scope only and verifies the access token server-side through the official Pi Platform API `GET /v2/me` using the user's Bearer token.
- The Pi Server API Key (`PI_API_KEY` or `PINETWORK_API_KEY`) is not needed for identity verification and must remain server-side if configured for future platform operations.
- No Testnet wallet, Testnet payment intent, Testnet ledger, Testnet Horizon endpoint, or Testnet app validation key is reused.

## Financial safety defaults

Payments, A2U payouts, signing, transfers, subscriptions, entitlements, and x402 settlement are disabled. The API route `/api/pi/verify` reports the release state and rejects financial-operation requests. Do not enable financial operations until the Mainnet app identity, app wallet, legal/product requirements, idempotency, refund/reconciliation design, independent security review, and explicit owner approval are complete.

## Required environment

Copy `.env.example` into the deployment's environment settings. Never commit secrets.

- `PI_NETWORK=Pi Network`
- `PI_MAINNET_APP_ENABLED=true`
- `PI_SANDBOX_MODE=false`
- `NEXT_PUBLIC_PI_SANDBOX_MODE=false`
- `PI_APP_SESSION_SECRET`: at least 32 random characters
- `PI_APP_VALIDATION_KEY`: exact Mainnet app validation key from the Pi Developer Portal; served at `/validation-key.txt` only after configured
- Supabase Mainnet project URL, publishable key, and server-only secret key
- `GEMINI_API_KEY` only if AI analysis is enabled

## Local checks

```bash
npm ci
npm test
npm run lint
npx tsc --noEmit
npm run build
```

A passing build does not replace Pi Browser verification on the registered Mainnet app domain.
