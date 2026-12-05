# Pi Micro-Economy — PFO Marketplace and Internal Credits

## Units and boundaries

- 1 Pi = 10,000,000 Stroops.
- 1 Pi = 10,000 FPO.
- 1 FPO = 10,000 PFOs.
- 1 Pi = 100,000,000 PFOs.
- This marketplace uses integer PFOs as internal application points. PFOs are not Pi, are not a Stellar asset, and are not transferable between wallets on-chain.
- FPO is a separate legacy accounting denomination. New marketplace creator earnings are **PFO accounting credits**, not FPO earnings. Existing FPO ledger fields are preserved for older records and independent future approvals.

## PFO marketplace pricing

Every eligible published agent listing has a pricing mode:

1. **Algorithmic (default):** the listing's current reference price is calculated server-side.
2. **Seller price:** the owner can choose a lower price, or up to 15% above the current reference. The database checks the cap on publication and again immediately before settlement. If the reference changes and the seller's saved amount would exceed 115%, the effective price is automatically clamped to the current 115% limit without taking the listing offline.

Default pricing parameters are stored in the singleton `marketplace_pricing_policy` row:
- Base: 100 PFOs per normalized workload unit.
- Demand: +25 basis points (0.25%) per distinct renter in the trailing 30 days.
- Maximum demand premium: 1,000 basis points (10%).
- Seller markup cap: 1,500 basis points (15%).

The reference is:

`ceil(base × normalized_workload_units × (1 + demand_premium))`

Workload is currently a bounded proxy based on the number of data records/sources processed in a successful read-only agent analysis. It is explicitly **not** a measurement of CPU cycles, energy, electricity, GPU time, or hardware performance. A missing/incomplete analysis does not write a workload metric. The demand measure is distinct renters over the previous 30 days. Re-pricing is performed when the catalogue is read, the owner views their active listings, the owner sets pricing, and before a rental debit. Price changes are written to an audit history.

This gives demand and verified platform workload a measured effect, while placing a 15% cap on a creator-selected premium. The platform's reference formula and parameters are service-side controlled, not supplied by a browser.

## Rental settlement and PFO accounting

A successful rental runs in one Postgres transaction:
1. Lock and re-evaluate the published listing's price.
2. Confirm the creator's ownership and third-party rental permission.
3. Debit the buyer's integer PFO balance.
4. Record the full buyer debit in the PFO burn counter.
5. Credit the creator's internal PFO accounting earnings.
6. Allocate the remaining platform fee to four PFO-denominated internal buckets.
7. Create the rental entitlement and write the ledger receipt.

Default creator share remains 70%; the listing owner can choose a value from 0% through 100%. The conversion used for creator-accounting presentation is 10,000 consumed PFO points = 1 internal PFO accounting unit. It is an accounting scale only; it does not mint a blockchain asset or create a claim to withdraw Pi. The remaining 30% platform share (at the 70% default) is split equally between four internal buckets: operations/compute, locked-liquidity allocation, community rewards, and research/development. Those are accounting allocations, not actual Stellar reserves or escrow.

PFO point balances are burned on marketplace use. Creator earnings are added to `user_wallets.pfo_accrued_earnings`; they are not added to `fpo_redeemable_earnings`. On-chain minting and withdrawals remain disabled. Existing FPO balances and historic FPO ledger entries are not converted or rewritten.

## Identity, access, and replay safety

- Wallet identity remains `pi_uid` (the verified Pi Platform identity), not `auth.users.id`.
- Service-role Edge Function calls authenticate the Pi access token before making database RPC calls.
- Database pricing, wallet, and settlement functions are `SECURITY DEFINER` with an empty search path and fully qualified objects. New pricing history and policy tables are service-role only.
- Rental requests use a unique idempotency key. Replays return the original settlement; reusing the key for another listing is rejected.
- A rental is not allowed for the creator's own listing. It requires a published PFO price and current third-party rental permission.
- The entitlement records the listing version and purchase price. The run endpoint re-checks creator permission, listing version, and read-only runtime eligibility.

## Current limits

- PFO top-up is not implemented in this release. Users cannot buy or transfer PFOs through the Pi checkout yet.
- Pi Mainnet U2A payment, A2U withdrawal, recurring billing, wallet seed handling, and FPO minting are not part of this migration.
- New rentals can only occur when a user has an internal PFO balance; no arbitrary top-up or free credit is inferred.
- Marketplace pricing currently covers user-owned eligible **agent listings**. The generated smart-contract catalogue contains draft templates, not deployed/user-owned contract assets. Contract sale/rental must not be advertised as live until ownership, source/version handling, audit, network deployment state, and a separate contract listing model are implemented.
- This migration file is a code change proposal until it is merged and applied to the target Supabase project. The PR and production database migration status must be checked separately.
