-- Forward-only Link Sentinel tariff update: new purchases are 0.00003 Pi (300 stroops).
-- Existing 500-stroop intents and receipts remain valid at their original price.
-- This migration does not rewrite or delete historical payment amounts.

do $migration$
begin
  if pg_catalog.to_regclass('public.pi_service_payment_intents') is null then
    raise exception 'LINK_SENTINEL_LEDGER_MISSING: apply the base service-ledger migrations first';
  end if;
  if exists (
    select 1
    from public.pi_service_payment_intents
    where amount_stroops not in (300, 500)
  ) then
    raise exception 'LINK_SENTINEL_PRICE_MIGRATION_BLOCKED: unexpected historic amount; preserve existing receipts';
  end if;
end
$migration$;

alter table public.pi_service_payment_intents
  drop constraint if exists pi_service_payment_intents_amount_stroops_check;
alter table public.pi_service_payment_intents
  add constraint pi_service_payment_intents_amount_stroops_check
  check (amount_stroops in (300, 500));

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
  v_expected_app text;
  v_idempotent boolean := false;
begin
  if p_network is null or p_network not in ('Pi Network', 'Pi Testnet') then
    raise exception 'INVALID_PI_SERVICE_NETWORK';
  end if;

  v_expected_app := case
    when p_network = 'Pi Network' then 'foresight-paths-mainnet'
    else 'foresight-paths-testnet'
  end;

  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160
     or p_payment_id is null or length(btrim(p_payment_id)) not between 8 and 160
     or p_status is null or p_status not in ('approved', 'completed')
     or p_wallet_address is null or p_wallet_address !~ '^G[A-Z2-7]{55}$'
     or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
     or p_metadata->>'app' is distinct from v_expected_app
     or p_metadata->>'productKey' is distinct from 'link-inspection'
     or p_metadata->>'serviceKey' is distinct from 'link-inspection'
     or p_metadata->>'schemaVersion' is distinct from '1'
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
     or v_existing.amount_stroops not in (300, 500)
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

revoke all on function public.record_pi_service_payment_intent(text, text, text, text, text, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.record_pi_service_payment_intent(text, text, text, text, text, jsonb, text)
  to service_role;

notify pgrst, 'reload schema';
