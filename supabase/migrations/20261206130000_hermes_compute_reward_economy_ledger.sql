-- Audit every Hermes PFO award in the shared economy ledger.
-- No reward policy is enabled or changed by this migration.

create or replace function public.settle_hermes_attested_receipt(p_receipt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_receipt public.hermes_runtime_receipts%rowtype;
  v_attestation public.hermes_runtime_attestations%rowtype;
  v_policy public.hermes_reward_policy%rowtype;
  v_ledger public.hermes_reward_ledger%rowtype;
  v_award bigint;
  v_economy_ledger_id bigint;
  v_verified_tasks integer;
  v_entitlement_id uuid;
  v_expires_at timestamptz;
begin
  if p_receipt_id is null then raise exception 'INVALID_HERMES_RECEIPT_ID'; end if;
  select * into v_receipt from public.hermes_runtime_receipts where id = p_receipt_id for update;
  if not found then raise exception 'HERMES_RECEIPT_NOT_FOUND'; end if;

  select * into v_ledger from public.hermes_reward_ledger where receipt_id = p_receipt_id for update;
  if not found then raise exception 'HERMES_REWARD_LEDGER_NOT_FOUND'; end if;
  if v_ledger.award_state = 'awarded' then
    return jsonb_build_object('ok', true, 'idempotent', true, 'pfo_awarded', v_ledger.pfo_awarded::text);
  end if;

  select * into v_policy from public.hermes_reward_policy where id = true;
  if not found or not v_policy.program_enabled then
    return jsonb_build_object('ok', false, 'blocked', 'PROGRAM_DISABLED', 'pfo_awarded', '0');
  end if;
  if v_policy.pfo_per_compute_unit is null or v_policy.minimum_tasks_for_three_months is null then
    raise exception 'HERMES_REWARD_POLICY_INCOMPLETE';
  end if;

  select * into v_attestation from public.hermes_runtime_attestations
  where receipt_id = p_receipt_id and verification_status = 'verified' for update;
  if not found then
    update public.hermes_runtime_receipts set reward_state = 'pending_external_attestation' where id = p_receipt_id;
    update public.hermes_reward_ledger set award_state = 'pending_external_attestation' where receipt_id = p_receipt_id;
    return jsonb_build_object('ok', false, 'blocked', 'EXTERNAL_ATTESTATION_REQUIRED', 'pfo_awarded', '0');
  end if;

  if v_attestation.verified_compute_units > v_receipt.compute_units then
    raise exception 'ATTESTED_UNITS_EXCEED_DECLARED_UNITS';
  end if;
  if v_receipt.event_type = 'heartbeat' or v_attestation.verified_compute_units < 1 then
    raise exception 'NO_REWARDABLE_COMPUTE';
  end if;

  v_award := v_attestation.verified_compute_units::bigint * v_policy.pfo_per_compute_unit;
  if v_award > 9007199254740991 then raise exception 'HERMES_REWARD_OVERFLOW'; end if;

  -- The economy ledger is the auditable source of every PFO balance movement.
  -- Use the immutable receipt UUID as the idempotency key, and fail closed if
  -- that key was already consumed by another economy action.
  insert into public.pi_economy_ledger(
    pi_uid, action_type, idempotency_key, pfos_delta, metadata
  ) values (
    v_receipt.owner_pi_uid,
    'hermes_compute_reward',
    p_receipt_id,
    v_award,
    jsonb_build_object(
      'receipt_id', p_receipt_id,
      'device_id', v_receipt.device_id,
      'attestation_provider', v_attestation.provider_id,
      'attestation_reference', v_attestation.attestation_reference,
      'attestation_digest', v_attestation.attestation_digest,
      'verified_compute_units', v_attestation.verified_compute_units,
      'pfo_per_compute_unit', v_policy.pfo_per_compute_unit,
      'pfo_awarded', v_award,
      'policy_version', 'pfo-per-compute-unit-v1'
    )
  )
  on conflict (pi_uid, idempotency_key) do nothing
  returning id into v_economy_ledger_id;

  if v_economy_ledger_id is null then
    raise exception 'HERMES_ECONOMY_LEDGER_KEY_CONFLICT';
  end if;

  insert into public.user_wallets(pi_uid) values (v_receipt.owner_pi_uid)
  on conflict (pi_uid) do nothing;
  update public.user_wallets
  set pfos_balance = pfos_balance + v_award, updated_at = now()
  where pi_uid = v_receipt.owner_pi_uid;

  update public.hermes_reward_ledger
  set pfo_awarded = v_award, award_state = 'awarded',
      policy_version = 'pfo-per-compute-unit-v1', awarded_at = now()
  where receipt_id = p_receipt_id;
  update public.hermes_runtime_receipts set reward_state = 'approved' where id = p_receipt_id;

  if v_receipt.event_type = 'task_completed' and v_attestation.task_verified then
    select count(*)::integer into v_verified_tasks
    from public.hermes_reward_ledger l
    join public.hermes_runtime_receipts r on r.id = l.receipt_id
    join public.hermes_runtime_attestations a on a.receipt_id = r.id
    where l.owner_pi_uid = v_receipt.owner_pi_uid
      and l.award_state = 'awarded'
      and r.event_type = 'task_completed'
      and a.verification_status = 'verified'
      and a.task_verified = true;

    update public.hermes_subscription_entitlements
    set status = 'expired'
    where owner_pi_uid = v_receipt.owner_pi_uid and status = 'active' and expires_at <= now();

    if v_verified_tasks >= v_policy.minimum_tasks_for_three_months
       and not exists (
         select 1 from public.hermes_subscription_entitlements e
         where e.owner_pi_uid = v_receipt.owner_pi_uid and e.status = 'active' and e.expires_at > now()
       ) then
      v_entitlement_id := gen_random_uuid();
      v_expires_at := now() + make_interval(months => v_policy.subscription_months);
      insert into public.hermes_subscription_entitlements(
        id, owner_pi_uid, source, starts_at, expires_at, status
      ) values (
        v_entitlement_id, v_receipt.owner_pi_uid, 'hermes_verified_runtime', now(), v_expires_at, 'active'
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true, 'idempotent', false, 'pfo_awarded', v_award::text,
    'verified_compute_units', v_attestation.verified_compute_units,
    'task_verified', v_attestation.task_verified,
    'subscription_entitlement_id', v_entitlement_id,
    'subscription_expires_at', v_expires_at
  );
end
$function$;


