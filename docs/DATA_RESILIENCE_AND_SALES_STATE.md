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
- New subscription sales reopened 2026-12-30 by explicit owner approval
  ("نعم، أعد فتح بيع Premium وLink Sentinel الآن"): the Vercel production
  approval is recorded in `lib/pi-subscription-maintenance.mjs` and
  `lib/pi-service-payments.mjs`; the Vercel/Supabase surface (readiness
  verified) sells again unless `PI_SUBSCRIPTIONS_MAINTENANCE=true` or
  `PI_LINK_INSPECTION_PAYMENTS_ENABLED=false` is set as a kill switch.
  The deploy workflow also sets the three non-secret flags explicitly. Cloudflare payment
  flags stay false until the D1 ledger is populated and read back, so no
  surface sells against an empty ledger. A2U, x402 settlement, transfers
  and signing remain disabled. Setting maintenance back to `true` is the
  kill switch.
- Fourteen-day outage compensation (2026-12-16 00:00 through 2026-12-30 00:00 Asia/Amman) is prepared as an idempotent, not-yet-applied migration. It qualifies monthly Premium entitlements active at outage start with a verified Mainnet U2A payment completed by that time; the read-only cohort check found 12 eligible accounts. The migration extends entitlement expiry only and does not create or alter Pi payments. The earlier nine three-day gifts from the separate 2026-12-12 campaign remain untouched.
