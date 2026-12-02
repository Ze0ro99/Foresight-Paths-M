# Foresight Paths — Mainnet

Foresight Paths is an English-first global intelligence and research workspace for source-attributed news, geospatial event mapping, evidence analysis, project assessment, and AI-assisted scenario planning.

## Mainnet isolation

- This repository and the dedicated Supabase project are independent of the Testnet application.
- The Pi SDK is initialized with sandbox disabled; sign-in requests the minimum username scope and the backend verifies the Pioneer access token through the official Pi Platform API.
- The Mainnet validation key is served at /validation-key.txt only when the server-side variable is configured.
- The Pi Server API credential is accepted as PINETWORK_API_KEY or PI_API_KEY and remains server-side.
- No Testnet wallet, payment intent, ledger, validation key, or Testnet endpoint is reused.

## User experience

- English is the only selectable application language in this Mainnet edition.
- Simple Mode focuses on the map, event stream, and everyday research experience.
- Advanced Mode reveals the URL inspector, CISA panel, agent marketplace, and Agent & Contract Studio. It is a presentation preference, not a paid entitlement or an authorization boundary.
- Public URL inspection is passive, SSRF-protected, rate-limited, and does not execute code on the target website.
- AI-assisted event analysis and the app-link product roadmap use the configured Gemini model; bounded scan metadata and user-provided context may be sent to Google Gemini.
- Agent, Hermes, SoloHost, and Soroban outputs are downloadable design drafts. The local SoloHost/Hermes package is separate from the hosted app and must pass the official validator and a disposable Pi Desktop install before it is advertised as deployable.

## Financial safety

Pi payments, automatic recurring subscriptions, A2U, wallet signing, transfers, paid entitlements, and x402 settlement are disabled. The Pi subscription v1 contract is Testnet-only pending its official Mainnet replacement. Monthly plan cards are previews only. The current Foresight Paths service fee defaults to zero. A future fee preview uses PLATFORM_FEE_BPS, integer stroops, and a hard cap so the platform fee cannot exceed the entered amount. Pi network fees remain protocol-controlled and are not included in the platform quote.

Before enabling U2A payments, the project owner must complete the Mainnet app wallet and Incoming Multisig approval process in the Pi Developer Portal, implement the complete server-side approve/complete flow, and pass an independent security review. Never share wallet seeds or passphrases.

## Privacy and Pi Next

- Public privacy policy: /privacy
- Application logo: public/logo.svg (original compass/globe artwork; no Pi logo artwork is embedded)
- Pi Next requires genuine deployed-app screenshots and a public demo video of 3 minutes or less; these remain owner submission tasks after the Mainnet deployment is live.
- Pi Next release checklist: docs/PI_NEXT_SUBMISSION_CHECKLIST.md
- SoloHost and Hermes safety boundary: docs/SOLOHOST_HERMES_READINESS.md
- Mainnet payment/subscription gates: docs/MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md

## Required environment

Configure secrets directly in Vercel or the approved secret manager. Never commit secrets.

- PI_NETWORK=Pi Network
- PI_MAINNET_APP_ENABLED=true
- PI_SANDBOX_MODE=false
- NEXT_PUBLIC_PI_SANDBOX_MODE=false
- PI_APP_SESSION_SECRET: at least 32 random characters
- PI_APP_VALIDATION_KEY: exact Mainnet app validation key
- PINETWORK_API_KEY or PI_API_KEY: server-only Pi Platform API key
- SUPABASE_URL and NEXT_PUBLIC_SUPABASE_URL: dedicated Mainnet project URL
- NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: public key protected by RLS
- SUPABASE_SECRET_KEY: server-only elevated credential
- GEMINI_API_KEY: server-only AI credential
- GEMINI_MODEL: defaults to gemini-3.8-flash

Optional Pi OAuth outside Pi Browser requires NEXT_PUBLIC_PI_OAUTH_CLIENT_ID and NEXT_PUBLIC_PI_OAUTH_REDIRECT_URI from the same Mainnet app registration. Pi SDK sign-in inside Pi Browser does not require the OAuth client ID.

## Local checks

```bash
npm ci
npm run lint
npm test
npx tsc --noEmit
npm run build
```

A passing build does not replace live Pi Browser verification on the exact registered Mainnet domain.
