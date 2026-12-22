# Free-tier public data plane

## Data ownership

| Data | Authority | Read model / archive |
|---|---|---|
| Pi Platform U2A receipts, payment intents, subscription payments, entitlements, financial journal, identities and user content | Supabase Mainnet | Verified encrypted backup only; never copied into the public cache |
| Public news, hazard events, CISA KEV and public source metadata | Public providers, with Supabase Dev only as a development source | Dedicated Cloudflare D1 public cache |
| Historical public exports and large research files | Public source / approved export | Optional R2 Standard, only after owner-side enablement is confirmed free |
| Browser-only public CSV/JSON/Parquet analysis | User's current browser session | DuckDB-Wasm, lazy loaded and opt-in |
| Application source and migrations | GitHub | CI artifacts and release history |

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
