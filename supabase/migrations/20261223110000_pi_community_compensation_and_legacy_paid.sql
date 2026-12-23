-- Time-limited, one-time Community compensation and verified legacy payer claims.
-- Expand the source vocabulary while preserving every existing entitlement row.
alter table public.pi_subscription_entitlements
  drop constraint if exists pi_subscription_entitlement_source_check;
alter table public.pi_subscription_entitlements
  add constraint pi_subscription_entitlement_source_check
  check (entitlement_source in ('pi_paid', 'referral', 'mixed', 'legacy_paid_compensation', 'community_compensation'));

-- The 30-hour window starts only when this migration is applied to the target DB.
-- Rewards are app entitlements only; this migration never moves Pi or PFO.

create table if not exists public.pi_community_compensation_campaigns (
  campaign_key text primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reward_days integer not null check (reward_days = 45),
  max_rewards_per_referrer integer not null default 1 check (max_rewards_per_referrer = 1),
  created_at timestamptz not null default now(),
  constraint pi_community_compensation_window_check check (ends_at > starts_at)
);

insert into public.pi_community_compensation_campaigns (
  campaign_key, starts_at, ends_at, reward_days, max_rewards_per_referrer
) values (
  'community-compensation-2026-12-23',
  pg_catalog.now(),
  pg_catalog.now() + interval '30 hours',
  45,
  1
)
on conflict (campaign_key) do nothing;

create table if not exists public.pi_community_compensation_nominations (
  campaign_key text not null
    references public.pi_community_compensation_campaigns(campaign_key) on delete restrict,
  referrer_pi_uid text not null
    references public.pi_referral_profiles(pi_uid) on delete restrict,
  referred_pi_uid text not null
    references public.pi_referral_profiles(pi_uid) on delete restrict,
  nominated_at timestamptz not null default now(),
  primary key (campaign_key, referred_pi_uid),
  constraint pi_community_compensation_no_self_nomination
    check (referrer_pi_uid <> referred_pi_uid)
);

create index if not exists pi_community_compensation_nomination_referrer_idx
  on public.pi_community_compensation_nominations(campaign_key, referrer_pi_uid, nominated_at);

create table if not exists public.pi_community_compensation_confirmations (
  campaign_key text not null
    references public.pi_community_compensation_campaigns(campaign_key) on delete restrict,
  referred_pi_uid text not null
    references public.pi_referral_profiles(pi_uid) on delete restrict,
  referrer_pi_uid text not null
    references public.pi_referral_profiles(pi_uid) on delete restrict,
  confirmed_at timestamptz not null default now(),
  primary key (campaign_key, referred_pi_uid),
  constraint pi_community_compensation_no_self_confirmation
    check (referrer_pi_uid <> referred_pi_uid),
  constraint pi_community_compensation_confirmation_pair_unique
    unique (campaign_key, referred_pi_uid, referrer_pi_uid)
);

create index if not exists pi_community_compensation_confirmation_referrer_idx
  on public.pi_community_compensation_confirmations(campaign_key, referrer_pi_uid, confirmed_at);

create table if not exists public.pi_community_compensation_rewards (
  id uuid primary key default gen_random_uuid(),
  campaign_key text not null
    references public.pi_community_compensation_campaigns(campaign_key) on delete restrict,
  referrer_pi_uid text not null
    references public.pi_referral_profiles(pi_uid) on delete restrict,
  nominated_count integer not null check (nominated_count = 5),
  confirmed_count integer not null check (confirmed_count = 5),
  reward_days integer not null check (reward_days = 45),
  granted_at timestamptz not null default now(),
  subscription_expires_at timestamptz not null,
  unique (campaign_key, referrer_pi_uid)
);

create table if not exists public.pi_legacy_paid_account_claims (
  pi_uid text primary key check (length(btrim(pi_uid)) between 3 and 160),
  wallet_address text not null unique check (wallet_address ~ '^G[A-Z2-7]{55}$'),
  payment_id text not null unique check (payment_id ~ '^[A-Za-z0-9_-]{8,160}$'),
  txid text not null unique check (txid ~ '^[A-Fa-f0-9]{32,160}$'),
  paid_amount_stroops bigint not null check (paid_amount_stroops > 0),
  payment_memo text not null,
  imported_by_pi_uid text not null check (length(btrim(imported_by_pi_uid)) between 3 and 160),
  verified_at timestamptz not null,
  claimed_at timestamptz,
  subscription_expires_at timestamptz,
  created_at timestamptz not null default now(),
  constraint pi_legacy_paid_claim_state_check check (
    (claimed_at is null and subscription_expires_at is null)
    or (claimed_at is not null and subscription_expires_at is not null)
  )
);

create index if not exists pi_legacy_paid_claims_unclaimed_idx
  on public.pi_legacy_paid_account_claims(created_at)
  where claimed_at is null;

alter table public.pi_community_compensation_campaigns enable row level security;
alter table public.pi_community_compensation_nominations enable row level security;
alter table public.pi_community_compensation_confirmations enable row level security;
alter table public.pi_community_compensation_rewards enable row level security;
alter table public.pi_legacy_paid_account_claims enable row level security;

revoke all on table
  public.pi_community_compensation_campaigns,
  public.pi_community_compensation_nominations,
  public.pi_community_compensation_confirmations,
  public.pi_community_compensation_rewards,
  public.pi_legacy_paid_account_claims
from public, anon, authenticated;

grant select, insert, update, delete on table
  public.pi_community_compensation_campaigns,
  public.pi_community_compensation_nominations,
  public.pi_community_compensation_confirmations,
  public.pi_community_compensation_rewards,
  public.pi_legacy_paid_account_claims
to service_role;

drop policy if exists "service role manages Community compensation campaigns"
  on public.pi_community_compensation_campaigns;
create policy "service role manages Community compensation campaigns"
  on public.pi_community_compensation_campaigns for all to service_role
  using (true) with check (true);

drop policy if exists "service role manages Community compensation nominations"
  on public.pi_community_compensation_nominations;
create policy "service role manages Community compensation nominations"
  on public.pi_community_compensation_nominations for all to service_role
  using (true) with check (true);

drop policy if exists "service role manages Community compensation confirmations"
  on public.pi_community_compensation_confirmations;
create policy "service role manages Community compensation confirmations"
  on public.pi_community_compensation_confirmations for all to service_role
  using (true) with check (true);

drop policy if exists "service role manages Community compensation rewards"
  on public.pi_community_compensation_rewards;
create policy "service role manages Community compensation rewards"
  on public.pi_community_compensation_rewards for all to service_role
  using (true) with check (true);

drop policy if exists "service role manages legacy paid account claims"
  on public.pi_legacy_paid_account_claims;
create policy "service role manages legacy paid account claims"
  on public.pi_legacy_paid_account_claims for all to service_role
  using (true) with check (true);

create or replace function public.award_pi_community_compensation(p_referrer_pi_uid text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_campaign public.pi_community_compensation_campaigns%rowtype;
  v_nominated integer := 0;
  v_confirmed integer := 0;
  v_now timestamptz := pg_catalog.now();
  v_expires_at timestamptz;
  v_existing public.pi_community_compensation_rewards%rowtype;
begin
  if p_referrer_pi_uid is null or length(btrim(p_referrer_pi_uid)) not between 3 and 160 then
    raise exception 'INVALID_REFERRER_UID';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('community-compensation:community-compensation-2026-12-23:' || p_referrer_pi_uid, 0)
  );

  select * into v_campaign
    from public.pi_community_compensation_campaigns
   where campaign_key = 'community-compensation-2026-12-23';

  if not found or v_now < v_campaign.starts_at or v_now >= v_campaign.ends_at then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'campaign_closed');
  end if;

  select count(*)::integer,
         count(*) filter (where c.referred_pi_uid is not null)::integer
    into v_nominated, v_confirmed
    from public.pi_community_compensation_nominations n
    left join public.pi_community_compensation_confirmations c
      on c.campaign_key = n.campaign_key
     and c.referred_pi_uid = n.referred_pi_uid
     and c.referrer_pi_uid = n.referrer_pi_uid
   where n.campaign_key = v_campaign.campaign_key
     and n.referrer_pi_uid = p_referrer_pi_uid;

  if v_nominated <> 5 or v_confirmed <> 5 then
    return pg_catalog.jsonb_build_object(
      'ok', true, 'status', 'pending',
      'nominatedCount', v_nominated, 'confirmedCount', v_confirmed
    );
  end if;

  select * into v_existing
    from public.pi_community_compensation_rewards
   where campaign_key = v_campaign.campaign_key
     and referrer_pi_uid = p_referrer_pi_uid;

  if found then
    return pg_catalog.jsonb_build_object(
      'ok', true, 'status', 'already_awarded',
      'rewardDays', v_existing.reward_days,
      'subscriptionExpiresAt', v_existing.subscription_expires_at
    );
  end if;

  insert into public.pi_subscription_entitlements (
    owner_pi_uid, plan_key, status, started_at, expires_at,
    last_payment_id, entitlement_source, updated_at
  ) values (
    p_referrer_pi_uid, 'monthly-30d', 'active', v_now,
    v_now + interval '45 days', null, 'community_compensation', v_now
  )
  on conflict (owner_pi_uid) do update
    set plan_key = 'monthly-30d',
        status = 'active',
        started_at = case
          when public.pi_subscription_entitlements.expires_at > v_now
            then public.pi_subscription_entitlements.started_at
          else v_now
        end,
        expires_at = greatest(public.pi_subscription_entitlements.expires_at, v_now)
                     + interval '45 days',
        entitlement_source = case
          when public.pi_subscription_entitlements.entitlement_source = 'community_compensation' then 'community_compensation'
          else 'mixed'
        end,
        updated_at = v_now
  returning expires_at into v_expires_at;

  insert into public.pi_community_compensation_rewards (
    campaign_key, referrer_pi_uid, nominated_count, confirmed_count,
    reward_days, granted_at, subscription_expires_at
  ) values (
    v_campaign.campaign_key, p_referrer_pi_uid, 5, 5, 45, v_now, v_expires_at
  );

  return pg_catalog.jsonb_build_object(
    'ok', true, 'status', 'awarded',
    'rewardDays', 45, 'subscriptionExpiresAt', v_expires_at
  );
end;
$function$;

create or replace function public.submit_pi_community_compensation_nominations(
  p_referrer_pi_uid text,
  p_referred_pi_uids text[]
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_campaign public.pi_community_compensation_campaigns%rowtype;
  v_ids text[];
  v_count integer;
  v_now timestamptz := pg_catalog.now();
  v_result jsonb;
  v_lock_uid text;
begin
  if p_referrer_pi_uid is null or length(btrim(p_referrer_pi_uid)) not between 3 and 160 then
    raise exception 'INVALID_REFERRER_UID';
  end if;
  if p_referred_pi_uids is null or cardinality(p_referred_pi_uids) <> 5 then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'exactly_five_ids_required');
  end if;

  select pg_catalog.array_agg(id order by id) into v_ids
    from (
      select distinct pg_catalog.btrim(u.value) as id
        from pg_catalog.unnest(p_referred_pi_uids) as u(value)
    ) as normalized;

  if coalesce(cardinality(v_ids), 0) <> 5
     or exists (
       select 1 from pg_catalog.unnest(v_ids) as u(value)
        where pg_catalog.length(u.value) not between 3 and 160
     )
     or p_referrer_pi_uid = any(v_ids) then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'invalid_or_duplicate_ids');
  end if;

  -- Lock referred identities in a stable sorted order before the referrer.
  -- Confirmation uses the same referred -> referrer order when it awards.
  -- This prevents nominee races without creating a lock-order deadlock.
  foreach v_lock_uid in array v_ids loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('community-compensation-referred:' || v_lock_uid, 0)
    );
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('community-compensation:community-compensation-2026-12-23:' || p_referrer_pi_uid, 0)
  );

  select * into v_campaign
    from public.pi_community_compensation_campaigns
   where campaign_key = 'community-compensation-2026-12-23';
  if not found or v_now < v_campaign.starts_at or v_now >= v_campaign.ends_at then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'campaign_closed');
  end if;

  if not exists (
    select 1 from public.pi_referral_profiles where pi_uid = p_referrer_pi_uid
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'referrer_not_enrolled');
  end if;

  select count(*)::integer into v_count
    from public.pi_referral_profiles
   where pi_uid = any(v_ids);
  if v_count <> 5 then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'all_five_users_must_sign_in_first');
  end if;

  if exists (
    select 1
      from public.pi_community_compensation_nominations
     where campaign_key = v_campaign.campaign_key
       and (referrer_pi_uid = p_referrer_pi_uid or referred_pi_uid = any(v_ids))
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'campaign_submission_already_used');
  end if;

  insert into public.pi_community_compensation_nominations (
    campaign_key, referrer_pi_uid, referred_pi_uid, nominated_at
  )
  select v_campaign.campaign_key, p_referrer_pi_uid, u.value, v_now
    from pg_catalog.unnest(v_ids) as u(value);

  v_result := public.award_pi_community_compensation(p_referrer_pi_uid);
  return pg_catalog.jsonb_build_object(
    'ok', true, 'status', 'submitted',
    'nominatedCount', 5, 'confirmedCount', 0,
    'award', v_result
  );
end;
$function$;

create or replace function public.confirm_pi_community_compensation_referrer(
  p_referred_pi_uid text,
  p_referrer_pi_uid text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_campaign public.pi_community_compensation_campaigns%rowtype;
  v_existing_referrer text;
  v_now timestamptz := pg_catalog.now();
  v_result jsonb;
begin
  if p_referred_pi_uid is null or length(btrim(p_referred_pi_uid)) not between 3 and 160
     or p_referrer_pi_uid is null or length(btrim(p_referrer_pi_uid)) not between 3 and 160 then
    raise exception 'INVALID_PI_UID';
  end if;
  if p_referred_pi_uid = p_referrer_pi_uid then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'self_referral');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('community-compensation-referred:' || p_referred_pi_uid, 0)
  );
  select * into v_campaign
    from public.pi_community_compensation_campaigns
   where campaign_key = 'community-compensation-2026-12-23';
  if not found or v_now < v_campaign.starts_at or v_now >= v_campaign.ends_at then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'campaign_closed');
  end if;

  if not exists (
    select 1
      from public.pi_community_compensation_nominations
     where campaign_key = v_campaign.campaign_key
       and referred_pi_uid = p_referred_pi_uid
       and referrer_pi_uid = p_referrer_pi_uid
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'no_matching_nomination');
  end if;

  if exists (
    select 1
      from public.pi_referrals historical
     where historical.referred_pi_uid = p_referred_pi_uid
       and historical.referrer_pi_uid <> p_referrer_pi_uid
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'existing_referral_attribution_mismatch');
  end if;

  insert into public.pi_community_compensation_confirmations (
    campaign_key, referred_pi_uid, referrer_pi_uid, confirmed_at
  ) values (
    v_campaign.campaign_key, p_referred_pi_uid, p_referrer_pi_uid, v_now
  )
  on conflict (campaign_key, referred_pi_uid) do nothing;

  if not found then
    select referrer_pi_uid into v_existing_referrer
      from public.pi_community_compensation_confirmations
     where campaign_key = v_campaign.campaign_key
       and referred_pi_uid = p_referred_pi_uid;
    if v_existing_referrer <> p_referrer_pi_uid then
      return pg_catalog.jsonb_build_object('ok', false, 'status', 'already_confirmed_for_another_referrer');
    end if;
  end if;

  v_result := public.award_pi_community_compensation(p_referrer_pi_uid);
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'status', case when v_result ->> 'status' = 'awarded' then 'awarded' else 'confirmed' end,
    'award', v_result
  );
end;
$function$;

create or replace function public.get_pi_community_compensation_status(p_pi_uid text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_campaign public.pi_community_compensation_campaigns%rowtype;
  v_nominated integer := 0;
  v_confirmed integer := 0;
  v_confirmed_referrer text;
  v_reward public.pi_community_compensation_rewards%rowtype;
  v_now timestamptz := pg_catalog.now();
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160 then
    raise exception 'INVALID_PI_UID';
  end if;

  select * into v_campaign
    from public.pi_community_compensation_campaigns
   where campaign_key = 'community-compensation-2026-12-23';
  if not found then
    return pg_catalog.jsonb_build_object('campaignActive', false, 'status', 'not_configured');
  end if;

  select count(*)::integer,
         count(*) filter (where c.referred_pi_uid is not null)::integer
    into v_nominated, v_confirmed
    from public.pi_community_compensation_nominations n
    left join public.pi_community_compensation_confirmations c
      on c.campaign_key = n.campaign_key
     and c.referred_pi_uid = n.referred_pi_uid
     and c.referrer_pi_uid = n.referrer_pi_uid
   where n.campaign_key = v_campaign.campaign_key
     and n.referrer_pi_uid = p_pi_uid;

  select referrer_pi_uid into v_confirmed_referrer
    from public.pi_community_compensation_confirmations
   where campaign_key = v_campaign.campaign_key
     and referred_pi_uid = p_pi_uid;

  select * into v_reward
    from public.pi_community_compensation_rewards
   where campaign_key = v_campaign.campaign_key
     and referrer_pi_uid = p_pi_uid;

  return pg_catalog.jsonb_build_object(
    'campaignActive', v_now >= v_campaign.starts_at and v_now < v_campaign.ends_at,
    'serverNow', v_now,
    'startsAt', v_campaign.starts_at,
    'endsAt', v_campaign.ends_at,
    'nominatedCount', v_nominated,
    'confirmedCount', v_confirmed,
    'confirmedReferrerUid', v_confirmed_referrer,
    'rewarded', found and v_reward.referrer_pi_uid is not null,
    'rewardDays', case when v_reward.referrer_pi_uid is not null then v_reward.reward_days else 0 end,
    'subscriptionExpiresAt', v_reward.subscription_expires_at
  );
end;
$function$;

create or replace function public.import_pi_legacy_paid_accounts(
  p_admin_pi_uid text,
  p_records jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_count integer;
  v_existing integer;
  v_inserted integer;
begin
  if p_admin_pi_uid is null or length(btrim(p_admin_pi_uid)) not between 3 and 160 then
    raise exception 'INVALID_ADMIN_UID';
  end if;
  if p_records is null or pg_catalog.jsonb_typeof(p_records) is distinct from 'array' then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'exactly_18_verified_payments_required');
  end if;
  if pg_catalog.jsonb_array_length(p_records) <> 18 then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'exactly_18_verified_payments_required');
  end if;

  select count(*)::integer into v_count
    from pg_catalog.jsonb_to_recordset(p_records) as r(
      pi_uid text, wallet_address text, payment_id text, txid text,
      amount_stroops bigint, payment_memo text
    );
  if v_count <> 18
     or exists (
       select 1 from pg_catalog.jsonb_to_recordset(p_records) as r(
         pi_uid text, wallet_address text, payment_id text, txid text,
         amount_stroops bigint, payment_memo text
       )
       where r.pi_uid is null or length(btrim(r.pi_uid)) not between 3 and 160
          or r.wallet_address !~ '^G[A-Z2-7]{55}$'
          or r.payment_id !~ '^[A-Za-z0-9_-]{8,160}$'
          or r.txid !~ '^[A-Fa-f0-9]{32,160}$'
          or r.amount_stroops is null or r.amount_stroops <= 0
          or r.payment_memo is null or length(r.payment_memo) > 200
     )
     or (select count(distinct r.pi_uid) from pg_catalog.jsonb_to_recordset(p_records) as r(
           pi_uid text, wallet_address text, payment_id text, txid text,
           amount_stroops bigint, payment_memo text
         )) <> 18
     or (select count(distinct r.wallet_address) from pg_catalog.jsonb_to_recordset(p_records) as r(
           pi_uid text, wallet_address text, payment_id text, txid text,
           amount_stroops bigint, payment_memo text
         )) <> 18
     or (select count(distinct r.payment_id) from pg_catalog.jsonb_to_recordset(p_records) as r(
           pi_uid text, wallet_address text, payment_id text, txid text,
           amount_stroops bigint, payment_memo text
         )) <> 18
     or (select count(distinct r.txid) from pg_catalog.jsonb_to_recordset(p_records) as r(
           pi_uid text, wallet_address text, payment_id text, txid text,
           amount_stroops bigint, payment_memo text
         )) <> 18 then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'invalid_or_duplicate_import_rows');
  end if;

  select count(*)::integer into v_existing
    from public.pi_legacy_paid_account_claims t
    join pg_catalog.jsonb_to_recordset(p_records) as r(
      pi_uid text, wallet_address text, payment_id text, txid text,
      amount_stroops bigint, payment_memo text
    )
      on t.pi_uid = r.pi_uid
     and t.wallet_address = r.wallet_address
     and t.payment_id = r.payment_id
     and t.txid = r.txid
     and t.paid_amount_stroops = r.amount_stroops
     and t.payment_memo = r.payment_memo
     and t.imported_by_pi_uid = p_admin_pi_uid;

  if v_existing = 18 then
    return pg_catalog.jsonb_build_object('ok', true, 'status', 'already_imported', 'importedCount', 18);
  elsif v_existing <> 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'status', 'partial_import_conflict');
  end if;

  insert into public.pi_referral_profiles(pi_uid, referral_code)
  select distinct r.pi_uid,
         pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 16))
    from pg_catalog.jsonb_to_recordset(p_records) as r(
      pi_uid text, wallet_address text, payment_id text, txid text,
      amount_stroops bigint, payment_memo text
    )
  on conflict (pi_uid) do nothing;

  insert into public.pi_legacy_paid_account_claims (
    pi_uid, wallet_address, payment_id, txid, paid_amount_stroops,
    payment_memo, imported_by_pi_uid, verified_at
  )
  select r.pi_uid, r.wallet_address, r.payment_id, r.txid, r.amount_stroops,
         r.payment_memo, p_admin_pi_uid, pg_catalog.now()
    from pg_catalog.jsonb_to_recordset(p_records) as r(
      pi_uid text, wallet_address text, payment_id text, txid text,
      amount_stroops bigint, payment_memo text
    );

  get diagnostics v_inserted = row_count;
  if v_inserted <> 18 then
    raise exception 'LEGACY_PAID_IMPORT_COUNT_MISMATCH';
  end if;

  return pg_catalog.jsonb_build_object('ok', true, 'status', 'imported', 'importedCount', v_inserted);
end;
$function$;

create or replace function public.claim_pi_legacy_paid_account(p_pi_uid text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_claim public.pi_legacy_paid_account_claims%rowtype;
  v_now timestamptz := pg_catalog.now();
  v_expires_at timestamptz;
begin
  if p_pi_uid is null or length(btrim(p_pi_uid)) not between 3 and 160 then
    raise exception 'INVALID_PI_UID';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('legacy-paid-claim:' || p_pi_uid, 0)
  );

  select * into v_claim
    from public.pi_legacy_paid_account_claims
   where pi_uid = p_pi_uid
   for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', true, 'status', 'not_eligible');
  end if;

  if v_claim.claimed_at is not null then
    return pg_catalog.jsonb_build_object(
      'ok', true, 'status', 'already_claimed',
      'subscriptionExpiresAt', v_claim.subscription_expires_at
    );
  end if;

  insert into public.pi_subscription_entitlements (
    owner_pi_uid, plan_key, status, started_at, expires_at,
    last_payment_id, entitlement_source, updated_at
  ) values (
    p_pi_uid, 'monthly-30d', 'active', v_now,
    v_now + interval '30 days', null, 'legacy_paid_compensation', v_now
  )
  on conflict (owner_pi_uid) do update
    set plan_key = 'monthly-30d',
        status = 'active',
        started_at = case
          when public.pi_subscription_entitlements.expires_at > v_now
            then public.pi_subscription_entitlements.started_at
          else v_now
        end,
        expires_at = greatest(public.pi_subscription_entitlements.expires_at, v_now)
                     + interval '30 days',
        entitlement_source = case
          when public.pi_subscription_entitlements.entitlement_source = 'pi_paid' then 'mixed'
          when public.pi_subscription_entitlements.entitlement_source <> 'legacy_paid_compensation' then 'mixed'
          else public.pi_subscription_entitlements.entitlement_source
        end,
        updated_at = v_now
  returning expires_at into v_expires_at;

  update public.pi_legacy_paid_account_claims
     set claimed_at = v_now,
         subscription_expires_at = v_expires_at
   where pi_uid = p_pi_uid;

  return pg_catalog.jsonb_build_object(
    'ok', true, 'status', 'granted',
    'rewardDays', 30, 'subscriptionExpiresAt', v_expires_at
  );
end;
$function$;

create or replace function public.get_pi_legacy_paid_import_status()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select pg_catalog.jsonb_build_object(
    'importedCount', (select count(*)::integer from public.pi_legacy_paid_account_claims),
    'claimedCount', (select count(*)::integer from public.pi_legacy_paid_account_claims where claimed_at is not null),
    'unclaimedCount', (select count(*)::integer from public.pi_legacy_paid_account_claims where claimed_at is null)
  );
$function$;

revoke all on function public.award_pi_community_compensation(text) from public, anon, authenticated;
revoke all on function public.submit_pi_community_compensation_nominations(text, text[]) from public, anon, authenticated;
revoke all on function public.confirm_pi_community_compensation_referrer(text, text) from public, anon, authenticated;
revoke all on function public.get_pi_community_compensation_status(text) from public, anon, authenticated;
revoke all on function public.import_pi_legacy_paid_accounts(text, jsonb) from public, anon, authenticated;
revoke all on function public.claim_pi_legacy_paid_account(text) from public, anon, authenticated;
revoke all on function public.get_pi_legacy_paid_import_status() from public, anon, authenticated;

grant execute on function public.award_pi_community_compensation(text) to service_role;
grant execute on function public.submit_pi_community_compensation_nominations(text, text[]) to service_role;
grant execute on function public.confirm_pi_community_compensation_referrer(text, text) to service_role;
grant execute on function public.get_pi_community_compensation_status(text) to service_role;
grant execute on function public.import_pi_legacy_paid_accounts(text, jsonb) to service_role;
grant execute on function public.claim_pi_legacy_paid_account(text) to service_role;
grant execute on function public.get_pi_legacy_paid_import_status() to service_role;
