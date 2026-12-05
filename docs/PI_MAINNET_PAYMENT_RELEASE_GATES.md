# Pi Mainnet Payment Release Gates

This is a safety and engineering checklist, not a claim that the payment system is live. U2A is a Pioneer-to-app payment: the Pioneer authorizes the payment in Pi Browser from their own wallet; the app's approved Incoming Multisig receiving wallet is the destination. The developer app receiving wallet is separate from the Pioneer’s mined balance. U2A is a Pioneer-to-app payment: the Pioneer authorizes the payment in Pi Browser from their own wallet; the app's approved Incoming Multisig receiving wallet is the destination. The developer app receiving wallet is separate from the Pioneer’s mined balance.

## Required protocol flow

1. Frontend obtains Pi identity from official SDK. Add `payments` scope only for an approved payment screen.
2. Create a U2A payment through the SDK with a server-defined Pi-denominated plan and payment identifier metadata; no fiat conversion or external exchange-rate assumption belongs in the app.
3. Send the SDK payment ID to the backend over same-origin HTTPS.
4. Backend verifies authenticated Pioneer session and calls official Pi Platform API approval endpoint using server-only API key.
5. SDK completes user wallet confirmation/submission.
6. Backend calls Pi Platform API completion endpoint with the payment ID and transaction ID.
7. Backend reads the payment back from Pi Platform API and validates the final state, including user UID, network, memo, plan metadata, amount, and exact `to_address` match with the approved app Incoming Multisig receiving address.
8. Backend inserts payment/txid into a durable ledger under unique constraints and grants entitlement transactionally.
9. Return receipt and entitlement state only after ledger success; otherwise return a recoverable pending state and reconcile without asking user to pay twice.

## Validation requirements

- Mainnet network exactly `Pi Network`, not Testnet.
- U2A direction exactly `user_to_app`.
- Payment UID matches the server-verified session UID.
- Amount compared as integer stroops, not floating point.
- Recipient wallet is the approved app wallet.
- Payment identifier, memo, plan, duration, app ID and schema metadata match server-side values.
- Payment is neither cancelled nor incomplete; completed transaction includes txid.
- API read-back proves developer approval and completion; never trust client callback alone.
- Payment ID and txid are idempotent and unique in ledger.
- Plan access uses server-side ledger state, not a client flag/localStorage.
- All endpoints are same-origin/CSRF-protected, bounded JSON, no-store, rate limited, and avoid logging credentials.

## Operational readiness

- Owner completes official App Wallet linking and Incoming Multisig approval.
- Mainnet app registration/domain/validation key confirmed.
- Server-only Pi API key stored in secret manager.
- Supabase project access restored; schema/RLS/security review and durable ledger RPC/table tested.
- Payment/refund/reconciliation runbooks, monitoring and alerting exist.
- Real Pi Browser U2A test and failure/replay/retry tests pass.
- Owner explicitly approves production feature flag.
- Recurring subscriptions are excluded until Pi official Mainnet contract/guidance is released.

## Mainnet receiving address configuration

- Confirm the Incoming Multisig wallet is approved and connected to this exact Pi Mainnet app in the Developer Portal.
- Configure `PI_APP_WALLET_ADDRESS` with that approved public receiving address; never substitute a Pioneer’s mined-balance wallet or guess an address.
- Keep the Server API Key server-only. It is distinct from the Vercel `PI_APP_SESSION_SECRET`, which encrypts the app's HTTP-only session cookie.
