# Supabase storage guard — audit and write-churn fix (2026-12-31)

Owner instruction: monitor Supabase and its storage limits continuously so
the connection never drops again (earlier WAL/disk-full outage, SQLSTATE
53100 writing `pg_wal/xlogtemp`; see `docs/FREE_TIER_DATA_PLANE.md`),
remove duplication that consumes space and weakens performance, and measure
coin movement from the Pi blockchain directly without duplicated storage.
No production database access was used; this is code + read-only live checks.

## Free-tier limits to watch (verify in the Supabase dashboard)

Secondary sources checked 2026-12-31 against Supabase pricing (Dec 2026):
Free plan = 500 MB database per project, 5 GB egress + 5 GB cached egress,
1 GB file storage, 2 active projects, pause after 1 week of inactivity.
The dashboard (Organization → Usage, Project → Database → Size) is the
authority; this repo cannot read live database size without a reviewed
RPC/migration or owner dashboard access, so no live size is claimed here.
Suggested alert thresholds: investigate at 350 MB database size, stop
non-essential ingestion at 425 MB, never run migrations/cleanup while
PostgreSQL is unavailable.

## Audit findings

Public GET routes that can write to Supabase (all gated by the atomic
`claim_source_refresh` RPC, 900 s, plus a per-instance memory gate):

| Route | Write | Gate |
|---|---|---|
| `GET /api/cyber/kev` | 100-row `cisa_kev_items` merge-upsert + `source_registry` PATCH | claim 900 s |
| `GET /api/global-sense` | `ingest_hazard_batch` (USGS + EONET) | claim 900 s per source |
| `GET /api/pi/wallet` | read-only RPC only | n/a |

Duplication found and fixed in this change:

1. **KEV rewrite churn (main fix).** The CISA catalog changes rarely, yet
   every claimed refresh (up to 96/day) re-upserted the same 100 rows,
   generating WAL and dead tuples on the free-tier disk — the same failure
   class as the earlier outage. `isCisaKevCatalogUnchanged` now compares
   stored `source_registry` metadata (catalog version, release date, count,
   validated count, cached records) with the freshly fetched catalog; on an
   exact match the row write is skipped and only the single freshness PATCH
   runs, so `last_success_at`/stale labelling stay honest. Any drift or
   missing field forces the write (fail-safe to previous behavior). This
   mirrors the existing D1 public-cache rule ("not rewritten when the
   catalog version and row count are unchanged").
2. **Duplicate client fetch.** The cyber portal mounts `CisaKevPanel` and
   `CyberDefensePlaybooks` together; both fetched `/api/cyber/kev`
   independently (one `cache:'no-store'`). `lib/cisa-kev-client.mjs` now
   shares one in-flight request and reuses the payload for 5 minutes;
   manual refresh forces a refetch; failures are never cached.

Checked, no change needed:

- **Blockchain duplication:** `/api/pi/mainnet-activity` is read-only; it
  merges Supabase chain read-models with D1 verified evidence and dedupes
  by transaction hash, behind CDN cache headers. Personal-wallet reads go
  straight to Pi Horizon and persist nothing. No new chain storage added.
- **Polling:** global-sense 60 s behind 30 s CDN cache; news 120 s and
  visibility-gated; health 300 s behind 30 s CDN cache; KEV panel 15 min.
  No unbounded or hidden-tab polling found in the audited components.
- **Hazard ingest** still rewrites `observed_at` on conflict every claimed
  refresh. That timestamp drives the 6-hour cache-fallback window, so
  skipping unchanged hazard writes needs a separate reviewed design
  (e.g. freshness column split) — deliberately not bundled here.

## Remaining owner-side monitoring

- Weekly: Supabase dashboard database size + egress vs the limits above.
- After any 57P03/53100 recurrence: follow
  `docs/SUPABASE_MAINNET_RECOVERY_RUNBOOK_20261221.md`; do not delete rows,
  vacuum, or alter WAL settings while PostgreSQL is unavailable.
- A live in-app storage indicator requires either owner dashboard data or a
  separately reviewed, service-role-only size RPC migration applied to
  Mainnet; it is not faked from estimates.
