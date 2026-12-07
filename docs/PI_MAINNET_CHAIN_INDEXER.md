# Pi Mainnet Chain Indexer and Intelligence

Last updated: 2026-12-07

## Purpose

The indexer reads public Pi Mainnet chain data from the official Pi Horizon endpoint and builds a bounded, read-only observation layer for the Foresight Paths Command Center. It does not submit transactions, sign envelopes, move funds, or deploy contracts.

**Live source:** `https://api.mainnet.minepi.com`

Endpoints used:

- `GET /ledgers?order=desc&limit=20`
- `GET /transactions?order=...&limit=200[&cursor=...]`
- `GET /operations?order=...&limit=200[&cursor=...]`

Horizon pagination uses an opaque `paging_token` cursor and an explicit ascending/descending order. Page sizes are capped at 200. The first bootstrap starts with the most recent page for each global stream; subsequent invocations resume from the stored cursor and read forward. The index is therefore a recent rolling baseline followed by incremental updates, not a full historical backfill.

## Production components

- Supabase Edge Function: `pi-mainnet-indexer`
- Function authentication: platform JWT verification is disabled for this endpoint, but the handler validates the incoming `apikey` against the project's configured publishable-key allowlist. The elevated Supabase secret is read only inside the function.
- Schedule: `foresight-pi-mainnet-indexer`, every minute.
- Retention job: `prune-pi-mainnet-chain-index`, every five minutes.
- Public read API: `GET /api/pi/mainnet-intelligence`
- UI: `/portals/command-center`

The indexer claims a database slot before each run, with a minimum 45-second interval. Each stream processes at most four pages per invocation, then resumes on a later run.

## Stored data

- `pi_mainnet_ledgers`: sequence, hash, previous hash, close time, protocol, transaction/operation counts, and base fee.
- `pi_mainnet_transactions`: transaction hash, paging token, ledger sequence, timestamp, source address, fee, operation count, success state, and memo hash/type.
- `pi_mainnet_operations`: paging token, transaction hash, operation type, source/from/to/destination accounts where supplied, asset metadata, amount, and a bounded allowlist of operation details.
- `pi_mainnet_analysis_snapshots`: periodic rolling-window summaries.
- `pi_mainnet_proposals`: evidence-linked, review-required agent and smart-contract drafts.
- `pi_mainnet_sync_state`: cursors, run health, and cumulative record counters. This table is not publicly readable.

Raw transaction, operation, and ledger rows are retained for two hours. Analysis snapshots are retained for seven days. The sync state and cumulative counters survive raw-record cleanup.

Raw XDR envelopes, ledger XDR, signatures, transaction result XDR, and raw memo contents are not persisted. Memo text is hashed before persistence. Account addresses are public pseudonymous chain identifiers; they do not establish a real-world identity, beneficial owner, or payment purpose.

## Analysis semantics and coverage

The summary reports a rolling two-hour window of records that are actually indexed and retained. It is not a complete network-wide two-hour total, not a complete 24-hour total, and not a historical archive.

Fields include:

- Latest indexed ledger sequence and protocol version.
- Ledger-reported successful and failed transaction counts for the retained ledger window.
- Observed indexed transaction and operation record counts.
- Native-Pi payment operation count and the amount summed over indexed native payment operations.
- Observed operation-type distribution, transaction fees, and distinct public account identifiers.

The application and dashboard must keep the words **observed**, **indexed**, **sample**, and **rolling two-hour window** visible near these metrics. Do not relabel the sample as network-wide totals.

## Proposal generation

When the index reaches its minimum observation threshold (at least 25 indexed transactions and 25 operations), it upserts two deterministic evidence-bound drafts:

1. **Pi Mainnet Transaction & Flow Watcher** — a read-only observer that deduplicates public records, classifies operations, aggregates payment-flow indicators, and raises evidence-linked review items. It must not sign, submit, move assets, execute contracts, or infer real-world identities.
2. **Pi Merchant Escrow & Delivery Milestone Blueprint** — a non-executable concept specification for buyer/seller escrow, delivery commitment, disputes, release, and refund invariants. Observed payment operations are only a reason to consider a utility; they do not prove a merchant purchase, escrow, delivery, or the intent of any address.

Both proposals are marked `review_required`. The agent is `draft_only`; the contract is `executable=false`; `testnet_enabled=false` and `mainnet_enabled=false` for both. Human review is required before any Testnet validation or implementation.

## Smart-contract deployment boundary

Pi's published RPC announcement states that the RPC server is currently available on Testnet and that Mainnet availability is planned after Pi evaluates Testnet performance and reliability. The current Mainnet indexer therefore creates specifications only; it does not attempt to build, simulate, sign, or deploy Soroban transactions on Mainnet.

Before enabling a contract pipeline, verify an official Pi Mainnet RPC endpoint and supported SDK/XDR version, obtain Pi-specific compatibility evidence, run Testnet simulation/regression tests, commission an independent contract security review, and add explicit release authorization and wallet controls.

## Operational checks

Run from the production Supabase project:

```sql
select * from public.pi_mainnet_sync_state where id = 1;

select sequence, protocol_version, closed_at
from public.pi_mainnet_ledgers
order by sequence desc
limit 5;

select proposal_type, title, status, deployment_gate, runtime_mode,
       testnet_enabled, mainnet_enabled, draft_spec
from public.pi_mainnet_proposals
order by created_at desc;
```

Inspect scheduled jobs and recent execution outcomes:

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname in ('foresight-pi-mainnet-indexer', 'prune-pi-mainnet-chain-index');

select jobid, status, return_message, start_time, end_time
from cron.job_run_details
where jobid in (
  select jobid from cron.job
  where jobname in ('foresight-pi-mainnet-indexer', 'prune-pi-mainnet-chain-index')
)
order by start_time desc
limit 20;
```

## References

- Pi Network, [Pi Testnet RPC Server Released: Enabling Scalable Smart Contract Development](https://minepi.com/blog/rpc-server/) — RPC is presently described as Testnet-only; Mainnet is a later availability gate.
- Stellar Developers, [Horizon pagination arguments](https://developers.stellar.org/docs/data/apis/horizon/api-reference/structure/pagination/page-arguments) — cursor, order, and page-size semantics.
- Pi Mainnet Horizon: [https://api.mainnet.minepi.com](https://api.mainnet.minepi.com)
