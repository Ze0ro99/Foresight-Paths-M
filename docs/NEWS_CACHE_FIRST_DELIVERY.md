# News delivery: cache-first public API

## Why this change exists

The public `GET /api/news` route previously invoked the `news-refresh` Supabase Edge Function synchronously. That Edge Function performs live upstream work (GDELT DOC and multiple publisher RSS feeds) and also refreshes supplemental sources. Production telemetry showed source refresh requests taking several seconds, occasionally exceeding 13 seconds, with intermittent 503 responses. A public page read should not be coupled to upstream provider latency when a recently refreshed public cache already exists.

## New request path

- `GET /api/news` reads only the public `news_items` and enabled `source_registry` rows through the Supabase Data API.
- The read is bounded to the previous seven days, newest observation first, and a maximum of 50 records.
- The route has independent bounded timeouts for the article cache and optional source diagnostics.
- Source diagnostics are best-effort: if `source_registry` cannot be read, cached articles are still returned.
- Publisher publication timestamps remain separate from source observation timestamps.
- RSS publisher names, WHO Disease Outbreak News, and NASA/JPL CNEOS labels are preserved at the API normalization boundary.
- When GDELT has a newer recorded error while RSS cache rows are available, the API returns `status=partial` and retains the GDELT error code. It labels results `Multi-publisher RSS` only when at least two distinct publishers are represented; a single BBC feed is labelled `BBC News RSS`.
- An empty cache is an explicit `unavailable` payload; no synthetic articles are generated.
- A failed cache read returns a bounded 503 response and a safe error code.

## Refresh ownership

The existing active Supabase cron job remains the source-refresh owner and continues calling `/functions/v1/news-refresh` every five minutes. The browser-facing GET no longer invokes that function, so page refreshes cannot fan out provider requests or make users wait for GDELT/RSS timeouts.

## Data and payment safety

This change reads only public, RLS-protected news and enabled source-registry rows. It does not add a table, migration, write path, secret, payment callback, subscription operation, wallet operation, or entitlement change. Production deployment and any database modification remain separate owner-approved steps.

## Diagnostics degradation
If the article-cache read succeeds but the optional source-registry query fails or returns no enabled source rows, the API still serves the cached articles. It now reports `status=partial` with `NEWS_SOURCE_STATUS_UNAVAILABLE` instead of implying all source health is confirmed. The article list is not replaced with an empty response, and the scheduled refresh process is not changed.

## Stacked pull-request validation
The Mainnet CI and Cloudflare Preview workflows include the `fix/news-*` base-branch pattern so this diagnostics hardening PR can be validated while stacked on the cache-first news PR. The preview workflow uses the same-repository PR SHA and remains a Worker Preview only; the Mainnet deployment workflow continues to run only from the protected `main` branch.
The `fix/news-*` branch family is included in both pull-request and push validation filters. This ensures stacked changes receive CI and a Cloudflare Worker Preview when their head branch is updated.
