-- Mainnet disk recovery guard.
-- Applied to Production as migration 20261228155556.
-- Preserve every Pi chain record and disable the prior bulk-pruning schedule
-- until a full Supabase backup and isolated restore have been verified.
-- This migration intentionally performs no DELETE, VACUUM, REINDEX, UPDATE,
-- or table rewrite.

create or replace function public.prune_operational_chain_window()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return pg_catalog.jsonb_build_object(
    'status', 'paused_for_mainnet_recovery',
    'operations_deleted', 0,
    'transactions_deleted', 0,
    'ledgers_deleted', 0,
    'cron_run_details_deleted', 0,
    'reason', 'Retention is disabled until backup verification and record-level reconciliation are complete.'
  );
end
$function$;

revoke all on function public.prune_operational_chain_window()
  from public, anon, authenticated;
grant execute on function public.prune_operational_chain_window()
  to service_role;

comment on function public.prune_operational_chain_window() is
  'No-op recovery guard. Preserves all historical and verified Pi Mainnet chain records; retention may only be re-enabled after backup and evidence reconciliation.';

do $pause_retention$
declare
  v_jobid bigint;
begin
  if pg_catalog.to_regclass('cron.job') is null then
    return;
  end if;

  for v_jobid in execute
    'select jobid from cron.job where jobname = $1 or command ilike $2'
    using 'prune-mainnet-operational-chain-window', '%prune_operational_chain_window%'
  loop
    perform cron.unschedule(v_jobid);
  end loop;
end
$pause_retention$;
