-- Additive, service-role-only usage ledger for per-scan Pi U2A purchases.
-- 0.00003 Pi = 300 stroops (1 Pi = 10,000,000 stroops).
-- This ledger is separate from Premium subscriptions and never edits existing receipts or entitlements.

create table if not exists public.pi_service_payment_intents (
  payment_id text primary key check (length(payment_id) between 8 and 160),
  owner_pi_uid text not null check (length(btrim(owner_pi_uid)) between 3 and 160),
  service_key text not null check (service_key = 'link-inspection'),
  amount_stroops bigint not null check (amount_stroops = 300),
  network text not null check (network in ('Pi Network','Pi Testnet')),
  receiving_wallet_address text not null check (receiving_wallet_address ~ '^G[A-Z2-7]{55}$'),
  payment_metadata jsonb not null check (jsonb_typeof(payment_metadata) = 'object'),
  status text not null check (status in ('approved','completed')),
  txid text unique check (txid is null or length(txid) between 32 and 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  consumed_request_id uuid unique,
  consumed_target_sha256 text check (consumed_target_sha256 is null or consumed_target_sha256 ~ '^[0-9a-f]{64}
  check (
    (status = 'approved' and txid is null and completed_at is null and consumed_at is null and consumed_request_id is null and consumed_target_sha256 is null)
    or
    (status = 'completed' and txid is not null and completed_at is not null
      and ((consumed_at is null and consumed_request_id is null and consumed_target_sha256 is null)
        or (consumed_at is not null and consumed_request_id is not null and consumed_target_sha256 ~ '^[0-9a-f]{64}))
  )
);

create index if not exists pi_service_payment_intents_owner_created_idx
  on public.pi_service_payment_intents(owner_pi_uid, created_at desc);

alter table public.pi_service_payment_intents enable row level security;
revoke all on public.pi_service_payment_intents from public, anon, authenticated, service_role;
grant select on public.pi_service_payment_intents to service_role;

create or replace function public.record_pi_service_payment_intent(
  p_pi_uid text,
  p_payment_id text,
  p_status text,
  p_txid text,
  p_wallet_address text,
  p_metadata jsonb,
  p_network text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
  v_idempotent boolean := false;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status not in ('approved','completed')
     or p_network is null or p_network not in ('Pi Network','Pi Testnet')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' is distinct from case when p_network = 'Pi Network' then 'foresight-paths-mainnet' else 'foresight-paths-testnet' end
     or p_metadata->>'productKey' <> 'link-inspection'
     or p_metadata->>'serviceKey' <> 'link-inspection'
     or p_metadata->>'schemaVersion' <> '1'
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status = 'approved' and p_txid is not null) then
    raise exception 'INVALID_PI_SERVICE_PAYMENT_INTENT';
  end if;

  if p_status = 'approved' then
    insert into public.pi_service_payment_intents(
      payment_id, owner_pi_uid, service_key, amount_stroops, network,
      receiving_wallet_address, payment_metadata, status
    ) values (
      p_payment_id, p_pi_uid, 'link-inspection', 300, p_network,
      p_wallet_address, p_metadata, 'approved'
    )
    on conflict (payment_id) do nothing;
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
  for update;

  if not found then
    raise exception 'PI_SERVICE_APPROVAL_INTENT_NOT_FOUND';
  end if;

  if v_existing.owner_pi_uid is distinct from p_pi_uid
     or v_existing.service_key is distinct from 'link-inspection'
     or v_existing.amount_stroops is distinct from 300
     or v_existing.network is distinct from p_network
     or v_existing.receiving_wallet_address is distinct from p_wallet_address
     or v_existing.payment_metadata is distinct from p_metadata then
    raise exception 'PI_SERVICE_PAYMENT_INTENT_MISMATCH';
  end if;

  if v_existing.status = 'completed' then
    if p_status = 'completed' and v_existing.txid is distinct from p_txid then
      raise exception 'PI_SERVICE_PAYMENT_TXID_MISMATCH';
    end if;
    v_idempotent := true;
  elsif p_status = 'completed' then
    update public.pi_service_payment_intents
    set status = 'completed',
        txid = p_txid,
        completed_at = now(),
        updated_at = now()
    where payment_id = p_payment_id;
  else
    v_idempotent := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', case when p_status = 'completed' then 'completed' else v_existing.status end
  );
end
$function$;

revoke all on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb,text)
  from public, anon, authenticated;
grant execute on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  to service_role;

create or replace function public.consume_pi_service_usage_credit(
  p_pi_uid text,
  p_payment_id text,
  p_service_key text,
  p_request_id uuid,
  p_target_sha256 text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_service_key is distinct from 'link-inspection'
     or p_request_id is null
     or p_target_sha256 is null or p_target_sha256 !~ '^[0-9a-fA-F]{64}
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed' or v_existing.completed_at is null or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  -- Same request + same target is an idempotent retry after a lost response.
  -- A different target cannot reuse an already redeemed paid credit.
  if v_existing.consumed_at is not null then
    if v_existing.consumed_request_id = p_request_id
       and v_existing.consumed_target_sha256 = lower(p_target_sha256) then
      return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', true);
    end if;
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_target_sha256 = lower(p_target_sha256),
      consumed_at = now(),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text,text,text,uuid,text)
  from public, anon, authenticated;
grant execute on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
),
  consumed_at timestamptz,
  check (
    (status = 'approved' and txid is null and completed_at is null and consumed_at is null and consumed_request_id is null)
    or
    (status = 'completed' and txid is not null and completed_at is not null
      and ((consumed_at is null and consumed_request_id is null)
        or (consumed_at is not null and consumed_request_id is not null)))
  )
);

create index if not exists pi_service_payment_intents_owner_created_idx
  on public.pi_service_payment_intents(owner_pi_uid, created_at desc);

alter table public.pi_service_payment_intents enable row level security;
revoke all on public.pi_service_payment_intents from public, anon, authenticated, service_role;
grant select on public.pi_service_payment_intents to service_role;

create or replace function public.record_pi_service_payment_intent(
  p_pi_uid text,
  p_payment_id text,
  p_status text,
  p_txid text,
  p_wallet_address text,
  p_metadata jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
  v_idempotent boolean := false;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status not in ('approved','completed')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' <> 'foresight-paths-mainnet'
     or p_metadata->>'productKey' <> 'link-inspection'
     or p_metadata->>'serviceKey' <> 'link-inspection'
     or p_metadata->>'schemaVersion' <> '1'
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status = 'approved' and p_txid is not null) then
    raise exception 'INVALID_PI_SERVICE_PAYMENT_INTENT';
  end if;

  if p_status = 'approved' then
    insert into public.pi_service_payment_intents(
      payment_id, owner_pi_uid, service_key, amount_stroops, network,
      receiving_wallet_address, payment_metadata, status
    ) values (
      p_payment_id, p_pi_uid, 'link-inspection', 300, 'Pi Network',
      p_wallet_address, p_metadata, 'approved'
    )
    on conflict (payment_id) do nothing;
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
  for update;

  if not found then
    raise exception 'PI_SERVICE_APPROVAL_INTENT_NOT_FOUND';
  end if;

  if v_existing.owner_pi_uid is distinct from p_pi_uid
     or v_existing.service_key is distinct from 'link-inspection'
     or v_existing.amount_stroops is distinct from 300
     or v_existing.network is distinct from 'Pi Network'
     or v_existing.receiving_wallet_address is distinct from p_wallet_address
     or v_existing.payment_metadata is distinct from p_metadata then
    raise exception 'PI_SERVICE_PAYMENT_INTENT_MISMATCH';
  end if;

  if v_existing.status = 'completed' then
    if p_status = 'completed' and v_existing.txid is distinct from p_txid then
      raise exception 'PI_SERVICE_PAYMENT_TXID_MISMATCH';
    end if;
    v_idempotent := true;
  elsif p_status = 'completed' then
    update public.pi_service_payment_intents
    set status = 'completed',
        txid = p_txid,
        completed_at = now(),
        updated_at = now()
    where payment_id = p_payment_id;
  else
    v_idempotent := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', case when p_status = 'completed' then 'completed' else v_existing.status end
  );
end
$function$;

revoke all on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  to service_role;

create or replace function public.consume_pi_service_usage_credit(
  p_pi_uid text,
  p_payment_id text,
  p_service_key text,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_service_key is distinct from 'link-inspection'
     or p_request_id is null then
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed' or v_existing.completed_at is null or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  -- A paid credit is strictly single-use. Even the same request ID must not
  -- cause the scanner to execute again after the first reservation.
  if v_existing.consumed_at is not null then
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_at = now(),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
)))
  )
);

create index if not exists pi_service_payment_intents_owner_created_idx
  on public.pi_service_payment_intents(owner_pi_uid, created_at desc);

alter table public.pi_service_payment_intents enable row level security;
revoke all on public.pi_service_payment_intents from public, anon, authenticated, service_role;
grant select on public.pi_service_payment_intents to service_role;

create or replace function public.record_pi_service_payment_intent(
  p_pi_uid text,
  p_payment_id text,
  p_status text,
  p_txid text,
  p_wallet_address text,
  p_metadata jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
  v_idempotent boolean := false;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status not in ('approved','completed')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' <> 'foresight-paths-mainnet'
     or p_metadata->>'productKey' <> 'link-inspection'
     or p_metadata->>'serviceKey' <> 'link-inspection'
     or p_metadata->>'schemaVersion' <> '1'
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status = 'approved' and p_txid is not null) then
    raise exception 'INVALID_PI_SERVICE_PAYMENT_INTENT';
  end if;

  if p_status = 'approved' then
    insert into public.pi_service_payment_intents(
      payment_id, owner_pi_uid, service_key, amount_stroops, network,
      receiving_wallet_address, payment_metadata, status
    ) values (
      p_payment_id, p_pi_uid, 'link-inspection', 300, 'Pi Network',
      p_wallet_address, p_metadata, 'approved'
    )
    on conflict (payment_id) do nothing;
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
  for update;

  if not found then
    raise exception 'PI_SERVICE_APPROVAL_INTENT_NOT_FOUND';
  end if;

  if v_existing.owner_pi_uid is distinct from p_pi_uid
     or v_existing.service_key is distinct from 'link-inspection'
     or v_existing.amount_stroops is distinct from 300
     or v_existing.network is distinct from 'Pi Network'
     or v_existing.receiving_wallet_address is distinct from p_wallet_address
     or v_existing.payment_metadata is distinct from p_metadata then
    raise exception 'PI_SERVICE_PAYMENT_INTENT_MISMATCH';
  end if;

  if v_existing.status = 'completed' then
    if p_status = 'completed' and v_existing.txid is distinct from p_txid then
      raise exception 'PI_SERVICE_PAYMENT_TXID_MISMATCH';
    end if;
    v_idempotent := true;
  elsif p_status = 'completed' then
    update public.pi_service_payment_intents
    set status = 'completed',
        txid = p_txid,
        completed_at = now(),
        updated_at = now()
    where payment_id = p_payment_id;
  else
    v_idempotent := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', case when p_status = 'completed' then 'completed' else v_existing.status end
  );
end
$function$;

revoke all on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  to service_role;

create or replace function public.consume_pi_service_usage_credit(
  p_pi_uid text,
  p_payment_id text,
  p_service_key text,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_service_key is distinct from 'link-inspection'
     or p_request_id is null then
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed' or v_existing.completed_at is null or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  -- A paid credit is strictly single-use. Even the same request ID must not
  -- cause the scanner to execute again after the first reservation.
  if v_existing.consumed_at is not null then
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_at = now(),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
),
  consumed_at timestamptz,
  check (
    (status = 'approved' and txid is null and completed_at is null and consumed_at is null and consumed_request_id is null)
    or
    (status = 'completed' and txid is not null and completed_at is not null
      and ((consumed_at is null and consumed_request_id is null)
        or (consumed_at is not null and consumed_request_id is not null)))
  )
);

create index if not exists pi_service_payment_intents_owner_created_idx
  on public.pi_service_payment_intents(owner_pi_uid, created_at desc);

alter table public.pi_service_payment_intents enable row level security;
revoke all on public.pi_service_payment_intents from public, anon, authenticated, service_role;
grant select on public.pi_service_payment_intents to service_role;

create or replace function public.record_pi_service_payment_intent(
  p_pi_uid text,
  p_payment_id text,
  p_status text,
  p_txid text,
  p_wallet_address text,
  p_metadata jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
  v_idempotent boolean := false;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status not in ('approved','completed')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' <> 'foresight-paths-mainnet'
     or p_metadata->>'productKey' <> 'link-inspection'
     or p_metadata->>'serviceKey' <> 'link-inspection'
     or p_metadata->>'schemaVersion' <> '1'
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status = 'approved' and p_txid is not null) then
    raise exception 'INVALID_PI_SERVICE_PAYMENT_INTENT';
  end if;

  if p_status = 'approved' then
    insert into public.pi_service_payment_intents(
      payment_id, owner_pi_uid, service_key, amount_stroops, network,
      receiving_wallet_address, payment_metadata, status
    ) values (
      p_payment_id, p_pi_uid, 'link-inspection', 300, 'Pi Network',
      p_wallet_address, p_metadata, 'approved'
    )
    on conflict (payment_id) do nothing;
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
  for update;

  if not found then
    raise exception 'PI_SERVICE_APPROVAL_INTENT_NOT_FOUND';
  end if;

  if v_existing.owner_pi_uid is distinct from p_pi_uid
     or v_existing.service_key is distinct from 'link-inspection'
     or v_existing.amount_stroops is distinct from 300
     or v_existing.network is distinct from 'Pi Network'
     or v_existing.receiving_wallet_address is distinct from p_wallet_address
     or v_existing.payment_metadata is distinct from p_metadata then
    raise exception 'PI_SERVICE_PAYMENT_INTENT_MISMATCH';
  end if;

  if v_existing.status = 'completed' then
    if p_status = 'completed' and v_existing.txid is distinct from p_txid then
      raise exception 'PI_SERVICE_PAYMENT_TXID_MISMATCH';
    end if;
    v_idempotent := true;
  elsif p_status = 'completed' then
    update public.pi_service_payment_intents
    set status = 'completed',
        txid = p_txid,
        completed_at = now(),
        updated_at = now()
    where payment_id = p_payment_id;
  else
    v_idempotent := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', case when p_status = 'completed' then 'completed' else v_existing.status end
  );
end
$function$;

revoke all on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  to service_role;

create or replace function public.consume_pi_service_usage_credit(
  p_pi_uid text,
  p_payment_id text,
  p_service_key text,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_service_key is distinct from 'link-inspection'
     or p_request_id is null then
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed' or v_existing.completed_at is null or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  -- A paid credit is strictly single-use. Even the same request ID must not
  -- cause the scanner to execute again after the first reservation.
  if v_existing.consumed_at is not null then
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_at = now(),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
 then
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed' or v_existing.completed_at is null or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  -- A paid credit is strictly single-use. Even the same request ID must not
  -- cause the scanner to execute again after the first reservation.
  if v_existing.consumed_at is not null then
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_at = now(),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
),
  consumed_at timestamptz,
  check (
    (status = 'approved' and txid is null and completed_at is null and consumed_at is null and consumed_request_id is null)
    or
    (status = 'completed' and txid is not null and completed_at is not null
      and ((consumed_at is null and consumed_request_id is null)
        or (consumed_at is not null and consumed_request_id is not null)))
  )
);

create index if not exists pi_service_payment_intents_owner_created_idx
  on public.pi_service_payment_intents(owner_pi_uid, created_at desc);

alter table public.pi_service_payment_intents enable row level security;
revoke all on public.pi_service_payment_intents from public, anon, authenticated, service_role;
grant select on public.pi_service_payment_intents to service_role;

create or replace function public.record_pi_service_payment_intent(
  p_pi_uid text,
  p_payment_id text,
  p_status text,
  p_txid text,
  p_wallet_address text,
  p_metadata jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
  v_idempotent boolean := false;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status not in ('approved','completed')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' <> 'foresight-paths-mainnet'
     or p_metadata->>'productKey' <> 'link-inspection'
     or p_metadata->>'serviceKey' <> 'link-inspection'
     or p_metadata->>'schemaVersion' <> '1'
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status = 'approved' and p_txid is not null) then
    raise exception 'INVALID_PI_SERVICE_PAYMENT_INTENT';
  end if;

  if p_status = 'approved' then
    insert into public.pi_service_payment_intents(
      payment_id, owner_pi_uid, service_key, amount_stroops, network,
      receiving_wallet_address, payment_metadata, status
    ) values (
      p_payment_id, p_pi_uid, 'link-inspection', 300, 'Pi Network',
      p_wallet_address, p_metadata, 'approved'
    )
    on conflict (payment_id) do nothing;
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
  for update;

  if not found then
    raise exception 'PI_SERVICE_APPROVAL_INTENT_NOT_FOUND';
  end if;

  if v_existing.owner_pi_uid is distinct from p_pi_uid
     or v_existing.service_key is distinct from 'link-inspection'
     or v_existing.amount_stroops is distinct from 300
     or v_existing.network is distinct from 'Pi Network'
     or v_existing.receiving_wallet_address is distinct from p_wallet_address
     or v_existing.payment_metadata is distinct from p_metadata then
    raise exception 'PI_SERVICE_PAYMENT_INTENT_MISMATCH';
  end if;

  if v_existing.status = 'completed' then
    if p_status = 'completed' and v_existing.txid is distinct from p_txid then
      raise exception 'PI_SERVICE_PAYMENT_TXID_MISMATCH';
    end if;
    v_idempotent := true;
  elsif p_status = 'completed' then
    update public.pi_service_payment_intents
    set status = 'completed',
        txid = p_txid,
        completed_at = now(),
        updated_at = now()
    where payment_id = p_payment_id;
  else
    v_idempotent := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', case when p_status = 'completed' then 'completed' else v_existing.status end
  );
end
$function$;

revoke all on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  to service_role;

create or replace function public.consume_pi_service_usage_credit(
  p_pi_uid text,
  p_payment_id text,
  p_service_key text,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_service_key is distinct from 'link-inspection'
     or p_request_id is null then
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed' or v_existing.completed_at is null or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  -- A paid credit is strictly single-use. Even the same request ID must not
  -- cause the scanner to execute again after the first reservation.
  if v_existing.consumed_at is not null then
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_at = now(),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
)))
  )
);

create index if not exists pi_service_payment_intents_owner_created_idx
  on public.pi_service_payment_intents(owner_pi_uid, created_at desc);

alter table public.pi_service_payment_intents enable row level security;
revoke all on public.pi_service_payment_intents from public, anon, authenticated, service_role;
grant select on public.pi_service_payment_intents to service_role;

create or replace function public.record_pi_service_payment_intent(
  p_pi_uid text,
  p_payment_id text,
  p_status text,
  p_txid text,
  p_wallet_address text,
  p_metadata jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
  v_idempotent boolean := false;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status not in ('approved','completed')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' <> 'foresight-paths-mainnet'
     or p_metadata->>'productKey' <> 'link-inspection'
     or p_metadata->>'serviceKey' <> 'link-inspection'
     or p_metadata->>'schemaVersion' <> '1'
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status = 'approved' and p_txid is not null) then
    raise exception 'INVALID_PI_SERVICE_PAYMENT_INTENT';
  end if;

  if p_status = 'approved' then
    insert into public.pi_service_payment_intents(
      payment_id, owner_pi_uid, service_key, amount_stroops, network,
      receiving_wallet_address, payment_metadata, status
    ) values (
      p_payment_id, p_pi_uid, 'link-inspection', 300, 'Pi Network',
      p_wallet_address, p_metadata, 'approved'
    )
    on conflict (payment_id) do nothing;
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
  for update;

  if not found then
    raise exception 'PI_SERVICE_APPROVAL_INTENT_NOT_FOUND';
  end if;

  if v_existing.owner_pi_uid is distinct from p_pi_uid
     or v_existing.service_key is distinct from 'link-inspection'
     or v_existing.amount_stroops is distinct from 300
     or v_existing.network is distinct from 'Pi Network'
     or v_existing.receiving_wallet_address is distinct from p_wallet_address
     or v_existing.payment_metadata is distinct from p_metadata then
    raise exception 'PI_SERVICE_PAYMENT_INTENT_MISMATCH';
  end if;

  if v_existing.status = 'completed' then
    if p_status = 'completed' and v_existing.txid is distinct from p_txid then
      raise exception 'PI_SERVICE_PAYMENT_TXID_MISMATCH';
    end if;
    v_idempotent := true;
  elsif p_status = 'completed' then
    update public.pi_service_payment_intents
    set status = 'completed',
        txid = p_txid,
        completed_at = now(),
        updated_at = now()
    where payment_id = p_payment_id;
  else
    v_idempotent := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', case when p_status = 'completed' then 'completed' else v_existing.status end
  );
end
$function$;

revoke all on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  to service_role;

create or replace function public.consume_pi_service_usage_credit(
  p_pi_uid text,
  p_payment_id text,
  p_service_key text,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_service_key is distinct from 'link-inspection'
     or p_request_id is null then
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed' or v_existing.completed_at is null or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  -- A paid credit is strictly single-use. Even the same request ID must not
  -- cause the scanner to execute again after the first reservation.
  if v_existing.consumed_at is not null then
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_at = now(),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
),
  consumed_at timestamptz,
  check (
    (status = 'approved' and txid is null and completed_at is null and consumed_at is null and consumed_request_id is null)
    or
    (status = 'completed' and txid is not null and completed_at is not null
      and ((consumed_at is null and consumed_request_id is null)
        or (consumed_at is not null and consumed_request_id is not null)))
  )
);

create index if not exists pi_service_payment_intents_owner_created_idx
  on public.pi_service_payment_intents(owner_pi_uid, created_at desc);

alter table public.pi_service_payment_intents enable row level security;
revoke all on public.pi_service_payment_intents from public, anon, authenticated, service_role;
grant select on public.pi_service_payment_intents to service_role;

create or replace function public.record_pi_service_payment_intent(
  p_pi_uid text,
  p_payment_id text,
  p_status text,
  p_txid text,
  p_wallet_address text,
  p_metadata jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
  v_idempotent boolean := false;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status not in ('approved','completed')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' <> 'foresight-paths-mainnet'
     or p_metadata->>'productKey' <> 'link-inspection'
     or p_metadata->>'serviceKey' <> 'link-inspection'
     or p_metadata->>'schemaVersion' <> '1'
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status = 'approved' and p_txid is not null) then
    raise exception 'INVALID_PI_SERVICE_PAYMENT_INTENT';
  end if;

  if p_status = 'approved' then
    insert into public.pi_service_payment_intents(
      payment_id, owner_pi_uid, service_key, amount_stroops, network,
      receiving_wallet_address, payment_metadata, status
    ) values (
      p_payment_id, p_pi_uid, 'link-inspection', 300, 'Pi Network',
      p_wallet_address, p_metadata, 'approved'
    )
    on conflict (payment_id) do nothing;
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
  for update;

  if not found then
    raise exception 'PI_SERVICE_APPROVAL_INTENT_NOT_FOUND';
  end if;

  if v_existing.owner_pi_uid is distinct from p_pi_uid
     or v_existing.service_key is distinct from 'link-inspection'
     or v_existing.amount_stroops is distinct from 300
     or v_existing.network is distinct from 'Pi Network'
     or v_existing.receiving_wallet_address is distinct from p_wallet_address
     or v_existing.payment_metadata is distinct from p_metadata then
    raise exception 'PI_SERVICE_PAYMENT_INTENT_MISMATCH';
  end if;

  if v_existing.status = 'completed' then
    if p_status = 'completed' and v_existing.txid is distinct from p_txid then
      raise exception 'PI_SERVICE_PAYMENT_TXID_MISMATCH';
    end if;
    v_idempotent := true;
  elsif p_status = 'completed' then
    update public.pi_service_payment_intents
    set status = 'completed',
        txid = p_txid,
        completed_at = now(),
        updated_at = now()
    where payment_id = p_payment_id;
  else
    v_idempotent := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', case when p_status = 'completed' then 'completed' else v_existing.status end
  );
end
$function$;

revoke all on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)
  to service_role;

create or replace function public.consume_pi_service_usage_credit(
  p_pi_uid text,
  p_payment_id text,
  p_service_key text,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_service_key is distinct from 'link-inspection'
     or p_request_id is null then
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select * into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed' or v_existing.completed_at is null or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  -- A paid credit is strictly single-use. Even the same request ID must not
  -- cause the scanner to execute again after the first reservation.
  if v_existing.consumed_at is not null then
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_at = now(),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.consume_pi_service_usage_credit(text,text,text,uuid)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
