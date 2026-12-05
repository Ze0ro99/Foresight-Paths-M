# Mainnet Release Checklist — verified baseline

Audit date: 2026-12-05 (UTC). This is a factual checkpoint, not a declaration that all Mainnet features are live.

## Verified on the pre-change production commit

- [x] Mainnet repository is `Ze0ro99/Foresight-Paths-M`; Vercel project is `foresight-paths-mainnet`.
- [x] Production deployment `dpl_2oE7VST9WPDCbxxVAMv2SZhpgJbM` reached `READY` for commit `af1530f7302ce127dfa7dbddb57fbeef8be4924c816387372476a79a2a9908c4`.
- [x] Canonical domain `https://foresight-paths-mainnet.vercel.app` is attached to the production deployment.
- [x] GitHub Actions Mainnet CI run `#569` (`47472579565`) passed.
- [x] Vercel runtime error query for the preceding 24 hours returned no errors.
- [x] Home page, seven portal routes, and the health, news, intelligence, global-sense, Pi identity, and feature-readiness endpoints returned HTTP 200.
- [x] Anonymous Pi auth and subscription-status endpoints correctly returned signed-out HTTP 401 responses.
- [x] Pi session secret exists in Vercel Production and meets the readiness length check; the value remains masked and unchanged.
- [x] Public base tables in Supabase Mainnet have RLS enabled; security and health advisors returned no issues.
- [x] Visible server-rendered home and portal text contained no USD, USDT, PI/USDT, 0.67 quote, fiat conversion, or dollar symbol.
- [x] MapLibre vector map is the default map implementation; classic map fallback remains available.

## Still restricted or awaiting owner-side validation

- [ ] Pi Browser live sign-in and encrypted-cookie round trip have not been demonstrated by an authenticated device session.
- [ ] The approved App Incoming Multisig receiving address is not configured in Production (`PI_APP_WALLET_ADDRESS` is empty).
- [ ] Mainnet U2A payment flags remain disabled; no real Pi payment has been created or settled.
- [ ] A2U payouts remain disabled. A separate app Outgoing Wallet and confirmation of Mainnet A2U eligibility are required; do not use the Pioneer personal wallet as a substitute.
- [ ] Subscription checkout, internal balances, FPO/PFO transfers, wallet signing, x402 settlement, and redemption remain disabled or simulation-only.
- [ ] The proposed `20261205103000_pi_uid_micro_economy_ledger.sql` migration is not applied to production. It uses Pi UID identities, idempotent rental/utility RPCs, service-role-only award grants, and read-only rental entitlements; do not apply until a disposable Supabase project validates the DDL/RPCs and the payment/top-up/reconciliation policy is approved.
- [ ] MapLibre pan/zoom, markers, popups, tile-provider loading, satellite layer, fallback, mobile layout, and Arabic RTL need a real browser/Pi Browser visual test.
- [ ] News and global-signal source coverage remains partial; rate-limited source persistence must stay visible as a coverage limitation.

## Next patch and release protocol

The patch accompanying this checklist removes the unsupported PFO/FPO-to-Pi-equivalent display from the micro-economy preview and keeps all internal values in their own units. Its package version is prepared as `1.0.5`; it is not a published release until the exact Mainnet CI commit is deployed, staged smoke tests pass, the canonical production domain is verified, and the release workflow publishes the corresponding tag.

See [Production Setup](PRODUCTION_SETUP.md) and [Pi Mainnet Payment Release Gates](PI_MAINNET_PAYMENT_RELEASE_GATES.md) for the evidence and owner-side steps.