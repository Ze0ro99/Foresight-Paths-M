# Agent catalogue query performance

The public catalogue seed contains 10,000 draft templates for each of three kinds (30,000 total). Public page reads are bounded by `limit` and `offset`; text searches deliberately do not claim an exact match count.

The read route no longer requests PostgREST `count=exact` for every page. That preference caused an additional full matching-row count on each cache miss, even when the client requested one row. The API instead returns the known generated seed capacity for unfiltered/type-filtered views, returns `null` for text-search totals, and exposes `hasMore` for pagination.

Two partial B-tree indexes match the stable query order:
- type-filtered pages: `(catalog_status, catalog_kind, estimated_compute_units, ordinal)`
- all-types pages: `(catalog_status, estimated_compute_units, ordinal)`

Both indexes include only `available_draft` rows. This is an index-only query optimization proposal; it does not alter catalogue content, private instances, pricing policy, or the draft-only execution boundary. Apply the migration only after the Supabase migration service is stable, then recheck Postgres timeouts and a cold catalogue page request.
