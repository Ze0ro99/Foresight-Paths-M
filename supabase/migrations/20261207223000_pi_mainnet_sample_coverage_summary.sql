
alter table public.pi_mainnet_sync_state
  add column if not exists indexing_started_at timestamptz;
update public.pi_mainnet_sync_state
set indexing_started_at = coalesce(indexing_started_at, last_run_started_at, now())
where id = 1;

create or replace function public.claim_pi_mainnet_indexer_slot(p_min_interval_seconds integer default 45)
returns boolean language plpgsql security invoker set search_path = ''
as $function$
declare v_claimed boolean := false;
begin
  update public.pi_mainnet_sync_state
  set last_run_started_at = now(),
      indexing_started_at = coalesce(indexing_started_at, now()),
      updated_at = now()
  where id = 1 and (last_run_started_at is null or last_run_started_at <
    now() - make_interval(secs => greatest(30, least(coalesce(p_min_interval_seconds,45),300))))
  returning true into v_claimed;
  return coalesce(v_claimed,false);
end;
$function$;
revoke all on function public.claim_pi_mainnet_indexer_slot(integer) from public, anon, authenticated;
grant execute on function public.claim_pi_mainnet_indexer_slot(integer) to service_role;

create or replace function public.pi_mainnet_compute_summary()
returns jsonb language sql stable security invoker set search_path = ''
as $function$
  with tx as (
    select * from public.pi_mainnet_transactions where created_at >= now() - interval '24 hours'
  ), op as (
    select * from public.pi_mainnet_operations where created_at >= now() - interval '24 hours'
  ), type_counts as (
    select operation_type, count(*)::bigint as record_count from op
    group by operation_type order by count(*) desc, operation_type asc limit 15
  ), accounts as (
    select source_account as address from tx where source_account is not null
    union select source_account from op where source_account is not null
    union select from_account from op where from_account is not null
    union select to_account from op where to_account is not null
    union select destination_account from op where destination_account is not null
    union select account from op where account is not null
  )
  select jsonb_build_object(
    'network','Pi Mainnet',
    'windowHours',24,
    'windowStartUtc',now()-interval '24 hours',
    'windowEndUtc',now(),
    'indexCoverageStatus','recent_sample_not_full_24h_archive',
    'indexingStartedAtUtc',(select indexing_started_at from public.pi_mainnet_sync_state where id=1),
    'observedTransactionCountInIndexedSet24h',(select count(*)::bigint from tx),
    'observedSuccessfulTransactionCountInIndexedSet24h',(select count(*)::bigint from tx where successful),
    'observedOperationCountInIndexedSet24h',(select count(*)::bigint from op),
    'paymentOperationCountInIndexedSet24h',(select count(*)::bigint from op where operation_type='payment'),
    'sampledNativePiPaymentVolumeInIndexedSet24h',coalesce((select sum(amount) from op where operation_type='payment' and asset_type='native' and amount is not null),0)::text,
    'observedTransactionFeesStroopsInIndexedSet24h',coalesce((select sum(fee_charged_stroops) from tx where fee_charged_stroops is not null),0)::text,
    'distinctObservedAccountsInIndexedSet24h',(select count(*)::bigint from accounts),
    'operationTypesInIndexedSet24h',coalesce((select jsonb_agg(jsonb_build_object('type',operation_type,'count',record_count)) from type_counts),'[]'::jsonb),
    'latestIndexedLedgerSequence',(select max(sequence) from public.pi_mainnet_ledgers),
    'coverageNote','These are totals only for the rows currently stored by this indexer whose timestamps fall within the last 24 hours. The index starts with a recent baseline and incrementally follows new records; it is not a complete network-wide 24-hour total or historical archive.',
    'dataScope','Successful Horizon transaction and operation feeds observed by this indexer; public account activity does not establish real-world identity or transaction purpose.'
  );
$function$;
revoke all on function public.pi_mainnet_compute_summary() from public, anon, authenticated;
grant execute on function public.pi_mainnet_compute_summary() to service_role;
