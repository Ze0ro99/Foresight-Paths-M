# Pi Mainnet Fee Quote

Foresight Paths keeps the platform service fee and Pi network fee separate.

## Platform service fee

- Configured by the server-only `PLATFORM_FEE_BPS` environment variable.
- Calculated proportionally from the payment amount in integer stroops.
- Capped so the service fee cannot consume the entire amount; at least one stroop remains for the net amount.
- Defaults to zero when the variable is absent or invalid.

## Pi network fee

- Read from the public Pi Mainnet Horizon `/fee_stats` endpoint.
- Cached for 30 seconds and bounded by a 5-second request timeout.
- Uses the p95 charged fee when available; falls back to p50, then the current ledger base fee.
- Assumes one network operation per payment.
- Does not include Soroban resource fees, storage rent, or contract-specific execution costs; those require a live transaction simulation.
- Displayed separately because the app cannot set or cap a protocol-level network fee.
- If the estimated network fee is equal to or greater than the payment amount, the quote marks the amount as not economically viable.

## Subscription previews

The subscription quote assumes one payment operation per illustrative billing period and multiplies the network-fee estimate by the selected number of periods. This is only a base-fee illustration: actual Soroban resource and storage costs may be higher and require contract simulation. It is not a subscription registration, payment authorization, recurring charge, or entitlement.

Pi Mainnet payments, signing, transfers, A2U, and recurring billing remain disabled until the app is approved and the Mainnet payment flow has passed explicit end-to-end tests.

## Pi subscription support gate

Pi's published subscription implementation currently describes Testnet availability and states that its v1 contract is to be replaced before Mainnet. Foresight therefore keeps Mainnet subscriptions as quote-only previews until Pi publishes and enables the supported Mainnet contract: [Pi Developers — Subscription implementation](https://developers.minepi.com/docs/subscriptions/Implementation).
