-- Phase 23c: verified rent/buy intent requests for the agent marketplace.
-- Additive only: one new table, no changes to existing tables, ledgers,
-- payment or subscription records. An intent row is NOT a payment,
-- reservation, entitlement or ownership transfer: payment_state is pinned
-- to 'not_started', payable and entitlement_granted are pinned false, and
-- marketplace settlement stays disabled behind its release gates.
-- PFO/PFOs are internal in-app points only, not Pi or an alternative
-- currency. Applying this migration requires Supabase access (dashboard
-- or connector); until then the buy-intent action returns an honest
-- INTENT_STORE_UNAVAILABLE and records nothing.

create table if not exists public.agent_marketplace_intent_requests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.agent_marketplace_listings(id) on delete restrict,
  version_number integer not null check (version_number >= 1),
  requester_pi_uid text not null check (length(requester_pi_uid) between 3 and 160),
  kind text not null check (kind in ('rent','buy')),
  idempotency_key uuid not null,
  status text not null default 'intent_only' check (status = 'intent_only'),
  payment_state text not null default 'not_started' check (payment_state = 'not_started'),
  payable boolean not null default false check (payable = false),
  entitlement_granted boolean not null default false check (entitlement_granted = false),
  reference_price_pfos bigint check (reference_price_pfos is null or reference_price_pfos between 1 and 9007199254740991),
  quoted_price_pfos bigint check (quoted_price_pfos is null or quoted_price_pfos between 1 and 9007199254740991),
  created_at timestamptz not null default now(),
  unique (requester_pi_uid, idempotency_key)
);

create index if not exists agent_marketplace_intent_requests_listing_idx
  on public.agent_marketplace_intent_requests(listing_id, created_at desc);
create index if not exists agent_marketplace_intent_requests_requester_idx
  on public.agent_marketplace_intent_requests(requester_pi_uid, created_at desc);

alter table public.agent_marketplace_intent_requests enable row level security;
revoke all on table public.agent_marketplace_intent_requests from public, anon, authenticated;
grant select, insert on table public.agent_marketplace_intent_requests to service_role;
