# Dynamic Pi Network Fee Estimates

## Runtime behavior

- The server reads Pi Mainnet Horizon `/fee_stats` and uses the latest available conservative estimate: p95, falling back to p50 and then the ledger base fee.
- The Horizon response is shared through the Next.js data cache for at most 15 seconds.
- `POST /api/fees/quote` returns a server timestamp, a 20-second quote-validity window, the source ledger, estimate basis and a separate wallet-outlay estimate.
- Link Sentinel refreshes on first render, every 15 seconds, when the page becomes visible again, and immediately before a new U2A checkout. An unavailable or expired quote prevents a new Link Sentinel payment attempt; already-purchased credits remain usable.
- Premium refreshes on first render, every 15 seconds, when the screen returns to the foreground, and immediately before opening Pi Wallet. A missing telemetry estimate does not disable the platform's own wallet quote.

## Payment invariants

- Link Sentinel remains **0.00003 Pi / 300 stroops** per new inspection. Premium remains **0.0001 Pi / 1,000 stroops** for 30 days.
- The displayed total is a planning estimate: service amount plus estimated network fee. The estimate is not reserved, charged, or added to the U2A payment amount.
- `Pi.createPayment` receives only the published service amount, memo and metadata. Pi Wallet shows the actual network fee and remains the final authority immediately before Pioneer confirmation.
- The estimator does not override protocol fees, split payments, sign transactions, or create an automatic top-up.
- The adaptive service-fee estimator in `POST /api/payments/quote` remains quote-only. Client-supplied effort is untrusted and does not alter payable service tariffs.

## Release boundary

All changes remain in the draft GitHub pull request and isolated Preview. The production fee flags, Supabase, Cloudflare production D1 and production Worker were not changed. No Mainnet payment was initiated by the quote endpoint.
