-- Owner correction 2026-12-30: compensation covers the outage from
-- 2026-12-16 to 2026-12-30 = 14 days total (not 2). Idempotent: users who
-- already received the 2-day campaign receive only the remaining 12 days.
alter table public.subscription_entitlement_gifts
  drop constraint if exists subscription_entitlement_gifts_granted_days_check;
alter table public.subscription_entitlement_gifts
  add constraint subscription_entitlement_gifts_granted_days_check
  check (granted_days between 1 and 30);

with eligible as materialized (
  select e.owner_pi_uid, e.last_payment_id, e.expires_at,
         coalesce(g.granted_days, 0) as already_granted
  from public.pi_subscription_entitlements e
  left join public.subscription_entitlement_gifts g
    on g.campaign_key = 'subscriber-outage-compensation-2026-12-30'
   and g.owner_pi_uid = e.owner_pi_uid
  where e.plan_key = 'monthly-30d'
    and e.status = 'active'
    and e.expires_at > now()
    and e.last_payment_id is not null
  for update of e
),
new_gifts as (
  insert into public.subscription_entitlement_gifts (
    campaign_key, owner_pi_uid, gift_kind, payment_id, granted_days,
    expires_at_before, expires_at_after
  )
  select
    'subscriber-outage-compensation-2026-12-16-to-30',
    owner_pi_uid,
    'pi_paid_subscription_extension',
    last_payment_id,
    14 - already_granted,
    expires_at,
    expires_at + make_interval(days => 14 - already_granted)
  from eligible
  where 14 - already_granted > 0
  on conflict (campaign_key, owner_pi_uid) do nothing
  returning owner_pi_uid, payment_id, expires_at_before, expires_at_after
),
extended as (
  update public.pi_subscription_entitlements e
  set expires_at = g.expires_at_after, updated_at = now()
  from new_gifts g
  where e.owner_pi_uid = g.owner_pi_uid
    and e.expires_at = g.expires_at_before
  returning e.owner_pi_uid, e.last_payment_id, e.expires_at
)
update public.pi_subscription_payments p
set entitlement_expires_at = x.expires_at
from extended x
where p.payment_id = x.last_payment_id
  and p.owner_pi_uid = x.owner_pi_uid;
