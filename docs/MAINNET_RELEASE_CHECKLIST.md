# Mainnet release checklist — 2026-12-05

This is the current release record. It separates merged code, deployed production behavior, Pi Browser manual tests, and owner-side wallet approvals.

## GitHub and Production deployment

- [x] PR #48 merged: Supabase feature-readiness smoke gates and server-side ledger checks.
- [x] PR #49 merged: currency-free risk outputs, vector map default, Pi session readiness, and optional Cloudflare backup gate.
- [x] GitHub CI passed for PR #49 head `a6bd24a4552c0bf49a6772b7204adcb4147adccce00dab4f9a26018301334547`.
- [x] Last verified production release is GitHub Release `v1.0.1`, deployment `dpl_6kEa8LR3H1zM8HoWcLUTR7JyEvXK`, commit `d30d90c524dbc3f0d7939570d4d7ad18024d8dd3b33c528b8c1c592dc6d51efc`.
- [x] Main-branch CI and SHA-256-safe staged Production deployment completed for merge commit `760eec6e7d749ee61fe9ea684bf6f14a0cc8bcb21901b847fb6cfc75f8c30569`.
- [ ] GitHub Release `v1.0.2` publishes after this PR's exact package-version commit is deployed and smoke-tested. The previous release `v1.0.1` remains the latest tag until then.
- [x] Canonical Production alias verified against deployment `dpl_7GyiR1TyR9TrJW5dPkeqPL9Sjmu5`.
- [x] `/api/pi/feature-readiness` confirms `piSession.configured=true` and `minimumLengthSatisfied=true`.

## Application experience

- [x] Public home remains accessible without Supabase email login.
- [x] Automated production smoke test previously returned HTTP 200 for the home page, privacy page, health, news, intelligence overview, global-sense, validation key, Pi verify, and feature-readiness routes.
- [ ] Manual Pi Browser checks: initial load, Pi SDK, username authentication, logout, viewport behavior, and language persistence.
- [ ] Manual map checks: vector tiles, clustering, filters, marker details, zoom/navigation controls, imagery toggle, and classic-map fallback.
- [x] Main commit `760eec6` deploys the currency-free risk form and generated exports; production home HTML scan found no USD/USDT/PI-to-fiat output.
- [ ] Visually confirm the risk view and generated exports inside Pi Browser.

## Pi session secret

- [x] The Production Vercel project has a Sensitive `PI_APP_SESSION_SECRET` environment-variable entry. The value is masked and must not be copied into code, browser storage, or chat.
- [x] PR #49 adds a non-disclosing runtime readiness boolean and a pre-promotion gate requiring a value of at least 32 characters.
- [x] Verify `features.piSession.configured === true` and `minimumLengthSatisfied === true` on the promoted Production deployment.
- [ ] If the check fails, set a new random 48-byte Base64 secret in Vercel Production and redeploy. Rotating the secret invalidates existing encrypted app sessions; users must sign in again.
- [ ] Only if Cloudflare backup is intentionally enabled, set the same value in GitHub Actions Secrets as `PI_APP_SESSION_SECRET`; the optional Cloudflare backup is not required for Vercel Production.

## Supabase

- [x] `mainnet_pi_monthly_entitlements` migration applied.
- [x] `creator_ip_rights_registry` migration applied.
- [x] `agent-workbench` Edge Function active at version 5.
- [x] Readiness endpoint checks the subscription ledger and creator-rights registry without returning private records.
- [ ] Perform the live Pi Browser identity and server-session test on the exact production build.

## Pi Mainnet U2A payments and the developer app wallet

The receiving address is the approved Incoming Multisig wallet connected to this registered Pi Mainnet app. It is **not** the Pioneer user's mined balance or a wallet address guessed from a personal account. A Pioneer pays from their own Pi wallet through Pi Browser; U2A sends the payment to the app's approved receiving wallet. The backend must verify the payment's `to_address` and completed transaction before granting an entitlement.

- [ ] Connect the app wallet in the Pi Developer Portal and complete the Incoming Multisig approval/connection for this app.
- [ ] Set `PI_APP_WALLET_ADDRESS` to the exact public receiving address displayed for this app after approval; verify it matches the Pi payment record `to_address`.
- [ ] Verify the Server API Key against the registered Mainnet app.
- [ ] Verify payment-intent and entitlement-ledger flags only after confirming the exact production RPC/data path.
- [ ] Perform a real, low-value Pi Browser Mainnet U2A approval → Pioneer authorization → server completion → Pi read-back → entitlement grant test.
- [ ] Test duplicate callbacks, interrupted payments, canceled payments, wrong destination, wrong UID, wrong amount, retry/reconciliation, and ledger failures.
- [ ] Only after all prior checks pass, approve and enable the Mainnet U2A payment flags.
- [ ] Keep A2U payouts, developer signing, transfers, and x402 settlement disabled unless separately approved and implemented.

## Subscription and micro-economy

- [x] Monthly entitlement schema is deployed.
- [x] Checkout UI is gated by the payment-readiness response.
- [ ] Automatic recurring billing is not available; describe the product as a 30-day one-time U2A pass only.
- [ ] FPO/PFO balances, transfers, and token settlement remain simulation-only; do not expose live-balance claims.

## Optional Cloudflare backup

- [x] Backup deployment is now explicitly opt-in using `CLOUDFLARE_BACKUP_DEPLOY_ENABLED=true`.
- [ ] Only enable after Cloudflare credentials and the exact runtime secrets are provisioned in GitHub Actions.
- [ ] Verify the Worker separately; its failure does not change the status of Vercel Production.

## Release decision

The currently merged main commit `760eec6` is deployed on the canonical Production domain. Do not label version `1.0.2` as released until the version-bump PR is merged, its exact commit is promoted by the SHA-256-safe prebuilt workflow, the canonical domain passes smoke tests, and the release workflow publishes `v1.0.2`. Keep financial flags closed until the approved Incoming Multisig address and complete live U2A flow are verified.
