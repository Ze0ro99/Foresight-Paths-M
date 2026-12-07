
alter table public.pi_mainnet_proposals
  add column if not exists draft_spec jsonb not null default '{}'::jsonb
    check (jsonb_typeof(draft_spec) = 'object');
