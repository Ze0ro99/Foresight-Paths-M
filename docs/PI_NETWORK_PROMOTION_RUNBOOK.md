# Pi Network Mainnet Runbook

**Environment:** Production Mainnet application  
**Repository:** `Ze0ro99/Foresight-Paths-M`  
**Public app:** `https://foresight-paths-mainnet.vercel.app`  
**Last production verification:** 29 December 2026 (Asia/Amman)

This runbook describes the live Mainnet configuration and the remaining owner-controlled Pi Developer Portal checks. It is not proof of Pi Core Team listing approval, hackathon acceptance, or a current visitor's identity.

## Production architecture and safeguards

- The production app is registered/configured for **Pi Mainnet**; the SDK is initialized with `sandbox: false`.
- The Pi SDK script is loaded by the app. Normal sign-in uses `Pi.authenticate`; the backend verifies the access token against Pi `GET /v2/me` and issues an encrypted HttpOnly session. Normal sign-in requests `username`; payment/wallet scopes are requested only by their relevant flows.
- Never accept a client callback as settlement proof. U2A payments require backend Platform API approval, blockchain completion, and server-side transaction read-back before an entitlement is granted.
- Keep Pi Server API keys and Supabase elevated keys on the server only. Never place them in `NEXT_PUBLIC_*` variables, client bundles, logs, Obsidian, or Hermes.
- Supabase is the source of truth for subscription payment records and entitlements. Cloudflare D1 contains public data cache and chain-observation/backup data; it is not the payment ledger.
- The independent private D1 configured for the backup Worker was merged into `main` in PR #485. The production Worker must still be promoted through the repository's explicit manual deployment workflow before the backup runtime can be considered isolated.

## Current Mainnet behavior

| Capability | Current verified mode |
| --- | --- |
| Pi identity SDK | Configured; current visitor identity still requires a fresh Pi Browser sign-in test |
| U2A checkout | Enabled and runtime readiness reports a successful Mainnet payment lifecycle |
| Monthly pass | `0.0001 Pi` (1,000 stroops), one-time 30-day pass, manual renewal |
| Native recurring subscription | Disabled |
| A2U / outgoing payouts | Disabled |
| Wallet signing and user-to-user transfers | Disabled |
| x402 settlement | Disabled |
| Agent workbench | Read-only simulation; external actions disabled |
| Micro-economy | Simulation only; live balances, transfers, and Pi settlement disabled |

Production readiness and verification endpoints were HTTP 200 at the last check:
- `/api/health`
- `/api/pi/verify`
- `/api/pi/feature-readiness`
- `/api/pi/mainnet-heartbeat`
- `/validation-key.txt`

The public Pi heartbeat currently confirms a read-only direct Horizon ledger connection, but it does not yet expose activity windows or a healthy indexed activity stream. Therefore 4D motion must remain paused until fresh Mainnet ledger samples establish a measured cadence. Do not substitute a synthetic/proxy pulse.

## Pi Developer Portal — owner verification

These steps require the app owner in Pi Browser and cannot be inferred from HTTP success alone:

1. Open the correct **Mainnet** app in the Pi Developer Portal and confirm the registered production URL is exactly `https://foresight-paths-mainnet.vercel.app`.
2. Retrieve the portal's current domain validation key. Confirm the root `/validation-key.txt` endpoint serves that exact plain-text value, then trigger **Verify** in the portal. Keep the file in place for later re-checks.
3. Confirm the app wallet is connected and the approved Incoming Multisig arrangement for U2A is attached to this Mainnet app.
4. Open the exact production URL inside Pi Browser and test sign-in, refresh/session persistence, logout, and rejection of invalid/expired sessions. The health endpoint and an older completed payment do not verify the current visitor.
5. Perform one explicitly approved, low-value U2A production transaction only when needed for a fresh end-to-end check. Verify server approval, Pi completion, transaction read-back, a single ledger record, and the resulting 30-day entitlement. Do not create duplicate payments just to test.
6. Check the app name, description, icon/logo, privacy policy, terms/contact information, and actual in-app interactions against the current Pi Mainnet Listing Requirements. Listing and Pi Next submission remain owner decisions.

Pi official guidance:
- Mainnet app access and domain verification: https://developers.minepi.com/docs/build-first-app/Production
- App registration and immutable network selection: https://developers.minepi.com/docs/build-first-app/RegisterApp
- Mainnet listing requirements: https://developers.minepi.com/docs/build-first-app/MainnetListing
- Platform API identity and payment lifecycle: https://developers.minepi.com/docs/api-reference/Platform
- U2A payment implementation: https://developers.minepi.com/docs/accept-payment/Payments

## Deployment procedure

- Merge only exact-head PRs with green CI and Cloudflare Preview.
- Vercel and both Cloudflare Workers now promote only from a completed, successful Mainnet CI `workflow_run` for the exact push SHA on this repository's `main` branch, or from their guarded manual `workflow_dispatch` path. Raw `push` events remain diagnostic only.
- The automatic post-CI path builds an exact-SHA candidate, checks the candidate's health/readiness and fail-closed finance/agent gates, captures the rollback reference, and promotes only after those checks pass. Vercel uses a prebuilt Production deployment with domain promotion deferred until smoke tests pass.
- D1 migrations remain disabled for the automatic path. They can run only through a manual dispatch with the corresponding migration input explicitly enabled after backup/recovery review. Supabase migrations are never part of routine code promotion.
- After deployment, re-check the production API endpoints listed above, map source freshness, Pi session, U2A checkout, and Cloudflare worker version.
- Preserve the last stable production Worker version for rollback.

## Read-only financial reconciliation snapshot

As checked on 29 December 2026:
- 17 completed Mainnet subscription payments with unique payment IDs and transaction IDs.
- 17 matching private journal transactions, with 34 debit/credit entries; all 17 journals were balanced.
- 14 active 30-day entitlements, each linked to its owner's latest recorded payment.
- 8 additional payment intents remain `approved`, not completed; do not treat them as revenue or issue entitlements.
- 9 of the 17 payment transaction IDs currently have matching chain-provenance receipt rows. The remaining 8 need separate evidence reconciliation; do not invalidate or recreate those payments solely because the auxiliary receipt index is incomplete.
- 9 outage-recovery gifts of 3 days are already recorded. Do not repeat or overwrite them.

No financial records were changed during this audit.

## Non-negotiable safety boundaries

- No Test-Pi payments in the Mainnet app, no USD checkout, and no external redirect that substitutes for Pi utility.
- No A2U, wallet seed collection, auto-signing, user transfers, or x402 settlement unless separately reviewed and explicitly approved.
- Never copy payment records or user wallet information into the independent backup D1 as an improvised ledger.
- Keep agents read-only until a scoped permission, audit trail, user confirmation, and rollback path exist.
- Do not label forecasts, model outputs, or the 4D topology as calibrated predictions or transaction-by-transaction visualizations.
