-- Pi micro-economy: internal PFOs and rental-earned FPO entitlements only.
-- No FPO minting, on-chain transfer, redemption or Pi payment is performed here.
create table if not exists public.user_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pi_uid text unique,
  pi_public_key text,
  pfos_balance bigint not null default 0 check (pfos_balance >= 0),
  fpo_redeemable_earnings numeric(30,0) not null default 0 check (fpo_redeemable_earnings >= 0),
  fpo_locked numeric(30,0) not null default 0 check (fpo_locked >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.treasury_buckets (
  id boolean primary key default true check (id),
  ops_subsidy_pool bigint not null default 0 check (ops_subsidy_pool >= 0),
  locked_liquidity_vault bigint not null default 0 check (locked_liquidity_vault >= 0),
  community_rewards_pool bigint not null default 0 check (community_rewards_pool >= 0),
  development_treasury_pool bigint not null default 0 check (development_treasury_pool >= 0),
  total_pfos_burned bigint not null default 0 check (total_pfos_burned >= 0),
  total_fpo_burned numeric(30,0) not null default 0 check (total_fpo_burned = 0),
  updated_at timestamptz not null default now()
);
insert into public.treasury_buckets(id) values (true) on conflict (id) do nothing;

create table if not exists public.pi_economy_ledger (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id),
  counterparty_user_id uuid references auth.users(id),
  action_type text not null check (length(action_type) between 1 and 80),
  listing_id text,
  pfos_delta bigint not null default 0,
  fpo_entitlement_delta numeric(30,0) not null default 0,
  treasury_delta jsonb not null default '{}'::jsonb,
  -- reference_id is an operation/idempotency key, never a marketplace listing ID.
  reference_id text,
  created_at timestamptz not null default now()
);
alter table public.pi_economy_ledger add column if not exists listing_id text;

create index if not exists pi_economy_ledger_actor_created_idx
  on public.pi_economy_ledger(actor_user_id, created_at desc);
create index if not exists pi_economy_ledger_listing_created_idx
  on public.pi_economy_ledger(listing_id, created_at desc)
  where action_type = 'marketplace_rental';
create unique index if not exists pi_economy_ledger_rental_reference_idx
  on public.pi_economy_ledger(reference_id)
  where action_type = 'marketplace_rental' and reference_id is not null;

alter table public.user_wallets enable row level security;
alter table public.treasury_buckets enable row level security;
alter table public.pi_economy_ledger enable row level security;
drop policy if exists "wallet owner can read" on public.user_wallets;
create policy "wallet owner can read" on public.user_wallets for select to authenticated using (user_id = auth.uid());
drop policy if exists "ledger owner can read" on public.pi_economy_ledger;
create policy "ledger owner can read" on public.pi_economy_ledger for select to authenticated using (actor_user_id = auth.uid() or counterparty_user_id = auth.uid());
drop policy if exists "treasury read denied to clients" on public.treasury_buckets;
create policy "treasury read denied to clients" on public.treasury_buckets for select to authenticated using (false);
revoke insert, update, delete on public.user_wallets from anon, authenticated;
revoke insert, update, delete on public.treasury_buckets from anon, authenticated;
revoke insert, update, delete on public.pi_economy_ledger from anon, authenticated;

create or replace function public.process_utility_action(
  p_user_id uuid, p_action_type text, p_cost_pfos bigint
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_a bigint; v_b bigint; v_c bigint; v_d bigint;
begin
  if p_user_id is null or p_action_type is null or length(p_action_type) not between 1 and 80
     or p_cost_pfos is null or p_cost_pfos < 0 then
    raise exception 'Invalid utility action input';
  end if;

  v_a := p_cost_pfos / 4 + case when p_cost_pfos % 4 > 0 then 1 else 0 end;
  v_b := p_cost_pfos / 4 + case when p_cost_pfos % 4 > 1 then 1 else 0 end;
  v_c := p_cost_pfos / 4 + case when p_cost_pfos % 4 > 2 then 1 else 0 end;
  v_d := p_cost_pfos / 4;

  update public.user_wallets
    set pfos_balance = pfos_balance - p_cost_pfos, updated_at = now()
    where user_id = p_user_id and pfos_balance >= p_cost_pfos;
  if not found then raise exception 'Insufficient PFOs or wallet missing'; end if;

  update public.treasury_buckets set
    ops_subsidy_pool = ops_subsidy_pool + v_a,
    locked_liquidity_vault = locked_liquidity_vault + v_b,
    community_rewards_pool = community_rewards_pool + v_c,
    development_treasury_pool = development_treasury_pool + v_d,
    updated_at = now()
    where id = true;

  insert into public.pi_economy_ledger(actor_user_id, action_type, pfos_delta, treasury_delta)
    values (p_user_id, p_action_type, -p_cost_pfos,
      jsonb_build_object('ops_subsidy_pool',v_a,'locked_liquidity_vault',v_b,
        'community_rewards_pool',v_c,'development_treasury_pool',v_d));

  return jsonb_build_object('ok',true,'charged_pfos',p_cost_pfos,'treasury_total',p_cost_pfos);
end $$;

-- Drop the earlier five-argument draft so only the idempotent six-argument rental RPC remains.
drop function if exists public.process_marketplace_rental(uuid,uuid,text,numeric,integer);

create or replace function public.process_marketplace_rental(
  p_renter_id uuid,
  p_creator_id uuid,
  p_listing_id text,
  p_idempotency_key text,
  p_rental_price_fpo numeric,
  p_creator_share_bps integer
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_price_fpo numeric(30,0);
  v_total_pfos bigint;
  v_creator_fpo numeric(30,0);
  v_creator_pfos bigint;
  v_platform_pfos bigint;
  v_a bigint; v_b bigint; v_c bigint; v_d bigint;
  v_ledger_id bigint;
  v_existing record;
  v_treasury jsonb;
begin
  if p_renter_id is null or p_creator_id is null or p_listing_id is null
     or length(p_listing_id) not between 1 and 160
     or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 160
     or p_rental_price_fpo is null or p_rental_price_fpo < 0
     or p_rental_price_fpo <> trunc(p_rental_price_fpo)
     or p_creator_share_bps is null or p_creator_share_bps < 0 or p_creator_share_bps > 10000 then
    raise exception 'Invalid rental input';
  end if;
  if p_renter_id = p_creator_id then raise exception 'Self-rental is not allowed'; end if;

  v_price_fpo := p_rental_price_fpo;
  if v_price_fpo > 922337203685477 then raise exception 'Rental price exceeds PFO integer range'; end if;
  v_total_pfos := (v_price_fpo * 10000)::bigint;
  v_creator_fpo := trunc(v_price_fpo * p_creator_share_bps / 10000);
  v_creator_pfos := (v_creator_fpo * 10000)::bigint;
  v_platform_pfos := v_total_pfos - v_creator_pfos;
  v_a := v_platform_pfos / 4 + case when v_platform_pfos % 4 > 0 then 1 else 0 end;
  v_b := v_platform_pfos / 4 + case when v_platform_pfos % 4 > 1 then 1 else 0 end;
  v_c := v_platform_pfos / 4 + case when v_platform_pfos % 4 > 2 then 1 else 0 end;
  v_d := v_platform_pfos / 4;
  v_treasury := jsonb_build_object(
    'ops_subsidy_pool',v_a,
    'locked_liquidity_vault',v_b,
    'community_rewards_pool',v_c,
    'development_treasury_pool',v_d
  );

  -- Reserve the idempotency key before touching balances. A duplicate request
  -- returns the existing settlement without charging a renter a second time.
  insert into public.pi_economy_ledger(
    actor_user_id,counterparty_user_id,action_type,listing_id,reference_id
  ) values (
    p_renter_id,p_creator_id,'marketplace_rental',p_listing_id,p_idempotency_key
  )
  on conflict (reference_id)
    where action_type = 'marketplace_rental' and reference_id is not null
    do nothing
  returning id into v_ledger_id;

  if v_ledger_id is null then
    select actor_user_id,counterparty_user_id,listing_id,pfos_delta,
      fpo_entitlement_delta,treasury_delta
      into v_existing
      from public.pi_economy_ledger
      where action_type = 'marketplace_rental' and reference_id = p_idempotency_key;

    if not found then raise exception 'Rental idempotency record could not be read'; end if;
    if v_existing.actor_user_id is distinct from p_renter_id
       or v_existing.counterparty_user_id is distinct from p_creator_id
       or v_existing.listing_id is distinct from p_listing_id
       or v_existing.pfos_delta is distinct from -v_total_pfos
       or v_existing.fpo_entitlement_delta is distinct from v_creator_fpo then
      raise exception 'Idempotency key is already used for a different rental request';
    end if;

    return jsonb_build_object(
      'ok',true,'idempotent',true,
      'charged_pfos',v_total_pfos,'pfos_burned',v_total_pfos,
      'creator_fpo_entitlement',v_creator_fpo,
      'platform_fee_fpo',v_price_fpo-v_creator_fpo,
      'fpo_burned',0,'treasury_pfos',v_platform_pfos,
      'treasury',v_existing.treasury_delta
    );
  end if;

  update public.user_wallets
    set pfos_balance = pfos_balance - v_total_pfos, updated_at = now()
    where user_id = p_renter_id and pfos_balance >= v_total_pfos;
  if not found then raise exception 'Insufficient PFOs or renter wallet missing'; end if;

  insert into public.user_wallets(user_id,pfos_balance,fpo_redeemable_earnings)
    values (p_creator_id,0,v_creator_fpo)
    on conflict(user_id) do update set
      fpo_redeemable_earnings =
        public.user_wallets.fpo_redeemable_earnings + excluded.fpo_redeemable_earnings,
      updated_at = now();

  update public.treasury_buckets set
    ops_subsidy_pool = ops_subsidy_pool + v_a,
    locked_liquidity_vault = locked_liquidity_vault + v_b,
    community_rewards_pool = community_rewards_pool + v_c,
    development_treasury_pool = development_treasury_pool + v_d,
    total_pfos_burned = total_pfos_burned + v_total_pfos,
    updated_at = now()
    where id = true;

  update public.pi_economy_ledger set
    pfos_delta = -v_total_pfos,
    fpo_entitlement_delta = v_creator_fpo,
    treasury_delta = v_treasury
    where id = v_ledger_id;

  return jsonb_build_object(
    'ok',true,'idempotent',false,
    'charged_pfos',v_total_pfos,'pfos_burned',v_total_pfos,
    'creator_fpo_entitlement',v_creator_fpo,
    'platform_fee_fpo',v_price_fpo-v_creator_fpo,
    'fpo_burned',0,'treasury_pfos',v_platform_pfos,
    'treasury',v_treasury
  );
end $$;

revoke all on function public.process_utility_action(uuid,text,bigint) from public, anon, authenticated;
revoke all on function public.process_marketplace_rental(uuid,uuid,text,text,numeric,integer) from public, anon, authenticated;
grant execute on function public.process_utility_action(uuid,text,bigint) to service_role;
grant execute on function public.process_marketplace_rental(uuid,uuid,text,text,numeric,integer) to service_role;
grant select on public.user_wallets, public.pi_economy_ledger to authenticated;
