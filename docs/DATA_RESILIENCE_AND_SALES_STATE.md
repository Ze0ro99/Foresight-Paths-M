# Data resilience and sales state (2026-12-30)

- Supabase (Free, ~292MB, data present) is the durable store for news,
  hazards, CISA cache, payments and subscription ledger.
- Cloudflare D1 primary and backup were verified empty of news / hazards /
  CISA / payment / ledger rows on 2026-12-30. **D1 is not a restore
  alternative** until a verified sync populates it and row counts are read
  back. Private payment/ledger data must never be copied to a public cache.
- Public read paths prefer persisted Supabase observations and the app
  snapshot fallback; MCP hazards/scenarios fall back to that snapshot when
  public anon reads return zero.
- CISA KEV: the live catalog (~1,874 entries) is larger than the durable
  cached subset; the API reports `catalog_count`, `cachedRecords`,
  `returnedRecords` and `completeness: newest_cached_subset_of_full_catalog`
  instead of implying full-catalog persistence (free-tier storage guard).
- New subscription sales are paused: reopening requires both clearing
  `PI_SUBSCRIPTIONS_MAINTENANCE` and explicit owner approval via
  `PI_NEW_SALES_OWNER_APPROVED=true`. Feature-readiness, subscription
  status and the approve route all honour the same gate. Existing
  entitlements and reconciliation of already-approved payments continue.
- Fourteen-day outage compensation (2026-12-16 00:00 through 2026-12-30 00:00 Asia/Amman) is prepared as an idempotent, not-yet-applied migration. It qualifies monthly Premium entitlements active at outage start with a verified Mainnet U2A payment completed by that time; the read-only cohort check found 12 eligible accounts. The migration extends entitlement expiry only and does not create or alter Pi payments. The earlier nine three-day gifts from the separate 2026-12-12 campaign remain untouched.
