# Mainnet Pi U2A Payment Readiness — Production Wallet Connected

Audit date: 2026-12-06 (UTC). App: **Foresight Paths Observatory** (foresight-paths-mainnet).

## Owner portal confirmation

The owner reports that the Pi Developer Portal Production/Mainnet Incoming Wallet is now connected and verified as a personal wallet, KYC verified, with the Portal showing a 10,000 Pi cap for Pioneer-to-App payments. This is an owner-provided portal confirmation; the repository integration can be audited, but ChatGPT has not itself authenticated to the Pi Developer MCP, read the Portal wallet address, or submitted a real Pi Browser transaction.

## Implemented U2A flow

The application already contains the official Pi SDK v2 production initialization and the end-to-end U2A callback flow for the app-defined 30-day Premium pass:

1. Checkout authenticates in Pi Browser with username and payments scopes.
2. The backend verifies the Pioneer access token with Pi Platform API GET /v2/me and checks the verified UID and payment scope.
3. The SDK's onReadyForServerApproval(paymentId) calls the same-origin approval route.
4. The server reads the payment from Pi Platform API, validates exact U2A direction, Mainnet network, UID, fixed amount (integer stroops), memo, app/plan metadata, cancellation state and the app's exact receiving address, then calls POST /payments/{paymentId}/approve.
5. The Pioneer signs and submits the transaction in Pi Browser / Pi Wallet.
6. onReadyForServerCompletion(paymentId, txid) calls the completion route.
7. The backend reads the Pi payment, calls POST /payments/{paymentId}/complete, reads the record back, and checks server completion, transaction verification, txid, destination, UID, network, direction, amount and metadata.
8. Only after the verified result does the private Supabase RPC grant the 30-day entitlement. Payment ID and txid are uniquely recorded; completion retries can reconcile an already completed Pi payment without granting duplicate subscription time.
9. The server-side entitlement lookup protects the Premium workbench; client state or localStorage cannot grant paid access.

Routes:
- POST /api/pi/subscriptions/approve
- POST /api/pi/subscriptions/complete
- GET /api/pi/subscriptions/status

The client callback flow is not a receipt on its own. A real Pi Browser Mainnet payment remains the final end-to-end proof.

The current plan is fixed at **0.0001 Pi (1,000 stroops) for 30 days**, with manual renewal. This price is an app-defined price, not a Pi Network fee or a native recurring subscription. Do not silently change it or treat it as a price for other services.

## Current product boundary

- **Premium:** one-time U2A 30-day pass with manual renewal; no automatic recurring charge.
- **Agent workbench / paid features:** currently protected by the verified Premium entitlement. Only services expressly listed in the server entitlement policy are unlocked.
- **Agent marketplace rental:** listing prices are PFO-denominated internal utility prices; they are not automatically converted to Pi and must not be charged through Pi until a disclosed, server-fixed Pi price/order model is implemented.
- **PFO top-up:** not enabled. The 0.0001 Pi Premium payment does not credit PFOs. PFO top-up still requires an owner-approved, published Pi-to-PFO rate, separate purchase intent/ledger, server-side crediting on verified completion, duplicate prevention, reconciliation, refund/cancellation policy, UI and testing. Do not infer a rate from Pi price or the 10,000 Pi cap.
- **Native Pi recurring subscriptions:** not integrated. This app plan is a one-off U2A payment with 30 days of access and manual renewal. Pi’s November 2026 ecosystem announcement described on-chain subscription contracts as Testnet capability; do not call this app-defined pass a native recurring subscription.
- **A2U payout / withdrawal:** separate capability. It requires a verified app Outgoing Wallet, Mainnet eligibility, custody/signing controls, limits, idempotency, payout audit and owner approval. The incoming U2A wallet does not authorize payouts.
- **PFO withdrawal/tokenization:** future PiDEX/AMM/launchpad listing plus verified treasury/earnings model; not a Pi U2A payment callback and not currently enabled. Pi Network announced a target of Q1 2027 for Mainnet Launchpad, DEX and AMM; this is a future announced timeline, not evidence those services are available today: https://minepi.com/blog/ecosystem-summit-begins/.

## Required production configuration

The following settings were checked against Vercel Production on 2026-12-06. Readiness exposes only non-secret presence/state; secret values are not printed:
- PI_NETWORK=Pi Network
- PI_MAINNET_APP_ENABLED=true
- PI_SANDBOX_MODE=false and NEXT_PUBLIC_PI_SANDBOX_MODE=false
- PI_API_KEY or PINETWORK_API_KEY (server-only Pi Server API Key)
- PI_APP_WALLET_ADDRESS (the exact public Mainnet receiving address copied from the verified Portal app; never guess it)
- PI_MAINNET_PAYMENTS_APPROVED=true (after app-specific wallet approval is reflected in the Portal)
- PI_PAYMENT_INTENT_LEDGER_READY=true and PI_ENTITLEMENT_LEDGER_ENABLED=true (only after ledger schema/RPC and idempotency checks pass)
- PI_MAINNET_PAYMENTS_ENABLED=true (only after the exact app address, server key, ledger and owner-authorized test are verified)
- PI_APP_SESSION_SECRET remains server-only and must not be exposed or rotated for this change.

The owner-provided Portal confirmation and live Production readiness agree: the public receiving address, server API key, approval flag, payment-intent flag, entitlement flag and Mainnet checkout flag are present/enabled; Supabase reports the ledger ready. Never print key values, session secrets, signing material or seed phrases. The user reports a 10,000 Pi U2A cap in the Portal; that is a Portal limit, not a target transaction amount.

## Production verification snapshot — 2026-12-06

- `GET /api/pi/feature-readiness`: HTTP 200; U2A integration, server key, receiving address, portal approval, intent ledger, entitlement ledger, feature flag and database reachability all true; `checkoutEnabled=true`; no missing requirements.
- `GET /api/health`: HTTP 200; payments reported `configured_not_runtime_verified`, subscriptions reported `manual_monthly_purchase_ready_for_verification`; A2U, signing and transfers remain disabled.
- `GET /api/pi/subscriptions/status` without a Pi session: HTTP 401 `signed_out`, as expected; `paymentsReady=true`, plan `0.0001 Pi` / 30 days.
- Vercel runtime error query for the last 24 hours: no runtime error clusters returned. The Hobby plan did not retain 24 hours of raw logs, so raw logs were checked over the supported recent 30-minute window; no warnings/errors were returned there.
- These checks prove deployment/configuration/ledger readiness—not that a Pioneer has successfully signed and settled a Pi payment.

## Release and test gates

- [x] Pi SDK v2 is loaded and initialized with sandbox:false for the Mainnet app.
- [x] Checkout requests the payments scope only when a user chooses to pay.
- [x] Server-side approve and complete callbacks exist and use Authorization: Key <Server API Key>.
- [x] Payment is read from Pi Platform API before approval and after completion; client callbacks are not trusted for settlement.
- [x] Server verifies fixed amount in stroops, app metadata, UID, direction, Mainnet, recipient and final transaction verification.
- [x] Supabase subscription/payment ledger is private and grants access only through server-side RPC.
- [x] Exact Production receiving address is configured; readiness reports it present without disclosing the address.
- [x] Pi Server API key is configured in Production; readiness reports presence without disclosing the key.
- [x] Mainnet checkout, wallet approval, payment-intent ledger, entitlement ledger and schema-readiness flags are enabled/ready in Production.
- [x] Production GET /api/pi/feature-readiness returned HTTP 200, checkoutEnabled=true, missingRequirements=[], and livePiBrowserTransactionVerified=false.
- [x] Production GET /api/health returned HTTP 200 and classified payments as configured_not_runtime_verified.
- [x] Production GET /api/pi/subscriptions/status returned the expected signed-out HTTP 401 when no Pioneer session was supplied; it reported paymentsReady=true and the configured 0.0001 Pi / 30-day plan.
- [ ] Owner completes one small real Mainnet U2A Premium purchase in Pi Browser and verifies wallet prompt, server approval, tx submission, Platform API completion/read-back and exactly-one 30-day entitlement.
- [ ] Exercise cancellation, rejection, stale/incomplete payment, duplicate callback, API timeout and reconciliation against real test records or safe controlled fixtures.
- [x] Owner-authorized Production checkout flags are enabled; do not toggle them off/on just to repeat the setup.
- [ ] Confirm the Pioneer sees the active entitlement and Premium features after the first successful purchase.

## Official Pi docs

- SDK reference: https://developers.minepi.com/docs/api-reference/SdkReference
- U2A payments: https://developers.minepi.com/docs/accept-payment/Payments
- Developer payment flow: https://developers.minepi.com/docs/accept-payment/DevPayFlow
- Platform API: https://developers.minepi.com/docs/api-reference/Platform
- Mainnet launch: https://developers.minepi.com/docs/build-first-app/Launch
- Production app access and real transaction test: https://developers.minepi.com/docs/build-first-app/Production
