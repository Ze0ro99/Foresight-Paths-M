# Free-tier public data plane

## Data ownership

| Data | Authority | Read model / archive |
|---|---|---|
| Pi Platform U2A receipts, payment intents, subscription payments, entitlements, financial journal, identities and user content | Supabase Mainnet | Verified encrypted backup only; never copied into the public cache |
| Public news, hazard events, CISA KEV and public source metadata | Public providers, with Supabase Dev only as a development source | Dedicated Cloudflare D1 public cache |
| Historical public exports and large research files | Public source / approved export | Optional R2 Standard, only after owner-side enablement is confirmed free |
| Browser-only public CSV/JSON/Parquet analysis | User's current browser session | DuckDB-Wasm, lazy loaded and opt-in |
| Application source and migrations | GitHub | CI artifacts and release history |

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

## Operational verification — 2026-12-23

This section records a read-only infrastructure check. It does not activate a production data path.

### Supabase recovery boundary

- The Supabase Mainnet project ref is `zbnhrfndkonltgvwsiev`. Management metadata reports `ACTIVE_HEALTHY`, but PostgreSQL SQL probes still fail with SQLSTATE `57P03`.
- PostgreSQL logs contain fatal SQLSTATE `53100` messages while writing `pg_wal/xlogtemp`: `No space left on device`. Subsequent startup/recovery loops are followed by `57P03` connection refusals.
- The Management API health label is not sufficient proof that the PostgreSQL data plane is accepting connections.
- Do not use a different client port as a disk-recovery method. Do not apply migrations, delete rows, run retention, modify WAL/replication settings, pause/recreate the project, or run vacuum operations while PostgreSQL is unavailable.
- A separate existing Supabase Dev project remains SQL-accessible, but it is a development environment, not a Mainnet replica or a source of Mainnet payment identity/entitlement state.

### Cloudflare continuity boundary

- The deployed primary Worker and backup Worker both bind the same private Mainnet D1 database, `foresight-paths-mainnet-d1`. The backup Worker is compute/route redundancy only; it is not an independent database backup.
- The existing private Mainnet D1 database currently contains 17 independently verified Pi Horizon chain-evidence records. The inspected payment, entitlement, financial-entry, news, hazard and Obsidian-note tables each returned zero rows. Horizon evidence has no Pioneer UID mapping and cannot create a Pi Platform payment receipt, subscription entitlement or financial journal entry.
- The dedicated Production public-cache database `foresight-mainnet-public-cache` is currently empty. The preview public-cache database is a separate resource and its data must not be exposed as Production data by changing bindings or copying files manually.
- The production primary and backup Worker schedule endpoints returned an empty schedule list during this check. No recurring public-cache refresh or D1 indexer Cron job is currently active.
- R2 is not enabled for the Cloudflare account and the KV namespace list is empty. This feature must continue to use existing D1/Worker resources; do not provision R2 or paid storage as an emergency workaround.
- Both Workers sharing one D1 database and the current public cache being empty mean Cloudflare cannot replace the unavailable Supabase Mainnet user/payment database.

### Preview cache freshness check

The isolated preview public cache contains data, but its timestamps must be honored:

| Dataset | Rows | Latest observation (UTC) | Interpretation at this check |
|---|---:|---|---|
| Public news | 1,519 | 2026-12-21 16:07:22 | Stale for a live news feed |
| Public hazards | 349 | 2026-12-21 16:07:14 | Stale for live hazard telemetry |
| CISA KEV | 1,863 | 2026-12-22 20:39:18 | Recent snapshot; still display its catalog/observation timestamps |

The preview source registry reported GDACS and GDELT stale, while BBC RSS, CISA KEV, NASA EONET and USGS were labelled fresh at their latest recorded observations. A source-registry freshness label is not a promise that a source remains live at display time.

### Release rule

- Keep PR #410 as a Draft until exact-head CI/Preview, a fresh public-data import, endpoint acceptance and owner review are complete.
- Production public-cache DDL and imports are separate release actions. Do not promote preview data or change the Production `PUBLIC_DB` read path while the Production cache is empty.
- If the public cache later becomes populated, each consumer must enforce dataset-specific freshness limits and expose cached/stale state explicitly. Old news/hazard observations must not be presented as live telemetry.
- Supabase Mainnet payment intents, receipts, entitlement grants, wallets, identities, private user content and financial journals remain solely in Supabase and Pi Platform authority domains. No D1 or public-cache fallback may grant access or infer a paid subscription.

### Production public-cache schema verification — 2026-12-23

A read-only D1 inspection of `foresight-mainnet-public-cache` (`78fb7912-0803-4cba-b562-79fb48ba75a2`) found only the provider-owned `_cf_KV` table. The public-content migration has **not** been applied to this Production D1 database: `public_news_items`, `public_hazard_events`, `public_cisa_kev_items`, `public_source_registry`, and `public_data_import_runs` do not exist yet. This supersedes any earlier shorthand that called the Production cache "empty"; it is currently schema-uninitialized, not an initialized zero-row cache.

Do not point the Production Worker `PUBLIC_DB` binding at Preview or copy Preview data by changing bindings. Apply the additive Production DDL only after PR review/merge and a separate rollout approval; import fresh public records only after the validated Dev export and Preview contract pass. Until then, the public-cache endpoint must not be assumed to return Production content.
