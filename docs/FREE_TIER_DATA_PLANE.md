# Free-tier public data plane

## Data ownership

| Data | Authority | Read model / archive |
|---|---|---|
| Pi Platform U2A receipts, payment intents, subscription payments, entitlements, financial journal, identities and user content | Supabase Mainnet | Verified encrypted backup only; never copied into the public cache |
| Public news, hazard events, CISA KEV and public source metadata | Public providers, with Supabase Dev only as a development source | Dedicated Cloudflare D1 public cache |
| Historical public exports and large research files | Public source / approved export | Optional R2 Standard, only after owner-side enablement is confirmed free |
| Browser-only public CSV/JSON/Parquet analysis | User's current browser session | DuckDB-Wasm, lazy loaded and opt-in |
| Application source and migrations | GitHub | CI artifacts and release history |

## Browser-local public data lab

The \`/portals/local-data-lab\` workspace is opt-in and runs DuckDB-Wasm
**1.32.0** in a single browser Worker. It accepts only a user-selected
CSV, JSON or Parquet file; it does not query Supabase, either D1 database,
the public-data API, or any private Pi/payment endpoint.

- The DuckDB JavaScript module, Worker and Wasm bundle are pinned to
  \`@duckdb/duckdb-wasm@1.32.0\` and are loaded from jsDelivr only after the
  user chooses a file and confirms that it contains public data. Those
  requests fetch code assets only. The dataset is registered through the
  browser FileReader interface and its bytes are never uploaded.
- Each file is limited to **16 MiB**, **500,000 rows**, and a **50-row
  preview**. DuckDB runs with one thread in an in-memory database. The
  connection and Worker are closed when the user clears the session, when
  the page unmounts, or after a query timeout.
- The SQL editor accepts a single read-only \`SELECT\` from \`local_data\`.
  It blocks DDL/DML, multiple statements, comments, external file readers,
  external HTTP helpers, joins/unions/CTEs, and additional \`FROM\` clauses.
  Queries are limited to 4,000 characters, 15 seconds and 50 displayed rows.
- Header checks reject columns that look like Pioneer/user IDs, wallet,
  payment, receipt, entitlement, balance, financial, contact, credential or
  secret fields. A bounded 50-row sample and query results are scanned for
  obvious email addresses, Pi wallet addresses, JWTs and common API-token
  formats. These checks are guardrails, not comprehensive data-loss
  prevention: users must attest that the entire file is public and contains
  no personal, account, wallet or payment information.
- Only the local-lab route adds the \`wasm-unsafe-eval\` CSP capability and
  jsDelivr to \`connect-src\`; other application routes keep the existing
  policy. The browser may request the pinned code assets from the CDN, but
  dataset bytes and SQL results remain in the browser session.
- This feature adds no npm runtime dependency, no database schema, no Worker
  binding, no scheduled job, no paid storage and no production data import.

## Browser-local public-data snapshot time travel

The Local Data Lab includes an opt-in, user-controlled snapshot archive for public CSV, JSON and Parquet files. This is a prospective local archive; it does not reconstruct prior contents from Mainnet D1 because the public importer upserts current rows and retains import manifests rather than historical row versions.

- Files are selected by the Pioneer, explicitly attested as public-only, screened for obvious sensitive headers and values, and imported in the browser through the pinned DuckDB-Wasm 1.32.0 Worker.
- A copy is stored in this browser's IndexedDB only. No dataset bytes, SQL, comparison rows or snapshot blobs are sent to Foresight APIs, Supabase, Cloudflare or D1.
- The archive is limited to **3 snapshots**, **8 MiB per snapshot** and **24 MiB total**. Every snapshot stores a SHA-256 file checksum, actual local capture time, label, row count and up to 50 column names. A source as-of time is optional user-declared metadata and is not independently verified.
- Two snapshots can be compared locally up to **25,000 rows per snapshot** and a **15-second query timeout**. Rows are matched by normalized full-row content, not a guaranteed business key; duplicates are counted as a multiset, and a changed row appears as one removal plus one addition.
- The downloadable Markdown report includes snapshot labels, filenames, capture/source timestamps, SHA-256 fingerprints, row/column change counts and comparison limits. It deliberately omits row values.
- Pioneers can delete individual snapshots or clear all local archive data. Browser storage can be cleared by the browser or device; this archive is not a cloud backup or a guaranteed durable store.
- Header and bounded sample screening are guardrails, not comprehensive DLP. Users must attest that the entire file is public. Never import receipts, wallets, private identity, entitlement, contact, credential or secret files.
- The archive changes no Mainnet schema or row and is independent of the public-cache D1. Historical D1 replay, cross-device archive sync, R2 snapshots and server-side time-travel remain out of scope until a separately reviewed free-tier storage/retention design is approved.

## Production public-cache initialization — 2026-12-26

The dedicated Production `PUBLIC_DB` (database ID
`78fb7912-0803-4cba-b562-79fb48ba75a2`) was initialized using only
`d1/public-cache-migrations/0001_public_content.sql`; the migration was
recorded in `d1_migrations`. This database remains separate from private
Mainnet D1. It contains no identity, wallet, payment, entitlement or user
content tables.

A bounded public-data seed was inserted after a fresh-only selection from the
validated public-data Preview snapshot. Every selected row's stored
provenance SHA-256 was recomputed and matched; nested metadata/properties
passed the privacy-key and embedded-URL checks; news and hazard source IDs
matched the approved source registry. The import used parameterized,
idempotent upserts and completed manifests, with no deletes or truncation.

Production seed contents:
- 4 enabled source records: BBC RSS, USGS Earthquakes, NASA EONET and CISA KEV.
- 327 fresh news rows.
- 52 fresh hazard rows.
- 1,867 fresh CISA KEV rows.
- 2,250 total rows; all four dataset manifests completed with zero skipped or
  rejected rows.

The seed deliberately excluded stale GDACS events, stale GDELT results and
the Pi Testnet Horizon source. Production read checks for `news`, `hazards`,
`kev` and `sources` all returned HTTP 200 with non-empty results. The seed
is a point-in-time snapshot; a recurring Production public-data refresh
pipeline is still outstanding and tracked in GitHub issue #423. Do not present
the snapshot as continuously refreshed until that workflow exists and its
freshness/manifest checks pass.

## Database isolation

- `DB` remains the existing Mainnet D1 database with identity/payment/evidence schemas.
- `PUBLIC_DB` is a distinct D1 database for public news, hazards, KEV and source metadata only.
- The production public-cache database is `foresight-mainnet-public-cache`.
- `foresight-public-cache-preview` is a dedicated isolated D1 preview database in the EU jurisdiction.
- Worker Previews do not inherit production D1 bindings. `wrangler.jsonc` declares both D1 bindings under `previews.d1_databases`, pointing at `foresight-paths-d1-preview` and `foresight-public-cache-preview` only.
- `wrangler.preview-migrations.jsonc` is a separate migration-only config with those two Preview database IDs and no production IDs; CI applies migrations through `DB_PREVIEW` and `PUBLIC_DB_PREVIEW` from this file.
- The Preview workflow applies `d1/public-cache-migrations` to the dedicated public-cache Preview database. For the same-repository PR #410 only, it then runs a separately gated, bounded public-data seed after a clean dry-run. Other pull-request Previews do not run the importer.
- No production binding switch, data import, schedule activation or payment/entitlement operation is performed by the schema migration.

## Data quality and ingestion contract

- Preserve source IDs and source keys, original provider IDs, URLs, timestamps, category/language/country fields, metadata, hazard severity/magnitude/coordinates/properties and CISA CWE/forensic fields.
- Hash canonicalized public records with SHA-256. Upserts use stable source keys and external IDs.
- Reject records or nested metadata with private identifiers, wallet keys, payment identifiers, receipts, entitlements, balances, credentials, email, phone, or session fields.
- Require HTTPS source URLs without credentials in URL user-info or sensitive query parameters.
- Limit each import batch to 100 rows and 1 MiB; limit each record to 128 KiB. The app's operational budgets should be lower where practical.
- Freshness states are explicit (`fresh`, `stale`, `unknown`); source timestamps are retained, never fabricated.
- The Cloudflare Worker intercepts `GET /api/public-data` before OpenNext and reads through its dedicated `PUBLIC_DB` binding. The Vercel `/api/public-data` route is a server-side proxy to the fixed Worker origin; it forwards only `dataset`, `limit` and `since`, rejects redirects and validates the upstream response shape.
- The public route accepts only `news`, `hazards`, `kev`, or `sources`; query construction uses fixed table/column allowlists and bound values.
- Each public read is capped at 8 rows, optional timestamp filters are validated, request execution is bounded, only explicit public columns are returned, the response is capped at 256 KiB, and successful responses are briefly CDN-cacheable.
- The Preview workflow exercises all four datasets against the isolated Preview database. PR #410 must return non-empty `news`, `hazards`, `kev`, and `sources` results after its import; for other Previews, an empty cache remains a valid smoke-test result.
- The least-privilege Dev export command is `npm run public-data:export-dev -- --project-ref mlrbbnjoczpfmbgewgrm --out ./public-snapshot.json`. It refuses every project ref except the explicit Dev ref and accepts only a publishable/anon key; it rejects `sb_secret_*` and JWTs that are not explicitly `role=anon`. It reads `source_registry` (including disabled sources so historical news/hazard foreign references remain resolvable), `news_items` and `hazard_events` through the Data API with fixed column allowlists and bounded pagination; CISA comes from its separate public CC0 catalog URL and never from the RLS-protected Supabase table. It never writes to Supabase.
- The Dev RLS policies do not grant `anon` SELECT on `cisa_kev_items`; the exporter never queries that table. It separately fetches the official public CISA JSON catalog from `cisagov/kev-data`, verifies its catalog count/version/date and CVE/CWE shapes, and adds a synthetic `cisa-kev` source-registry record with CISA attribution. The repository documents the catalog data as CC0: https://github.com/cisagov/kev-data. No RLS policy is weakened and no service-role key is used. The catalog-level `dateReleased` is retained as the catalog snapshot update time; the separate observation timestamp records when the export fetched it.
- The offline reconciliation command is `npm run public-data:dry-run -- ./public-snapshot.json`. The JSON snapshot must contain only `source_registry`, `news_items`, `hazard_events`, and `cisa_kev_items` arrays. It emits aggregate validation results, checksums, freshness counts and bounded batch manifests; it never connects to a database and never emits the original row contents.
- A clean dry-run is a required technical precondition for the PR #410 Preview seed, not authorization to seed Production. It must report zero rejected rows, all input rows accepted, and a passed privacy-key scan. The importer independently revalidates the snapshot before writing.
- The Preview importer is exposed as `npm run public-data:import-preview -- ./public-snapshot.json`; it requires Cloudflare credentials, validates the dedicated `wrangler.preview-migrations.jsonc` file against the exact Preview database IDs, and fails closed if either Production D1 ID is present. CI invokes it only for the same-repository PR #410 after migrations and a clean Dev/CISA dry-run.
- Ingestion is restartable and idempotent: each dataset receives a deterministic run ID from its sorted provenance hashes; fixed table/column allowlists and `UPSERT` conflict keys prevent duplicate records; import manifests record `started`, `partial`, or `completed` progress. Each SQL file contains at most 99 record statements plus one manifest statement and is bounded to 8 MiB; each individual generated SQL statement is capped at 90,000 bytes (below D1's 100,000-byte statement limit) and rejected during preflight before any write. Temporary SQL files and the public snapshot are removed from the CI runner after use.
- The importer targets `PUBLIC_DB_PREVIEW` (`foresight-public-cache-preview`, ID `9a3d97e9-91ef-44f5-b0ac-17104f184727`) only. It cannot select the Mainnet public cache (`78fb7912-0803-4cba-b562-79fb48ba75a2`) or private Mainnet D1. No Supabase rows are written or changed.
- Retention should be policy-driven by dataset. No TTL deletion or automatic pruning is enabled by this migration.

## Read-only Dev export shape

Prepare one local JSON file with these top-level arrays. Export only the listed columns; do not include user, wallet, payment, entitlement, agent-execution or authentication tables.

- `source_registry`: `id, source_key, display_name, source_type, endpoint_host, attribution_url, enabled, coverage_note, last_checked_at, last_success_at, last_error_at, last_error_code, metadata, created_at, updated_at`.
- `news_items`: `id, source_id, external_id, category, title, summary, canonical_url, source_domain, language_code, source_country, published_at, observed_at, fetched_at, content_hash, evidence_class, metadata`.
- `hazard_events`: `id, source_id, external_id, hazard_type, title, description, severity_label, magnitude, latitude, longitude, location_label, occurred_at, observed_at, source_url, status, properties`.
- `cisa_kev_items`: `cve_id, vendor_project, product, vulnerability_name, date_added, short_description, required_action, due_date, known_ransomware_campaign_use, forensic_triage, cwes, catalog_version, catalog_date_released, source_url, observed_at, updated_at`. The dry-run resolves this dataset to the `cisa-kev` source-registry key; it never accepts a user-supplied or payment identity.

The source IDs in news and hazard rows must match the exported `source_registry.id` values. The snapshot is a local working file and must be handled as public data only after review of metadata and descriptions. Keep it outside the repository and delete it securely after the approved reconciliation window.

## Optional local analytics

DuckDB-Wasm is a future opt-in browser-only layer for public CSV, JSON and Parquet. It must be lazy loaded, keep files in the browser, enforce file/memory/query limits and never open private payment or user data. Add the exact MIT-licensed package version only in a separate reviewed change after the schema/Preview contract is accepted.

## Rollout

1. Create the public-cache schema in isolated Preview and verify table definitions.
2. Add a read-only schema smoke check and pure mapping/privacy tests.
3. After CI and Preview pass, merge through review. Production Worker deployment applies additive DDL to the separate, currently empty public-cache database.
4. Route reads through the Cloudflare Worker `PUBLIC_DB` binding and validate the Vercel proxy against the isolated Preview environment.
5. Export only anonymously readable Dev public rows with the fixed Dev-only exporter; record that CISA is omitted by RLS rather than bypassing the policy.
6. Run the offline dry-run and review rejected rows, duplicate identifiers, source freshness and checksums. Do not use stale sources as current.
7. Run the idempotent importer only against the exact dedicated Preview D1 database, verify all four read endpoints return non-empty records, and inspect per-dataset import manifests and row counts.
8. Keep Mainnet Supabase, its payments, the Production public cache and production Workers untouched until PostgreSQL accepts SQL connections, a verified backup exists, Dev-to-Production ownership is explicitly reviewed, and a separate Production migration/import is approved.

## Rollback

This migration only adds tables and indexes. Rollback is an application-level flag/binding disable; keep the empty tables in place. Do not drop tables automatically, because a later seed may have populated them.

## Historical operational snapshot — 2026-12-23 (superseded where noted by the 2026-12-26 status below)

This section records a read-only infrastructure check. It does not activate a production data path.

### Supabase recovery boundary

- The Supabase Mainnet project ref is `zbnhrfndkonltgvwsiev`. Management metadata reports `ACTIVE_HEALTHY`, but PostgreSQL SQL probes still fail with SQLSTATE `57P03`.
- PostgreSQL logs contain fatal SQLSTATE `53100` messages while writing `pg_wal/xlogtemp`: `No space left on device`. Subsequent startup/recovery loops are followed by `57P03` connection refusals.
- The Management API health label is not sufficient proof that the PostgreSQL data plane is accepting connections.
- Do not use a different client port as a disk-recovery method. Do not apply migrations, delete rows, run retention, modify WAL/replication settings, pause/recreate the project, or run vacuum operations while PostgreSQL is unavailable.
- A separate existing Supabase Dev project remains SQL-accessible, but it is a development environment, not a Mainnet replica or a source of Mainnet payment identity/entitlement state.

### Cloudflare continuity boundary

- The deployed primary Worker and backup Worker both bind the same live private Mainnet D1 database, `foresight-paths-mainnet-d1`. The backup Worker is compute/route redundancy only. A separate cold D1 snapshot was created and parity-checked on 2026-12-26; it is not a live mirror or an offsite backup.
- The existing private Mainnet D1 database currently contains 17 independently verified Pi Horizon chain-evidence records. The inspected payment, entitlement, financial-entry, news, hazard and Obsidian-note tables each returned zero rows. Horizon evidence has no Pioneer UID mapping and cannot create a Pi Platform payment receipt, subscription entitlement or financial journal entry.
- At the 2026-12-23 check, the dedicated Production public-cache database `foresight-mainnet-public-cache` had not been initialized. This is historical only and is superseded by the Production public-cache initialization section above: as of 2026-12-26 it contains a one-time seed of 2,250 allowlisted rows (4 sources, 327 news, 52 hazards, 1,867 CISA KEV), and all four public-data endpoints return HTTP 200. The separate Preview database must still never be exposed as Production data.
- At the 2026-12-23 check, both schedule endpoints were empty. On 2026-12-26, the primary Worker Cron was verified as `*/30 * * * *`; a post-fix indexer run reported `healthy` at `2026-12-26T10:00:07.564Z` but scanned and verified zero new records. The backup Worker remains unscheduled to avoid duplicate indexer runs. The public-cache refresh pipeline is not yet automated.
- R2 is not enabled for the Cloudflare account and the KV namespace list is empty. This feature must continue to use existing D1/Worker resources; do not provision R2 or paid storage as an emergency workaround.
- The primary and backup Workers share the live private Mainnet D1 database; the separate cold snapshot improves recovery options but does not replace Supabase Mainnet. The public cache is a distinct public-only data plane and cannot replace Supabase identity, payment, entitlement, wallet or financial records.

### Preview cache freshness check

The isolated preview public cache contains data, but its timestamps must be honored:

| Dataset | Rows | Latest observation (UTC) | Interpretation at this check |
|---|---:|---|---|
| Public news | 1,519 | 2026-12-21 16:07:22 | Stale for a live news feed |
| Public hazards | 349 | 2026-12-21 16:07:14 | Stale for live hazard telemetry |
| CISA KEV | 1,863 | 2026-12-22 20:39:18 | Recent snapshot; still display its catalog/observation timestamps |

The preview source registry reported GDACS and GDELT stale, while BBC RSS, CISA KEV, NASA EONET and USGS were labelled fresh at their latest recorded observations. A source-registry freshness label is not a promise that a source remains live at display time.

### Release rule

- PR #410 was merged on 2026-12-25. The reviewed Production schema and one-time public-data seed were completed on 2026-12-26; a recurring freshness-checked refresh remains outstanding and is tracked in GitHub issue #423.
- Production public-cache DDL and the initial import are complete. Do not promote Preview data, point Production `PUBLIC_DB` at Preview, or rerun schema DDL as part of a future recurring data refresh.
- Because the Production public cache is now populated, every consumer must enforce dataset-specific freshness limits and expose cached/stale state explicitly. The current seed is point-in-time data; old news/hazard observations must not be presented as live telemetry.
- Supabase Mainnet payment intents, receipts, entitlement grants, wallets, identities, private user content and financial journals remain solely in Supabase and Pi Platform authority domains. No D1 or public-cache fallback may grant access or infer a paid subscription.

### Historical Production public-cache schema verification — 2026-12-23 (superseded)

At the time of this 2026-12-23 inspection, Production D1 `foresight-mainnet-public-cache` (`78fb7912-0803-4cba-b562-79fb48ba75a2`) contained only the provider-owned `_cf_KV` table and had not yet received the public-content migration. This historical finding was superseded on 2026-12-26 when `0001_public_content.sql` was applied and the validated 2,250-row public-only seed was imported; see the Production public-cache initialization section above.

The Preview/Production separation rule remains permanent: never point Production `PUBLIC_DB` at Preview or copy Preview data by changing bindings. The Production DDL and initial seed are already complete; future updates must use a separately reviewed, idempotent Production-only importer with freshness checks and manifests. Until that recurring workflow passes acceptance, treat the data as a point-in-time snapshot rather than a continuously refreshed feed.


## Current operational verification — 2026-12-26

### Production runtime and public data
- Vercel Production deployment for Mainnet commit `d2a84f01fdd42ee61799055cb1793cf1145cede5aabfe9441d77fb64c8d5a513` is `READY`. `GET /api/health` returns HTTP 200 with `operational_with_restricted_features`.
- The health response still reports the Mainnet data backend and payment ledger as temporarily unavailable. Payments, subscriptions, U2A signatures, A2U, transfers, signing and x402 settlement remain disabled.
- Production Public Cache D1 (`foresight-mainnet-public-cache`, `78fb7912-0803-4cba-b562-79fb48ba75a2`) contains 4 source rows, 327 news rows, 52 hazard rows and 1,867 CISA KEV rows. Four import manifests completed with written=requested and skipped=0. The four public-data read endpoints return HTTP 200. This is a one-time snapshot; recurring ingestion and freshness monitoring are not yet deployed.
- PR #425 merged the Production initialization record as `69c619df02de737440c29782d007e7ef15a2e72feadff31276224b61637471fb`. Exact-main CI, primary Worker deployment and backup Worker deployment completed successfully after that merge.

### Pi Horizon indexer
- The primary Worker is deployed with the `fetch_redirect_error` compatibility flag and Cron `*/30 * * * *`. The backup Worker intentionally has no matching Cron.
- The post-fix state row reported `healthy` at `2026-12-26T10:00:07.564Z`, with zero new records scanned and zero verified. This confirms a successful run after the fetch-compatibility correction, but it does not prove cursor advancement, receipt reconciliation or full Horizon synchronization.
- The private D1 continues to hold 17 verified Horizon chain-evidence records. These records are not Pi Platform U2A PaymentDTO receipts and cannot grant subscription entitlements.

### Private D1 snapshot boundary
- A separate cold D1 snapshot was created at `2026-12-26T01:56:34Z` in database `foresight-paths-mainnet-d1-independent-backup-20261226` (`21f95b0e-4895-482f-9977-1fb51e20ace5`). Read-back compared all 27 application table counts, 17 chain-evidence rows and their 17 verification proofs, plus 28 tables, 13 indexes, 13 triggers and 2 views.
- This is a cold snapshot within the same Cloudflare account/provider. It is not an offsite backup, a continuous replica, a Supabase backup or a payment ledger. The active primary and backup Workers still use the original live private D1.

### Supabase Mainnet recovery boundary
- Supabase management metadata continues to report `ACTIVE_HEALTHY`, but a read-only `SELECT 1` still fails with SQLSTATE `57P03` and detail `Hot standby mode is disabled`.
- PostgreSQL logs show FATAL SQLSTATE `53100` at `2026-12-26T10:05:48Z`: writing `pg_wal/xlogtemp` failed with `No space left on device`. WAL redo had run for 15,531.73 seconds; the startup log reports recovery was interrupted at `05:46:43Z` and warns that data may be corrupted and the last backup may be required.
- Do not apply migrations, delete or prune rows, vacuum, alter WAL/replication settings, pause/recreate the project, or initiate a restore while the data plane is unavailable. Supabase Support must validate storage, WAL recovery integrity and the latest restorable backup before any recovery operation.
- No Supabase Mainnet write, payment receipt replay, entitlement grant, wallet change or financial-journal change was performed during this recovery check.

### Current release gates
- Keep SCRUM-1 and its release/recovery tasks open until Supabase PostgreSQL accepts read-only connections, a verified recovery path is agreed, Pi Platform U2A receipts and entitlements are reconciled, and live Pi Browser acceptance succeeds.
- Keep all payment/entitlement gates closed until official Pi Platform completion and read-back evidence is available. Horizon chain evidence alone is insufficient.
- Keep GitHub issue #423 open until a repeatable Production-only public-data importer, source freshness checks, run-manifest verification and failure alerting are implemented.
- Do not claim automatic Vercel-to-Cloudflare DNS failover. The backup Worker hostname exists, but automatic DNS alias switching has not been demonstrated.



## Recurring Production public-cache refresh — 2026-12-27

The Primary Mainnet Worker now enables `PUBLIC_CACHE_AUTO_REFRESH_ENABLED=true` behind the existing 30-minute Cron. The isolated Preview configuration remains `false`, and the Backup Worker remains unscheduled with no public-refresh enablement; this prevents duplicate ingestion.

The refresh job writes only to the dedicated public-only `PUBLIC_DB`:
- Up to 100 RSS news items per cycle from six allowlisted publisher feeds. The shared RSS normalizer rejects items older than eight days, keeps publisher publication time separate from observation time, and uses stable canonical URLs for idempotent upserts.
- Up to 8 recent USGS earthquake features and up to 6 open NASA EONET events per cycle, normalized through existing hazard adapters.
- The official public CISA KEV catalog is fetched and validated each cycle, but its 1,867 rows are not rewritten when the catalog version and row count are unchanged.
- Each of the four datasets receives a bounded import manifest; writes use batches of at most 49 row statements plus a manifest statement.
- No automatic deletion, TTL cleanup, truncation, schema change, Supabase write, identity, wallet, payment, receipt or entitlement write is performed. Old public rows and manifests are preserved.

The production cache began at 2,416,640 bytes with 327 news, 52 hazard, 1,867 KEV and 4 source rows. Because this refresh is append/upsert-only, operators must continue to inspect D1 storage size and dataset freshness. Disable the Primary Worker refresh flag if the database approaches the account storage budget; do not reclaim space by deleting records without a separately reviewed, dataset-specific retention policy. Public API consumers must display source observation/publication times and must not label cached items as live solely because the Worker refresh itself succeeded.

The NASA EONET adapter applies a source-local 60-minute cooldown after an upstream HTTP 429. During cooldown it records a `cooldown` source status, preserves the previous `last_success_at`, `last_error_at` and error code, and skips only the EONET request; RSS, USGS and CISA continue independently. When the cooldown expires, EONET is retried. Existing hazard rows are never removed or marked resolved by this backoff.

The first post-deployment Cron run is the acceptance gate: verify four new manifests, completed/partial/error source status, per-dataset counts, endpoint HTTP 200 responses, and unchanged private/payment database counts. This scheduled process is not a Supabase replacement and does not affect the Supabase recovery or Pi payment release gates.
