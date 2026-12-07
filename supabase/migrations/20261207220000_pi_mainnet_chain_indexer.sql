-- Read-only Pi Mainnet Horizon indexer and evidence-bound proposal pipeline.
create table if not exists public.pi_mainnet_ledgers (
  sequence bigint primary key check (sequence > 0),
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  previous_hash text check (previous_hash is null or previous_hash ~ '^[0-9a-f]{64}$'),
  closed_at timestamptz not null,
  protocol_version integer check (protocol_version is null or protocol_version > 0),
  transaction_count integer check (transaction_count is null or transaction_count >= 0),
  operation_count integer check (operation_count is null or operation_count >= 0),
  base_fee_stroops bigint check (base_fee_stroops is null or base_fee_stroops >= 0),
  indexed_at timestamptz not null default now()
);
create index if not exists pi_mainnet_ledgers_closed_idx on public.pi_mainnet_ledgers (closed_at desc);

create table if not exists public.pi_mainnet_transactions (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  paging_token text not null unique,
  ledger_sequence bigint not null check (ledger_sequence > 0),
  created_at timestamptz not null,
  source_account text,
  fee_charged_stroops bigint check (fee_charged_stroops is null or fee_charged_stroops >= 0),
  operation_count integer not null default 0 check (operation_count >= 0),
  successful boolean not null default true,
  memo_type text,
  memo_sha256 text check (memo_sha256 is null or memo_sha256 ~ '^[0-9a-f]{64}$'),
  indexed_at timestamptz not null default now()
);
create index if not exists pi_mainnet_transactions_created_idx on public.pi_mainnet_transactions (created_at desc);
create index if not exists pi_mainnet_transactions_ledger_idx on public.pi_mainnet_transactions (ledger_sequence desc);
create index if not exists pi_mainnet_transactions_source_created_idx on public.pi_mainnet_transactions (source_account, created_at desc);

create table if not exists public.pi_mainnet_operations (
  paging_token text primary key,
  operation_id text not null,
  transaction_hash text check (transaction_hash is null or transaction_hash ~ '^[0-9a-f]{64}$'),
  ledger_sequence bigint not null check (ledger_sequence > 0),
  created_at timestamptz not null,
  operation_type text not null,
  operation_type_i integer,
  transaction_successful boolean not null default true,
  source_account text,
  from_account text,
  to_account text,
  destination_account text,
  account text,
  asset_type text,
  asset_code text,
  asset_issuer text,
  amount numeric(30,7) check (amount is null or amount >= 0),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  indexed_at timestamptz not null default now()
);
create index if not exists pi_mainnet_operations_created_idx on public.pi_mainnet_operations (created_at desc);
create index if not exists pi_mainnet_operations_ledger_idx on public.pi_mainnet_operations (ledger_sequence desc);
create index if not exists pi_mainnet_operations_type_created_idx on public.pi_mainnet_operations (operation_type, created_at desc);
create index if not exists pi_mainnet_operations_tx_hash_idx on public.pi_mainnet_operations (transaction_hash);

create table if not exists public.pi_mainnet_analysis_snapshots (
  id uuid primary key default gen_random_uuid(),
  window_bucket timestamptz not null unique,
  window_start timestamptz not null,
  window_end timestamptz not null,
  latest_ledger_sequence bigint,
  summary jsonb not null check (jsonb_typeof(summary) = 'object'),
  created_at timestamptz not null default now(),
  check (window_end >= window_start)
);
create index if not exists pi_mainnet_analysis_snapshots_created_idx on public.pi_mainnet_analysis_snapshots (created_at desc);

create table if not exists public.pi_mainnet_proposals (
  id uuid primary key default gen_random_uuid(),
  proposal_type text not null check (proposal_type in ('agent','smart_contract')),
  title text not null check (length(title) between 3 and 160),
  summary text not null check (length(summary) between 10 and 3000),
  rationale text not null check (length(rationale) between 10 and 3000),
  risk_label text not null check (risk_label in ('low','moderate','high','unassessed')),
  confidence numeric(4,3) not null check (confidence >= 0 and confidence <= 1),
  evidence jsonb not null check (jsonb_typeof(evidence) = 'object'),
  evidence_fingerprint text not null unique check (evidence_fingerprint ~ '^[0-9a-f]{64}$'),
  status text not null default 'review_required' check (status in ('draft','review_required','approved','rejected')),
  deployment_gate text not null check (deployment_gate in ('human_review_required','mainnet_rpc_unavailable','testnet_validation_required')),
  runtime_mode text not null default 'draft_only' check (runtime_mode = 'draft_only'),
  testnet_enabled boolean not null default false check (testnet_enabled = false),
  mainnet_enabled boolean not null default false check (mainnet_enabled = false),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pi_mainnet_proposals_created_idx on public.pi_mainnet_proposals (created_at desc);
create index if not exists pi_mainnet_proposals_type_status_idx on public.pi_mainnet_proposals (proposal_type, status, created_at desc);

create table if not exists public.pi_mainnet_sync_state (
  id smallint primary key default 1 check (id = 1),
  transactions_cursor text,
  operations_cursor text,
  transactions_bootstrap_done boolean not null default false,
  operations_bootstrap_done boolean not null default false,
  last_run_started_at timestamptz,
  last_success_at timestamptz,
  last_error_at timestamptz,
  last_error_code text,
  last_transaction_records integer not null default 0 check (last_transaction_records >= 0),
  last_operation_records integer not null default 0 check (last_operation_records >= 0),
  last_ledger_records integer not null default 0 check (last_ledger_records >= 0),
  total_transaction_records bigint not null default 0 check (total_transaction_records >= 0),
  total_operation_records bigint not null default 0 check (total_operation_records >= 0),
  updated_at timestamptz not null default now()
);
insert into public.pi_mainnet_sync_state (id) values (1) on conflict (id) do nothing;

alter table public.pi_mainnet_ledgers enable row level security;
alter table public.pi_mainnet_transactions enable row level security;
alter table public.pi_mainnet_operations enable row level security;
alter table public.pi_mainnet_analysis_snapshots enable row level security;
alter table public.pi_mainnet_proposals enable row level security;
alter table public.pi_mainnet_sync_state enable row level security;

revoke all on table public.pi_mainnet_ledgers, public.pi_mainnet_transactions, public.pi_mainnet_operations,
  public.pi_mainnet_analysis_snapshots, public.pi_mainnet_proposals, public.pi_mainnet_sync_state
  from anon, authenticated;
grant select on table public.pi_mainnet_ledgers, public.pi_mainnet_transactions, public.pi_mainnet_operations,
  public.pi_mainnet_analysis_snapshots, public.pi_mainnet_proposals to anon, authenticated;
grant select, insert, update, delete on table public.pi_mainnet_ledgers, public.pi_mainnet_transactions,
  public.pi_mainnet_operations, public.pi_mainnet_analysis_snapshots, public.pi_mainnet_proposals to service_role;
grant select, insert, update on table public.pi_mainnet_sync_state to service_role;

create policy "public read Pi Mainnet ledgers" on public.pi_mainnet_ledgers for select to anon, authenticated using (true);
create policy "service role manages Pi Mainnet ledgers" on public.pi_mainnet_ledgers for all to service_role using (true) with check (true);
create policy "public read Pi Mainnet transactions" on public.pi_mainnet_transactions for select to anon, authenticated using (true);
create policy "service role manages Pi Mainnet transactions" on public.pi_mainnet_transactions for all to service_role using (true) with check (true);
create policy "public read Pi Mainnet operations" on public.pi_mainnet_operations for select to anon, authenticated using (true);
create policy "service role manages Pi Mainnet operations" on public.pi_mainnet_operations for all to service_role using (true) with check (true);
create policy "public read Pi Mainnet analysis" on public.pi_mainnet_analysis_snapshots for select to anon, authenticated using (true);
create policy "service role manages Pi Mainnet analysis" on public.pi_mainnet_analysis_snapshots for all to service_role using (true) with check (true);
create policy "public read Pi Mainnet proposals" on public.pi_mainnet_proposals for select to anon, authenticated using (true);
create policy "service role manages Pi Mainnet proposals" on public.pi_mainnet_proposals for all to service_role using (true) with check (true);
create policy "service role manages Pi Mainnet sync state" on public.pi_mainnet_sync_state for all to service_role using (true) with check (true);

create or replace function public.claim_pi_mainnet_indexer_slot(p_min_interval_seconds integer default 45)
returns boolean language plpgsql security invoker set search_path = ''
as $function$
declare v_claimed boolean := false;
begin
  update public.pi_mainnet_sync_state
  set last_run_started_at = now(), updated_at = now()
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
    'network','Pi Mainnet','windowHours',24,
    'windowStartUtc',now()-interval '24 hours','windowEndUtc',now(),
    'observedTransactionCount24h',(select count(*)::bigint from tx),
    'observedSuccessfulTransactionCount24h',(select count(*)::bigint from tx where successful),
    'observedOperationCount24h',(select count(*)::bigint from op),
    'paymentOperationCount24h',(select count(*)::bigint from op where operation_type='payment'),
    'nativePiPaymentVolume24h',coalesce((select sum(amount) from op where operation_type='payment' and asset_type='native' and amount is not null),0)::text,
    'transactionFeesStroops24h',coalesce((select sum(fee_charged_stroops) from tx where fee_charged_stroops is not null),0)::text,
    'distinctObservedAccounts24h',(select count(*)::bigint from accounts),
    'operationTypes24h',coalesce((select jsonb_agg(jsonb_build_object('type',operation_type,'count',record_count)) from type_counts),'[]'::jsonb),
    'latestIndexedLedgerSequence',(select max(sequence) from public.pi_mainnet_ledgers),
    'dataScope','Successful Horizon transaction and operation feeds observed by this indexer; not a full historical archive and not proof of account identity or transaction purpose.'
  );
$function$;
revoke all on function public.pi_mainnet_compute_summary() from public, anon, authenticated;
grant execute on function public.pi_mainnet_compute_summary() to service_role;

insert into public.source_registry (source_key,display_name,source_type,endpoint_host,attribution_url,enabled,coverage_note,metadata)
values (
 'pi-mainnet-horizon','Pi Mainnet Horizon API','blockchain','api.mainnet.minepi.com','https://minepi.com/',true,
 'Public Pi Mainnet Horizon ledger, successful transaction and operation feeds. Initial indexing starts at the latest available 200-record window, then advances by paging token; this is not a complete historical archive. Public account activity does not establish real-world identity or transaction purpose.',
 jsonb_build_object('network','Pi Network','mode','read_only','base_url','https://api.mainnet.minepi.com',
   'endpoints',jsonb_build_array('/ledgers','/transactions','/operations'),'pagination','Horizon paging_token cursor','max_page_size',200)
)
on conflict (source_key) do update set display_name=excluded.display_name,source_type=excluded.source_type,
 endpoint_host=excluded.endpoint_host,attribution_url=excluded.attribution_url,enabled=true,
 coverage_note=excluded.coverage_note,metadata=excluded.metadata,updated_at=now();
