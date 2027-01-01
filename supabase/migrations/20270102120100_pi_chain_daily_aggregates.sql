-- Storage plan 2027-01-02 (option A): small daily aggregates that preserve
-- the analytical value of the raw Pi Mainnet chain window before any raw
-- rows older than the 30-day cutoff are archived and deleted.
--
-- Two tiny tables (KBs to a few MB for years of history):
--   pi_chain_daily_totals      one row per UTC day
--   pi_chain_daily_operations  one row per UTC day x operation type
-- Amounts stay exact: native payment volume is stored in stroops as
-- numeric, never rounded floats.
--
-- This migration creates empty tables and a refresh function only.
-- It deletes nothing and touches no payment/subscription table.
-- Backfill is run explicitly (service_role) and verified against the raw
-- counts before any deletion batch is approved.

create table if not exists public.pi_chain_daily_totals (
  day date primary key,
  transaction_count bigint not null default 0,
  successful_transaction_count bigint not null default 0,
  operation_count bigint not null default 0,
  successful_operation_count bigint not null default 0,
  native_payment_count bigint not null default 0,
  native_payment_volume_stroops numeric(40, 0) not null default 0,
  ledger_count bigint not null default 0,
  first_ledger_sequence bigint,
  last_ledger_sequence bigint,
  computed_at timestamptz not null default now()
);

create table if not exists public.pi_chain_daily_operations (
  day date not null,
  operation_type text not null,
  operation_count bigint not null default 0,
  successful_operation_count bigint not null default 0,
  transaction_count bigint not null default 0,
  native_payment_volume_stroops numeric(40, 0) not null default 0,
  computed_at timestamptz not null default now(),
  primary key (day, operation_type)
);

alter table public.pi_chain_daily_totals enable row level security;
alter table public.pi_chain_daily_operations enable row level security;

revoke all on table public.pi_chain_daily_totals from public, anon, authenticated;
revoke all on table public.pi_chain_daily_operations from public, anon, authenticated;
grant select on table public.pi_chain_daily_totals to anon, authenticated, service_role;
grant select on table public.pi_chain_daily_operations to anon, authenticated, service_role;
grant insert, update, delete on table public.pi_chain_daily_totals to service_role;
grant insert, update, delete on table public.pi_chain_daily_operations to service_role;

drop policy if exists pi_chain_daily_totals_public_read on public.pi_chain_daily_totals;
create policy pi_chain_daily_totals_public_read
  on public.pi_chain_daily_totals for select to anon, authenticated using (true);

drop policy if exists pi_chain_daily_operations_public_read on public.pi_chain_daily_operations;
create policy pi_chain_daily_operations_public_read
  on public.pi_chain_daily_operations for select to anon, authenticated using (true);

comment on table public.pi_chain_daily_totals is
  'Daily Pi Mainnet chain totals aggregated from the raw window before archival; exact stroops, no payment records.';
comment on table public.pi_chain_daily_operations is
  'Daily Pi Mainnet operation-family aggregates; preserves history after raw rows are archived.';

-- Idempotent recompute for an inclusive UTC day range. Bounded: refuses
-- ranges over 400 days so a typo cannot trigger an unbounded scan.
create or replace function public.refresh_pi_chain_daily_aggregates(
  p_from_day date,
  p_to_day date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_totals_rows bigint := 0;
  v_operation_rows bigint := 0;
begin
  if p_from_day is null or p_to_day is null or p_to_day < p_from_day then
    raise exception 'invalid day range';
  end if;
  if p_to_day - p_from_day > 400 then
    raise exception 'day range too large (max 400 days per call)';
  end if;

  insert into public.pi_chain_daily_totals as totals (
    day, transaction_count, successful_transaction_count,
    operation_count, successful_operation_count,
    native_payment_count, native_payment_volume_stroops,
    ledger_count, first_ledger_sequence, last_ledger_sequence, computed_at
  )
  select
    days.day,
    coalesce(tx.transaction_count, 0),
    coalesce(tx.successful_transaction_count, 0),
    coalesce(ops.operation_count, 0),
    coalesce(ops.successful_operation_count, 0),
    coalesce(ops.native_payment_count, 0),
    coalesce(ops.native_payment_volume_stroops, 0),
    coalesce(led.ledger_count, 0),
    led.first_ledger_sequence,
    led.last_ledger_sequence,
    pg_catalog.now()
  from pg_catalog.generate_series(p_from_day, p_to_day, interval '1 day') as days(day)
  left join (
    select
      (created_at at time zone 'utc')::date as day,
      pg_catalog.count(*) as transaction_count,
      pg_catalog.count(*) filter (where successful) as successful_transaction_count
    from public.pi_chain_transactions
    where created_at >= (p_from_day::timestamp at time zone 'utc')
      and created_at < ((p_to_day + 1)::timestamp at time zone 'utc')
    group by 1
  ) tx on tx.day = days.day::date
  left join (
    select
      (created_at at time zone 'utc')::date as day,
      pg_catalog.count(*) as operation_count,
      pg_catalog.count(*) filter (where transaction_successful) as successful_operation_count,
      pg_catalog.count(*) filter (
        where operation_type = 'payment' and asset_type = 'native' and transaction_successful
      ) as native_payment_count,
      coalesce(pg_catalog.sum(amount * 10000000) filter (
        where operation_type = 'payment' and asset_type = 'native' and transaction_successful
      ), 0) as native_payment_volume_stroops
    from public.pi_chain_operations
    where created_at >= (p_from_day::timestamp at time zone 'utc')
      and created_at < ((p_to_day + 1)::timestamp at time zone 'utc')
    group by 1
  ) ops on ops.day = days.day::date
  left join (
    select
      (closed_at at time zone 'utc')::date as day,
      pg_catalog.count(*) as ledger_count,
      pg_catalog.min(sequence) as first_ledger_sequence,
      pg_catalog.max(sequence) as last_ledger_sequence
    from public.pi_chain_ledgers
    where closed_at >= (p_from_day::timestamp at time zone 'utc')
      and closed_at < ((p_to_day + 1)::timestamp at time zone 'utc')
    group by 1
  ) led on led.day = days.day::date
  on conflict (day) do update set
    transaction_count = excluded.transaction_count,
    successful_transaction_count = excluded.successful_transaction_count,
    operation_count = excluded.operation_count,
    successful_operation_count = excluded.successful_operation_count,
    native_payment_count = excluded.native_payment_count,
    native_payment_volume_stroops = excluded.native_payment_volume_stroops,
    ledger_count = excluded.ledger_count,
    first_ledger_sequence = excluded.first_ledger_sequence,
    last_ledger_sequence = excluded.last_ledger_sequence,
    computed_at = excluded.computed_at;
  get diagnostics v_totals_rows = row_count;

  insert into public.pi_chain_daily_operations as daily_ops (
    day, operation_type, operation_count, successful_operation_count,
    transaction_count, native_payment_volume_stroops, computed_at
  )
  select
    (created_at at time zone 'utc')::date,
    operation_type,
    pg_catalog.count(*),
    pg_catalog.count(*) filter (where transaction_successful),
    pg_catalog.count(distinct transaction_hash),
    coalesce(pg_catalog.sum(amount * 10000000) filter (
      where operation_type = 'payment' and asset_type = 'native' and transaction_successful
    ), 0),
    pg_catalog.now()
  from public.pi_chain_operations
  where created_at >= (p_from_day::timestamp at time zone 'utc')
    and created_at < ((p_to_day + 1)::timestamp at time zone 'utc')
  group by 1, 2
  on conflict (day, operation_type) do update set
    operation_count = excluded.operation_count,
    successful_operation_count = excluded.successful_operation_count,
    transaction_count = excluded.transaction_count,
    native_payment_volume_stroops = excluded.native_payment_volume_stroops,
    computed_at = excluded.computed_at;
  get diagnostics v_operation_rows = row_count;

  return pg_catalog.jsonb_build_object(
    'from_day', p_from_day,
    'to_day', p_to_day,
    'totals_rows', v_totals_rows,
    'operation_rows', v_operation_rows
  );
end;
$function$;

revoke all on function public.refresh_pi_chain_daily_aggregates(date, date)
  from public, anon, authenticated;
grant execute on function public.refresh_pi_chain_daily_aggregates(date, date)
  to service_role;

notify pgrst, 'reload schema';
