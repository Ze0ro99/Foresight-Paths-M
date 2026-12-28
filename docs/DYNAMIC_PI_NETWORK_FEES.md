# Pi Network Fee Handling

## Current user-facing policy

- Do not show an adaptive service-fee calculator or dynamic fee figures in the Wallet UI while those figures are not part of the payable Pi payment.
- The non-chargeable adaptive service-fee preview is intentionally not mounted in the user's wallet interface. Its underlying calculation remains a planning module only; it is never applied to a U2A amount.
- The Premium panel does not display Horizon fee estimates or an illustrative wallet total. It performs a fresh, short-lived fee-viability check internally immediately before opening Pi Wallet. If the quote is unavailable, expired, malformed or non-viable, checkout fails closed.
- Pi Wallet remains the user-facing authority for the actual protocol/network fee on its final confirmation screen.
- Do not add a separate adaptive service charge to the amount passed to `Pi.createPayment` unless a separate server-priced product, owner-approved tariff, Pi Developer Portal approval, and real acceptance tests are complete.

## Payment invariants

- Premium remains the fixed one-time **0.0001 Pi / 1,000 stroops** price for a 30-day pass, subject to the live payment readiness and entitlement gates.
- `Pi.createPayment` receives only the fixed product amount, memo and metadata; the SDK does not expose a custom network-fee override in its documented `PaymentData` contract.
- Network-fee viability checks do not approve, submit, sign or complete a Pi payment. The backend approval/completion flow remains responsible for verifying the Pi Platform payment and transaction read-back.
- Existing Link Sentinel price and entitlement behavior are unchanged. Its payment gate remains separate from Premium.
- `PLATFORM_FEE_BPS=0` remains the Worker platform-fee setting. No automatic percentage surcharge or hidden deduction is introduced.

## Quote APIs

- `POST /api/fees/quote` remains a read-only, short-lived Horizon estimate endpoint for internal checkout viability checks.
- `POST /api/payments/quote` remains a quote-only adaptive service-fee calculation. It is not a signed payment instruction or authorization to collect a fee.
- Neither endpoint creates a Pi transaction, ledger entry, entitlement, reservation or charge.

## Pi Core Team / Mainnet release boundary

The application's public readiness endpoint currently reports the configured server integration and a previously completed, read-back-verified Mainnet U2A payment. That is useful evidence, but it does not replace the Pi Developer Portal's current app checklist, Production URL validation, or any separate Core Team approval required for a new wallet/feature.

Keep any new dynamic service-price or additional charge disabled until the exact app's Pi Developer Portal requirement is confirmed complete, the product price is approved, and a real Pi Browser Mainnet acceptance flow has been reviewed. Do not infer approval from a successful Horizon quote or from an existing payment receipt.

## Validation

- Test the fixed Premium U2A payment only in the registered Mainnet Pi Browser app after confirming the current Developer Portal state.
- Test unavailable/expired/non-viable Horizon fixtures and verify the wallet does not open.
- Verify the wallet UI contains no adaptive-fee calculator, network-fee amount, or illustrative combined total.
