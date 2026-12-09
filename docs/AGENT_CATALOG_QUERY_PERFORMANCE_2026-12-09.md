# Agent catalogue query performance

The public catalogue seed contains 10,000 draft templates for each of three kinds (30,000 total). Public page reads are bounded by `limit` and `offset`; text searches deliberately do not claim an exact match count.

The read route does not request PostgREST `count=exact` for every page. That preference adds a full matching-row count on each cache miss even when the client requests one row. The API instead returns the generated seed capacity for unfiltered/type-filtered views, returns `null` for text-search totals, and exposes `hasMore` for pagination.

A single compact partial B-tree index supports the ordering for both one-kind and all-types pages:
`(estimated_compute_units, ordinal) INCLUDE (catalog_kind) WHERE catalog_status = 'available_draft'`.

The index contains only active draft rows, preserves the existing sort order, and allows the kind predicate to be evaluated from the index. It does not alter catalogue content, private instances, pricing policy, or the draft-only execution boundary. Apply it only after the Supabase migration service is stable, then recheck Postgres timeouts and a cold catalogue page request.
