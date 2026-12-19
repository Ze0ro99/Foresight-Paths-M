-- Bounded Mainnet operational retention.
-- Preserve every chain transaction/operation referenced by a Pi subscription payment
-- or payment intent so historical receipt provenance remains verifiable.
-- This migration never touches subscription, entitlement, wallet, or financial tables.

create or replace function public.prune_operational_chain_window()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cutoff timestamptz := pg_catalog.now() - interval '48 hours';
  v_operations bigint := 0;
  v_transactions bigint := 0;
  v_ledgers bigint := 0;
  v_cron_runs bigint := 0;
begin
  -- Delete oldest operational pages in bounded batches. Repeated scheduled runs
  -- drain the initial backlog without taking one long, million-row transaction.
  with candidates as (
    select o.ctid
    from public.pi_chain_operations o
    where o.created_at < v_cutoff
      and not exists (
        select 1 from public.pi_subscription_payments p
        where p.txid is not null
          and pg_catalog.lower(p.txid) = pg_catalog.lower(o.transaction_hash)
      )
      and not exists (
        select 1 from public.pi_subscription_payment_intents i
        where i.txid is not null
          and pg_catalog.lower(i.txid) = pg_catalog.lower(o.transaction_hash)
      )
    order by o.created_at
    limit 50000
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
      and not exists (
        select 1 from public.pi_subscription_payments p
        where p.txid is not null
          and pg_catalog.lower(p.txid) = pg_catalog.lower(t.hash)
      )
      and not exists (
        select 1 from public.pi_subscription_payment_intents i
        where i.txid is not null
          and pg_catalog.lower(i.txid) = pg_catalog.lower(t.hash)
      )
    order by t.created_at
    limit 50000
    for update skip locked
  )
  delete from public.pi_chain_transactions t
  using candidates c
  where t.ctid = c.ctid;
  get diagnostics v_transactions = row_count;

  -- Keep the latest five closed-ledger records in addition to the rolling 48h.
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
    order by l.closed_at
    limit 10000
    for update skip locked
  )
  delete from public.pi_chain_ledgers l
  using candidates c
  where l.ctid = c.ctid;
  get diagnostics v_ledgers = row_count;

  -- pg_cron history is operational telemetry, not application/payment evidence.
  with candidates as (
    select d.ctid
    from cron.job_run_details d
    where d.start_time < pg_catalog.now() - interval '7 days'
    order by d.start_time
    limit 10000
    for update skip locked
  )
  delete from cron.job_run_details d
  using candidates c
  where d.ctid = c.ctid;
  get diagnostics v_cron_runs = row_count;

  return pg_catalog.jsonb_build_object(
    'cutoff_48h_utc', v_cutoff,
    'operations_deleted', v_operations,
    'transactions_deleted', v_transactions,
    'ledgers_deleted', v_ledgers,
    'cron_run_details_deleted', v_cron_runs
  );
end
$function$;

revoke all on function public.prune_operational_chain_window() from public, anon, authenticated;
grant execute on function public.prune_operational_chain_window() to service_role;

comment on function public.prune_operational_chain_window() is
  'Deletes bounded old Pi chain operational rows while preserving hashes referenced by all Pi subscription payments/intents; retains 48h plus latest five ledgers and seven days of pg_cron run history.';

do $schedule$
declare
  v_jobid bigint;
begin
  for v_jobid in
    select jobid from cron.job where jobname = 'prune-mainnet-operational-chain-window'
  loop
    perform cron.unschedule(v_jobid);
  end loop;

  perform cron.schedule(
    'prune-mainnet-operational-chain-window',
    '*/5 * * * *',
    'select public.prune_operational_chain_window();'
  );
end
$schedule$;
