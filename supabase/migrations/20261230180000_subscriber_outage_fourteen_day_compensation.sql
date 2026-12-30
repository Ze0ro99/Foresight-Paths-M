-- Idempotent fourteen-day compensation for paid monthly Pi Mainnet subscribers
-- whose entitlement was active at 2026-12-16 00:00 Asia/Amman, the confirmed
-- start of the outage window. The period through 2026-12-30 00:00 Asia/Amman
-- is exactly fourteen days. This extends entitlement expiry only; it does not
-- create, complete, refund, or change the amount/status of any Pi payment.
--
-- Eligibility is anchored to the entitlement state at outage start and a
-- completed Mainnet U2A monthly payment recorded on or before that instant.
-- The earlier 2026-12-12 three-day recovery campaign is a separate grant and
-- is preserved. Re-running this migration is a no-op by campaign/UID key.

alter table public.subscription_entitlement_gifts
  drop constraint if exists subscription_entitlement_gifts_granted_days_check;
alter table public.subscription_entitlement_gifts
  add constraint subscription_entitlement_gifts_granted_days_check
  check (granted_days in (3, 14));

alter table public.subscription_entitlement_gifts
  drop constraint if exists subscription_entitlement_gift_expiry_check;
alter table public.subscription_entitlement_gifts
  add constraint subscription_entitlement_gift_expiry_check
  check (expires_at_after = expires_at_before + make_interval(days => granted_days));

with incident as materialized (
  select timestamptz '2026-12-16 00:00:00+03' as outage_start
),
eligible as materialized (
  select e.owner_pi_uid, e.last_payment_id, e.expires_at
  from public.pi_subscription_entitlements e
  cross join incident i
  where e.plan_key = 'monthly-30d'
    and e.status = 'active'
    and e.started_at <= i.outage_start
    and e.expires_at > i.outage_start
    and e.last_payment_id is not null
    and exists (
      select 1
      from public.pi_subscription_payments p
      where p.owner_pi_uid = e.owner_pi_uid
        and p.network = 'Pi Network'
        and p.plan_key = 'monthly-30d'
        and p.completed_at <= i.outage_start
    )
  for update of e
),
new_gifts as (
  insert into public.subscription_entitlement_gifts (
    campaign_key, owner_pi_uid, gift_kind, payment_id, granted_days,
    expires_at_before, expires_at_after
  )
  select
    'subscriber-outage-compensation-2026-12-16',
    owner_pi_uid,
    'pi_paid_subscription_extension',
    last_payment_id,
    14,
    expires_at,
    expires_at + interval '14 days'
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
