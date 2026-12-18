-- Private, append-only double-entry journal for server-verified Pi U2A receipts.
-- This is an accounting/audit journal only: it is not a Pioneer wallet, token balance,
-- spendable reserve, payout instruction, or Pi network-fee ledger.
--
-- Premium U2A (Mainnet): 1,000 stroops / 0.0001 Pi / monthly-30d.
-- Link Sentinel U2A: 500 stroops / 0.00005 Pi / link-inspection.
-- Receipts are recorded by triggers in the SAME database transaction that marks the
-- server-owned payment intent completed. No client-supplied amount is accepted.

create schema if not exists private;

create table if not exists private.pi_financial_accounts (
  account_code text primary key
    check (account_code in (
      'pi_u2a_incoming_control',
      'premium_subscription_revenue',
      'link_inspection_revenue'
    )),
  account_class text not null
    check (account_class in ('asset_control', 'revenue')),
  currency_code text not null default 'PI'
    check (currency_code = 'PI'),
  description text not null,
  created_at timestamptz not null default pg_catalog.now()
);

insert into private.pi_financial_accounts (account_code, account_class, currency_code, description)
values
  (
    'pi_u2a_incoming_control',
    'asset_control',
    'PI',
    'Verified U2A receipt control account. This is not a spendable wallet balance or transfer authorization.'
  ),
  (
    'premium_subscription_revenue',
    'revenue',
    'PI',
    'Gross verified Mainnet 30-day Premium U2A receipts; excludes network fees.'
  ),
  (
    'link_inspection_revenue',
    'revenue',
    'PI',
    'Gross verified Link Sentinel U2A receipts; excludes network fees.'
  )
on conflict (account_code) do nothing;

do $accounts$
begin
  if exists (
    select 1
    from private.pi_financial_accounts
    where (account_code = 'pi_u2a_incoming_control' and account_class <> 'asset_control')
       or (account_code in ('premium_subscription_revenue', 'link_inspection_revenue')
           and account_class <> 'revenue')
       or currency_code <> 'PI'
  ) then
    raise exception 'PI_FINANCIAL_ACCOUNT_CONFIGURATION_MISMATCH';
  end if;
end
$accounts$;

create table if not exists private.pi_financial_transactions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  network text not null
    check (network in ('Pi Network', 'Pi Testnet')),
  source_kind text not null
    check (source_kind in ('premium_subscription', 'link_inspection')),
  source_reference text not null
    check (source_reference in ('monthly-30d', 'link-inspection')),
  payment_id text not null
    check (payment_id ~ '^[A-Za-z0-9_-]{8,160}$'),
  owner_pi_uid text not null
    check (pg_catalog.length(pg_catalog.btrim(owner_pi_uid)) between 3 and 160),
  amount_stroops bigint not null
    check (amount_stroops > 0),
  txid text not null
    check (txid ~ '^[A-Za-z0-9a-fA-F]{32,160}$'),
  receiving_wallet_address text not null
    check (receiving_wallet_address ~ '^G[A-Z2-7]{55}$'),
  completed_at timestamptz not null,
  recorded_at timestamptz not null default pg_catalog.now(),
  constraint pi_financial_transactions_source_amount_check check (
    (
      source_kind = 'premium_subscription'
      and source_reference = 'monthly-30d'
      and network = 'Pi Network'
      and amount_stroops = 1000
    )
    or
    (
      source_kind = 'link_inspection'
      and source_reference = 'link-inspection'
      and amount_stroops = 500
    )
  ),
  constraint pi_financial_transactions_payment_network_unique unique (network, payment_id),
  constraint pi_financial_transactions_tx_network_unique unique (network, txid)
);

create index if not exists pi_financial_transactions_owner_completed_idx
  on private.pi_financial_transactions (owner_pi_uid, network, completed_at desc);

create table if not exists private.pi_financial_entries (
  transaction_id uuid not null
    references private.pi_financial_transactions(id) on delete restrict,
  entry_index smallint not null check (entry_index in (1, 2)),
  account_code text not null
    references private.pi_financial_accounts(account_code) on delete restrict,
  side text not null check (side in ('debit', 'credit')),
  amount_stroops bigint not null check (amount_stroops > 0),
  created_at timestamptz not null default pg_catalog.now(),
  primary key (transaction_id, entry_index),
  constraint pi_financial_entries_one_account_per_transaction unique (transaction_id, account_code)
);

comment on table private.pi_financial_accounts is
  'Private chart of accounts for verified Pi U2A receipt journaling. No spendable account is represented.';
comment on table private.pi_financial_transactions is
  'Append-only server-verified U2A receipt headers. Does not represent wallet signing, outgoing transfers or available funds.';
comment on table private.pi_financial_entries is
  'Append-only two-sided journal entries. Each receipt debits the U2A control account and credits its revenue account.';

alter table private.pi_financial_accounts enable row level security;
alter table private.pi_financial_transactions enable row level security;
alter table private.pi_financial_entries enable row level security;

revoke all on table
  private.pi_financial_accounts,
  private.pi_financial_transactions,
  private.pi_financial_entries
from public, anon, authenticated, service_role;

create or replace function private.reject_pi_financial_journal_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  raise exception 'PI_FINANCIAL_JOURNAL_APPEND_ONLY: % is immutable', tg_table_name;
end
$function$;

revoke all on function private.reject_pi_financial_journal_mutation()
  from public, anon, authenticated, service_role;

drop trigger if exists pi_financial_accounts_no_mutation on private.pi_financial_accounts;
create trigger pi_financial_accounts_no_mutation
before update or delete on private.pi_financial_accounts
for each row execute function private.reject_pi_financial_journal_mutation();

drop trigger if exists pi_financial_transactions_no_mutation on private.pi_financial_transactions;
create trigger pi_financial_transactions_no_mutation
before update or delete on private.pi_financial_transactions
for each row execute function private.reject_pi_financial_journal_mutation();

drop trigger if exists pi_financial_entries_no_mutation on private.pi_financial_entries;
create trigger pi_financial_entries_no_mutation
before update or delete on private.pi_financial_entries
for each row execute function private.reject_pi_financial_journal_mutation();

create or replace function private.assert_pi_financial_transaction_balanced(p_transaction_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_receipt private.pi_financial_transactions%rowtype;
  v_entry_count bigint;
  v_debit_count bigint;
  v_credit_count bigint;
  v_debit_total numeric;
  v_credit_total numeric;
  v_revenue_account text;
begin
  select * into v_receipt
  from private.pi_financial_transactions
  where id = p_transaction_id;

  if not found then
    raise exception 'PI_FINANCIAL_TRANSACTION_NOT_FOUND';
  end if;

  v_revenue_account := case
    when v_receipt.source_kind = 'premium_subscription' then 'premium_subscription_revenue'
    when v_receipt.source_kind = 'link_inspection' then 'link_inspection_revenue'
    else null
  end;

  select
    pg_catalog.count(*),
    pg_catalog.count(*) filter (where side = 'debit'),
    pg_catalog.count(*) filter (where side = 'credit'),
    coalesce(pg_catalog.sum(amount_stroops) filter (where side = 'debit'), 0),
    coalesce(pg_catalog.sum(amount_stroops) filter (where side = 'credit'), 0)
  into v_entry_count, v_debit_count, v_credit_count, v_debit_total, v_credit_total
  from private.pi_financial_entries
  where transaction_id = p_transaction_id;

  if v_entry_count <> 2
     or v_debit_count <> 1
     or v_credit_count <> 1
     or v_debit_total <> v_credit_total
     or v_debit_total <> v_receipt.amount_stroops
     or not exists (
       select 1 from private.pi_financial_entries
       where transaction_id = p_transaction_id
         and entry_index = 1
         and account_code = 'pi_u2a_incoming_control'
         and side = 'debit'
         and amount_stroops = v_receipt.amount_stroops
     )
     or not exists (
       select 1 from private.pi_financial_entries
       where transaction_id = p_transaction_id
         and entry_index = 2
         and account_code = v_revenue_account
         and side = 'credit'
         and amount_stroops = v_receipt.amount_stroops
     ) then
    raise exception 'PI_FINANCIAL_JOURNAL_UNBALANCED: transaction %', p_transaction_id;
  end if;
end
$function$;

revoke all on function private.assert_pi_financial_transaction_balanced(uuid)
  from public, anon, authenticated, service_role;

create or replace function private.assert_pi_financial_transaction_insert_balanced()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform private.assert_pi_financial_transaction_balanced(new.id);
  return new;
end
$function$;

revoke all on function private.assert_pi_financial_transaction_insert_balanced()
  from public, anon, authenticated, service_role;

create or replace function private.assert_pi_financial_entry_insert_balanced()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform private.assert_pi_financial_transaction_balanced(new.transaction_id);
  return new;
end
$function$;

revoke all on function private.assert_pi_financial_entry_insert_balanced()
  from public, anon, authenticated, service_role;

drop trigger if exists pi_financial_transactions_balance_check on private.pi_financial_transactions;
create constraint trigger pi_financial_transactions_balance_check
after insert on private.pi_financial_transactions
deferrable initially deferred
for each row execute function private.assert_pi_financial_transaction_insert_balanced();

drop trigger if exists pi_financial_entries_balance_check on private.pi_financial_entries;
create constraint trigger pi_financial_entries_balance_check
after insert on private.pi_financial_entries
deferrable initially deferred
for each row execute function private.assert_pi_financial_entry_insert_balanced();

create or replace function private.record_pi_u2a_financial_receipt(
  p_network text,
  p_payment_id text,
  p_source_kind text,
  p_source_reference text,
  p_owner_pi_uid text,
  p_amount_stroops bigint,
  p_txid text,
  p_receiving_wallet_address text,
  p_completed_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_existing private.pi_financial_transactions%rowtype;
  v_entry_count bigint;
  v_revenue_account text;
begin
  if p_network not in ('Pi Network', 'Pi Testnet')
     or p_payment_id is null
     or p_payment_id !~ '^[A-Za-z0-9_-]{8,160}$'
     or p_owner_pi_uid is null
     or pg_catalog.length(pg_catalog.btrim(p_owner_pi_uid)) not between 3 and 160
     or p_txid is null
     or p_txid !~ '^[A-Za-z0-9a-fA-F]{32,160}$'
     or p_receiving_wallet_address is null
     or p_receiving_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_completed_at is null then
    raise exception 'INVALID_PI_U2A_FINANCIAL_RECEIPT';
  end if;

  if p_source_kind = 'premium_subscription' then
    if p_source_reference is distinct from 'monthly-30d'
       or p_network is distinct from 'Pi Network'
       or p_amount_stroops is distinct from 1000 then
      raise exception 'INVALID_PI_PREMIUM_FINANCIAL_RECEIPT';
    end if;
    v_revenue_account := 'premium_subscription_revenue';
  elsif p_source_kind = 'link_inspection' then
    if p_source_reference is distinct from 'link-inspection'
       or p_amount_stroops is distinct from 500 then
      raise exception 'INVALID_PI_LINK_INSPECTION_FINANCIAL_RECEIPT';
    end if;
    v_revenue_account := 'link_inspection_revenue';
  else
    raise exception 'UNSUPPORTED_PI_FINANCIAL_RECEIPT_SOURCE';
  end if;

  insert into private.pi_financial_transactions (
    network,
    source_kind,
    source_reference,
    payment_id,
    owner_pi_uid,
    amount_stroops,
    txid,
    receiving_wallet_address,
    completed_at
  ) values (
    p_network,
    p_source_kind,
    p_source_reference,
    p_payment_id,
    p_owner_pi_uid,
    p_amount_stroops,
    p_txid,
    p_receiving_wallet_address,
    p_completed_at
  )
  on conflict (network, payment_id) do nothing
  returning id into v_id;

  if v_id is null then
    select * into v_existing
    from private.pi_financial_transactions
    where network = p_network and payment_id = p_payment_id
    for update;

    if not found
       or v_existing.source_kind is distinct from p_source_kind
       or v_existing.source_reference is distinct from p_source_reference
       or v_existing.owner_pi_uid is distinct from p_owner_pi_uid
       or v_existing.amount_stroops is distinct from p_amount_stroops
       or v_existing.txid is distinct from p_txid
       or v_existing.receiving_wallet_address is distinct from p_receiving_wallet_address
       or v_existing.completed_at is distinct from p_completed_at then
      raise exception 'PI_FINANCIAL_RECEIPT_IDEMPOTENCY_MISMATCH';
    end if;

    select pg_catalog.count(*) into v_entry_count
    from private.pi_financial_entries
    where transaction_id = v_existing.id;

    if v_entry_count <> 2 then
      raise exception 'PI_FINANCIAL_RECEIPT_JOURNAL_INCOMPLETE';
    end if;

    perform private.assert_pi_financial_transaction_balanced(v_existing.id);

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'transactionId', v_existing.id
    );
  end if;

  insert into private.pi_financial_entries (
    transaction_id, entry_index, account_code, side, amount_stroops
  ) values
    (v_id, 1, 'pi_u2a_incoming_control', 'debit', p_amount_stroops),
    (v_id, 2, v_revenue_account, 'credit', p_amount_stroops);

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'transactionId', v_id
  );
end
$function$;

revoke all on function private.record_pi_u2a_financial_receipt(
  text, text, text, text, text, bigint, text, text, timestamptz
) from public, anon, authenticated, service_role;

create or replace function private.capture_pi_subscription_financial_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'completed' then
    perform private.record_pi_u2a_financial_receipt(
      'Pi Network',
      new.payment_id,
      'premium_subscription',
      new.plan_key,
      new.owner_pi_uid,
      new.amount_stroops,
      new.txid,
      new.receiving_wallet_address,
      new.completed_at
    );
  end if;
  return new;
end
$function$;

revoke all on function private.capture_pi_subscription_financial_receipt()
  from public, anon, authenticated, service_role;

create or replace function private.capture_pi_service_financial_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'completed' then
    perform private.record_pi_u2a_financial_receipt(
      new.network,
      new.payment_id,
      'link_inspection',
      new.service_key,
      new.owner_pi_uid,
      new.amount_stroops,
      new.txid,
      new.receiving_wallet_address,
      new.completed_at
    );
  end if;
  return new;
end
$function$;

revoke all on function private.capture_pi_service_financial_receipt()
  from public, anon, authenticated, service_role;

do $triggers$
begin
  if pg_catalog.to_regclass('public.pi_subscription_payment_intents') is not null then
    execute 'drop trigger if exists pi_subscription_financial_receipt on public.pi_subscription_payment_intents';
    execute $ddl$
      create trigger pi_subscription_financial_receipt
      after insert or update of status, txid, completed_at
      on public.pi_subscription_payment_intents
      for each row
      when (new.status = 'completed')
      execute function private.capture_pi_subscription_financial_receipt()
    $ddl$;
  end if;

  if pg_catalog.to_regclass('public.pi_service_payment_intents') is not null then
    execute 'drop trigger if exists pi_service_financial_receipt on public.pi_service_payment_intents';
    execute $ddl$
      create trigger pi_service_financial_receipt
      after insert or update of status, txid, completed_at
      on public.pi_service_payment_intents
      for each row
      when (new.status = 'completed')
      execute function private.capture_pi_service_financial_receipt()
    $ddl$;
  end if;
end
$triggers$;

-- Backfill only server-recorded completed intents. In this application, an intent
-- becomes completed only after Pi Platform completion/read-back verification.
do $backfill$
declare
  v_row record;
begin
  if pg_catalog.to_regclass('public.pi_subscription_payment_intents') is not null then
    for v_row in execute
      'select payment_id, plan_key, owner_pi_uid, amount_stroops, txid, receiving_wallet_address, completed_at
       from public.pi_subscription_payment_intents
       where status = $1
       order by completed_at, payment_id'
      using 'completed'
    loop
      perform private.record_pi_u2a_financial_receipt(
        'Pi Network',
        v_row.payment_id,
        'premium_subscription',
        v_row.plan_key,
        v_row.owner_pi_uid,
        v_row.amount_stroops,
        v_row.txid,
        v_row.receiving_wallet_address,
        v_row.completed_at
      );
    end loop;
  end if;

  if pg_catalog.to_regclass('public.pi_service_payment_intents') is not null then
    for v_row in execute
      'select payment_id, service_key, owner_pi_uid, amount_stroops, network, txid, receiving_wallet_address, completed_at
       from public.pi_service_payment_intents
       where status = $1
       order by completed_at, payment_id'
      using 'completed'
    loop
      perform private.record_pi_u2a_financial_receipt(
        v_row.network,
        v_row.payment_id,
        'link_inspection',
        v_row.service_key,
        v_row.owner_pi_uid,
        v_row.amount_stroops,
        v_row.txid,
        v_row.receiving_wallet_address,
        v_row.completed_at
      );
    end loop;
  end if;
end
$backfill$;

create or replace function public.get_pi_financial_journal_receipts(
  p_pi_uid text,
  p_network text default 'Pi Network',
  p_limit integer default 25
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_limit integer;
  v_receipts jsonb;
begin
  if p_pi_uid is null
     or pg_catalog.length(pg_catalog.btrim(p_pi_uid)) not between 3 and 160
     or p_network not in ('Pi Network', 'Pi Testnet') then
    raise exception 'INVALID_PI_FINANCIAL_JOURNAL_LOOKUP';
  end if;

  v_limit := greatest(1, least(coalesce(p_limit, 25), 50));

  select coalesce(
    pg_catalog.jsonb_agg(receipt_rows.receipt order by receipt_rows.completed_at desc),
    '[]'::jsonb
  )
  into v_receipts
  from (
    select
      t.completed_at,
      pg_catalog.jsonb_build_object(
        'paymentId', t.payment_id,
        'network', t.network,
        'sourceKind', t.source_kind,
        'sourceReference', t.source_reference,
        'amountStroops', t.amount_stroops::text,
        'txid', t.txid,
        'completedAt', t.completed_at,
        'entries', (
          select coalesce(
            pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'accountCode', e.account_code,
                'side', e.side,
                'amountStroops', e.amount_stroops::text
              ) order by e.entry_index
            ),
            '[]'::jsonb
          )
          from private.pi_financial_entries e
          where e.transaction_id = t.id
        )
      ) as receipt
    from private.pi_financial_transactions t
    where t.owner_pi_uid = p_pi_uid
      and t.network = p_network
    order by t.completed_at desc
    limit v_limit
  ) receipt_rows;

  return pg_catalog.jsonb_build_object(
    'ready', true,
    'network', p_network,
    'receipts', v_receipts
  );
end
$function$;

revoke all on function public.get_pi_financial_journal_receipts(text, text, integer)
  from public, anon, authenticated;
grant execute on function public.get_pi_financial_journal_receipts(text, text, integer)
  to service_role;

comment on function public.get_pi_financial_journal_receipts(text, text, integer) is
  'Server-only owner-scoped read of verified Pi U2A receipts. Returns journal entries, not a spendable balance.';

notify pgrst, 'reload schema';
