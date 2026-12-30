-- Enforce one total seller/demand ceiling: final PFO price <= 115% of
-- the bounded workload-cost proxy (base_pfos_per_effort_unit * normalized effort).
-- The workload basis is a deterministic internal estimate, not a measured cloud
-- invoice, electricity cost or guaranteed provider expenditure.
-- Existing listings are re-priced only when the pricing functions are next called.
-- This migration does not settle any sale/rental, debit balances, or issue PFO/Pi.

create or replace function public.refresh_agent_marketplace_reference_price(
  p_listing_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_listing public.agent_marketplace_listings%rowtype;
  v_pricing public.agent_marketplace_pfo_pricing%rowtype;
  v_policy public.marketplace_pricing_policy%rowtype;
  v_effort integer;
  v_demand integer;
  v_demand_bps integer;
  v_cost numeric(30,0);
  v_reference numeric(30,0);
  v_final numeric(30,0);
  v_markup integer;
  v_cap numeric(30,0);
begin
  select * into v_listing
  from public.agent_marketplace_listings
  where id = p_listing_id and listing_status = 'published'
  for update;
  if not found then raise exception 'LISTING_NOT_AVAILABLE'; end if;

  select * into v_pricing
  from public.agent_marketplace_pfo_pricing
  where listing_id = p_listing_id and enabled = true
  for update;
  if not found then raise exception 'PFO_PRICING_NOT_AVAILABLE'; end if;

  select * into v_policy from public.marketplace_pricing_policy where id = true;
  if not found then raise exception 'MARKETPLACE_PRICING_POLICY_UNAVAILABLE'; end if;

  select coalesce(
    least(100, greatest(1, round(avg((r.result ->> 'marketplace_effort_units')::numeric))::integer)),
    case when v_listing.capability_level = 'demo' then 2 else 1 end
  )
  into v_effort
  from public.agent_runs r
  where r.agent_id = v_listing.agent_id
    and r.owner_pi_uid = v_listing.owner_pi_uid
    and r.created_at >= now() - interval '30 days'
    and r.result ? 'marketplace_effort_units'
    and (r.result ->> 'marketplace_effort_units') ~ '^[0-9]{1,3}$'
    and (r.result ->> 'marketplace_effort_units')::integer between 1 and 100
    and r.run_status not in ('unavailable','failed','error');

  select count(distinct e.renter_pi_uid)::integer
  into v_demand
  from public.agent_marketplace_rental_entitlements e
  where e.listing_id = p_listing_id
    and e.renter_pi_uid <> v_listing.owner_pi_uid
    and e.created_at >= now() - interval '30 days';

  v_demand_bps := least(
    v_policy.max_demand_premium_bps,
    v_demand * v_policy.demand_premium_bps_per_unique_renter
  );
  -- Cost basis is a bounded workload proxy in PFOs, not a measured provider invoice.
  v_cost := greatest(1, ceil(v_policy.base_pfos_per_effort_unit::numeric * v_effort));
  -- Demand premium and seller markup share one final ceiling: at most 15% over cost.
  v_cap := ceil(v_cost * (10000 + v_policy.seller_markup_cap_bps) / 10000);
  v_reference := least(v_cap, greatest(1, ceil(
    v_cost * (10000 + v_demand_bps) / 10000
  )));

  if v_reference > 9007199254740991 or v_cap > 9007199254740991 then
    raise exception 'ALGORITHMIC_PRICE_OVERFLOW';
  end if;

  if v_pricing.pricing_mode = 'algorithmic' then
    v_final := v_reference;
  else
    if v_pricing.seller_price_pfos is null then raise exception 'SELLER_PRICE_REQUIRED'; end if;
    -- Seller input is clamped to the same 115%-of-cost ceiling as algorithmic demand pricing.
    v_final := least(v_pricing.seller_price_pfos::numeric, v_cap);
  end if;
  v_markup := greatest(0, least(1500, floor((v_final - v_cost) * 10000 / v_cost)::integer));

  update public.agent_marketplace_pfo_pricing
  set price_pfos = v_final::bigint,
      algorithmic_reference_pfos = v_reference::bigint,
      workload_units = v_effort,
      unique_renters_30d = v_demand,
      seller_markup_bps = v_markup,
      last_priced_at = now(),
      updated_at = now()
  where listing_id = p_listing_id;

  if v_pricing.last_priced_at is null
     or v_pricing.price_pfos is distinct from v_final::bigint
     or v_pricing.algorithmic_reference_pfos is distinct from v_reference::bigint
     or v_pricing.workload_units is distinct from v_effort
     or v_pricing.unique_renters_30d is distinct from v_demand
     or v_pricing.seller_markup_bps is distinct from v_markup then
    insert into public.agent_marketplace_price_history(
      listing_id, listing_version, pricing_mode, reference_price_pfos, charged_price_pfos,
      workload_units, unique_renters_30d, seller_markup_bps
    ) values (
      p_listing_id, v_listing.current_version, v_pricing.pricing_mode,
      v_reference::bigint, v_final::bigint, v_effort, v_demand, v_markup
    );
  end if;

  return jsonb_build_object(
    'ok', true, 'listing_id', p_listing_id, 'pricing_mode', v_pricing.pricing_mode,
    'estimated_cost_basis_pfos', v_cost::text,
    'maximum_price_pfos', v_cap::text,
    'reference_price_pfos', v_reference::text, 'price_pfos', v_final::text,
    'workload_units', v_effort, 'unique_renters_30d', v_demand,
    'demand_premium_bps', v_demand_bps,
    'seller_markup_bps', v_markup, 'seller_markup_cap_bps', v_policy.seller_markup_cap_bps
  );
end
$function$;

create or replace function public.refresh_agent_marketplace_sale_price(
  p_listing_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rental_snapshot jsonb;
  v_pricing public.agent_marketplace_pfo_pricing%rowtype;
  v_listing public.agent_marketplace_listings%rowtype;
  v_policy public.marketplace_pricing_policy%rowtype;
  v_effort integer;
  v_demand integer;
  v_demand_bps integer;
  v_cost numeric(30,0);
  v_reference numeric(30,0);
  v_final numeric(30,0);
  v_cap numeric(30,0);
  v_markup integer;
begin
  v_rental_snapshot := public.refresh_agent_marketplace_reference_price(p_listing_id);
  if coalesce((v_rental_snapshot ->> 'ok')::boolean,false) is not true then
    raise exception 'SALE_REFERENCE_PRICE_UNAVAILABLE';
  end if;
  select * into v_listing
  from public.agent_marketplace_listings l
  where l.id=p_listing_id and l.listing_status='published';
  if not found then raise exception 'LISTING_NOT_AVAILABLE'; end if;
  select * into v_pricing
  from public.agent_marketplace_pfo_pricing p
  where p.listing_id=p_listing_id and p.enabled=true
  for update;
  if not found then raise exception 'PFO_PRICING_NOT_AVAILABLE'; end if;
  if not v_pricing.sale_enabled then
    return jsonb_build_object('ok',true,'sale_enabled',false,'sale_price_pfos',null);
  end if;
  select * into v_policy from public.marketplace_pricing_policy where id=true;
  if not found then raise exception 'MARKETPLACE_PRICING_POLICY_UNAVAILABLE'; end if;

  v_effort := least(100,greatest(1,v_pricing.workload_units));
  select count(distinct market_uid)::integer into v_demand
  from (
    select e.renter_pi_uid as market_uid
    from public.agent_marketplace_rental_entitlements e
    where e.listing_id=p_listing_id and e.renter_pi_uid<>v_listing.owner_pi_uid
      and e.created_at>=now()-interval '30 days'
    union
    select s.buyer_pi_uid as market_uid
    from public.agent_marketplace_sales s
    where s.listing_id=p_listing_id and s.buyer_pi_uid<>v_listing.owner_pi_uid
      and s.created_at>=now()-interval '30 days'
  ) participants;

  v_demand_bps := least(v_policy.max_demand_premium_bps,
    v_demand*v_policy.demand_premium_bps_per_unique_renter);
  -- Same bounded workload cost proxy and total 15% ceiling as rental pricing.
  v_cost:=greatest(1,ceil(v_policy.base_pfos_per_effort_unit::numeric*v_effort));
  v_cap:=ceil(v_cost*(10000+v_policy.seller_markup_cap_bps)/10000);
  v_reference:=least(v_cap,greatest(1,ceil(v_cost*(10000+v_demand_bps)/10000)));
  if v_reference>9007199254740991 or v_cap>9007199254740991 then
    raise exception 'ALGORITHMIC_PRICE_OVERFLOW';
  end if;

  if v_pricing.sale_pricing_mode='algorithmic' then
    v_final:=v_reference;
  else
    if v_pricing.sale_seller_price_pfos is null then raise exception 'SALE_PRICE_REQUIRED'; end if;
    v_final:=least(v_pricing.sale_seller_price_pfos::numeric,v_cap);
  end if;
  v_markup:=greatest(0,least(1500,floor((v_final-v_cost)*10000/v_cost)::integer));

  update public.agent_marketplace_pfo_pricing
  set sale_price_pfos=v_final::bigint,
      sale_reference_price_pfos=v_reference::bigint,
      sale_markup_bps=v_markup,
      sale_last_priced_at=now(),
      updated_at=now()
  where listing_id=p_listing_id;

  if v_pricing.sale_last_priced_at is null
     or v_pricing.sale_price_pfos is distinct from v_final::bigint
     or v_pricing.sale_reference_price_pfos is distinct from v_reference::bigint
     or v_pricing.sale_markup_bps is distinct from v_markup then
    insert into public.agent_marketplace_sale_price_history(
      listing_id,listing_version,pricing_mode,reference_price_pfos,charged_price_pfos,
      workload_units,unique_market_participants_30d,seller_markup_bps
    ) values (
      p_listing_id,v_listing.current_version,v_pricing.sale_pricing_mode,
      v_reference::bigint,v_final::bigint,v_effort,v_demand,v_markup
    );
  end if;

  return jsonb_build_object(
    'ok',true,'sale_enabled',true,'listing_id',p_listing_id,
    'sale_pricing_mode',v_pricing.sale_pricing_mode,
    'sale_price_pfos',v_final::text,'sale_reference_price_pfos',v_reference::text,
    'estimated_cost_basis_pfos',v_cost::text,'sale_maximum_price_pfos',v_cap::text,
    'workload_units',v_effort,'unique_market_participants_30d',v_demand,
    'demand_premium_bps',v_demand_bps,
    'sale_markup_bps',v_markup,'seller_markup_cap_bps',v_policy.seller_markup_cap_bps
  );
end
$function$;
