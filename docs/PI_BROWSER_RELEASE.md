# Pi Browser Release and PFO Reward Readiness

## Current deployment

- Production project: `foresight-paths-mainnet` on Vercel.
- Application URL: `https://foresight-paths-mainnet.vercel.app`
- Pi JavaScript SDK script is loaded by the Next.js root layout from `https://sdk.minepi.com/pi-sdk.js`.
- This repo now exposes a standard web app manifest at `/manifest.webmanifest` through the Next.js manifest route.
- A successful Vercel deployment does **not** mean the app is registered, listed, verified, or approved in Pi Developer Portal / Pi Browser Ecosystem.

## Pi Browser release checklist

1. Open Pi Browser and go to `pi://develop.pi`.
2. Select the app registered for the intended network. Mainnet and Testnet registrations are distinct; verify the selected network and app URL before updating.
3. Set the application URL to `https://foresight-paths-mainnet.vercel.app` and complete the portal's URL ownership / verification steps if requested.
4. Open the URL inside Pi Browser and test authentication / SDK interactions on the actual device. The SDK script being present is not proof that `Pi.init`, authentication, or payment flows work end-to-end.
5. Confirm app listing / review status in the Developer Portal. Do not describe the app as listed or verified until the portal confirms it.
6. Keep real Pi payments disabled until the app-specific wallet, U2A authorization, server validation, payment completion callbacks, and owner-approved production settings have been verified.

## PFO reward boundary

- **PFOs are the app's internal reward points.** They are not Pi cryptocurrency, not a Pi Mainnet asset, and not directly withdrawable.
- Hermes rewards must be based on independent, trusted runtime attestations and server-side verification; client-submitted task claims alone cannot issue rewards.
- The current provisional policy is 1 PFO per independently verified compute unit, with daily caps of 50 receipts and 1,000 units, and a free three-month Premium entitlement after 100 verified completed tasks.
- Reward issuance stays fail-closed until the external attestation provider is integrated and owner approval is recorded. Do not fabricate completed tasks, runtime receipts, PFO balances, or Premium entitlements.
- Premium access may read an active, unexpired Hermes entitlement only when its source is `hermes_verified_runtime`; the client UI cannot create or extend it.

## Release validation

Before promoting a change:
- Run lint, unit tests, TypeScript checks, Supabase/Deno checks, and production build on the exact commit.
- Inspect the Vercel Preview for that commit, then confirm the production deployment points to the intended merged commit.
- Verify app pages in Pi Browser itself; desktop browser success alone is insufficient.
- Verify that the reward ledger is server-side, idempotent, auditable, and protected against replay / duplicate receipts before enabling reward issuance.
