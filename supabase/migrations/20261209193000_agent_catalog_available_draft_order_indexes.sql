-- Support the bounded public draft-catalogue page order with one compact partial index.
-- The route filters to available_draft and orders by estimated_compute_units, ordinal.
-- catalog_kind is included so kind filters can be checked from the index while the
-- index order remains valid for both one-kind and all-types catalogue pages.
create index if not exists agent_catalog_available_order_idx
  on public.agent_catalog_templates (estimated_compute_units, ordinal)
  include (catalog_kind)
  where catalog_status = 'available_draft';
