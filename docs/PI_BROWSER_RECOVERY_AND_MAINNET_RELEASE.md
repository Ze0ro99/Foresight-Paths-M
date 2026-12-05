# Pi Browser Recovery and Mainnet Release Gate

## Goal

Recover the public Foresight Paths Mainnet/Pi Browser experience without introducing an authentication wall or enabling financial operations before their release gates are complete.

## Non-regression boundaries

- The public home workspace remains at `/` and must be accessible without Supabase Auth.
- The official Pi SDK remains loaded from `https://sdk.minepi.com/pi-sdk.js`.
- Existing Pi App Studio sign-in remains username-scope only. Do not request `payments` scope until a payment UI and server workflow have passed a Pi Browser test.
- Existing public APIs and export functions must not be moved behind Supabase login.
- Do not set payment, subscription, A2U, signing, transfer, or x402 flags as part of a build/deploy fix.
- Do not change the canonical production domain or promote an untested candidate.

## Vercel build failure observed

Production deployment for the merge commit `b1cd5da3c223071fe6f5a629e62ab8f52abecad782edded577565a62b445ac98` failed before build execution with:

- `errorCode: git_clone_failed`
- `errorStep: build-container-init`
- `errorMessage: Cloning failed`

This is a source checkout/hosting build initialization failure, not evidence of a Next.js compile failure. The exact source SHA already passed repository CI previously. Use the repository's SHA-256-safe staged prebuilt workflow only after its exact-main CI gate passes; then verify candidate READY and smoke test routes before promotion.

## Required Pi Browser smoke tests

On the exact production domain, inside Pi Browser:

1. Open `/` in a logged-out state; confirm the workspace renders and can be navigated.
2. Confirm the official Pi SDK is available and the Pi Sign-In button is visible.
3. Complete Pi username authentication; confirm the server validates the token through Pi Platform API and returns a secure session.
4. Reload and verify the session status endpoint without exposing the access token.
5. Sign out; confirm both session endpoints return unauthenticated.
6. Confirm language selection, map interaction, event analysis, export JSON/CSV, and public news/global-sense endpoints.
7. Verify `/api/health` honestly reports restricted feature/payment state.
8. Check CSP in Pi Browser console/network; no Pi SDK or required Pi API blocked.

A desktop Chrome smoke test is useful but does not substitute for Pi Browser testing.

## Mainnet payments

A payment release requires all of the following before enabling any feature flag:

- Pi Developer Portal confirms Mainnet app and exact domain.
- Owner completes App Wallet connection in the official portal and Incoming Multisig approval.
- Trusted Pi API credential is server-only and never appears in client bundles, repository, logs, or chat.
- Payment flow follows official Pi SDK create → server approve → user sign/submit → server complete → server read-back.
- Server checks payment ID, Pioneer UID, U2A direction, exact Mainnet network, exact amount in stroops, destination wallet, memo/metadata, and terminal status.
- Idempotent durable payment ledger enforces uniqueness of payment ID and transaction ID.
- Entitlement activation happens only after verified completion and is transactional/idempotent.
- Reconciliation handles duplicate callbacks, incomplete payments, retries, and delayed ledger failure.
- User sees terms, amount, recipient, any app fee, and network fee estimate before authorizing.
- Pi Browser end-to-end tests and security review pass.
- Automatic recurring subscriptions remain disabled until Pi publishes and approves its Mainnet subscription contract. Manual one-time U2A renewal may be offered only after full payment readiness.

## Current state

Code/configuration readiness is not a live payment approval. Keep financial flags off and do not describe subscriptions as active until the full Mainnet workflow and ledger are proven.


## Follow-up — 2026-12-05

The historical Git clone issue described above is no longer the production release path. The repository now uses the SHA-256-safe Vercel prebuilt pipeline: CI validates the exact Mainnet commit, Vercel builds and stages a production artifact, route/feature readiness checks run against the candidate, and only the exact passing candidate is promoted to the canonical alias. The last verified release is `v1.0.1` from `d30d90c...`; PR #49 is merged as `760eec6...` and awaits its Main-branch CI and staged deployment.

The application now has a server-only `PI_APP_SESSION_SECRET` runtime readiness check. Vercel masks Sensitive values by design; never copy the secret to the browser, source files, or chat. The new candidate gate stops promotion if the value is missing or shorter than 32 characters.

The Developer/App receiving wallet must be the approved Incoming Multisig wallet connected to this registered app. This U2A receiving destination is distinct from the Pioneer wallet that funds the payment. The app backend verifies that the Pi payment record's `to_address` matches the configured public receiving address before completing and granting an entitlement.

PR #49 also removes fiat exchange assumptions from risk scoring and generated artifacts, and makes the vector map the default. Those frontend changes are considered live only after the exact merged commit is deployed and manually checked in Pi Browser.
