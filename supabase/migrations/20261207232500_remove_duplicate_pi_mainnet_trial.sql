-- Remove the unused parallel pi_mainnet_* trial schema.
-- The canonical production indexer uses pi_chain_* and the
-- pi-mainnet-chain-indexer cron job; keep that canonical pipeline intact.

drop function if exists public.pi_mainnet_compute_summary();
drop function if exists public.claim_pi_mainnet_indexer_slot(integer);

delete from public.source_registry
where source_key = 'pi-mainnet-horizon';

drop table if exists public.pi_mainnet_analysis_snapshots;
drop table if exists public.pi_mainnet_proposals;
drop table if exists public.pi_mainnet_operations;
drop table if exists public.pi_mainnet_transactions;
drop table if exists public.pi_mainnet_ledgers;
drop table if exists public.pi_mainnet_sync_state;
