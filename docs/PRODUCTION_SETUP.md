# Pi Mainnet production setup and verified baseline

Audit date: 2026-12-05 (UTC). This document separates verified configuration from live user-flow tests.

## Production target

- Repository: `Ze0ro99/Foresight-Paths-M`, default branch `main`.
- Vercel project: `foresight-paths-mainnet`.
- Canonical production domain: `https://foresight-paths-mainnet.vercel.app`.
- Verified pre-change baseline: package version `1.0.4`, commit `af1530f7302ce127dfa7dbddb57fbeef8be4924c816387372476a79a2a9908c4`, deployment `dpl_2oE7VST9WPDCbxxVAMv2SZhpgJbM` in `READY` state. The canonical domain was attached to that deployment.
- GitHub Actions Mainnet CI run `47472579565` (run `#569`) passed for the baseline commit.
- Vercel runtime error query over the preceding 24 hours returned no runtime errors.
- The home page and seven portal routes returned HTTP 200. `/api/health`, `/api/news`, `/api/intelligence/overview`, `/api/global-sense`, `/api/pi/verify`, and `/api/pi/feature-readiness` also returned HTTP 200.
- The unauthenticated `GET /api/pi/auth` and `GET /api/pi/subscriptions/status` returned HTTP 401 with signed-out payloads; this is the expected anonymous state, not evidence of a failed authenticated Pi Browser session.

This is a recorded baseline before the patch proposed alongside this document. Do not treat it as proof that the next commit has been deployed or released.

## Pi identity and session

- Production uses the Mainnet Pi app with `PI_NETWORK=Pi Network`, `PI_MAINNET_APP_ENABLED=true`, and both server and public sandbox flags set to `false`.
- `PI_APP_SESSION_SECRET` is already stored as a Vercel Production Sensitive variable. The readiness endpoint confirms it is present and meets the 32-character minimum. It encrypts the app's server-side session cookie; it is not a Pi wallet seed, a Pioneer passphrase, an app-wallet secret, or a Pi Server API key.
- Do not retrieve, paste, commit, or rotate this secret merely to inspect it. Rotating it can invalidate existing encrypted sessions.
- `PI_APP_VALIDATION_KEY` and the server-only `PINETWORK_API_KEY` are configured as Sensitive production entries. Never expose them through `NEXT_PUBLIC_*` variables.
- The production readiness endpoint reports identity configuration as ready, but `runtimeVerified=false`. A real Pi Browser authentication/session-cookie test remains outstanding.

## Wallet separation and payments

There are three distinct wallet roles; they must never be conflated:

1. **Pioneer personal wallet** — belongs to the user. The user authorizes U2A payments from this wallet. It is not an application treasury and is not used as the app's payout key.
2. **App Incoming Multisig wallet** — the application receiving destination for U2A payments. The app owner must obtain approval and connect this exact wallet in the Pi Developer Portal. The Production `PI_APP_WALLET_ADDRESS` variable is currently empty, so the recipient is not configured.
3. **App Outgoing Wallet** — a separate app-controlled wallet used for A2U payouts. Pi's Mainnet launch guide says A2U requires an Outgoing Wallet application and is available only to Testnet apps and selected Mainnet apps. This project has not been verified as selected for Mainnet A2U; its public readiness endpoint reports A2U disabled.

Production payment-related flags remain false: `PI_MAINNET_PAYMENTS_ENABLED`, `PI_MAINNET_PAYMENTS_APPROVED`, `PI_PAYMENTS_ENABLED`, `PI_PAYMENT_INTENT_LEDGER_READY`, and `PI_ENTITLEMENT_LEDGER_ENABLED`. The identity endpoint reports payments, A2U, signing, transfers, and x402 settlement disabled. No payment flag was changed during this audit.

The app-defined 30-day membership is a one-time U2A plan with manual renewal, not the native recurring Pi Subscription contract. Its UI remains preview-only and cannot complete checkout while the release gates are closed. Never display an exchange-rate or fiat equivalent for Pi or internal FPO/PFO units.

## Supabase Mainnet

- Production project: `foresight-paths-mainnet` (`zbnhrfndkonltgvwsiev`), status `ACTIVE_HEALTHY`, region `eu-central-1`.
- Supabase migration history returned 16 applied entries. The repository contains the reviewed pending Pi UID micro-economy migration; `20261205103000_pi_uid_micro_economy_ledger.sql` is not present in the applied history.
- That pending migration creates internal PFO/FPO accounting tables and service-role RPCs. It does not mint Pi, issue an on-chain token, transfer Pi, or perform a Pi payment. Keep it unapplied and the UI simulation-only until its funding, authorization, replay/idempotency, refund, and audit semantics are reviewed and tested.
- A catalog query found no public base table with RLS disabled. Security and health advisors returned no issues. Performance advisories reported two foreign-key indexes to review and 15 indexes with no observed scans; do not remove indexes solely from an unused-index advisory.
- Four Edge Functions are active: `news-refresh` v5, `agent-workbench` v5, `cisa-kev-refresh` v1, and `hazard-refresh` v4.

## Data and interface observations

- News and global-signal routes return source-attributed results, but current coverage is explicitly partial. The news response is served from cache and has categories without results; USGS and NASA EONET returned signals while their persistence adapters reported rate limiting. Do not present this as comprehensive global coverage.
- The home page and seven portals were checked for visible USD, USDT, PI/USDT, the cited 0.67 quote, fiat wording, and dollar symbols; none appeared in the fetched server-rendered text.
- The main observatory exposes the MapLibre vector map by default, with a classic-map fallback and additional evidence/layer controls. The MapLibre runtime asset returned HTTP 200. Actual map interaction, external tile loading, and responsive behavior still require a real browser/Pi Browser visual test.
- Risk and agent outputs remain scenario analysis or drafts, not calibrated probabilities, live oracles, deployed contracts, or external actions.

## Release gate

Before enabling payments or promoting a new financial feature, complete the wallet steps in [PI Mainnet Payment Release Gates](PI_MAINNET_PAYMENT_RELEASE_GATES.md), perform an approved Mainnet U2A test in Pi Browser, verify server-side approval/completion/read-back and idempotent ledger settlement, and obtain explicit owner approval. A2U additionally requires proof that the app is selected for Mainnet A2U and a separate approved Outgoing Wallet.