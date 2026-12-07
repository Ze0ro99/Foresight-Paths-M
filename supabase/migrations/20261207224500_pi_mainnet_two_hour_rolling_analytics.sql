
create or replace function public.pi_mainnet_compute_summary()
returns jsonb language sql stable security invoker set search_path = ''
as $function$
  with tx as (
    select * from public.pi_mainnet_transactions where created_at >= now() - interval '2 hours'
  ), op as (
    select * from public.pi_mainnet_operations where created_at >= now() - interval '2 hours'
  ), ledgers as (
    select * from public.pi_mainnet_ledgers where closed_at >= now() - interval '2 hours'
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
    'windowHours',2,
    'windowStartUtc',now()-interval '2 hours',
    'windowEndUtc',now(),
    'indexCoverageStatus','rolling_two_hour_sample',
    'indexingStartedAtUtc',(select indexing_started_at from public.pi_mainnet_sync_state where id=1),
    'indexedLedgerCount2h',(select count(*)::bigint from ledgers),
    'ledgerSuccessfulTransactionCount2h',coalesce((select sum(successful_transaction_count) from ledgers),0)::bigint,
    'ledgerFailedTransactionCount2h',coalesce((select sum(failed_transaction_count) from ledgers),0)::bigint,
    'ledgerOperationCount2h',coalesce((select sum(operation_count) from ledgers),0)::bigint,
    'observedTransactionCountInIndexedSet2h',(select count(*)::bigint from tx),
    'observedSuccessfulTransactionCountInIndexedSet2h',(select count(*)::bigint from tx where successful),
    'observedOperationCountInIndexedSet2h',(select count(*)::bigint from op),
    'paymentOperationCountInIndexedSet2h',(select count(*)::bigint from op where operation_type='payment'),
    'sampledNativePiPaymentVolumeInIndexedSet2h',coalesce((select sum(amount) from op where operation_type='payment' and asset_type='native' and amount is not null),0)::text,
    'observedTransactionFeesStroopsInIndexedSet2h',coalesce((select sum(fee_charged_stroops) from tx where fee_charged_stroops is not null),0)::text,
    'distinctObservedAccountsInIndexedSet2h',(select count(*)::bigint from accounts),
    'operationTypesInIndexedSet2h',coalesce((select jsonb_agg(jsonb_build_object('type',operation_type,'count',record_count)) from type_counts),'[]'::jsonb),
    'latestIndexedLedgerSequence',(select max(sequence) from public.pi_mainnet_ledgers),
    'coverageNote','Rolling two-hour view of records retained by this indexer. Raw transaction, operation, and ledger rows are pruned after two hours. These are indexed observations, not a complete historical archive.',
    'dataScope','Successful Horizon transaction and operation feeds plus ledger-reported successful/failed transaction counts; public account activity does not establish real-world identity or transaction purpose.'
  );
$function$;
revoke all on function public.pi_mainnet_compute_summary() from public, anon, authenticated;
grant execute on function public.pi_mainnet_compute_summary() to service_role;
