-- Keep the DDL bounded if a long-running transaction holds a conflicting lock.
-- The index is small (30k seed rows); allow the build 60s but wait no longer than
-- 5s for the initial table lock. These settings are local to this migration txn.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- One compact partial index supports the bounded public draft-catalogue order.
-- The route filters to available_draft and orders by estimated_compute_units, ordinal.
-- catalog_kind is included so kind filters can be checked from the index while the
-- index order remains valid for both one-kind and all-types catalogue pages.
create index if not exists agent_catalog_available_order_idx
  on public.agent_catalog_templates (estimated_compute_units, ordinal)
  include (catalog_kind)
  where catalog_status = 'available_draft';
