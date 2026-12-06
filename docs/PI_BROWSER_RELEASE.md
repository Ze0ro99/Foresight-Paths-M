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
6. Production U2A checkout is configured for one one-time Premium pass (0.0001 Pi / 30 days, manual renewal). The Incoming Wallet, server API key, Mainnet flags and Supabase payment/entitlement ledger have passed non-secret readiness checks. In Pi Browser, complete one small owner-approved real transaction and confirm approval, Pioneer signing, completion/read-back and exactly-one entitlement before claiming the end-to-end payment flow has been transaction-tested.

## PFO reward boundary

- **PFOs are internal application utility units, not Pi cryptocurrency and not a Pi Mainnet asset.** The Premium U2A pass does not credit PFOs. PFO top-up, transfers and marketplace settlement remain disabled; future tokenization/redemption depends on separate PiDEX/AMM availability and an approved treasury model.
- Hermes rewards must be based on independent, trusted runtime attestations and server-side verification; client-submitted task claims alone cannot issue rewards.
- The current provisional policy is 1 PFO per independently verified compute unit, with daily caps of 50 receipts and 1,000 units, and a free three-month Premium entitlement after 100 verified completed tasks.
- Reward issuance stays fail-closed until the external attestation provider is integrated and owner approval is recorded. Do not fabricate completed tasks, runtime receipts, PFO balances, or Premium entitlements.
- Premium access may read an active, unexpired Hermes entitlement only when its source is `hermes_verified_runtime`; the client UI cannot create or extend it.

## Current Production evidence — 2026-12-06

- `GET /api/health`: HTTP 200, operational with restricted features; payments are configured but not transaction-verified; A2U, signing and transfers remain disabled.
- `GET /api/pi/feature-readiness`: HTTP 200, `checkoutEnabled=true`, `ledgerSchemaReachable=true`, `missingRequirements=[]`, `livePiBrowserTransactionVerified=false`.
- The exact app Incoming Wallet is owner-reported as connected and verified in the Production Developer Portal. Do not confuse it with an Outgoing Wallet or Pioneer personal wallet.
- Premium U2A has server-side approval, completion/read-back and idempotent payment-intent and entitlement records. It is a one-off 30-day pass with manual renewal, not a native recurring subscription.
- The first real Pi Browser Mainnet purchase remains the user-side validation gate. No app operator should claim it was completed based only on HTTP readiness tests.

## Release validation

Before promoting a change:
- Run lint, unit tests, TypeScript checks, Supabase/Deno checks, and production build on the exact commit.
- Inspect the Vercel Preview for that commit, then confirm the production deployment points to the intended merged commit.
- Verify app pages in Pi Browser itself; desktop browser success alone is insufficient.
- Verify that the reward ledger is server-side, idempotent, auditable, and protected against replay / duplicate receipts before enabling reward issuance.
