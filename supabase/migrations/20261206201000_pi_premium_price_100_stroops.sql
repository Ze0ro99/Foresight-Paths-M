-- Move new Premium checkouts to 0.00001 Pi (100 stroops), while preserving
-- existing 0.0001 Pi (1,000 stroop) completed payments and recovery idempotency.
alter table public.pi_subscription_payments
  drop constraint if exists pi_subscription_payments_amount_stroops_check;
alter table public.pi_subscription_payments
  add constraint pi_subscription_payments_amount_stroops_check
  check (amount_stroops in (100, 1000));

alter table public.pi_subscription_payment_intents
  drop constraint if exists pi_subscription_payment_intents_amount_stroops_check;
alter table public.pi_subscription_payment_intents
  add constraint pi_subscription_payment_intents_amount_stroops_check
  check (amount_stroops in (100, 1000));

drop function if exists public.record_pi_subscription_payment_intent(text,text,text,text,text,jsonb);

create function public.record_pi_subscription_payment_intent(
  p_pi_uid text,
  p_payment_id text,
  p_status text,
  p_txid text,
  p_wallet_address text,
  p_metadata jsonb,
  p_amount_stroops bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_subscription_payment_intents%rowtype;
  v_idempotent boolean := false;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status not in ('approved','completed')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' <> 'foresight-paths-mainnet'
     or p_metadata->>'planKey' <> 'monthly-30d'
     or p_amount_stroops not in (100, 1000)
     or (p_status = 'completed' and (p_txid is null or length(btrim(p_txid)) not between 32 and 160))
     or (p_status = 'approved' and p_txid is not null) then
    raise exception 'INVALID_PI_SUBSCRIPTION_PAYMENT_INTENT';
  end if;

  insert into public.user_wallets(pi_uid) values (p_pi_uid)
  on conflict (pi_uid) do nothing;

  select * into v_existing
  from public.pi_subscription_payment_intents
  where payment_id = p_payment_id
  for update;

  if found then
    if v_existing.owner_pi_uid is distinct from p_pi_uid
       or v_existing.plan_key is distinct from 'monthly-30d'
       or v_existing.amount_stroops is distinct from p_amount_stroops
       or v_existing.receiving_wallet_address is distinct from p_wallet_address
       or v_existing.payment_metadata is distinct from p_metadata then
      raise exception 'PI_PAYMENT_INTENT_MISMATCH';
    end if;

    if v_existing.status = 'completed' then
      if p_status = 'completed' and v_existing.txid is distinct from p_txid then
        raise exception 'PI_PAYMENT_INTENT_TXID_MISMATCH';
      end if;
      v_idempotent := true;
    elsif p_status = 'completed' then
      update public.pi_subscription_payment_intents
      set status = 'completed', txid = p_txid, completed_at = now(), updated_at = now()
      where payment_id = p_payment_id;
    else
      v_idempotent := true;
    end if;
  else
    insert into public.pi_subscription_payment_intents(
      payment_id, owner_pi_uid, plan_key, amount_stroops,
      receiving_wallet_address, payment_metadata, status, txid, completed_at
    ) values (
      p_payment_id, p_pi_uid, 'monthly-30d', p_amount_stroops,
      p_wallet_address, p_metadata, p_status, p_txid,
      case when p_status = 'completed' then now() else null end
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_id', p_payment_id,
    'status', p_status
  );
end
$function$;

revoke all on function public.record_pi_subscription_payment_intent(text,text,text,text,text,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.record_pi_subscription_payment_intent(text,text,text,text,text,jsonb,bigint) to service_role;

create or replace function public.grant_pi_monthly_subscription(
  p_pi_uid text,
  p_payment_id text,
  p_txid text,
  p_network text,
  p_amount_stroops bigint,
  p_plan_key text
)
returns table(status text, started_at timestamptz, expires_at timestamptz, was_granted boolean)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pi_subscription_payments%rowtype;
  v_subscription public.pi_subscription_entitlements%rowtype;
  v_now timestamptz := now();
begin
  if p_pi_uid is null or length(p_pi_uid) < 1 or length(p_pi_uid) > 256
     or p_payment_id is null or length(p_payment_id) < 8 or length(p_payment_id) > 160
     or p_txid is null or length(p_txid) < 32 or length(p_txid) > 160
     or p_network <> 'Pi Network'
     or p_amount_stroops not in (100, 1000)
     or p_plan_key <> 'monthly-30d' then
    raise exception 'Invalid verified Mainnet monthly payment data';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_pi_uid, 0));

  select * into v_existing
    from public.pi_subscription_payments
   where payment_id = p_payment_id
   for update;

  if found then
    if v_existing.owner_pi_uid <> p_pi_uid or v_existing.txid <> p_txid
       or v_existing.amount_stroops <> p_amount_stroops or v_existing.plan_key <> p_plan_key then
      raise exception 'Payment ID is already bound to a different subscription purchase';
    end if;
    select * into v_subscription
      from public.pi_subscription_entitlements
     where owner_pi_uid = p_pi_uid;
    if not found then
      raise exception 'Existing payment has no entitlement record; manual reconciliation required';
    end if;
    return query select v_subscription.status, v_subscription.started_at, v_subscription.expires_at, false;
    return;
  end if;

  if exists (select 1 from public.pi_subscription_payments where txid = p_txid) then
    raise exception 'Transaction ID is already bound to another payment';
  end if;

  insert into public.pi_subscription_payments (
    payment_id, txid, owner_pi_uid, network, plan_key, amount_stroops, completed_at
  ) values (
    p_payment_id, p_txid, p_pi_uid, p_network, p_plan_key, p_amount_stroops, v_now
  );

  insert into public.pi_subscription_entitlements (
    owner_pi_uid, plan_key, status, started_at, expires_at, last_payment_id, updated_at
  ) values (
    p_pi_uid, p_plan_key, 'active', v_now, v_now + interval '30 days', p_payment_id, v_now
  )
  on conflict (owner_pi_uid) do update
    set plan_key = excluded.plan_key,
        status = 'active',
        started_at = case
          when public.pi_subscription_entitlements.expires_at > v_now
            then public.pi_subscription_entitlements.started_at
          else v_now
        end,
        expires_at = greatest(public.pi_subscription_entitlements.expires_at, v_now) + interval '30 days',
        last_payment_id = excluded.last_payment_id,
        updated_at = v_now
  returning * into v_subscription;

  update public.pi_subscription_payments
     set entitlement_expires_at = v_subscription.expires_at
   where payment_id = p_payment_id;

  return query select v_subscription.status, v_subscription.started_at, v_subscription.expires_at, true;
end;
$function$;

revoke all on function public.grant_pi_monthly_subscription(text,text,text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.grant_pi_monthly_subscription(text,text,text,text,bigint,text) to service_role;


create or replace function public.pi_subscription_ledger_ready()
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select
    pg_catalog.to_regclass('public.pi_subscription_entitlements') is not null
    and pg_catalog.to_regclass('public.pi_subscription_payments') is not null
    and pg_catalog.to_regclass('public.pi_subscription_payment_intents') is not null
    and exists (
      select 1 from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'record_pi_subscription_payment_intent'
        and pg_catalog.pg_get_function_identity_arguments(p.oid) =
          'p_pi_uid text, p_payment_id text, p_status text, p_txid text, p_wallet_address text, p_metadata jsonb, p_amount_stroops bigint'
    );
$function$;
revoke all on function public.pi_subscription_ledger_ready() from public, anon, authenticated;
grant execute on function public.pi_subscription_ledger_ready() to service_role;
