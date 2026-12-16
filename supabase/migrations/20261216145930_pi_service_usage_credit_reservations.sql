-- Serialize concurrent Link Sentinel scans against one completed U2A credit.
-- Existing base ledger migration 20261216140632 is intentionally left unchanged.
-- A short reservation is acquired before the target HTTP request, finalized only
-- after a successful inspection report, and released on inspection failure.

alter table public.pi_service_payment_intents
  add column if not exists reservation_request_id uuid,
  add column if not exists reservation_target_sha256 text,
  add column if not exists reservation_expires_at timestamptz;

do $migration$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.pi_service_payment_intents'::regclass
      and conname = 'pi_service_payment_intents_reservation_shape_check'
  ) then
    alter table public.pi_service_payment_intents
      add constraint pi_service_payment_intents_reservation_shape_check
      check (
        (reservation_request_id is null and reservation_target_sha256 is null and reservation_expires_at is null)
        or
        (
          reservation_request_id is not null
          and reservation_target_sha256 ~ '^[0-9a-f]{64}$'
          and reservation_expires_at is not null
        )
      );
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.pi_service_payment_intents'::regclass
      and conname = 'pi_service_payment_intents_consumed_not_reserved_check'
  ) then
    alter table public.pi_service_payment_intents
      add constraint pi_service_payment_intents_consumed_not_reserved_check
      check (consumed_at is null or reservation_request_id is null);
  end if;
end
$migration$;

create or replace function public.reserve_pi_service_usage_credit(
  p_pi_uid text,
  p_payment_id text,
  p_service_key text,
  p_request_id uuid,
  p_target_sha256 text,
  p_reservation_seconds integer default 45
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_service_payment_intents%rowtype;
  v_retry_after integer;
  v_reservation_seconds integer;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_service_key is distinct from 'link-inspection'
     or p_request_id is null
     or p_target_sha256 is null
     or p_target_sha256 !~ '^[0-9a-fA-F]{64}$' then
    raise exception 'INVALID_PI_SERVICE_USAGE_RESERVATION';
  end if;

  v_reservation_seconds := greatest(15, least(coalesce(p_reservation_seconds, 45), 120));

  select *
  into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'idempotent', false);
  end if;

  if v_existing.status <> 'completed'
     or v_existing.completed_at is null
     or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  if v_existing.consumed_at is not null then
    if v_existing.consumed_request_id = p_request_id
       and v_existing.consumed_target_sha256 = lower(p_target_sha256) then
      return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', true);
    end if;
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  if v_existing.reservation_expires_at is not null
     and v_existing.reservation_expires_at > now() then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from (v_existing.reservation_expires_at - now())))::integer
    );

    if v_existing.reservation_request_id = p_request_id
       and v_existing.reservation_target_sha256 = lower(p_target_sha256) then
      return jsonb_build_object(
        'ok', false, 'status', 'in_progress', 'idempotent', true,
        'retry_after_seconds', v_retry_after
      );
    end if;

    return jsonb_build_object(
      'ok', false, 'status', 'reserved', 'idempotent', false,
      'retry_after_seconds', v_retry_after
    );
  end if;

  update public.pi_service_payment_intents
  set reservation_request_id = p_request_id,
      reservation_target_sha256 = lower(p_target_sha256),
      reservation_expires_at = now() + make_interval(secs => v_reservation_seconds),
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object(
    'ok', true, 'status', 'reserved', 'idempotent', false,
    'retry_after_seconds', v_reservation_seconds
  );
end
$function$;

revoke all on function public.reserve_pi_service_usage_credit(text, text, text, uuid, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.reserve_pi_service_usage_credit(text, text, text, uuid, text, integer)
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
     or p_target_sha256 is null
     or p_target_sha256 !~ '^[0-9a-fA-F]{64}$' then
    raise exception 'INVALID_PI_SERVICE_USAGE_CREDIT';
  end if;

  select *
  into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found
     or v_existing.status <> 'completed'
     or v_existing.completed_at is null
     or v_existing.txid is null then
    return jsonb_build_object('ok', false, 'status', 'not_completed', 'idempotent', false);
  end if;

  if v_existing.consumed_at is not null then
    if v_existing.consumed_request_id = p_request_id
       and v_existing.consumed_target_sha256 = lower(p_target_sha256) then
      return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', true);
    end if;
    return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', false);
  end if;

  if v_existing.reservation_request_id is distinct from p_request_id
     or v_existing.reservation_target_sha256 is distinct from lower(p_target_sha256)
     or v_existing.reservation_expires_at is null
     or v_existing.reservation_expires_at <= now() then
    return jsonb_build_object('ok', false, 'status', 'reservation_lost', 'idempotent', false);
  end if;

  update public.pi_service_payment_intents
  set consumed_request_id = p_request_id,
      consumed_target_sha256 = lower(p_target_sha256),
      consumed_at = now(),
      reservation_request_id = null,
      reservation_target_sha256 = null,
      reservation_expires_at = null,
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'status', 'consumed', 'idempotent', false);
end
$function$;

revoke all on function public.consume_pi_service_usage_credit(text, text, text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.consume_pi_service_usage_credit(text, text, text, uuid, text)
  to service_role;

create or replace function public.release_pi_service_usage_reservation(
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
     or p_target_sha256 is null
     or p_target_sha256 !~ '^[0-9a-fA-F]{64}$' then
    raise exception 'INVALID_PI_SERVICE_USAGE_RESERVATION';
  end if;

  select *
  into v_existing
  from public.pi_service_payment_intents
  where payment_id = p_payment_id
    and owner_pi_uid = p_pi_uid
    and service_key = p_service_key
  for update;

  if not found
     or v_existing.consumed_at is not null
     or v_existing.reservation_request_id is distinct from p_request_id
     or v_existing.reservation_target_sha256 is distinct from lower(p_target_sha256) then
    return jsonb_build_object('ok', false, 'released', false);
  end if;

  update public.pi_service_payment_intents
  set reservation_request_id = null,
      reservation_target_sha256 = null,
      reservation_expires_at = null,
      updated_at = now()
  where payment_id = p_payment_id;

  return jsonb_build_object('ok', true, 'released', true);
end
$function$;

revoke all on function public.release_pi_service_usage_reservation(text, text, text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.release_pi_service_usage_reservation(text, text, text, uuid, text)
  to service_role;

create or replace function public.pi_service_usage_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_service_payment_intents') is not null
    and pg_catalog.to_regprocedure('public.record_pi_service_payment_intent(text,text,text,text,text,jsonb,text)') is not null
    and pg_catalog.to_regprocedure('public.reserve_pi_service_usage_credit(text,text,text,uuid,text,integer)') is not null
    and pg_catalog.to_regprocedure('public.consume_pi_service_usage_credit(text,text,text,uuid,text)') is not null
    and pg_catalog.to_regprocedure('public.release_pi_service_usage_reservation(text,text,text,uuid,text)') is not null;
$function$;

revoke all on function public.pi_service_usage_ledger_ready() from public, anon, authenticated, service_role;
grant execute on function public.pi_service_usage_ledger_ready() to service_role;

notify pgrst, 'reload schema';
