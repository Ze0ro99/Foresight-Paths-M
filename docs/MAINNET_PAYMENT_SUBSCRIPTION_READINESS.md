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

## Current product boundary

- **Premium:** one-time U2A 30-day pass with manual renewal; no automatic recurring charge.
- **Agent workbench / paid features:** currently protected by the verified Premium entitlement. Only services expressly listed in the server entitlement policy are unlocked.
- **Agent marketplace rental:** listing prices are PFO-denominated internal utility prices; they are not automatically converted to Pi and must not be charged through Pi until a disclosed, server-fixed Pi price/order model is implemented.
- **PFO top-up:** requires a published, fixed server-side Pi-to-PFO rate, order ledger, reconciliation, refund policy, and purchase UI. Do not infer a rate from market value or create credits from client claims.
- **Native Pi recurring subscriptions:** not integrated; use the official Mainnet subscription contract only after Pi publishes and enables it.
- **A2U payout / withdrawal:** separate capability. It requires a verified app Outgoing Wallet, Mainnet eligibility, custody/signing controls, limits, idempotency, payout audit and owner approval. The incoming U2A wallet does not authorize payouts.
- **PFO withdrawal/tokenization:** future PiDEX/AMM/launchpad listing plus verified treasury/earnings model; not a Pi U2A payment callback and not currently enabled.

## Required production configuration

The following are server-only or public app config values and must be confirmed on Vercel Production:
- PI_NETWORK=Pi Network
- PI_MAINNET_APP_ENABLED=true
- PI_SANDBOX_MODE=false and NEXT_PUBLIC_PI_SANDBOX_MODE=false
- PI_API_KEY or PINETWORK_API_KEY (server-only Pi Server API Key)
- PI_APP_WALLET_ADDRESS (the exact public Mainnet receiving address copied from the verified Portal app; never guess it)
- PI_MAINNET_PAYMENTS_APPROVED=true (after app-specific wallet approval is reflected in the Portal)
- PI_PAYMENT_INTENT_LEDGER_READY=true and PI_ENTITLEMENT_LEDGER_ENABLED=true (only after ledger schema/RPC and idempotency checks pass)
- PI_MAINNET_PAYMENTS_ENABLED=true (only after the exact app address, server key, ledger and owner-authorized test are verified)
- PI_APP_SESSION_SECRET remains server-only and must not be exposed or rotated for this change.

The connected wallet is a new owner-side confirmation, not a reason to turn flags on with an unknown address or missing API key. Environment values must be checked by presence/readiness, never printed to logs or chat.

## Release and test gates

- [x] Pi SDK v2 is loaded and initialized with sandbox:false for the Mainnet app.
- [x] Checkout requests the payments scope only when a user chooses to pay.
- [x] Server-side approve and complete callbacks exist and use Authorization: Key <Server API Key>.
- [x] Payment is read from Pi Platform API before approval and after completion; client callbacks are not trusted for settlement.
- [x] Server verifies fixed amount in stroops, app metadata, UID, direction, Mainnet, recipient and final transaction verification.
- [x] Supabase subscription/payment ledger is private and grants access only through server-side RPC.
- [ ] Confirm the exact Portal receiving address in Vercel Production PI_APP_WALLET_ADDRESS (no value has been provided in this chat).
- [ ] Confirm server API key exists in Vercel Production and readiness reports payments configured without revealing the key.
- [ ] Recheck all payment feature flags and Supabase ledger readiness on Production.
- [ ] Owner runs a small real Mainnet Pi Browser U2A purchase and verifies Pi approval, user signing, completion API read-back, transaction verification and exactly-one entitlement.
- [ ] Confirm canceled, rejected, stale, duplicate callback, incomplete payment, API timeout and retry/reconciliation scenarios.
- [ ] After test evidence, owner authorizes enabling the live checkout flags.
- [ ] Test subscription status and premium service gating in Pi Browser after payment.

## Official Pi docs

- SDK reference: https://developers.minepi.com/docs/api-reference/SdkReference
- U2A payments: https://developers.minepi.com/docs/accept-payment/Payments
- Developer payment flow: https://developers.minepi.com/docs/accept-payment/DevPayFlow
- Platform API: https://developers.minepi.com/docs/api-reference/Platform
- Mainnet launch: https://developers.minepi.com/docs/build-first-app/Launch
- Production app access and real transaction test: https://developers.minepi.com/docs/build-first-app/Production
