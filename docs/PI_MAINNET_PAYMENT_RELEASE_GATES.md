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

## Current Production state

- `PI_APP_SESSION_SECRET` is configured as a Sensitive server-only variable and passes the minimum-length readiness check. Do not expose or rotate it for inspection.
- `PI_APP_WALLET_ADDRESS` is empty; the approved App Incoming Multisig destination has not been configured.
- `PI_MAINNET_PAYMENTS_ENABLED`, `PI_MAINNET_PAYMENTS_APPROVED`, `PI_PAYMENTS_ENABLED`, `PI_PAYMENT_INTENT_LEDGER_READY`, and `PI_ENTITLEMENT_LEDGER_ENABLED` remain false.
- Public readiness reports identity configured but not runtime-verified; payments, A2U, signing, transfers, and x402 settlement remain disabled.
- The proposed 30-day Mainnet membership is a one-time U2A purchase with manual renewal, not the native recurring Pi Subscription contract. Checkout remains preview-only.

## Owner-side release steps

1. Confirm the exact Mainnet app and production domain in the Pi Developer Portal.
2. Apply for and connect the approved App Incoming Multisig wallet; configure its public address as `PI_APP_WALLET_ADDRESS`.
3. Confirm the server-only Pi API key and private payment/entitlement ledger; verify RLS, unique constraints, idempotency, and reconciliation.
4. Run a small, owner-approved U2A payment from Pi Browser and verify server approval, blockchain completion, API read-back, and entitlement grant.
5. Only after that evidence exists, review and explicitly authorize the U2A production feature flags.
6. Treat A2U separately. Enable it only if Pi confirms this Mainnet app is selected, the app's Outgoing Wallet is approved, and the separate payout controls have passed review.

Native recurring subscriptions, automatic redemptions, on-chain FPO issuance, FPO/PFO transferability, and x402 settlement are outside this release until independently documented and approved.