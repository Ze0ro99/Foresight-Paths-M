# Mainnet release checklist — 2026-12-04 recovery pass

This file distinguishes code/build readiness from live Pi Browser and payment verification.

## GitHub / Vercel

- [x] PR #39 merged into main by squash.
- [x] Mainnet CI passed for PR #39 head before merge.
- [ ] Vercel deployment for merge commit `b1cd5da3c223071fe6f5a629e62ab8f52abecad782edded577565a62b445ac98` is READY.
- [ ] Canonical production alias is verified against the newly deployed commit.
- [ ] Pi Browser smoke test performed against exact production domain.
- [ ] Current Supabase Auth PR #40 rebased/updated against latest main and CI rerun.
- [ ] Supabase Auth dashboard settings and real magic-link test completed.

## Public Pi Browser experience

- [x] Public home route remains outside Supabase Auth protected paths.
- [x] Pi SDK remains in root layout, loaded before interactive app.
- [x] Existing username-scope Pi App Studio authentication remains unchanged.
- [ ] Live Pi Browser sign-in/session/logout test completed.
- [ ] CSP and Pi API calls verified in Pi Browser.
- [ ] Export JSON/CSV, public news, global-sense and intelligence endpoints smoke-tested.

## Pi Mainnet payments

- [x] Payment readiness code and payment validation tests exist.
- [x] Public health endpoint exposes payment state without secrets.
- [x] Financial operations are currently fail-closed / disabled by release flags.
- [ ] App Wallet connected in Pi Developer Portal by owner.
- [ ] Incoming Multisig approval obtained.
- [ ] Mainnet app/domain registration and validation key verified.
- [ ] Durable idempotent payment ledger and reconciliation verified.
- [ ] Official SDK create → server approve → user submit → server complete → read-back path implemented and verified.
- [ ] End-to-end Mainnet payment tested in Pi Browser.
- [ ] Security, refund/recovery, duplicate callback, and ledger failure tests passed.
- [ ] Owner explicitly approves enabling payment feature flag.

## Subscriptions

- [x] Subscription plan/fee previews are documented as non-binding.
- [x] Automatic recurring billing remains disabled.
- [ ] Mainnet subscription contract and official Pi production guidance become available.
- [ ] Contract and app integration approved and independently tested.

## Release decision

Keep the public app available without an auth wall. Do not promote a failed or unverified deployment. Do not enable Pi Mainnet financial flags until all unchecked payment gates are completed.
