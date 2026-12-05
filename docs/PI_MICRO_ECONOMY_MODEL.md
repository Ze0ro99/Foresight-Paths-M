# Pi Micro-Economy Model — Pi UID Ledger Preview

## Fixed unit scale

- 1 Pi = 10,000,000 Stroops.
- 1 Pi = 10,000 FPO.
- 1 FPO = 10,000 PFOs.
- 1 Pi = 100,000,000 PFOs.
- All amounts are represented as integer PFOs, integer Stroops, or bounded fixed-scale FPO decimals. Floating-point arithmetic is not used for settlement math.
- FPO burn basis points are fixed at zero (FPO_BURN_BPS = 0).

## PFOs and creator earnings

PFOs are internal application utility credits. They are not Pi and are not transferable or withdrawable as FPO. A utility action debits integer PFOs from the user's Pi-UID wallet. A rental consumes and permanently burns the renter's PFOs in the internal accounting ledger.

A creator's rental share is recorded separately as fpo_redeemable_earnings, denominated in FPO with eight decimal places. It is not a PFO balance and is not currently withdrawable or minted on-chain. Reward approvals are tracked independently in approved_prizes_rewards.

The accounting formula is:

Claimable_Mainnet_FPO(creator) = Verified_Rental_FPO_Earnings(creator) + Approved_Prizes_Rewards(creator)

The wallet summary returns this sum as claimable_mainnet_fpo, while fpo_minting_enabled=false and withdrawal_enabled=false until a separately reviewed FPO asset/issuer and release process exist.

## Rental fee order and four-way split

The rental RPC reads the published listing and its PFO price from the database; callers cannot submit an arbitrary creator identity, price, or creator share. The default creator share is 70% (7,000 bps), configurable by the listing owner from 0–100%.

1. The renter is charged the listing's exact integer PFO price.
2. The creator share is credited to the creator's FPO-denominated rental earnings.
3. Only the remaining platform fee is split equally into four FPO-equivalent treasury accounting buckets:
   - 25% Operations / Compute / Gas Subsidy.
   - 25% Permanently Locked Liquidity allocation.
   - 25% Community Rewards / Contests / Bounties.
   - 25% R&D / Development Treasury.

For a 10,000 PFO rental (1 FPO) with a 70% creator share, the creator earns 0.7 FPO and the remaining 0.3 FPO is accounted as 0.075 FPO per treasury bucket. The “locked liquidity” amount is an internal allocation label only; it is not represented as an on-chain locked balance.

Utility-action charges are allocated in the same four equal quarters. The amount is accounted in FPO-equivalent treasury units; PFOs are burned from the internal balance. total_fpo_burned is constrained to zero.

## Atomicity, identity, and access controls

- Wallet identity is pi_uid TEXT, matching the identity verified through the Pi Platform API. This schema deliberately does not assume that Pioneer identities are auth.users UUIDs.
- process_utility_action and process_marketplace_rental reserve a unique (pi_uid, idempotency_key) ledger row before mutating balances. Replays return the prior settlement; reusing a key for a different action/listing is rejected.
- Marketplace rental price and creator share are read under row locks from the published listing and agent_marketplace_pfo_pricing.
- Renter PFO debit, creator FPO earnings, treasury distribution, burn counters, and ledger settlement occur in a single Postgres transaction.
- SECURITY DEFINER RPCs use an empty search path and fully schema-qualified table references.
- RLS is enabled on wallets, treasury, economy ledger, reward approvals, and PFO pricing. Client roles receive no direct read or mutation grants. The Edge Function first verifies the Pi access token and invokes the RPC using its server-only service role.
- Creator rewards require an explicit approval reference, reward kind, approver identity, and idempotency key. Service-role access remains the trust boundary.

## What is not live yet

This migration is a proposed production schema and is not applied to the live Supabase project. The current marketplace is still PI/Stroops-priced and rental is preview_only; no live PFO balances, purchases, rentals, or entitlements have been activated by this branch.

There is no end-user PFO top-up path in this change. Any future purchase/grant adapter must be tied to a verified and completed Pi transaction or an independently approved reward, then audited separately. The FPO token contract, issuer, asset code, total supply, trustlines, mint authority, treasury custody, and legal controls must be reviewed before enabling FPO claims or withdrawals.

Real Pi U2A checkout, A2U withdrawals, automatic renewals, wallet signing, AMM settlement, and x402 are not enabled by this model. Real Pi payments must remain behind their existing independent approval gates and pass a full Pi Browser end-to-end test first.


## Versioned marketplace pricing and runtime access

PFO pricing is kept separate from the legacy Pi/Stroops compatibility column. Each publication writes a version-specific record to agent_marketplace_pfo_pricing_history, and the rental entitlement records the listing version and price that were purchased. Existing PI/Stroops listings are not automatically converted; a creator must republish with an explicit FPO/PFO price.

A rental is accepted only when:
- The creator has a declared ownership record for the agent.
- The creator explicitly grants the third_party_rental permission.
- The listing is published and the PFO price is enabled.
- The renter has enough PFO balance.
- The listing is not the renter's own listing.

PFO settlement and entitlement creation occur in the same Postgres transaction. A per_run entitlement permits one run. weekly and monthly entitlements remain valid for 7 and 30 days. The run endpoint rechecks the creator's current permission, verifies the same listing version and an explicitly Mainnet-enabled read-only prototype/demo template, and atomically consumes a per_run entitlement before writing a simulation run. Revoking creator permission or publishing a new listing version stops the old entitlement from running; that does not automatically refund PFOs.

Active entitlement receipts are reloaded after sign-in. The runtime does not expose the creator's private mission or source definition to the renter. Only the published capability metadata and a bounded read-only analysis are exposed.

## Approved internal PFO awards

The service-only grant_approved_pfos_reward RPC can credit internal PFO awards against a unique approval reference, approver identity, reward category, and idempotency key. It is not exposed to the browser and does not issue FPO. The PFO purchase path through completed Pi U2A payments has deliberately not been connected while real payment approval and Pi Browser end-to-end testing remain pending.

## Remaining integration gates

- process_utility_action is present as an atomic/idempotent ledger RPC, but agent creation, contract drafting, and analysis actions do not yet charge it. The platform owner must approve a PFO cost schedule/compute-unit price model before wiring those charges; this branch does not invent per-action fees.
- No public PFO top-up API exists. Credits can only come from a separately approved service-side internal award until the Pi U2A purchase flow is enabled.
- No FPO token minting, issuer, trustline, transfer or withdrawal operation is enabled.
- The SQL migration is proposed for review and has not been applied to production Supabase.
