-- Idempotent two-day compensation for active paid Pi Mainnet monthly passes
-- after the December 2026 service disruption (owner decision 2026-12-30).
-- Extends entitlement expiry only; never creates or alters a Pi payment record
-- amount/status. Re-running is a no-op via the campaign primary key.
alter table public.subscription_entitlement_gifts
  drop constraint if exists subscription_entitlement_gifts_granted_days_check;
alter table public.subscription_entitlement_gifts
  add constraint subscription_entitlement_gifts_granted_days_check
  check (granted_days in (2, 3));
alter table public.subscription_entitlement_gifts
  drop constraint if exists subscription_entitlement_gift_expiry_check;
alter table public.subscription_entitlement_gifts
  add constraint subscription_entitlement_gift_expiry_check
  check (expires_at_after = expires_at_before + make_interval(days => granted_days));

with eligible as materialized (
  select owner_pi_uid, last_payment_id, expires_at
  from public.pi_subscription_entitlements
  where plan_key = 'monthly-30d'
    and status = 'active'
    and expires_at > now()
    and last_payment_id is not null
  for update
),
new_gifts as (
  insert into public.subscription_entitlement_gifts (
    campaign_key, owner_pi_uid, gift_kind, payment_id, granted_days,
    expires_at_before, expires_at_after
  )
  select
    'subscriber-outage-compensation-2026-12-30',
    owner_pi_uid,
    'pi_paid_subscription_extension',
    last_payment_id,
    2,
    expires_at,
    expires_at + interval '2 days'
  from eligible
  on conflict (campaign_key, owner_pi_uid) do nothing
  returning owner_pi_uid, payment_id, expires_at_before, expires_at_after
),
extended as (
  update public.pi_subscription_entitlements e
  set expires_at = g.expires_at_after,
      updated_at = now()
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
