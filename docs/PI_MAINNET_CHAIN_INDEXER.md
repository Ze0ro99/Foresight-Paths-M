# Pi Mainnet Chain Observatory

## Scope

This feature reads public Pi Mainnet Horizon ledger data. It indexes recent transactions, operations, and closed ledgers into Supabase, then incrementally follows Horizon paging tokens. The first run seeds the latest 100 records for each transaction/operation stream; it does not backfill the full chain history.

Source: `https://api.mainnet.minepi.com` (network passphrase: Pi Network).

## Data model

- `pi_chain_ledgers`: recent closed-ledger metadata and protocol/fee fields.
- `pi_chain_transactions`: transaction hashes, paging tokens, ledger, timestamp, source account, success state, charged fee, and operation count.
- `pi_chain_operations`: operation type, source/from/to accounts, native/issued asset metadata, amount, ledger reference and transaction hash.
- `pi_chain_sync_state`: per-stream cursor and refresh diagnostics.
- `pi_chain_activity_windows`: read-only SQL analytics for 15-minute, 1-hour and 24-hour windows.
- `pi_chain_proposals`: evidence-linked, daily agent/contract proposal drafts.

Transaction envelopes, XDR, signatures, secret keys, and memo contents are not stored. Public account addresses and operation metadata are already visible on the public chain; the UI shortens account addresses.

## Runtime

Supabase Edge Function: `pi-mainnet-indexer`

Cron schedule: every minute, via `pg_cron` + `pg_net`. The invocation secret is generated server-side and stored in Supabase Vault as `pi_mainnet_indexer_cron_secret`. The existing project URL and publishable key remain in Vault. Do not copy Vault values into repository files, Vercel client variables, or chat.

The function verifies both the project publishable API key and the Vault-backed scheduler credential via a service-role-only RPC. A lease prevents concurrent runs. Upserts are idempotent, and each page cursor is committed only after its rows have been persisted. The function processes at most two pages of 100 records per stream on each invocation.

## Analytics and proposals

The SQL views compute recent transaction/operation counts, native payment volume, unique senders/receivers, and claimable-balance activity. A service-role-only function upserts daily drafts based on those observed metrics.

Generated proposal types:
- Read-only agent: payment-flow monitoring and claimable-balance monitoring.
- Smart-contract specification: payment receipt/entitlement lifecycle design.

These are draft research artifacts, not executable agents or deployed contracts. Confidence values are low preliminary review indicators, not calibrated probabilities. Execution, Testnet deployment, Mainnet deployment, transfers and wallet signing remain disabled.

## Operational limitations

- The initial seed is a recent-window snapshot, not a complete historical archive.
- Horizon is an indexed public API, not a Pi validator run by this application. Supabase/Vercel provide off-chain indexing and analysis.
- The live Pi Horizon root observed during implementation reports protocol 28. The root did not expose a Soroban RPC URL. A protocol version alone is not proof that the application can deploy Mainnet contracts.
- This indexer never submits, signs, approves or modifies blockchain transactions.
- API route: `/api/pi/mainnet-activity`.
- Portal: `/portals/pi-mainnet-observatory`.
