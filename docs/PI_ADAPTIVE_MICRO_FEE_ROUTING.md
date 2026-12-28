# Pi adaptive micro-fee and routing preview

## What is implemented

- Exact integer-stroop calculations. One Pi is 10,000,000 stroops; no native floating-point arithmetic is used in the fee formula or 5% routing comparison.
- Adaptive service-fee preview: `max(1 stroop, ceil(value × 10 bps) + effortUnits × 5 stroops)`.
- Live network-fee estimate from Pi Mainnet Horizon `/fee_stats`, preferring p95, then p50, then ledger base fee. The shared data cache is 15 seconds and a live quote is labelled with a 20-second validity window.
- When Horizon is unavailable, the estimator displays the requested 100,000-stroop / 0.0100000-Pi fallback with an explicit **not live** status; no route recommendation is produced from fallback data.
- For a live quote, network fee ratio is computed in integer basis points. At or below 500 bps (5%) the estimator suggests a single Pioneer-confirmed U2A payment. Above 500 bps it suggests reusing already-existing PFO utility credit or deferring the standalone Pi payment.
- The wallet panel shows service value, draft adaptive service fee, separate estimated network fee, the estimate basis, Horizon ledger reference and expiry, and the illustrative total.
- `POST /api/quote-and-execute` supports quote mode only. `action: "execute"` returns HTTP 409 before any payment or database call.

## Existing financial architecture

Do not create the proposed `wallets` and `ledger_entries` tables as a parallel Pi balance system:

- `public.user_wallets` stores PFO internal utility credits and FPO-related internal accounting fields. These are not withdrawable Pi balances.
- `public.pi_economy_ledger` is the existing PFO utility-action ledger.
- `private.pi_financial_transactions` and `private.pi_financial_entries` are the append-only double-entry journal for server-verified completed U2A receipts. They store positive integer stroops plus debit/credit sides, enforce two balanced entries, and are not spendable wallet balances.
- Existing Pi subscription and service payment-intent ledgers carry server-owned payment IDs, transaction IDs, networks, fixed tariffs and entitlements. They must remain the source of truth for actual completed payments.

The latest read-only Mainnet schema/count audit found 22 internal `user_wallets` rows, 0 `pi_economy_ledger` rows, 17 private Pi financial transactions and 34 private journal entries, 17 subscription-payment rows, 25 subscription intents and 14 entitlements. No Pioneer identifiers, payment IDs, transaction IDs, wallet addresses or balances were copied into this document.

## Why no batch-settlement worker or settlement migration is enabled

Pi's documented U2A flow is per payment: `Pi.createPayment` starts the user flow, the backend approves the specific payment, the Pioneer confirms/signs in Pi Browser, and the backend completes the same payment with its txid. That flow does not provide a supported application API for combining separate Pioneers' payments into one new on-chain settlement transaction.

Pi documentation describes A2U as a separate server-initiated payout flow. A2U requires a distinct approved Outgoing Wallet; Mainnet availability is restricted to selected apps, and must be confirmed for this exact app. It is not the Incoming Multisig wallet, not the Pioneer wallet, and not a way to consolidate U2A receipts.

Accordingly this release does **not**:
- create Pi-denominated user balances or promise withdrawals;
- charge the draft adaptive fee or alter Link Sentinel/Premium tariffs;
- create an `ACCUMULATING` batch, lock Pioneer Pi, sign transactions, execute A2U, or transfer from a treasury;
- create a cron worker, new wallet tables, new financial journal tables, or migrations;
- modify existing payments, entitlements, receipts, U2A wallet configuration or any Mainnet secrets.

The existing private journal's receipt writer already has a unique (network, payment_id) and (network, txid) boundary, row-level locking on idempotent retries, append-only protection, and deferred balance assertions. New balance-changing functionality must extend that audited model only after an approved custody/withdrawal architecture exists; it must not reinterpret the current receipt journal as customer funds held in custody.

## Future release prerequisites

Before implementing real fee collection, a batch worker, a new ledger, or any A2U payout, obtain explicit Pi Developer Portal confirmation for this app's exact capabilities and wallet permissions; specify the actual goods/services purchased by the fee; define who owns and holds the funds; obtain independent legal/compliance review; specify wallet signing/custody and recovery; and prove a reconciliation design in an isolated environment. All real U2A transactions must retain per-payment Pi SDK approval, Pioneer confirmation and server completion. The final network fee shown by Pi Wallet remains authoritative.
