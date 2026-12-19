-- Reduce retention worker memory/WAL pressure after the first large backlog pass.
-- Keep all payment-linked transaction hashes and matching operations.

create or replace function public.prune_operational_chain_window()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cutoff timestamptz := pg_catalog.now() - interval '48 hours';
  v_protected_hashes text[] := array[]::text[];
  v_operations bigint := 0;
  v_transactions bigint := 0;
  v_ledgers bigint := 0;
  v_cron_runs bigint := 0;
begin
  select pg_catalog.coalesce(pg_catalog.array_agg(distinct pg_catalog.lower(x.txid)), array[]::text[])
    into v_protected_hashes
  from (
    select p.txid from public.pi_subscription_payments p where p.txid is not null
    union
    select i.txid from public.pi_subscription_payment_intents i where i.txid is not null
  ) x;

  -- No ORDER BY: avoid allocating a large temporary sort file. Each invocation
  -- locks and removes a modest bounded group; SKIP LOCKED supports safe overlap.
  with candidates as (
    select o.ctid
    from public.pi_chain_operations o
    where o.created_at < v_cutoff
      and not (pg_catalog.lower(o.transaction_hash) = any(v_protected_hashes))
    limit 20000
    for update skip locked
  )
  delete from public.pi_chain_operations o
  using candidates c
  where o.ctid = c.ctid;
  get diagnostics v_operations = row_count;

  with candidates as (
    select t.ctid
    from public.pi_chain_transactions t
    where t.created_at < v_cutoff
      and not (pg_catalog.lower(t.hash) = any(v_protected_hashes))
    limit 20000
    for update skip locked
  )
  delete from public.pi_chain_transactions t
  using candidates c
  where t.ctid = c.ctid;
  get diagnostics v_transactions = row_count;

  with latest as (
    select l.sequence
    from public.pi_chain_ledgers l
    order by l.sequence desc
    limit 5
  ), candidates as (
    select l.ctid
    from public.pi_chain_ledgers l
    where l.closed_at < v_cutoff
      and not exists (select 1 from latest x where x.sequence = l.sequence)
    limit 2500
    for update skip locked
  )
  delete from public.pi_chain_ledgers l
  using candidates c
  where l.ctid = c.ctid;
  get diagnostics v_ledgers = row_count;

  with candidates as (
    select d.ctid
    from cron.job_run_details d
    where d.start_time < pg_catalog.now() - interval '7 days'
    limit 5000
    for update skip locked
  )
  delete from cron.job_run_details d
  using candidates c
  where d.ctid = c.ctid;
  get diagnostics v_cron_runs = row_count;

  return pg_catalog.jsonb_build_object(
    'cutoff_48h_utc', v_cutoff,
    'protected_payment_hashes', pg_catalog.cardinality(v_protected_hashes),
    'operations_deleted', v_operations,
    'transactions_deleted', v_transactions,
    'ledgers_deleted', v_ledgers,
    'cron_run_details_deleted', v_cron_runs
  );
end
$function$;

comment on function public.prune_operational_chain_window() is
  'Low-temp bounded 48h retention; no large candidate sort; protects all transaction hashes referenced by subscription payments/intents; keeps latest five ledgers and seven days cron history.';
