# Dynamic Pi Network Fee Estimates

## Runtime behavior

- The server reads Pi Mainnet Horizon `/fee_stats` and uses the latest available conservative estimate: p95, falling back to p50 and then the ledger base fee.
- The Horizon response is shared through the Next.js data cache for at most 10 seconds.
- `POST /api/fees/quote` returns a server timestamp, a 20-second quote-validity window, the source ledger, estimate basis and a separate wallet-outlay estimate.
- Link Sentinel refreshes on first render, every 15 seconds, when the page becomes visible again, and immediately before a new U2A checkout. An unavailable or expired quote prevents a new Link Sentinel payment attempt; already-purchased credits remain usable.
- Premium refreshes on first render, every 15 seconds, when the screen returns to the foreground, and immediately before opening Pi Wallet. A missing telemetry estimate does not disable the platform's own wallet quote.

## Payment invariants

- Link Sentinel remains **0.00003 Pi / 300 stroops** per new inspection. Premium remains **0.0001 Pi / 1,000 stroops** for 30 days.
- The displayed total is a planning estimate: service amount plus estimated network fee. The estimate is not reserved, charged, or added to the U2A payment amount.
- `Pi.createPayment` receives only the published service amount, memo and metadata. Pi Wallet shows the actual network fee and remains the final authority immediately before Pioneer confirmation.
- The estimator does not override protocol fees, split payments, sign transactions, or create an automatic top-up.
- The adaptive service-fee estimator in `POST /api/payments/quote` remains quote-only. Client-supplied effort is untrusted and does not alter payable service tariffs.

## Current Mainnet release boundary — 2026-12-28

- The quote implementation is present in the current `main` source and the current Vercel Production deployment. The earlier statement that all changes remained only in a draft PR/Preview is superseded.
- `POST /api/fees/quote` is a preview endpoint. It fetches public Pi Mainnet Horizon fee statistics and returns a separate estimated network charge; it does not call the Pi SDK, approve/complete a payment, write a ledger row, or grant an entitlement.
- `POST /api/payments/quote` calculates an adaptive service-fee preview and returns a quote identifier and expiry. It is not a signed payment instruction or an authorization to collect a fee.
- Both estimates must remain separate from the service price. The Mainnet Worker configuration currently reports `PLATFORM_FEE_BPS=0`; no automatic platform surcharge is enabled.
- Existing service prices remain unchanged. The dynamic network-fee estimate is not an adaptive change to the underlying Link Sentinel or Premium tariff.
- Production health currently reports restricted mode. Payment processing and subscriptions remain disabled while the payment-intent and entitlement gates remain false and subscription maintenance remains enabled.
- A successful fee quote is not evidence that checkout, the user's Pi Browser session, or server-side payment completion has passed acceptance. Do not enable payment gates based on a quote response alone.

## Validation still required

- Confirm the quote display and refresh behavior in a real Pi Browser session without submitting a payment.
- Exercise expired and unavailable Horizon quotes against controlled fixtures; confirm that new checkout stays blocked while already-purchased credits remain usable.
- Keep service-price changes, any nonzero platform fee, and any automatic billing behavior behind explicit owner-approved pricing and payment acceptance.