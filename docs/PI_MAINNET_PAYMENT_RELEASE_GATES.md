# Pi Mainnet Payment Release Gates

This is a safety and engineering checklist, not a claim that payments or payouts are live.

## Wallet roles: keep the three accounts separate

- **Pioneer personal wallet:** the user's own wallet. For U2A, the Pioneer approves the payment in Pi Browser from this wallet. It is not an app treasury and its private seed must never be requested by the app.
- **App Incoming Multisig wallet:** the receiving destination for U2A payments made to the app. The app owner must apply for approval and connect the approved receiving wallet to this exact Mainnet app in the Pi Developer Portal.
- **App Outgoing Wallet:** a separate app-controlled wallet for A2U payouts from the app to a Pioneer. It is not the Incoming Multisig wallet and it is not the Pioneer's personal wallet. Pi's Mainnet launch guide says A2U requires an Outgoing Wallet application and is currently available only to Testnet apps and selected Mainnet apps. Do not assume this project is eligible until the Developer Portal confirms it.

The Vercel `PI_APP_SESSION_SECRET` is only the server-side cookie-encryption key. It is not any of the wallets, wallet seeds, or the Pi Server API Key.

## U2A: Pioneer pays the app

1. Frontend obtains the user's identity from the official Pi SDK. Request the `payments` scope only from an approved payment screen.
2. Create the U2A payment through the SDK with a server-defined Pi-denominated plan and unique payment metadata. Do not use an exchange rate or fiat equivalent.
3. Send the SDK payment ID to the backend over same-origin HTTPS.
4. Backend verifies the authenticated Pioneer session and approves the payment through the official Pi Platform API with the server-only API key.
5. The Pioneer confirms the payment from their own Pi Wallet in Pi Browser.
6. Backend completes the payment through the Pi Platform API using the payment ID and transaction ID.
7. Backend reads the payment back and validates the final state, network, direction, Pioneer UID, memo, plan metadata, amount in integer stroops, and exact recipient address against the approved App Incoming Multisig wallet.
8. Backend writes the payment and transaction ID to a durable, uniquely constrained ledger and grants the entitlement transactionally.
9. Return a receipt and entitlement only after the ledger transaction succeeds. Otherwise return a recoverable pending state and reconcile without asking the Pioneer to pay twice.

## A2U: the app pays a Pioneer

A2U is a separate server-initiated flow. It must use the app's approved Outgoing Wallet, never the Incoming Multisig receiving wallet or a Pioneer's personal seed. Before implementing it, verify in the Developer Portal that this exact app has A2U permission for Mainnet, confirm the outgoing wallet and custody/signing procedure, define per-user authorization and payout limits, and add reconciliation, idempotency, audit, and recovery controls. A2U is disabled in this Production project.

## Validation requirements

- Mainnet network is exactly `Pi Network`, not Testnet.
- U2A direction is exactly `user_to_app`.
- Payment UID matches the server-verified session UID.
- Amounts are compared as integer stroops, not floating point.
- U2A recipient is the approved App Incoming Multisig address.
- Payment identifier, memo, plan, duration, app ID, and schema metadata match server-side values.
- Payment is not cancelled or incomplete; a completed transaction includes a txid.
- API read-back proves approval and completion; never trust a client callback alone.
- Payment ID and txid are idempotent and unique in the ledger.
- Plan access uses server-side ledger state, not a client flag or localStorage.
- Endpoints are same-origin/CSRF-protected, bounded JSON, no-store, rate-limited, and avoid logging credentials.

## Current Production state — 2026-12-06

- The owner reports the Production/Mainnet Incoming Wallet is connected and verified in the Pi Developer Portal. Vercel Production has the exact public receiving address and server-only Pi API key configured; private values remain masked.
- `PI_MAINNET_APP_ENABLED=true`, `PI_MAINNET_PAYMENTS_APPROVED=true`, `PI_MAINNET_PAYMENTS_ENABLED=true`, `PI_PAYMENT_INTENT_LEDGER_READY=true`, and `PI_ENTITLEMENT_LEDGER_ENABLED=true` are enabled/ready for the single one-off Premium U2A plan.
- `GET /api/pi/feature-readiness` returned HTTP 200 with `checkoutEnabled=true`, ledger reachable, and no missing requirements. `GET /api/health` returned HTTP 200 and labels payment configuration as configured but not transaction-verified.
- The Premium offer is one U2A payment of **0.0001 Pi for 30 days**, manually renewed. It is not a native recurring Pi Subscription contract. The first real Pioneer Pi Browser payment remains unverified; configuration readiness is not proof of settlement.
- PFO top-ups, PFO marketplace settlement, A2U payouts, signing, transfers, and x402 settlement remain disabled or simulation-only.

## Owner-side release steps

1. Keep the Pi Developer Portal Production app and canonical URL unchanged; the owner confirms the Incoming Wallet is now connected and verified.
2. Keep the exact public receiving address and server-only Pi API key configured only in Vercel Production. Never put wallet seeds or signing material in browser variables, GitHub, logs, chat, or client bundles.
3. The U2A Production flags and private payment/entitlement ledger have already been verified ready. Do not disable/re-enable them as a substitute for a real transaction test.
4. In Pi Browser, complete one small owner-approved Premium U2A payment and verify Pioneer signing, server approval/completion, Platform API read-back and exactly-one 30-day entitlement.
5. Then test cancellation/rejection, incomplete transaction, duplicate callback replay, delayed completion and ledger outage recovery using safe fixtures or controlled test records.
6. Treat A2U separately. It remains disabled until Pi confirms this exact Mainnet app is selected, the app Outgoing Wallet is approved, and separate payout/custody controls pass review.


Native recurring subscriptions, automatic redemptions, on-chain FPO issuance, FPO/PFO transferability, and x402 settlement are outside this release until independently documented and approved.