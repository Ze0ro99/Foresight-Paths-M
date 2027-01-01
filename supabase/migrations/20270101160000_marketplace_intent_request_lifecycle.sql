-- Phase 24c: intent-request lifecycle visibility (owner/requester states).
-- Additive and idempotent whether or not the phase-23c migration
-- (20270101130000) has been applied yet: creates the intent table if it is
-- missing, otherwise widens its status check so a waiting request can be
-- acknowledged/declined by the listing owner or withdrawn by the
-- requester. Acknowledgement is NOT an agreement, rental, sale,
-- reservation or entitlement: payment_state stays pinned 'not_started',
-- payable and entitlement_granted stay pinned false, and marketplace
-- settlement stays disabled behind its release gates. PFO/PFOs are
-- internal in-app points only, not Pi or an alternative currency.
-- Applying this migration (and deploying the agent-workbench Edge
-- Function) requires Supabase access; until then the lifecycle actions
-- return an honest INTENT_STORE_UNAVAILABLE and change nothing.

create table if not exists public.agent_marketplace_intent_requests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.agent_marketplace_listings(id) on delete restrict,
  version_number integer not null check (version_number >= 1),
  requester_pi_uid text not null check (length(requester_pi_uid) between 3 and 160),
  kind text not null check (kind in ('rent','buy')),
  idempotency_key uuid not null,
  status text not null default 'intent_only'
    check (status in ('intent_only','acknowledged','declined','withdrawn')),
  payment_state text not null default 'not_started' check (payment_state = 'not_started'),
  payable boolean not null default false check (payable = false),
  entitlement_granted boolean not null default false check (entitlement_granted = false),
  reference_price_pfos bigint check (reference_price_pfos is null or reference_price_pfos between 1 and 9007199254740991),
  quoted_price_pfos bigint check (quoted_price_pfos is null or quoted_price_pfos between 1 and 9007199254740991),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (requester_pi_uid, idempotency_key)
);

alter table public.agent_marketplace_intent_requests
  add column if not exists responded_at timestamptz;

-- Widen the phase-23c status pin (status = 'intent_only') to the lifecycle
-- set. The original inline check carries the auto-generated name below.
alter table public.agent_marketplace_intent_requests
  drop constraint if exists agent_marketplace_intent_requests_status_check;
alter table public.agent_marketplace_intent_requests
  drop constraint if exists agent_marketplace_intent_requests_status_lifecycle_check;
alter table public.agent_marketplace_intent_requests
  add constraint agent_marketplace_intent_requests_status_lifecycle_check
  check (status in ('intent_only','acknowledged','declined','withdrawn'));

create index if not exists agent_marketplace_intent_requests_listing_idx
  on public.agent_marketplace_intent_requests(listing_id, created_at desc);
create index if not exists agent_marketplace_intent_requests_requester_idx
  on public.agent_marketplace_intent_requests(requester_pi_uid, created_at desc);

alter table public.agent_marketplace_intent_requests enable row level security;
revoke all on table public.agent_marketplace_intent_requests from public, anon, authenticated;
grant select, insert, update on table public.agent_marketplace_intent_requests to service_role;
