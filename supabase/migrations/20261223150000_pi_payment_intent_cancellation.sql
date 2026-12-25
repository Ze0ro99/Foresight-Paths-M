-- Allow a user-cancelled U2A payment intent to reach a durable terminal state.
-- Cancellation is permitted only for an existing approved, not-completed intent.
-- This migration does not create entitlement rows or alter completed payments.

alter table public.pi_subscription_payment_intents
  drop constraint if exists pi_subscription_payment_intents_status_check;

alter table public.pi_subscription_payment_intents
  add constraint pi_subscription_payment_intents_status_check
  check (status in ('approved', 'completed', 'cancelled'));

alter table public.pi_subscription_payment_intents
  drop constraint if exists pi_subscription_payment_intents_check;

alter table public.pi_subscription_payment_intents
  add constraint pi_subscription_payment_intents_state_check
  check (
    (status = 'approved' and txid is null and completed_at is null)
    or (status = 'completed' and txid is not null and completed_at is not null)
    or (status = 'cancelled' and txid is null and completed_at is null)
  );

create or replace function public.record_pi_subscription_payment_intent(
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
  v_existing public.pi_subscription_payment_intents%rowtype;
  v_idempotent boolean := false;
  v_result_status text;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status is null or p_status not in ('approved', 'completed', 'cancelled')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' is distinct from 'foresight-paths-mainnet'
     or p_metadata->>'planKey' is distinct from 'monthly-30d'
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status in ('approved', 'cancelled') and p_txid is not null) then
    raise exception 'INVALID_PI_SUBSCRIPTION_PAYMENT_INTENT';
  end if;

  if p_status <> 'cancelled' then
    insert into public.user_wallets(pi_uid) values (p_pi_uid)
    on conflict (pi_uid) do nothing;
  end if;

  select * into v_existing
  from public.pi_subscription_payment_intents
  where payment_id = p_payment_id
  for update;

  if found then
    if v_existing.owner_pi_uid is distinct from p_pi_uid
       or v_existing.plan_key is distinct from 'monthly-30d'
       or v_existing.amount_stroops is distinct from 1000
       or v_existing.receiving_wallet_address is distinct from p_wallet_address
       or v_existing.payment_metadata is distinct from p_metadata then
      raise exception 'PI_PAYMENT_INTENT_MISMATCH';
    end if;

    if v_existing.status = 'completed' then
      if p_status = 'cancelled' then
        raise exception 'PI_PAYMENT_ALREADY_COMPLETED';
      end if;
      if p_status = 'completed' and v_existing.txid is distinct from p_txid then
        raise exception 'PI_PAYMENT_INTENT_TXID_MISMATCH';
      end if;
      v_idempotent := true;
      v_result_status := 'completed';
    elsif v_existing.status = 'cancelled' then
      if p_status <> 'cancelled' then
        raise exception 'PI_PAYMENT_INTENT_ALREADY_CANCELLED';
      end if;
      v_idempotent := true;
      v_result_status := 'cancelled';
    elsif p_status = 'cancelled' then
      update public.pi_subscription_payment_intents
      set status = 'cancelled', updated_at = now()
      where payment_id = p_payment_id and status = 'approved';
      v_result_status := 'cancelled';
    elsif p_status = 'completed' then
      update public.pi_subscription_payment_intents
      set status = 'completed', txid = p_txid, completed_at = now(), updated_at = now()
      where payment_id = p_payment_id and status = 'approved';
      v_result_status := 'completed';
    else
      v_idempotent := true;
      v_result_status := 'approved';
    end if;
  else
    if p_status = 'cancelled' then
      raise exception 'PI_PAYMENT_INTENT_NOT_FOUND';
    end if;

    insert into public.pi_subscription_payment_intents(
      payment_id, owner_pi_uid, plan_key, amount_stroops,
      receiving_wallet_address, payment_metadata, status, txid, completed_at
    ) values (
      p_payment_id, p_pi_uid, 'monthly-30d', 1000,
      p_wallet_address, p_metadata, p_status, p_txid,
      case when p_status = 'completed' then now() else null end
    );
    v_result_status := p_status;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', v_result_status
  );
end
$function$;

revoke all on function public.record_pi_subscription_payment_intent(text,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_pi_subscription_payment_intent(text,text,text,text,text,jsonb)
  to service_role;

comment on function public.record_pi_subscription_payment_intent(text,text,text,text,text,jsonb) is
  'Records approved, completed or cancelled Mainnet U2A subscription intents. Cancellation is terminal, applies only to an existing approved intent, and can never create or extend an entitlement.';
