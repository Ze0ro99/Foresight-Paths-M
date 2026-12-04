# Pi Micro-Economy Model — Preview Ledger Only

## Unit scale
- 1 Pi = 10,000,000 Stroops (network precision).
- 1 Pi = 10,000 FPO (proposed ecosystem scale).
- 1 FPO = 10,000 PFOs (internal utility points).
- 1 Pi = 100,000,000 PFOs.
- 1 PFO = 0.00000001 Pi equivalent; quote math uses integer units only.

## Internal points and creator rental
PFOs are application-only utility units. They are non-redeemable directly and cannot be withdrawn or converted by ordinary users into FPO tokens. Rental quotes show FPO prices; payment with PFOs is represented as a simulated internal ledger charge. PFOs consumed in rental are recorded as burned in the internal accounting supply counter. The creator's configured net royalty is credited to a separate FPO-denominated entitlement ledger. This is only an accounting entitlement, not a live Pi payout, FPO mint, transferable token, or promise of redemption.

A marketplace listing may be rented more than once. Each rental request must supply its own 8–160 character idempotency key. The listing ID and the request key are stored separately. A replay with the same renter, creator, listing, price and creator share returns the prior settlement without charging again; reusing the key with different rental parameters is rejected. The reservation and all balance/ledger mutations occur in one database transaction.

## Fee recycling
Every modeled platform fee is allocated in four equal 25% buckets:
1. ops_subsidy_pool
2. locked_liquidity_vault
3. community_rewards_pool
4. development_treasury_pool

Integer remainders are assigned deterministically from bucket one onward so the bucket sum exactly equals the fee. FPO burn rate is zero. This model does not assert that any liquidity is locked, any token is minted, or any reward is paid on-chain.

## Mainnet safety and deployment status
This is quote/simulation/accounting logic only. Pi payments, FPO minting, transfers, withdrawals, AMM swaps, wallet signing and Horizon settlement are not enabled by this module. Real Pi payments remain behind the existing Pi SDK and server-side payment verification flow and must be separately approved, configured, tested in Pi Browser, and audited. Mainnet payment code requires explicit enablement, confirmed Mainnet/Incoming Multisig approval, both payment-intent and entitlement ledger gates, a verified app-wallet public address, a server-only Pi API key, and a live Supabase readiness check. Treasury and rental RPCs are service-role only with RLS blocking client balance mutations.

## Economic assumptions requiring owner approval
The 80% public/DEX liquidity and 20% founder supply allocation, creator royalty percentage, and any future liquidity lock or token issuance are policy assumptions—not proof of an existing FPO Mainnet asset or enforceable tokenomics. Confirm token issuer, asset code, supply, trustlines, distribution wallets and legal/operational controls before enabling real claims.
