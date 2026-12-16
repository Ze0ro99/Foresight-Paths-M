-- Tighten reservation-shape validation and prevent a completed request from
-- being re-executed when the client repeats the same request ID after success.
alter table public.pi_service_payment_intents
  drop constraint if exists pi_service_payment_intents_reservation_shape_check;

alter table public.pi_service_payment_intents
  add constraint pi_service_payment_intents_reservation_shape_check
  check (
    (reservation_request_id is null and reservation_target_sha256 is null and reservation_expires_at is null)
    or
    (
      reservation_request_id is not null
      and reservation_target_sha256 is not null
      and reservation_target_sha256 ~ '^[0-9a-f]{64}$'
      and reservation_expires_at is not null
    )
  );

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
      return jsonb_build_object('ok', false, 'status', 'already_consumed', 'idempotent', true);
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

notify pgrst, 'reload schema';
