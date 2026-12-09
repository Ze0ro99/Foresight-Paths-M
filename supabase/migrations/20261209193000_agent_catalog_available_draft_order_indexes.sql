-- Support the bounded public draft-catalogue page order without an exact COUNT(*).
-- The API filters to available_draft, optionally by catalog_kind, then orders by
-- estimated_compute_units and ordinal. These two partial B-tree indexes cover
-- the kind-filtered and all-types variants while remaining limited to draft rows.
create index if not exists agent_catalog_available_kind_order_idx
  on public.agent_catalog_templates (catalog_status, catalog_kind, estimated_compute_units, ordinal)
  where catalog_status = 'available_draft';

create index if not exists agent_catalog_available_order_idx
  on public.agent_catalog_templates (catalog_status, estimated_compute_units, ordinal)
  where catalog_status = 'available_draft';
