-- Foresight Paths Mainnet load / recovery watch
-- READ-ONLY diagnostics for PostgreSQL 17.
-- Run against Mainnet project zbnhrfndkonltgvwsiev using the approved SQL
-- connection. This file intentionally contains SELECT statements only.
--
-- DO NOT append INSERT/UPDATE/DELETE, DDL, VACUUM, REINDEX, calls to
-- SECURITY DEFINER functions, pg_cron mutations, or migration commands.
-- Record timestamp + counters on each observation; compare WAL byte deltas
-- over a measured interval. WAL directory size is not the same as physical
-- free disk. Ask Supabase support for a physical disk headroom measurement.
--
-- If a query fails due to permissions, record it as unavailable. Do not
-- work around the restriction by elevating grants or changing RLS.

-- 1) Connection and database size.
select
  now() as checked_at,
  current_database() as database_name,
  current_setting('server_version') as server_version,
  pg_is_in_recovery() as in_recovery,
  current_setting('transaction_read_only') as transaction_read_only,
  pg_database_size(current_database()) as database_bytes,
  pg_size_pretty(pg_database_size(current_database())) as database_size;

-- 2) Current WAL directory footprint (not physical disk-free space).
select
  coalesce(sum(size), 0)::bigint as wal_directory_bytes,
  pg_size_pretty(coalesce(sum(size), 0)::bigint) as wal_directory_size,
  count(*)::bigint as wal_file_count
from pg_ls_waldir();

-- 3) WAL generation counters. Save wal_bytes + stats_reset for rate comparisons.
select
  now() as observed_at,
  stats_reset,
  wal_records,
  wal_fpi,
  wal_bytes,
  wal_buffers_full
from pg_stat_wal;

-- 4) Top statement-level WAL producers. This is cumulative since statistics
-- were reset; it does not identify the job responsible for each invocation.
select
  queryid,
  calls,
  rows,
  wal_bytes,
  shared_blks_dirtied,
  round(total_exec_time::numeric, 2) as total_exec_ms,
  round(mean_exec_time::numeric, 2) as mean_exec_ms,
  left(regexp_replace(query, '\s+', ' ', 'g'), 300) as normalized_query
from pg_stat_statements
where wal_bytes > 0
order by wal_bytes desc
limit 25;

-- 5) Current application-owned schedules. Review active flags and intervals.
select
  jobid,
  jobname,
  schedule,
  active
from cron.job
where jobname = any(array[
  'pi-mainnet-chain-indexer',
  'pi-mainnet-public-24h-overview-refresh',
  'foresight-mainnet-news-refresh',
  'foresight-mainnet-cisa-kev-refresh',
  'foresight-mainnet-hazard-refresh',
  'prune-mainnet-operational-chain-window',
  'prune-pi-user-analysis-history'
])
order by jobname;

-- 6) Recent schedule outcomes and cumulative runtime for the last two hours.
select
  jobid,
  status,
  count(*)::bigint as runs,
  round(sum(extract(epoch from (end_time - start_time)))::numeric, 3)
    as total_runtime_seconds,
  max(end_time) as latest_finish,
  count(*) filter (where status <> 'succeeded')::bigint as failures
from cron.job_run_details
where start_time >= now() - interval '2 hours'
group by jobid, status
order by jobid, status;

-- 7) Table churn and autovacuum activity for high-value data relations.
select
  schemaname,
  relname,
  n_live_tup,
  n_dead_tup,
  n_tup_ins,
  n_tup_upd,
  n_tup_del,
  last_autovacuum,
  autovacuum_count,
  last_autoanalyze
from pg_stat_user_tables
where (schemaname, relname) in (
  ('public', 'pi_chain_operations'),
  ('public', 'pi_chain_transactions'),
  ('public', 'pi_chain_ledgers'),
  ('public', 'pi_subscription_payments'),
  ('public', 'pi_subscription_payment_intents'),
  ('public', 'pi_subscription_entitlements'),
  ('private', 'pi_financial_transactions'),
  ('private', 'pi_financial_entries'),
  ('public', 'news_items'),
  ('public', 'hazard_events'),
  ('public', 'cisa_kev_items'),
  ('public', 'agent_catalog_templates')
)
order by n_tup_del desc;

-- 8) Largest ordinary tables by total relation footprint.
select
  n.nspname as schema_name,
  c.relname as table_name,
  pg_total_relation_size(c.oid) as total_bytes,
  pg_size_pretty(pg_total_relation_size(c.oid)) as total_size
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r'
  and n.nspname in ('public', 'private')
order by pg_total_relation_size(c.oid) desc
limit 30;

-- 9) Canonical subscription receipts: aggregate uniqueness / null checks.
select
  count(*)::bigint as payment_rows,
  count(distinct payment_id)::bigint as distinct_payment_ids,
  count(*) filter (
    where payment_id is null or btrim(payment_id) = ''
  )::bigint as missing_payment_ids,
  count(distinct txid)::bigint as distinct_txids,
  count(*) filter (
    where txid is null or btrim(txid) = ''
  )::bigint as missing_txids,
  count(distinct owner_pi_uid)::bigint as distinct_owners
from public.pi_subscription_payments;

-- 10) Entitlement-to-payment references. This is aggregate-only; no UIDs exposed.
select
  count(*)::bigint as entitlement_rows,
  count(distinct e.owner_pi_uid)::bigint as distinct_owners,
  count(*) filter (where e.expires_at > now())::bigint as unexpired_rows,
  count(*) filter (
    where e.last_payment_id is not null and p.payment_id is not null
  )::bigint as matched_last_payment,
  count(*) filter (
    where e.last_payment_id is not null and p.payment_id is null
  )::bigint as unmatched_last_payment
from public.pi_subscription_entitlements e
left join public.pi_subscription_payments p
  on p.payment_id = e.last_payment_id;

-- 11) Match completed subscription payments to the private financial ledger.
select
  count(*)::bigint as payments,
  count(*) filter (
    where f.payment_id is not null and f.txid = p.txid
  )::bigint as matched_payment_and_txid,
  count(*) filter (
    where p.payment_id is not null and f.payment_id is null
  )::bigint as unmatched_private_ledger
from public.pi_subscription_payments p
left join private.pi_financial_transactions f
  on f.payment_id = p.payment_id;

-- 12) Financial journal balance by transaction group.
select
  count(*)::bigint as transaction_groups,
  count(*) filter (
    where debit_stroops <> credit_stroops
  )::bigint as unbalanced_groups,
  sum(debit_stroops)::numeric as total_debit_stroops,
  sum(credit_stroops)::numeric as total_credit_stroops
from (
  select
    transaction_id,
    coalesce(sum(amount_stroops) filter (where side = 'debit'), 0)::numeric
      as debit_stroops,
    coalesce(sum(amount_stroops) filter (where side = 'credit'), 0)::numeric
      as credit_stroops
  from private.pi_financial_entries
  group by transaction_id
) journal_groups;

-- 13) Payment intent states. "approved" is not a completed payment receipt.
select
  status,
  count(*)::bigint as intents,
  min(created_at) as oldest_created,
  max(created_at) as latest_created
from public.pi_subscription_payment_intents
group by status
order by status;

-- End of read-only diagnostics.
