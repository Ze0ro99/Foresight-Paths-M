# Generated Agent Catalogue & Hermes Rewards

## Catalogue

The migration seeds exactly 30,000 catalogue blueprints: 10,000 smart-contract agents, 10,000 Soroban contract drafts, and 10,000 defensive AI-agent blueprints. Each row has a bounded compute estimate, category, use cases, safety manifest, and an unapproved price placeholder.

These are generated, reusable **draft blueprints**, not 30,000 independent deployed runtimes. Contract entries have only a minimal Soroban scaffold and require a full security review, compile/test coverage, and network-specific approval before deployment. AI entries are read-only research blueprints. Every item has Testnet and Mainnet execution disabled by database constraints.

The public catalogue API is `GET /api/agent-catalog`. Query with `kind`, `q`, `limit` (1–50), and `offset` (bounded to 30,000). It returns draft mode and disabled network flags.

## Pricing and user installs

The compute pricing policy starts at `awaiting_owner_approval`, with no PFO rate set. Installation records are private service-role-managed drafts and are idempotent per Pi UID/template and request ID. No wallet debit is made by the catalogue installation RPC. Connect authenticated UI installation only after Pi UID verification and server-side route review.

## Hermes receipts

Hermes receipts use unique receipt IDs, a registered device public key, signed payloads, digest, timestamp window, per-device quotas, and idempotent storage. A device signature proves integrity/registration, **not independently measured compute**. Receipts are provisional pending an external attestation/evidence policy; the RPC records zero awarded PFOs.

The reward policy is disabled by default. The owner must approve:
- PFO reward rate per compute unit
- minimum eligible completed tasks for the three-month subscription award
- external evidence/anti-fraud policy and device attestation
- budget and rate caps

PFOs remain internal credits and are never withdrawable. FPO earnings remain a distinct future claimable balance. No Pi transfer, FPO mint, or A2U endpoint is introduced.

## In-app guide

`/guide` provides an app capability guide in English, Arabic, French, Indonesian, and Vietnamese. This initial assistant uses a safe topic router and reviewed localized content; it is not a live LLM, account-aware support bot, or transaction operator. It explains current app features, evidence uncertainty, catalogue draft status, Pi payment gates, and Hermes reward policy.

## Apply and validate

Apply this migration only to an isolated Supabase development project. Verify row counts, constraints, RLS, RPC authorization, and idempotency before considering production. Do not deploy the 30,000 rows to Production until the migration is reviewed and the storage/compute budget is approved.
