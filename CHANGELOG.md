## [Unreleased]

### Pi Next submission pack + current-state reconciliation (phase30c, refreshed 2 January 2027)
- Submission, checklist, acceptance matrix and whitepaper addenda are refreshed against Mainnet `fef2c268`. PR #583 map fix, #585/#590 edge-cache safety, #586 Hermes readiness, #588/#589 news quality, #592 Pi Next content and #593 phase 33 storage Option A are merged. The production map portal and initial CSS/JS assets passed HTTP 200 web smoke; real-phone Pi Browser acceptance remains an owner task. Phase 33 is code-only at this audit: three Supabase migrations are not applied, deployed indexer remains v13, both cron jobs are active, and no archive/prune/delete operation ran. At the time of this audit, the Vercel production alias was still confirmed on `cb9745ed` while deployment of `fef2c268` was being checked; do not treat Phase 33 routes as live until a matching production SHA and health check are verified.
- Biggest consistency fix: ar/fr/id/vi privacy copy wrongly said Pi payments were disabled and subscription/marketplace were preview-only, contradicting the open Premium U2A pass (one-time 0.0001 Pi / 30 days, manual renewal). All five locales now state the same payment reality, disclose device-only local intent drafts (not recorded/owner-visible/binding, no Pi identity or wallet data, exportable/deletable), and carry the 1 Jan 2027 update date (vi previously showed 2 Dec 2026).
- Whitepaper page and guide basics aligned with phases 28–29: thirteen official free disaster sources with cached/unavailable labelling, convergence desk (declared uncalibrated index, not a probability), intent-only marketplace with local drafts, chat not live, Link Sentinel closed; guide suggestion buttons are now ≥44px touch targets.
- No version bump (stays 2.1.6; release is an owner decision), no A2U/x402/Link sale, no Mainnet payment, no data deletion.

### Cloud free-tier audit + Cloudflare edge cache (phase30a)
- Measured live 2027-01-01 (~18:55 UTC): Vercel, Cloudflare Primary and Backup all served build `d460fc5ca18d` (merge #581; one merge behind `main` `f2ad3dd`/#584, deployment presumably in flight — not claimed live). Vercel CDN served HIT/STALE for public APIs, but the Cloudflare Workers had no edge cache at all: every `/api/global-sense` poll re-ran the full 13-source fan-out (12.0–12.4s, 63–78 KB) despite `s-maxage=30`, and news/markets/dollar/KEV/catalog/snapshot likewise executed per request. Supabase hazard-write gate correctly reported `rate_limited`. Full audit: `docs/CLOUD_FREE_TIER_AUDIT_PHASE30A_2027-01-01.md`.
- New allowlisted Cache API layer (`lib/edge-cache.mjs`, wired in `cloudflare-worker.ts`): public GET JSON only (global-sense, news, markets, dollar-stress, health, agent-catalog, reputation, KEV, snapshot, intelligence overview, heartbeat, public-data); Cookie/Authorization/no-cache requests and all auth/payment/MCP/wallet routes bypass; only route-declared `public` + `s-maxage>0` 200s without Set-Cookie are stored, so partial/unavailable `no-store` responses are never pinned. Cache keys keep only parameters the route reads (no `?x=random` bypass/pollution; free-form `q`/`since` variants uncached). Labelled freshness: `hit`, `stale-while-revalidate` with single background revalidation, bounded per-route `stale-if-error` with `Age`/`Warning: 110`; `/api/health` gets no stale-if-error. 512 KB body cap, cron self-refresh always executes, cache failure degrades to plain dispatch. Expected after deploy: Primary/Backup polls become edge hits instead of ~12s executions — to be verified live via `x-foresight-edge-cache`, not claimed yet.
- Cache-header normalization: market-indicators, dollar-stress-index, cyber/kev, global-sense/snapshot and intelligence/overview now send `max-age=0` plus a matching `Vercel-CDN-Cache-Control` mirror (Vercel previously consumed `s-maxage` and left a bare `public` for browsers to heuristically cache, measured live).
- No new service/account/key and no map files in this phase30a entry; the separate phase29d map fix (#583) has since merged. No data deletion, A2U/x402/Link sale or Mainnet payment in phase30a; Premium U2A was unchanged.

### News/observatory 4G performance, phone graphs, Arabic news line, forecast body fix (phase29c)
- Measured live 2027-01-01 before: `/api/news` TTFB 3.04s cold / 0.45s warm, 50 articles, 39.6 KB raw (~10.4 KB gzip) while the panel renders at most 5 per category (31); `/api/pi/mainnet-activity` TTFB 1.0–1.3s, 104.5 KB raw (~16.2 KB gzip), flow+recent 180 rows with duplicated `id`/`source_account` fields.
- News: default response compacted (`lib/news-compact.mjs`, 5/category, summaries ≤240 chars, omitted count reported; `?full=1` keeps the full 50 for export) → 21.2 KB raw / 5.6 KB gzip on the captured live payload (−47%/−46%). Live USGS disaster merge on the cache path is deadline-bounded at 900ms (cached disaster rows still served, freshness from `observedAt`); CDN `s-maxage` 30→60s with stale-while-revalidate 300s. Panel gets an immediate skeleton, labelled stale-if-error (last successful snapshot kept), clearer empty state, 44px refresh, and raw source codes (e.g. `GDELT_RATE_LIMITED`) are replaced by human Arabic/English wording.
- Arabic news: no invented translation and no paid API. Non-Arabic articles show a deterministic Arabic line from carried fields only (category · source · source country · published/observed time), the original title labelled with its language, and the original summary collapsed behind a 44px disclosure.
- Observatory: public rows drop duplicated `id`/`source_account`; upstream selects trimmed to used fields (verified receipts fetch only the hash) → 74.7 KB raw / 15.0 KB gzip on the captured payload (−28%/−7%). Page shows an immediate skeleton, allows CDN cache instead of `no-store`, and code-splits the below-fold wallet lookup.
- Phone graphs: transaction network aggregates to 10 accounts/16 routes on narrow screens (totals still from the full sample, disclosed), edge labels only for top/selected routes at 11px, node labels enlarged, 44px edge interaction + Controls, MiniMap hidden on phones, and a 44px strongest-routes list as touch alternative. Neural graph gains a 44px signal-source list; both graphs honour `prefers-reduced-motion` (no travelling dots / animated edges).
- «توقع المسار القادم» `Request body is too large` root-caused: callers sent every event in full plus math equation steps against a 32 KB cap while the server reads only the newest 5. New `lib/analyze-request-compact.mjs` projection (whitelisted fields, truncated text, numeric metrics, shrink-to-24 KB budget) is used by both simulate/analyze callers; the server 413 is now a human Arabic/English message with `REQUEST_TOO_LARGE` code. Regression test reproduces the overflow fixture and asserts the compact body fits.
- No data deletion, no A2U/x402/Link sale, no Mainnet payment, no polling-interval or freshness-label weakening. Overlap note: CHANGELOG also touched by phase29b; map files (29b/29d) and language files (29a) deliberately untouched.

### Global-sense aggregate honesty + regional stale-if-error (phase28a)
- Top-level `status`/`dataMode` now derive from all thirteen reported sources (`lib/global-sense-status.mjs`), not only USGS/NASA EONET/GDACS: the live 2027-01-01 case (12/13 ok, NOA `timeout;after_retry:timeout`) previously reported `ok`/`live` and now reports `partial`/`mixed` with a `sourceCountsSummary`; `ok`/`live` is reserved for 13/13 live, cached-only is `partial`/`cached`, and serving nothing is `unavailable`. `sourceErrors` remains complete for all thirteen sources.
- Regional catalogues (GeoNet, INGV, BMKG, JMA, AFAD, Geoscience Australia, IMO, NOA) gain a bounded in-memory stale-if-error fallback: only the last successful records, capped at 6h, served labelled `cached` with capture time/age (`cache.regionalStaleIfError`, `· cached` severity label, original `observedAtIso`), same dedupe, live error retained. No Supabase storage, no extra upstream requests, no invented records; a cold instance still reports the source unavailable. NOA also joins the cached-USGS duplicate suppression set.
- HUD now lists all thirteen sources (NOA Greece was missing, so its outage was invisible there); cached sources show CACHE, never LIVE. The workspace coverage header requires all thirteen sources `ok` before claiming all live feeds available (was four). The read-only snapshot endpoint no longer calls an empty/error response `cached`: it is `unavailable` with HTTP 503 and per-source `sourceErrors`, so consumers keep current state instead of treating zero persisted rows as a fresh empty world.
- No new source/tool, no cost, no data deletion, no A2U/x402/Link sale, no Mainnet payment.
### Black-map fix: local-first basemap, honest tile warning, clustered classic pins (phase29d)
- Root causes (phone 4G): the remote OpenFreeMap `dark` style paints background `rgb(12,12,12)` / water `rgb(27,27,29)` (near-black even when loaded) and its low-zoom vector tiles are heavy (one z2 tile ≈0.7 MB gzipped), so the map/globe stayed black while tiles were in flight; overlays installed only on remote `style.load`, hiding already-fetched events/aircraft/vessels; overlay labels requested the unserved `Open Sans Bold` fontstack (404) and every error set a tile warning that was never cleared.
- New `lib/map/basemap-style.mjs`: inline local-first style — visible ocean, local continent silhouettes (shared with the classic map) and the vendored Natural Earth public-domain Africa boundaries render with zero network (simulated 390×844 tile-failure view: ~33% land coverage, points drawn); free OpenFreeMap/OpenMapTiles tiles (attributed) only enhance coastlines/borders/roads/labels, with Arabic place names (`name:ar`) in Arabic UI and the served `Noto Sans Regular` fontstack.
- Tile health is a pure state machine: warning only while tiles actually fail, clears on tile success/idle, glyph/sprite errors never warn, bounded quiet retries (2) re-apply the local style, globe projection restored after retry, overlay install idempotent. `clusterMaxZoom` 5→4 so Baltic vessels are individual points at coverage zoom.
- Traffic honesty (`lib/map/traffic-status.mjs`): counts distinguish loading / unavailable / stale / live, a genuine zero is stated in words, and a fresh-but-empty aircraft sample now tries the fallback provider before zero is reported.
- Classic/scenario map (`lib/map/classic-pin-clusters.mjs`): pins are small clustered dots with counts (tap zooms), text label only for the tapped pin, known country names in Arabic (e.g. Central African Republic → جمهورية أفريقيا الوسطى); the 46vw always-on label boxes are gone.
- Preview smoke propagation race (after updating over phase29a/29b/29c): build, D1 migrations and Preview deploy all succeeded, then the smoke step failed in 7s with curl exit 22 (HTTP error) immediately after deploy, while the identical smoke assertions passed unchanged against the same deployed Preview minutes later — a just-deployed Preview still propagating, not a 29a/29d interaction (homepage, health, public-data, middleware, wrangler and migrations were untouched by the update). The static-asset and public-data smoke curls now use the same retry window as homepage/health (5 retries, 3s delay, was 3/2s); every assertion is unchanged and still fail-closed.
- No data source, payment, A2U/x402, Link-sale or Mainnet behavior changed; zero cost.

### Visibility/connection-aware polling, free-tier request budget (phase28b)
- New shared `lib/visibility-polling.mjs` + `useVisibilityPolling` hook: while visible and online the cadence is exactly the previous interval; when a tick comes due hidden/offline no request is made and no timer is kept alive; returning/reconnecting refreshes immediately only when due (brief tab switches do not refetch); runs never overlap; failures (return `false`/throw) retry after one normal interval, then back off 2x/4x with ±20% jitter capped at min(4x interval, 15 min), resetting on success. Local clocks/animations use `pauseWhenOffline: false` so they tick on screen offline but still pause hidden and refresh on return.
- Converted the largest unaware surfaces with unchanged live intervals: global-sense 60s + q-clock + seed streaming (ResearchWorkspace), alert center 5m, live news 2m + age clock, community chat fallback 15s (Supabase queries), market indicators 5m (window focus now refreshes only when due instead of unconditionally), Pi public wallet activity 5m, Obsidian auto-sync 10m (two feeds), CISA KEV 15m, dollar stress 1h, disaster-archive/HUD freshness clocks, agent-studio seed streaming. Previously hidden tabs still spent requests (CISA/dollar had no visibility guard at all) or waited up to a full interval after return; offline retries repeated at full rate against free-tier endpoints.
- Deliberately unchanged: map aircraft/vessel layers, observatory, service status and Neural4D already pause/wake with a 60s minimum gap; the voice-room session-renewal heartbeat must not pause hidden or the lease expires (documented in code); MapLibre runtime ready-poll is bounded by its 15s timeout. No interval, data source, freshness label, payment, A2U/x402, signing or Link-sale behavior changed.

### Map convergence desk: searchable layers, clustering, honest convergence (phase29b)
- Clean-room implementation (general layered-map ideas only; World Monitor is AGPL-3.0-only, so no code/assets/text/data copied — see `docs/MAP_CONVERGENCE_PHASE29B.md`). New pure engine `lib/map-convergence.mjs` over already-sensed signals only: search + category layer toggles + event-age filter, ~2.5°/72 h phone-readable clustering, rich signal detail (source, event/fetch time, event age, https source link, 500 km/72 h nearby context), and a convergence tab grouping spatially/temporally close signals from independent source families (seismic catalogues count as one family; single-family groups are "activity only"). The attention index (families ≤40 + categories ≤25 + recency ≤20 + count ≤15) is declared, componentised and uncalibrated — never a probability. A selected group builds an editable scenario seed with declared assumptions/unknowns; nothing is saved or sent.
- Fixed a silent drop: the map intelligence snapshot allowlist named only five sources, discarding NOAA and the eight regional seismic catalogues from the desk; all thirteen sources (+ OSINT relay) now pass with health states.
- No explosion/conflict-event layer: no licensed official free feed is connected, so the gate is documented and shown in the UI; events keep their source category and news is never relabelled. Aircraft/vessels/news/markets/CISA/Pi are not merged into convergence yet (shared coordinate/time contract pending). HUD and ResearchWorkspace untouched to avoid overlap with pending PRs. Zero cost, no A2U/x402, no Link sale, no Mainnet payment.

### Marketplace intent honesty: local drafts while the lifecycle store is undeployed (phase28c)
- The intent-request lifecycle store is still not deployed (Supabase migrations `20270101130000` + `20270101160000` and the agent-workbench Edge deploy are pending), so no rent/buy intent is recorded server-side and no owner sees one. The marketplace panel now declares that state before any tap, in Arabic and English, for both the checking and not-deployed states — previously the catalogue buttons implied registration and only failed after the tap.
- While the store is unavailable, rent/buy buttons save an honestly labelled **local draft on the user's device only** (`lib/local-intent-draft.mjs`): not recorded, not owner-visible, not binding, no payment/reservation/ownership transfer, settlement disabled, PFO/PFOs internal points only. Drafts are whitelist-built (no Pi uid, username, token or wallet can be stored), bounded (20 drafts, 120-char titles, 16 KiB serialized), deduped per listing+kind, validated on load, and exportable (JSON carrying the not-recorded notice) or deletable, all with ≥44px phone controls.
- Owner listing actions (rent/sale intent, withdraw) carry a pre-tap warning that they depend on the same pending Edge deploy; a server `INTENT_STORE_UNAVAILABLE` now maps to a localized honest message instead of raw English. The recorded-intent flow is unchanged once the store is live.
- Pi Next docs/checklist refreshed to phases 27–28 (thirteen sources, SHA parity, rent intent, Ka-only gates before 5 Jan 2027 23:59 PST, none claimed done). Version deliberately stays 2.1.6: a bump would let the release workflow auto-publish a GitHub Release after deployment, which remains an owner decision. No A2U/x402, Link sale, or Mainnet payment.

### SHA parity proof, source freshness, phone/light, rent intent (phase27, #572–#574)
- Rent intent joined the buy-intent lifecycle (#572): duplicate-active guard (one waiting request per requester+listing+kind), waiting-oldest-first windows with exact totals/partial disclosure, +15% ceiling server-side, ≥44px rent button; `payable=false`, settlement disabled, PFO internal points only. The lifecycle store still needs the Supabase migrations + Edge deploy above before states are live.
- Build fingerprint (#573): `/api/health` exposes `build.sha` (platform commit env, hex-validated, honest `unknown`), making cross-surface parity provable; USGS/EONET/NOAA/NOA fetches retry once within bounds, never on 429, with explicit per-source error reasons. Verified live 2027-01-01: **SHA parity 3/3** — Vercel, Cloudflare Primary and Backup all served `07f8e4d8cd51` at main `07f8e4d8`; global-sense thirteen sources with NOA labelled unavailable on upstream timeout.
- Phone/light (#574): vendor immutable `Cache-Control` root-caused and fixed on all surfaces (verified live), sub-44px touch targets eliminated on home/command-center/hermes at 390px, classic-map pins clamped, ACH table stacked on phone, heavy portals code-split (command-center first-load JS 381→213 kB, observatory 361→273 kB, home 430→415 kB).

### Light Docker/SoloHost/Hermes limits for a 4 GB host (phase26i)
- Both SoloHost packages now carry explicit, validator-verified resource caps: Hermes 768 MiB RAM / 0.75 CPU / 256 pids, compute worker 256 MiB / 0.50 CPU / 128 pids (combined ≤1 GiB, ≤1.25 CPU, ≤384 pids). Added `memswap_limit` equal to the RAM cap (no swap-thrash freeze on a spinning disk), rotating `json-file` logs (Hermes `10m×3`, worker `5m×3`), graceful-stop windows (30s/15s), worker `init: true` and a 128 MiB Node heap cap. Every key was checked against the official hosted SoloHost validator (`ok: true`, 2027-01-01); no invented keys.
- `profiles:` deliberately not used: the validator accepts it, but SoloHost installs with plain `docker compose up -d`, so a profiled sole service would never start. Selective operation is per SoloHost app in Pi Desktop; contract tests now forbid `profiles:` and pin the combined budget.
- New Arabic runbook `docs/SOLOHOST_LIGHT_4GB_RUNBOOK.md`: what to run when on 4 GB (one heavy container at a time; DMR model memory sits outside the Hermes cap), data-safe stop, and the forbidden volume-deleting commands. No Docker run, no SoloHost publish, no Hermes image upgrade, Hermes read-only, zero cost, no Mainnet payment.
- Cloud security-check findings folded into the runbook as operating gates (attributed, not re-verified here): Hermes `v0.23.6` reported within 3 published vulnerabilities (2 high, 1 medium) — do not reinstall it, and test `v1.1.2` only on a separate test device, never a blind upgrade on the owner's 4 GB machine; do not run the `Hermes-hosting` installer now; do not run `pi-node-docker` (heavy, startup path may wipe storage); official `pi-node/solohost` (MIT) remains the packaging reference.

### Light client: deferred below-map panels + immutable vendor cache (phase26g)
- Measured first: home first-load JS was 625 kB (430 kB after this change, page size 229 kB → 166 kB, measured with `next build`) with every below-map panel mounted at once (news/market/service/link-credits/history/intelligence fetches and polling timers started on load, far below the fold), and the version-pinned vendored MapLibre bundle (~1.1 MB, ~303 kB gzip) plus its CSS were served `max-age=0, must-revalidate`, so every visit revalidated them.
- Below-map panels (map intelligence, command center, live news, Link Sentinel, economics, market indicators, observatory analytics, service status, analysis history) are now code-split with `next/dynamic` and mounted via `DeferredMount` when they approach the viewport (600px root margin), when a deep link names them (`#global-news`, `#link-analyzer`, `#observatory-analytics`), or immediately without IntersectionObserver. The map and Premium strip stay immediate; the modal-only subscription panel loads on first open. Once mounted, panels keep their existing visibility-aware polling and freshness labels — deferral removes work for sections nobody scrolled to, it does not change data honesty.
- `/vendor/*` (version-pinned filenames) now caches `public, max-age=31536000, immutable` in both `next.config.ts` headers and `public/_headers` (Cloudflare surface). The unversioned `maplibre-runtime.js` loader keeps revalidation so a version bump propagates.
- Visibility-return refreshes for aircraft, vessels and service status now respect a 60s minimum gap, so alt-tab/app-switch flapping no longer refetches feeds refreshed seconds earlier; the regular 5-minute intervals and manual refresh are unchanged.
- No polling interval, data source, freshness label, payment, A2U/x402, signing or Link-sale behavior changed.

### Hermes/SoloHost repository audit + package contract fixes (phase25d)
- Audited only what serves Foresight: `Ze0ro99/Hermes-hosting` rejected for integration (no license, no lockfile, duplicates pairing/heartbeat, widens host Docker/shell surface); official `pi-node/solohost` contract @ `e5bb52ed` adopted as the rule set; no SoloHost fork exists among the owner's 33 public repositories. Full decision table in `docs/HERMES_SOLOHOST_REPO_AUDIT_2027-01-01.md`. Nothing forked, pulled, or run.
- Compute-worker package: added the missing `pi.ui.primary: "true"` label (without it Pi Desktop renders a blank tab despite validator OK), pinned `node:24.24.0-alpine3.25` (was floating `node:24-alpine`), added a `/health` healthcheck.
- Hermes package: removed colons from `${VAR:-default}` values (`HERMES_DMR_MODEL`, `FORESIGHT_MCP_URL`, `FORESIGHT_HERMES_API_URL`) per the official contract's parser trap; defaults remain declared in `config_options.yml`. Hermes image stays pinned at `v0.23.6` pending a disposable-device upgrade test.
- Both packages pass the authoritative SoloHost hosted validator (`Result: OK`, 2027-01-01); neither is published/listed on SoloHost, and no rendering/login claim is made without a real Pi Desktop test. New contract tests enforce the install-checklist rules the validator does not check. No A2U/x402/signing/Link sale/Mainnet payment; Hermes read-only, pairing owner-gated.

### Buried/stale data audit + NOA Greece 13th source (phase24b)
- News: same-story title duplicates under different URLs no longer occupy both reserved category seats (verified live 2027-01-01); disaster-sensing articles carry provider revision/occurrence time instead of fetch time, so merging them can no longer dress a stale cache as age-0 "fresh".
- CISA KEV: cache read is diversified (latest batch + known-ransomware earliest-due + earliest-due windows, deduped) — a single last-writer batch had buried the overdue/ransomware priority class (live: 49/50 displayed from newest-100, only 2 known-ransomware); window composition counts are declared.
- Intelligence overview: same-incident hazard duplicates (USGS+GDACS) deduped before the cap, per-source age/stale labels, partial snapshots never CDN-cached as false zeros.
- Pi observatory: aggregate snapshot age and ledger age disclosed; a ledger lagging >120s downgrades freshness from "fresh" to "stale" (live: 69 ledgers behind Horizon while labelled fresh); latest activity is the newest of aggregate vs recent sample.
- Dollar stress: gold/FX 30d/90d windows are calendar-span bound with disclosed window-start dates (gaps cannot stretch the label); stablecoin par declares fetch-time basis (no provider timestamp).
- Scenario signals: official reliability grades for all catalogues (NOAA/regional no longer C3), provider categorical severity (NOAA Extreme/Severe, GDACS red/orange) no longer contributes numeric zero, future-dated signals rejected.
- Reputation degraded/unconfigured empty board is no-store (false-zero pinning); vessel snapshot future-stamp bound tightened so one future report cannot mask staleness.
- NOA (National Observatory of Athens, Greece/Aegean) joins as the thirteenth official disaster source: FDSN event text (geojson rejected by the service), free, no key, M4.0+ past 72h, origin times verified UTC against EMSC, live-only, deduped like other regional catalogues. RESNOM/CICESE was rejected (empty catalog at M3.5+/week when checked live).

### Intent-request lifecycle + Pi Next thirteen-source refresh (phase24c)
- Intent requests are no longer fire-and-forget: the marketplace panel now shows "My requests" and "Requests on my listings" with waiting (14-day window, derived expiry) / acknowledged / declined / withdrawn states, ≥44px phone controls, and honest not-deployed labelling until the store is live. Owner acknowledgement is explicitly not an agreement, sale, rental or reservation; the requester's Pi uid is never exposed to the owner. `payable=false`, settlement disabled, PFO/PFOs internal points only with no exchange rate; no A2U/x402, Link sale, or Mainnet payment.
- New agent-workbench actions `marketplace_my_intent_requests`, `marketplace_incoming_intent_requests`, `marketplace_intent_request_respond`, `marketplace_intent_request_withdraw` (race-safe single transition from waiting, terminal states immutable, honest `INTENT_STORE_UNAVAILABLE` / `INTENT_ALREADY_CLOSED`) plus additive idempotent migration `20270101160000_marketplace_intent_request_lifecycle.sql`; both need Supabase access to apply/deploy.
- Pi Next docs/checklist refreshed to main `fec0365` (#560–#565): **thirteen** official free disaster sources including IMO Iceland (12th, #562) and NOA Greece (13th, #563), phase-23/24 summaries, and the unchanged Ka-only checklist before 5 Jan 2027 23:59 PST (listing request submitted in time is enough, multisig not required, PFO points internal only — none of the Ka-only items claimed done).

### Pi Next pack refresh + phone portal sweep (phase23a)
- Disaster-source counters folded to the live reality everywhere current-facing: **eleven** official free sources — USGS, NASA EONET, GDACS, EMSC, NOAA NWS, GeoNet, INGV, BMKG, JMA, AFAD (10th) and Geoscience Australia (11th, added in #559; WFS GeoJSON, no key, live-only). Dated historical sections keep their at-the-time counts and are explicitly superseded by the phase-23 sections in `docs/PI_NEXT_SUBMISSION_2027.md` and `docs/PI_NEXT_SUBMISSION_CHECKLIST.md`.
- Pi Next submission pack refreshed to main `1115dcbb` (#557–#559): final Ka-only checklist before 5 Jan 2027 23:59 PST and a ≤3-minute demo scenario that shows only live features (one map/eleven sources, Pi sign-in + read-only wallet + Premium terms, Pi observatory, dollar-stress index, marketplace intent/preview with settlement honestly disabled).

### Listing preview, hydration fix, buried-signal audit (phase22, #557–#559)
- Pre-publish phone listing preview card (#557): intent badge, honest rent/sale-intent reference price under the +15% ceiling, missing fields named, private mission/internal name/template never shown, `payable=false`.
- React hydration #418 root fix (#558): alert center no longer reads `localStorage`/`Notification.permission` during first render; 44px phone touch targets; globe/flat control discoverable immediately.
- Buried-signal refresh audit (#559): news fills 50 with reserved disaster/category seats, vessels/aircraft stale first-visitor recovery, stale market/dollar rejection, Pi observatory future-row rejection, CISA frozen-catalog labelling, and Geoscience Australia as the eleventh official disaster source.

### Marketplace owner management + verified intent requests (phase23c)
- Owners can now manage their own listings from "My creations": withdraw/private (retires from the catalogue), rent intent, or sale intent (still requires the creator-rights permanent-transfer consent), all as ≥44px phone controls. Intent management only — settlement stays disabled, nothing is payable, no ownership moves, and sale prices are recomputed through the shared +15% ceiling before anyone sees them.
- Rent intent keeps using the existing preview-only intent record; a new buy-intent request records a Pi-verified pioneer's intention only (`payable=false`, `payment_state=not_started`, no reservation/entitlement/transfer), blocked for own/unpublished/sale-disabled listings and for prices above the +15% cap, with a rent-instead tip when the buy price covers many rental periods. Originality (anti-copy) guard on publishing is unchanged.
- Additive migration `20270101130000_marketplace_intent_requests.sql` (one new intent table, RLS on, service-role only) and new agent-workbench actions need Supabase access to apply/deploy; until then buy intent returns an honest `INTENT_STORE_UNAVAILABLE` and records nothing. PFO/PFOs remain internal in-app points only — not Pi, not an alternative currency. No A2U/x402, Link sale, or Mainnet payment.

### Buried-signal refresh audit (phase21b)
- CISA KEV: the capped cache/display window is now diversified (half newest additions, half overdue/known-ransomware priority) with recent additions displayed first. Verified live 2027-01-01 that 73 December additions — including a CVE added the previous day — were absent from the displayed 50: the Edge refresh writer still used newest-only selection, the storage guard suppressed the app writer as "unchanged", and the cache read ordered by oldest due date over accumulated rows. Both writers now share identical selection code, the read returns the latest written batch (`observed_at.desc`), and a `selection_version` metadata field forces exactly one rewrite after logic changes. No extra Supabase storage.
- Aircraft: when the shared-cache ADS-B entry is stale (first visitor after idle used to receive an hours-old empty snapshot while revalidation happened in the background — Amman 6h, New York 35h, verified live), the request now synchronously retries upstream bypassing the cache and falls back to the free adsb.fi open-data feed, gated to one recovery attempt per centre per minute. Stale snapshots remain labelled stale with zero positions; the actual provider is reported.
- Pi Mainnet observatory: D1 fallback rows merged into the recent-activity sample are bounded to a 24h window ending at the newest primary row, so weeks-old verified payments no longer dilute the recent sample or skew operation-family percentages (17 of 47 rows were from 6–18 Dec, verified live). With no primary evidence the fallback is kept whole under the existing partial labelling.
- Disasters: AFAD (Türkiye Disaster and Emergency Management Presidency, free, no key) joins as the tenth official source, M4.0+ past 72h, live-only with no Supabase persistence, deduped against USGS/EMSC/INGV like the other regional catalogues; provider origin times verified UTC against EMSC. ReliefWeb was rejected for now (requires an approved appname). Auxiliary disaster fetches retry once on transient timeout/network/gateway failures, never on 429.


### Phone map & portal UX (phase21a)
- Measured at 390×844: the home header overflowed to 566px and most portal headers to 468px, pushing Premium/Tour/Export and the Pi sign-in button off-screen. Headers now compact to labelled 44px icon actions on small phones (brand/main-observatory/add-event/sign-in labels yield below 480–560px, language selects capped), so every action stays reachable with no horizontal scroll.
- The map viewport now ends above the fixed mobile bottom toolbar below lg, so the toolbar no longer covers the map's expand and globe/flat controls; `viewportFit: 'cover'` makes the existing safe-area insets real on notched phones (zoom stays enabled).
- Phone ergonomics: 44px minimum touch height for buttons/summaries/selects, 16px form text so iOS Safari does not auto-zoom on focus, `overflow-x: clip` guard, floating language pill clears the bottom toolbar on `/portals`, and the disaster-archive summary, toasts, tour and drawer close buttons are full touch targets. No payment, A2U/x402, Link, or data change.

### Portal fault isolation (phase18c)
- Add the app's first error boundary at the portals segment (`app/portals/error.tsx`): a failure inside one portal now shows a calm Arabic/English retry screen with links to the portal directory and home, instead of taking down the whole app. No error message, stack, digest or developer information is shown to users; sibling portals keep working.
- Document the 31 Dec 2026 closed-PR/branch review in the acceptance matrix: every recent unmerged closed PR was already superseded by a merged successor, so nothing was revived into duplicate work.

### Supabase storage guard (phase18b)
- Stop rewriting the identical 100-row CISA KEV cache on every 15-minute claimed refresh: when stored source metadata matches the fetched catalog exactly, skip the merge-upsert (WAL/dead-tuple churn on the free-tier disk) and keep only the single freshness PATCH; any drift forces the write.
- Share one browser fetch of `/api/cyber/kev` between the co-mounted cyber panels (in-flight dedupe + 5-minute reuse, manual refresh forces, failures never cached) instead of two independent requests.
- Document the Supabase audit, free-tier limits to watch, and honest monitoring gaps in `docs/SUPABASE_STORAGE_GUARD_2026-12-31.md`. No schema, payment, A2U/x402, or Link change.

### Agent & contract rental economy (phase18a)
- Surface the rental economy first in the agent-marketplace portal (and after the contract studio): rent instead of repeating, bot fees by effort × frequency, and PFO/PFOs as internal in-app points only — not Pi, not an alternative currency, no fixed exchange rate, no transfer or withdrawal.
- Add a transparent fee calculator (`lib/rental-economy.mjs`): cost basis, demand premium, seller markup after the shared +15%-over-cost ceiling, per-run and period totals, and creator/platform internal-points shares. Quotes are advisory (`payable: false`); marketplace settlement stays disabled and no earnings are promised.
- When a listing being published closely matches an existing one, suggest renting the existing listing (with similarity, price, and creator) instead of duplicating it; exact copies remain blocked by the IP guard.

### Portal directory de-duplication (phase15c)
- Reorganize `/portals` so no destination is listed twice: wallet and Hermes are in-app cards only (Hermes no longer opens a new tab mislabelled as an independent app), and the specialist section is the seven external applications only, each renamed as a standalone app.
- Every directory card now declares one non-repeating indicator scope, cross-referencing its in-app or standalone counterpart where one exists.
- Surface the dollar-stress/economy gauge as its own directory card deep-linking to the new `#dollar-stress-index` anchor; it remains a descriptive, source-backed gauge, not a collapse probability.
- State the community chat gate precisely in the directory: rooms stay closed until the Supabase Custom OIDC provider is registered and the community tables are applied; no messages before that gate completes. Agent cards keep the free local-simulation honesty labels.
### Personal wallet on-chain intelligence and ships-mode framing
- Connecting a Pi wallet address now reads its real public on-chain native balance and latest recorded incoming/outgoing transactions from Pi Mainnet Horizon (`/api/pi/personal-wallet`, read-only, no-store, address never persisted), with exact page totals, an honest not-on-Mainnet state, and a locked/not-yet-migrated caveat. No signing, transfer, A2U or x402 path is added; Send remains disabled and now lands on the honest fee preview, and Receive lands on the always-visible personal wallet section with copy/share.
- Selecting Ships mode on the one map now frames the actual Digitraffic AIS coverage (Finnish waters / northern Baltic) so live vessels are on-screen; Events/Aircraft keep the user's region camera.
### Disasters live: NOAA NWS alerts, fresher sensing
- Add NOAA National Weather Service active alerts (api.weather.gov, free, no key, identifying User-Agent) to `/api/global-sense` as an auxiliary source beside USGS/EMSC/NASA EONET/GDACS: actual unexpired Moderate-or-higher alerts with provider geometry, pinned at the alert-area centroid with provider severity/urgency/certainty preserved verbatim; zone-only/expired/beyond-cap alerts are counted unpinned, never placed at a guessed point. GDACS tsunami episodes matching a live NOAA tsunami alert are suppressed as the same incident.
- NOAA events join the on-device documented disaster archive and nearby-danger assessment (Extreme/Severe/Moderate awareness radii), and rank by provider severity plus recency.
- Widen NASA EONET sensing from 12 to 50 fetched / 20 kept with category round-robin so one hazard type cannot crowd out the rest; browser global-sense polling tightens from 120s to 60s behind the shared 30s CDN cache.

### Community chat activation readiness
- Re-run Cloudflare Preview smoke after transient failure.
- Add shared chat safety rules (sanitization, 2,000-character and link limits, client send pacing) and wire them into the Community portal with real author names, self-delete, Enter-to-send, 15-second polling fallback, and a moderator queue (hide/resolve/dismiss).
- Add migration `20261231140000_community_chat_activation.sql` (not applied): JWT-claim author names, server-side rate limits, no self-reporting, self-delete RPC, and a default public room. Live chat still requires the external Supabase Custom OIDC provider registration, server signing key, and Mainnet migration application documented in `docs/COMMUNITY_CHAT_ACTIVATION_AR.md`; until then the portal stays fail-closed.

## [2.1.6] — 2026-12-30

### Verified production feature set
- Include the bounded civilian ADS-B heading-indicator layer and clarify that projected headings are not airline schedules, filed routes, ETAs or destinations.
- Add the verified map-indicator catalogue and preserve source-backed, partial-coverage labels for public news and Global Sense feeds.
- Enforce the single total +15% marketplace pricing ceiling over the estimated workload-cost proxy for sale and rental pricing.
- Add listing originality checks with a differentiation field and the staged creator takedown state machine; this is not legal IP registration.
- Add deterministic reputation/team scoring rules and weekly leaderboard aggregation for verified events only. Persisted issuance, anti-abuse review, appeals and real rewards remain gated.
- Add drag-and-drop ordering to the local Visual Path Builder and support validated JSON import/export for local drafts; no agent execution is implied.
- Expand the supported locale list to 30 with English fallback for untranslated strings.
- Record the owner-approved one-time Premium U2A sales state: 0.0001 Pi / 30 days, manual renewal; no native recurring billing.

### Production restrictions and release boundaries
- Keep Link Sentinel checkout disabled until Mainnet backup and isolated restore pass, Pi Testnet accepts and reads back exactly 300 stroops, and a fresh quote returns `paymentViable=true`.
- Keep arbitrary hosted agent execution, community messaging/translation/voice rooms, model-backed Obsidian AI, reputation grants, Soroban building/signing/deployment, A2U, x402, transfers and wallet signing disabled or unclaimed until their independent acceptance gates pass.
- Do not repeat the already-applied 14-day outage compensation. No payment, entitlement, journal, wallet balance, receipt or historical financial record was changed by this release.
- No paid-tier upgrades, quota bypass, secret rotation or automatic Production database migration.

### Verification
- This version is prepared for the exact-head Mainnet CI and stable Production deployment gates. The release workflow must publish the new version only after Vercel canonical-domain smoke and both Cloudflare Worker smoke tests pass.
- See `docs/PRODUCTION_FEATURE_ACCEPTANCE_MATRIX_2026-12-30.md` and `docs/ENVIRONMENT_MATRIX.md` for the evidence snapshot and remaining owner/device gates.

## [2.1.5] — 2026-12-30

### Browser-local public snapshot time travel
- Add an opt-in IndexedDB archive to `/portals/local-data-lab` for user-selected public CSV, JSON and Parquet snapshots.
- Store each file locally with SHA-256, actual capture timestamp, optional user-declared source as-of timestamp, row count and bounded column metadata.
- Limit storage to 3 snapshots, 8 MiB per file and 24 MiB total. Keep the snapshot blobs, DuckDB queries and row comparisons inside the browser; no upload, D1 write, Supabase access or server-side time-travel endpoint is added.
- Compare two snapshots locally up to 25,000 rows each, with a 15-second DuckDB query timeout. Match normalized full-row content as a multiset; changed rows count as removals plus additions.
- Export a Markdown comparison report with provenance/checksums and count summaries, but without row contents. Allow individual and full archive deletion.
- Document that source as-of values are user-declared, browser storage can be cleared, sensitive-data screening is not comprehensive DLP, and this prospective archive does not reconstruct historical Mainnet D1 rows.

### Release boundary
- No new npm runtime dependency, Mainnet schema migration, public D1 row write, private ledger write, payment, entitlement, wallet, A2U, transfer, signing or x402 behavior is introduced.

## [2.1.4] — 2026-12-30

### Production promotion race prevention
- Revalidate the exact current `main` SHA inside the Vercel Production promotion step and immediately before Cloudflare Primary and Backup 100% Worker promotion.
- Fail closed if `main` advanced after candidate build/smoke or GitHub cannot confirm the current head; do not promote an older candidate over a newer deployment.
- Add behavior tests for exact-SHA acceptance, stale-SHA rejection, malformed inputs and GitHub API failures. Keep provider rollback and existing per-target deployment concurrency controls.

## [2.1.3] — 2026-12-30

### Browser-local public-data analytics
- Add the opt-in `/portals/local-data-lab` workspace for local CSV, JSON and Parquet analysis using pinned DuckDB-Wasm 1.32.0 in a browser Worker.
- Require explicit public-data consent. Enforce the 16 MiB file limit, 500,000-row ceiling, 50-row preview, 4,000-character read-only SELECT policy, 15-second query timeout and bounded output.
- Screen detected column names and bounded samples/results for obvious Pioneer identity, wallet, payment, contact, credential and secret data. These checks are guardrails, not comprehensive DLP.
- Keep dataset bytes in browser memory; no file upload, server-side analytics query, Supabase access, D1 access or private payment-ledger access is added. Scope Wasm execution and the pinned CDN connection permission to the Local Data Lab route.

### Maintenance reliability
- Treat GitHub HTTP 422 branch-delete rejections as safely retained refs and continue cleanup. Keep authentication, permission and server errors fatal; never retry with weaker branch eligibility or force-delete semantics.

### Release boundary
- Preserve the existing Pi receipt, subscription and financial history. No payment, entitlement, journal, wallet, A2U transfer, payout, signing or x402 operation is enabled by this release.
- Require exact-SHA Mainnet CI, Vercel Production promotion and stable-route smoke tests, plus Cloudflare Primary and independent Backup smoke tests, before the automated release workflow publishes v2.1.3.

## [2.1.2] — 2026-12-30

### Pi Mainnet receipt indexing
- Backfill missing successful chain-operation details for already-completed Pi U2A receipts after validating transaction identity, transaction success and operation-count completeness. This is index enrichment only; it does not create or alter payment receipts, entitlements or financial journals.

### Reproducible builds
- Align the npm lockfile with the existing minimatch security overrides so clean `npm ci` installs succeed.
- Verify the committed lockfile before CI refreshes it, preventing automatic lockfile regeneration from hiding dependency drift.

### Production verification
- Promote the exact release commit through Vercel Production and Cloudflare Primary/independent Backup after Mainnet CI, isolated Preview validation and stable-route smoke tests.
- Preserve existing Supabase Mainnet payment and entitlement history. No Supabase or D1 migration/import, financial posting, receipt mutation or wallet operation is part of this release.
- Keep Abu Saiden model activation, hosted cloud-agent execution, A2U payouts, transfers, signing and x402 settlement gated.

### Windows Mainnet backup operations
- Add a local Windows PowerShell 5.1 helper for encrypted Mainnet logical backups, with hidden secret prompts, restricted per-run NTFS permissions, database preflight and ciphertext-manifest verification.

## [2.1.1] — 2026-12-29

### Operations observability follow-up — 29 December 2026
- Add a Pi-authenticated Opsaeden health probe for the shared Mainnet/Testnet-isolated Durable Object limiter. It verifies the SQLite quota table through read-only RPC and reports whether the AI-budget table has been lazily initialized, without consuming Pioneer quota or reserving Workers AI Neurons.
- Restrict the operations overview to a server-side `OPSAEDEN_ADMIN_PI_UIDS` allowlist. The endpoint fails closed with HTTP 403 when the runtime allowlist is unset or the verified Pi UID is not listed.
- Keep Workers AI, Gemini and payment gates closed; deterministic assistant fallback remains active pending remaining acceptance checks.

### Mainnet database load control
- Reduce optional Pi Mainnet draft-proposal aggregation from every 15 minutes to at most once per hour. Keep the one-minute Horizon cursor indexer and receipt-provenance checks unchanged; preserve all existing proposal, chain, payment and entitlement records.

## [2.1.0] — 2026-12-26

### Free Mainnet access
- Add the browser-local Free Agent Workbench with eight reviewed deterministic read-only templates, no Pi sign-in or subscription requirement, and a maximum of 20 local profiles.
- Read only the existing public Mainnet cache through bounded GET requests for news, hazards, CISA KEV and source-registry records. No private D1 or Supabase access is used by the local workbench.
- Add schema-versioned JSON export/restore for local agent profiles with approved-template, duplicate-ID, profile-count and 96 KiB size validation. Restoring replaces the current local profile list only after explicit confirmation.
- Keep mission text as profile metadata; no arbitrary code, prompt text, hosted model, marketplace publish, vote, payment or external action is executed.

### PioneerVault encrypted offline backup
- Add client-side AES-256-GCM encrypted export/restore with PBKDF2-HMAC-SHA-256 key derivation (600,000 iterations), a fresh 16-byte salt and 12-byte nonce for each export, and a version-bound authenticated-data context.
- Validate encrypted envelope fields, crypto parameters, base64 canonical form, nonce/salt/ciphertext lengths and payload limits before decrypting.
- Keep the passphrase in browser memory only and clear it after export/import. The passphrase is not recoverable; encrypted backups must be kept private.
- Preserve the existing plain local JSON backup as a separate option. Do not include PR #417 cloud sync, Supabase tables, migrations or server-side storage.

### Mainnet safety and release boundary
- Keep Pi payments, subscriptions, entitlement grants, platform fees, wallet signing, A2U transfers and settlement disabled while Mainnet receipt/ledger reconciliation remains incomplete.
- Supabase PostgreSQL continues to emit WAL disk-full SQLSTATE 53100 and connection SQLSTATE 57P03; no pause/restore, restart, truncate, vacuum, migration or data deletion is part of this release.
- The Free-plan Pause and Restore path is not used because Supabase documents that a Free project over 1 GB cannot be resumed on Free after pausing; the most recent recorded project size is above that limit.
- Keep automatic Public Cache refresh disabled pending a reviewed retention/capacity policy. Local features may use the existing point-in-time public-cache snapshot and report partial/stale coverage honestly.
- No Mainnet payment, entitlement, user-history or private-ledger write is performed by the new local features.

## [2.0.49] — 2026-12-24

### Mainnet map intelligence rollout
- Release the evidence-linked Map Predictive Outlook and 24-hour digital-asset breadth indicators.
- Publish one shared forecast snapshot to the map intelligence desk, Opsaeden Command Center and Neural 4D; preserve source attribution, observation windows, freshness state and coverage.
- Keep scenario weights explicitly heuristic and uncalibrated. Economic-collapse probability remains `null`; no invented fear index or whole-economy probability is presented. Market movement remains separate from Pi/PFO pricing and platform revenue.
- Withhold forecast branches when evidence counts, active-source coverage or source freshness are insufficient; label cached observations as non-live.

### Mainnet deployment and verification
- Deploy commit `7c64f0842bbc32e53268b87407122185fc587351355061255ae3d479c1c145a3` to Cloudflare Primary `foresight-paths-m`, Cloudflare Backup `foresight-paths-mainnet-backup` and Vercel Production after exact-head CI and staged smoke tests.
- Verify canonical Vercel Production and both stable Cloudflare Worker routes; production HTTP smoke checks passed.
- Verify production MCP transport and 9 read-only tools through the Hermes MCP smoke test.
- Cloudflare Primary reported 126 requests of the 100,000 daily Workers request allocation (0.13%), 0 invocation errors, 117 subrequests, and no stored Production exception events during the inspected 24-hour window.

### Explicit Mainnet service restrictions
- The Pi Network application shell runs with sandbox disabled and `PI_MAINNET_APP_ENABLED=true`.
- Supabase PostgreSQL Mainnet still rejects direct SQL with `57P03` / `Hot standby mode is disabled`. The app reports restricted/degraded data service rather than pretending the private ledger is healthy.
- Pi checkout, subscriptions, entitlement grants and platform fees remain disabled: `PI_PAYMENTS_ENABLED=false`, `PI_MAINNET_PAYMENTS_APPROVED=false`, `PI_PAYMENT_INTENT_LEDGER_READY=false`, `PI_ENTITLEMENT_LEDGER_ENABLED=false`, and `PLATFORM_FEE_BPS=0`.
- Cloudflare D1 retains 17 verified Horizon chain-evidence rows, but has 0 payment intents, 0 subscription entitlements, 0 financial transactions and 0 journal entries. Horizon evidence is read-only and does not establish an authenticated Pi Platform U2A PaymentDTO or entitlement.
- Abu Saiden’s internal shared limiter Worker and separate Mainnet/Testnet SQLite Durable Object namespaces are present, but `ABU_SAIDEN_SHARED_LIMITER_READY=false`. Gemini/Workers AI activation flags remain false pending cross-worker persistence, provider-free-tier and Pi Browser acceptance.
- No Pi wallet signing, transfers, A2U, payout, entitlement backfill, Mainnet PostgreSQL migration or financial posting was performed.

## [2.0.48] — 2026-12-19

### Observatory reliability
- Make Pi Mainnet Observatory polling single-flight so a slow request cannot overlap the next 60-second refresh.
- Pause automatic polling while the browser tab is hidden and refresh immediately when it becomes visible again.
- Preserve the last successful ledger and flow snapshot when a refresh fails, with an explicit localized stale-refresh notice in Arabic and English.

### Mainnet Supabase Edge Function project-boundary enforcement
- Deploy the canonical HTTPS Mainnet Supabase origin guard and shared `_shared/project-boundary.mjs` helper to all five privileged runtime functions.
- Verified active versions: `news-refresh` v11, `hazard-refresh` v7, `cisa-kev-refresh` v2, `pi-mainnet-indexer` v11 and `hermes-runtime` v2.
- Each function rejects a non-canonical Supabase project origin, credentials, custom ports, path, query or fragment before creating/using its privileged client.
- Existing `verify_jwt=false` settings are preserved; the existing function-specific request/authentication contracts remain unchanged.

### Rollout and safety boundaries
- The public read-model ACL migration is merged into the repository, but **has not been applied to Supabase Mainnet**. Its Community helper dependencies and the pending Community/Voice rollout still require separate review and approval.
- The authenticated local Neural 4D snapshot handoff to **Obsidian AI Brain** remains in draft PR #365 and is not included in this release.
- Workers AI, Gemini, the shared-limiter readiness gate and all Pi payments/entitlement gates remain disabled. No wallet action, payment, payout, A2U or settlement capability is enabled.
- The private shared-limiter Durable Object was not re-provisioned for the Observatory polling change; Mainnet and Testnet quota namespaces remain untouched.

### Validation
- Exact-head Mainnet CI, TypeScript, Deno/Supabase checks, unit tests and Cloudflare Preview passed for the Observatory polling change.
- Supabase Mainnet project health, security and performance checks reported no issues after the five Edge Function deployments.
- Release publication remains gated on the exact `v2.0.48` Mainnet production candidate being promoted and passing the existing post-promotion smoke checks.

## [2.0.47] — 2026-12-19

### Product identity
- Standardize the public assistant identity as **Obsidian AI Brain** across the guide, Neural 4D handoff entry, documentation and test contracts.
- Preserve the historic `/api/abu-saiden` route, `ABU_SAIDEN_*` environment names and Durable Object binding/class names as internal compatibility identifiers. No namespace recreation or quota-state migration is part of this release.

### Mainnet security source hardening
- Add an exact HTTPS Mainnet Supabase-origin validator to the source for `news-refresh`, `hazard-refresh`, `cisa-kev-refresh`, `pi-mainnet-indexer` and `hermes-runtime`; reject cross-project hosts, credentials, custom ports, path/query/fragment overrides.
- Add a least-privilege ACL migration and regression tests for six public read models, retaining client SELECT while revoking client DML. Add explicit dependency-order coverage for the prior Community moderation helper definitions.
- Gate internal shared-limiter provisioning so unrelated UI, documentation and security-source changes do not re-provision its Durable Object Worker.

### Rollout boundaries — important
- The ACL migration is present in the repository but **has not been applied to Supabase Mainnet**. Its Community helper dependencies and the pending Community/Voice rollout must be reviewed and accepted before a separately approved migration run.
- The five Supabase Edge Functions have **not been redeployed by these source changes**; their live Mainnet versions remain the previously deployed versions until a separately validated function deployment.
- Workers AI, Gemini, the shared-limiter readiness flag and all Pi payment/entitlement gates remain disabled. This version does not activate model inference, payments, wallet actions, payouts, A2U or settlement.
- The authenticated local Neural 4D snapshot handoff is tracked in a separate **draft PR #365** and is not included in this release.

### Validation
- Mainnet exact-head CI and Cloudflare Preview passed for the merged branding, Supabase-origin source guard and ACL migration/test changes.
- Cloudflare Primary/Backup production smoke passed for the preceding application release. This changelog does not claim that the new Edge Function source guards or ACL migration have been deployed to the live database/runtime.

## [2.0.46] — 2026-12-19

### Added
- Connect the Neural 4D engine directly to Obsidian AI Brain with a prefilled Arabic observatory-analysis prompt; the browser URL carries only a fixed source marker, not telemetry or Pioneer data.
- Add an optional Cloudflare Workers AI provider using `@cf/zai-org/glm-4.7-flash`, with bounded output, no function tools, Arabic-capable responses and explicit provider-mode disclosure.
- Add a shared SQLite-backed daily Workers AI neuron budget: 7,000 Neurons for Foresight per UTC day, with a 50-Neuron reservation per inference attempt and the existing per-Pioneer limit of 3 requests/minute and 10/day.
- Deploy the private Obsidian AI Brain limiter Worker with separate Mainnet and Testnet SQLite Durable Object classes. Primary and Backup share the Mainnet namespace; Testnet Preview remains isolated.
- Automate limiter provisioning after successful Mainnet CI using SHA-256-safe Git checkout and exact commit verification.

### Security, privacy and rollout boundaries
- Workers AI and Obsidian AI Brain are deployed but **not activated for end users**. `ABU_SAIDEN_AI_ENABLED`, `ABU_SAIDEN_WORKERS_AI_ENABLED`, `ABU_SAIDEN_SHARED_LIMITER_READY` and `GEMINI_FREE_TIER_CONFIRMED` remain `false` on Mainnet Primary, Backup and Testnet Preview. The guide continues to use its truthful local fallback.
- The 7,000-Neuron application cap leaves at least 3,000 Neurons from the published 10,000-Neuron Workers Free daily allocation for other account workloads. Reservations are conservative and are not refunded after failed inference.
- The internal limiter has no public Worker endpoint, route, workers.dev hostname or preview URL. Its observability logs, traces and previews remain disabled.
- A successful Arabic Workers AI account-level smoke test is an integration check only; it is not a live Pi Browser user acceptance test. Cross-worker RPC, persistence-after-restart and authenticated Pi Browser/desktop acceptance must pass before enabling the model flags.
- Gemini remains a separate, disabled alternative. No paid plan, paid API key, billing setting, wallet action, Pi payment, receipt, subscription, entitlement, fee, ledger or PFO/PFOs accounting behavior was changed.

### Validation
- Exact-head Mainnet CI passed dependency audit, lint, unit tests, SoloHost validation, TypeScript, Deno/Supabase Edge Function checks, Production build and limiter Worker dry-run.
- Cloudflare Preview passed the exact PR build, deployment, homepage and `/api/health` smoke checks.
- Vercel Production and Cloudflare Primary/Backup passed their staged deployment and post-promotion smoke checks for the application changes.
- The internal limiter Worker deployed successfully; both SQLite Durable Object classes were confirmed through the Cloudflare API.
- Hermes Foresight MCP Production smoke passed. Vercel runtime error checks showed no runtime errors in the selected 24-hour range at verification time.

## [2.0.45] — 2026-12-19

### Added
- Add an audio-only peer-to-peer voice panel to Community rooms for members who have joined an open room.
- Request microphone access only after an explicit user action; provide mute, leave, connection status and cleanup controls.
- Use private Realtime Broadcast signaling with bounded SDP/ICE payloads, deterministic offer ownership and four-participant server-side admission limits.
- Bind each voice signal sender ID to the active peer UUID reserved for the same trusted Pi identity; reject spoofed and invalid peer identifiers.

### Security, privacy and rollout boundaries
- Voice media is direct WebRTC P2P; no camera, recording, audio upload, SFU or TURN relay is included. Direct connectivity may fail on restrictive NAT/firewall networks.
- Voice admission and sender-binding migrations were applied and checked in the isolated Supabase Development project. No Community or voice schema migration was applied to Supabase Mainnet.
- Community remains fail-closed until the Mainnet Supabase Custom OIDC provider, server-side signing key, issuer registration, moderator configuration and real Pi-session checks are completed.
- The merged UI does not claim live voice is available in Mainnet Pi Browser until authenticated Realtime Broadcast and multi-device audio acceptance tests pass.
- No Pi price, payment, subscription, entitlement, wallet, fee, A2U, PFO/PFOs ledger, settlement, Gemini or agent-execution setting was changed by this release.

### Validation
- Mainnet exact-head CI passed lint, 1,071 unit tests, TypeScript, Deno/Supabase Edge Function checks and production build.
- Cloudflare Preview built the exact PR source and passed homepage and `/api/health` smoke checks; this was an isolated Preview, not a Production promotion.
- The voice sender-binding function passed a Development database smoke test: the reserved peer UUID was accepted while spoofed and invalid peer IDs were rejected.
- The Testnet Dependabot refresh was merged separately and its post-merge CI and Vercel Production deployment passed.

## [2.0.44] — 2026-12-18

### Added
- Add Obsidian AI Brain as a multilingual Foresight assistant in the main guide experience, with a server-side endpoint and a deterministic local fallback.
- Connect the assistant to a bounded, read-only 4D Observatory snapshot containing only allowlisted active-network ledger/indexer metadata and a capped enabled-source sample.
- Add explicit Mainnet, backup and Testnet Preview provider gates, request-size limits, secret-pattern redaction, bounded provider output and helper regression tests.

### Updated
- Align primary and backup Mainnet Worker configuration so the Gemini assistant remains explicitly disabled until free-tier eligibility, privacy review and a shared global rate limiter are verified.
- Label Observatory context as Pi Mainnet or Pi Testnet according to the active Worker environment; avoid presenting a capped source sample as an exact total.
- Document provider privacy limits and rollout requirements in `docs/ABU_SAIDEN_ASSISTANT.md`.

### Safety and current limits
- Gemini provider invocation remains disabled on Mainnet and Testnet Preview. Obsidian AI Brain currently uses the deterministic local fallback; no live provider-backed response is claimed by this release.
- The in-process rate guard is best-effort only. A globally consistent Durable Object limiter, project-specific free-tier verification in Google AI Studio, privacy review and Pi Browser/desktop acceptance tests remain prerequisites before model activation.
- The assistant has no wallet, Pi payment, entitlement, database-write, GitHub-write, Cloudflare-administration, Hermes-command, agent-execution or contract-signing tools.
- No Pi payment, receipt, subscription, entitlement, wallet, PFO/PFOs balance, Supabase schema/data or production secret value was changed.

### Validation
- Exact-head Mainnet CI, Cloudflare Testnet Preview, Vercel Production promotion/canonical-domain smoke, Cloudflare Primary and Backup promotion/smoke, and Hermes MCP production smoke passed for the feature implementation.
- Backup gate-parity regression tests and a second exact-head CI/Preview cycle are included in the final release candidate.

## [2.0.43] — 2026-12-18

### Added
- Refine the responsive portal shell, specialist navigation, account settings and profile presentation.
- Add a Pi-native service catalogue and an informational marketplace reference-price calculator; reference quotes are non-payable.
- Add Community voice-room admission and broadcast-only Realtime signaling policy groundwork for a future peer-to-peer WebRTC client.

### Fixed
- Correct the Neural 4D Observatory Mainnet registry destination to the verified standalone portal domain and add a regression assertion.

### Security and rollout boundaries
- Community browser call controls, microphone capture and live voice sessions are not activated; browser/device integration, user consent and moderation acceptance remain required.
- No Community schema migration was applied to Mainnet. No Mainnet Pi payment, receipt, subscription, entitlement, wallet, fee, PFO/PFOs balance, settlement or ledger data was changed.
- No wallet signing, A2U, transfer, x402 settlement, external agent action or contract execution was enabled.

### Validation
- Exact-head Mainnet CI passed: lint, 1,032 unit tests, TypeScript, Supabase Edge Function checks, Next.js production build and OpenNext artifact verification.
- Cloudflare Preview and Vercel Preview passed exact-head smoke tests before merge.
- Post-merge Cloudflare Primary and Backup deployments passed candidate validation, promotion and stable endpoint smoke tests.
- Vercel Production passed staged candidate validation, promotion and canonical-domain smoke checks. Hermes MCP production smoke passed.

## [2.0.42] — 2026-12-18

### Added
- Add **PioneerVault — Obsidian Brain** at `/obsidian-canvas`: a local-first Markdown knowledge workspace for creating, editing, searching and tagging notes.
- Import Markdown notes, validated Obsidian JSON Canvas files and versioned PioneerVault JSON backups; export Markdown notes, `.canvas` knowledge graphs and portable vault backups.
- Build a JSON Canvas knowledge graph from explicit `[[wikilinks]]` and validated HTTP(S) source links.
- Add a Command Center action that saves a public, source-attributed Observatory snapshot directly into the local PioneerVault.
- Add a dedicated responsive Account & App Settings portal with localized language, reduced-motion, text-size and shared Pi-session controls.

### Updated
- Add the Obsidian Brain to the Operations gateway and document its local-first storage, import/export limits and integration boundaries.
- Keep application preferences and PioneerVault notes browser-local; a clear tab-memory fallback is reported when browser storage is unavailable.

### Privacy and payment boundaries
- Imported Markdown and Canvas content is treated as data, not executable code. Scripts, HTML, plugin instructions, Dataview, shell blocks and embedded automation are not run.
- Observatory snapshots exclude Pi usernames, wallet addresses, balances, entitlements, session tokens and payment records.
- No cloud vault sync, Supabase migration, hosted-model call, Pi payment, adaptive-fee collection, wallet signing, A2U transfer, reward settlement or chat/voice activation is introduced by this release.
- PioneerVault is a local-first knowledge workbench that exports Obsidian-compatible Markdown and JSON Canvas; it is not a full native Obsidian spatial editor, plugin runtime or synced vault. Manual backup remains user-controlled.

### Validation
- Exact-commit Mainnet CI, Cloudflare Primary/Backup promotion and smoke tests, Vercel Production promotion and canonical-domain checks, and Hermes production smoke must pass before publishing this version.

## [2.0.41] — 2026-12-18

### Fixed
- Replace floating-point multiplication and rounding in the Pi Platform amount-to-stroops adapter with strict decimal parsing and `BigInt` arithmetic.
- Accept canonical Pi API numeric values and decimal strings (including bounded scientific notation), while rejecting negative, non-finite, over-precision and signed-int64-overflow amounts.
- Aggregate indexed Pi Mainnet payment volumes in integer stroops, preserving single-stroop transfers even when combined with very large volumes.
- Keep the transaction-flow graph compatible with exact decimal-string volumes and locale-aware formatting in Arabic and English.

### Validation
- Add regression coverage for `0.0000001 Pi`, scientific notation, excess fractional precision, the signed int64 boundary, invalid numeric types, large-plus-micro transaction aggregation, and graph display values.
- Mainnet CI and Cloudflare Preview must pass for the exact release candidate before promotion. The previous `v2.0.40` deployment remains unchanged until the staged Vercel and Cloudflare health checks succeed.

### Payment and ledger boundaries
- No price, Premium entitlement, payment flag, receipt, database schema, wallet balance, A2U, outgoing transfer, or settlement behavior changes in this release.
- Premium remains 0.0001 Pi for 30 days. Link Sentinel remains 0.00005 Pi / 500 stroops as a prepared tariff with checkout disabled pending Pi Testnet U2A acceptance and server-side transaction read-back.
- Pi protocol/network fees remain separate from application service fees; Pi U2A payments are individually Pioneer-authorized and are not combined by an app-side batch settlement worker.

## [2.0.40] — 2026-12-18

### Added
- Add an Arabic/English adaptive Pi fee estimator to the Wallet portal. The input supports up to seven decimal places, recalculates with a 300 ms debounce, and displays the base amount, advisory service fee, and estimated total.
- Add exact integer-stroop quote arithmetic and a bounded `POST /api/payments/quote` endpoint. The draft formula uses a one-stroop minimum, a 0.1% value component and five stroops per estimated effort unit. Client-supplied effort is explicitly untrusted; the quote is non-payable, unsigned and cannot initiate a transaction.
- Add an explicit separation between application service fees and Pi protocol/network fees. The app does not attempt to override Pi's network fee or batch individually Pioneer-signed U2A payments.

### Updated
- Align Link Sentinel's draft per-use tariff to **0.00005 Pi / 500 stroops** across server validation, Wallet UI, translations, tests and pricing documentation.
- Apply the Link Sentinel service-usage and reservation schema to Mainnet, including the fixed 500-stroop constraint and forward-only correction of the draft payment RPC. The migration preserves historical receipts and fails closed when differently priced intents exist.
- Keep Link Sentinel checkout disabled until Pi Testnet U2A acceptance and transaction read-back tests pass. The new Mainnet service ledger contains zero payment intents; Premium's existing 0.0001 Pi / 30-day pass is unchanged.

### Mainnet evidence and limits
- Verified production deployment from application commit `f0b9236f5bcc2c884a3283880edef02b8d90d5657f5f5ee8d3430b1fbb780de0`: Vercel Production, Cloudflare Primary Worker and Backup Worker were promoted successfully; both Workers serve 100% of traffic.
- Mainnet service-ledger readiness, reservation/release routines and RLS were checked after migration. Anonymous and authenticated roles cannot read or record private service payment intents; server service-role access is required.
- News remains available through attributed multi-publisher RSS when GDELT is rate-limited. The API reports partial coverage instead of presenting the fallback as full provider recovery.
- No Pioneer wallet balance, user cash balance, A2U payout, outgoing transfer, automatic settlement batch, x402 settlement or server-side wallet signing is introduced.

## [2.0.39] — 2026-12-17

### Fixed
- Harden the MapLibre runtime loader with a pinned jsDelivr fallback when the primary unpkg module or stylesheet is unavailable.
- Add a bounded vector-style failover from OpenFreeMap to the public MapLibre demo style, while preserving the existing classic map as the final fallback.
- Update the Pi Browser Content Security Policy with only the exact jsDelivr and MapLibre fallback origins required for those recovery paths; keep the nonce-based script policy and no wildcard host grants.
- Increase the bounded GDELT DOC request window to 30 seconds while keeping one request per refresh claim and retaining multi-publisher RSS fallback.

### Production evidence and limitations
- Mainnet `news-refresh` Edge Function v10 is active and its deployed files match the repository. GDELT has returned upstream HTTP 429 rate limiting during observation; the RSS fallback continues to ingest news and the endpoint returns HTTP 200. This release does not claim that the GDELT provider itself has recovered.
- Require exact-head CI, OpenNext verification, Cloudflare Preview smoke tests, staged Vercel promotion, Cloudflare Primary/Backup smoke tests and canonical-domain health checks before publishing this release.
- No Pi payment, wallet, fee, entitlement, ledger, PFO/PFOs accounting or Mainnet Supabase schema change is included.

## [2.0.38] — 2026-12-17

### Improved
- Remove the expired localized 72-hour release announcement from the main research workspace, shared portal frame, Command Center, Wallet, Referral Rewards and Pi Mainnet Observatory.
- Delete the obsolete announcement component and add regression coverage ensuring the banner is not mounted on any consumer-facing application surface.

### Validation and release scope
- Preserve portal navigation, locale handling, Pi session handling and page content while removing only the announcement banner.
- No Supabase schema/data, Pi payment receipts, subscription entitlements, wallet balances, network fee rules, Pi ledger data, runtime secrets, Cloudflare Worker configuration or external settlement behavior is changed by this patch.
- Require exact-head Mainnet CI, Cloudflare Preview smoke tests, staged Vercel Production promotion, Cloudflare Primary/Backup smoke tests and canonical-domain health checks before publishing this release.

## [2.0.37] — 2026-12-17

### Improved
- Stabilize the Mainnet MapLibre vector map by treating style initialization as readiness, preserving the base basemap through recoverable tile and optional-overlay failures, and using a bounded startup watchdog with retryable runtime loading.
- Add a dedicated Pi profile portal in the main navigation, reusing the canonical app-wide Pi session and verifying Premium status only through the server-side `monthly-30d` entitlement response.
- Keep contribution reputation explicitly unissued until verified community events, moderation, anti-abuse controls and an appeal path exist.

### Community and integration boundaries
- Add the proposed Community room schema and PostgreSQL 16 RLS integration coverage in the separate `Foresight-community` repository; the migration is not applied to a Supabase project and live chat/voice/reputation are not enabled.
- Keep Mainnet x402 paid execution and settlement disabled; Pi's announced x402 support is Testnet-only pending a verified Pi-compatible facilitator and Mainnet availability.
- A2U payouts, wallet signing/outgoing transfers, internal PFO/PFOs grants/settlement and autonomous external actions remain disabled.

### Validation
- Exact-head Mainnet CI, Cloudflare Preview, Vercel Production promotion, Cloudflare Primary/Backup 100% traffic promotion and canonical production-domain smoke tests passed for the map and profile changes.
- Production profile and MapLibre runtime returned HTTP 200; the unauthenticated membership check returned no active Premium entitlement. Vercel runtime errors were empty in the post-deployment observation window.
- No Supabase migration, Pi payment/receipt/entitlement, wallet-balance, fee, Pi ledger or PFO/PFOs accounting changes were made.

## [2.0.36] — 2026-12-17

### Added
- Expand Mainnet language selection from eight to twenty locales: Portuguese, Russian, German, Japanese, Korean, Turkish, Italian, Bengali, Persian, Urdu, Swahili and Thai.
- Add reviewed translations for common Observatory/map controls in the twelve new locales, native-language names in the selector, browser-language detection and locale propagation to event analysis, link ideas and portal widgets.
- Add Persian and Urdu right-to-left direction handling alongside Arabic.

### Compatibility and localization scope
- Preserve the existing eight complete locale dictionaries and the English server/default fallback. New locales use translated high-visibility controls while untranslated specialist copy falls back to English; full portal-by-portal translation remains an incremental workstream.
- Add contract tests ensuring all twenty locales are accepted by the application, analysis, link-ideas and portal-widget paths.
- No Supabase schema or data, Pi authentication, payment receipts, fees, subscription entitlements, wallet balances, PFO/PFOs accounting, treasury, signing, transfer, x402 settlement, runtime secrets or production deployment settings are changed.

### Validation
- Require exact-head CI, locale regression tests, TypeScript, lint, production build, OpenNext artifact verification and Cloudflare Preview before merge and release.

## [2.0.35] — 2026-12-17

### Improved
- Synchronize the live Mainnet `news-refresh` Edge Function with the tested repository implementation: one GDELT DOC request per refresh claim, followed by the existing bounded multi-publisher RSS fallback when GDELT is slow or unavailable.
- Preserve the independent BBC, Al Jazeera, DW, Guardian, NPR and France 24 publisher feeds, source attribution, timestamp semantics, cached-news fallback and safe source-error diagnostics.
- Keep the existing eight application locales and the MapLibre 3D globe projection; no parallel or stale Testnet branch is merged over Mainnet.

### Validation and operational scope
- Add/retain regression coverage that prevents a second immediate GDELT DOC request and confirms the independent RSS fallback remains bounded and failure-tolerant.
- Require exact-head Mainnet CI, unit tests, lint, type checks, production build, OpenNext artifact verification, staged Vercel smoke tests and Cloudflare Preview checks before promotion.
- No database schema or data migration, news-item deletion, subscription/payment history, entitlement, Pi pricing/fee, wallet, signing, transfer, PFO/PFOs settlement, x402, external-action, or smart-contract behavior is changed.
- The release aligns the existing Supabase `news-refresh` function only; Vercel/Cloudflare application features and configuration remain unchanged.

## [2.0.34] — 2026-12-17

### Improved
- Separate the required Pi Mainnet transaction and operation cursor streams from the supplemental latest-ledger snapshot, so an isolated ledger snapshot timeout does not fail successfully persisted transaction and operation synchronization.
- Wait for all concurrent index streams to settle before releasing the distributed indexer lease.
- Expose an explicit healthy/degraded ledger-sync outcome and whitelist safe Supabase/Horizon diagnostic codes without forwarding arbitrary exception messages.

### Validation and operational scope
- Add regression tests for successful synchronization, optional-ledger failure, completion ordering, and secret-shaped diagnostic rejection.
- Require exact-head Mainnet CI, Deno/Supabase function validation, production build, OpenNext artifact verification, and isolated Cloudflare Preview smoke tests before promotion.
- No database schema or data migration, Pi payment/receipt/entitlement, wallet, signing, transfer, PFO/PFOs settlement, external-action, or smart-contract behavior is changed.
- The release changes the Supabase pi-mainnet-indexer function only; no Cloudflare Worker source or Vercel application feature code is modified.

## [2.0.33] — 2026-12-17

### Improved
- Replace temporary, deployment-specific specialist portal links with stable canonical Vercel project domains for all nine portal repositories.
- Make `config/portal-repositories.json` the single source of deployment destinations and have the consumer-facing portal directory resolve its external links from that registry.
- Add regression coverage for the nine canonical HTTPS domains and for registry-to-directory wiring.

### Compatibility and operational scope
- Keep PFO Wallet inside the main application Pi session; other specialist portals continue to open separately.
- No Pi identity, payment, fee, subscription, receipt, entitlement, wallet, or internal points behavior changes.
- No Supabase schema or data, Cloudflare Worker configuration, production secrets, or specialist portal runtime settings are changed by this directory-only update.

## [2.0.32] — 2026-12-17

### Added
- Expand the application locale set to English, Arabic, French, Indonesian, Vietnamese, Spanish, Simplified Chinese and Hindi.
- Localize additional navigation, Observatory/map controls, event-ingestion copy, scenario labels and the optional 3D globe control for Spanish, Simplified Chinese and Hindi.
- Add a nested English fallback for untranslated specialist panels, portal copy and data labels so missing translations remain safe.

### Improved
- Preserve Arabic RTL, English server-side default, saved locale preferences and browser-language detection.
- Fix locale propagation in event analysis, portal widgets and link analysis so Spanish, Simplified Chinese and Hindi remain selected across server-side services.
- Add regression tests for all eight locales across analysis and portal paths.

### Compatibility and operational scope
- No Supabase schema or data, payment receipts, Pi ledger records, subscription entitlements, wallet balances, runtime secrets or smart-contract behavior are changed by the localization update.
- Spanish, Simplified Chinese and Hindi use reviewed English fallback in specialist copy that has not yet received a full translation.

## [2.0.31] — 2026-12-16

### Added
- Add cache-first news delivery so previously stored articles remain visible while upstream publishers are slow or unavailable.
- Add source-health diagnostics and explicit last-observed age so the interface distinguishes fresh, cached, partial and unavailable feed states.
- Add source provenance to global map event dossiers, including separate source/event/observation/provider-update timestamps and links to official provider records.
- Add provider-specific permalinks for cached USGS, NASA EONET and GDACS events, plus canonical EMSC FDSN event links; source URLs are restricted to approved HTTPS provider hosts.
- Add bounded, responsive map controls for fullscreen and mobile zoom, and preserve the 50-row recent public hazard window.

### Improved
- Mask wallet balances, ledger changes and completed payment receipt amounts by default, with explicit user opt-in to reveal them.
- Organize the independent specialist portals into a clearer directory and distinguish availability from feature maturity.
- Refresh portal readiness documentation and specify future Community voice/translation/agent-network architecture and quote-only service pricing without presenting these proposals as deployed features.
- Repair the SHA-256-aware specialist-portal source-sync workflow. Private source repositories remain paused until an owner-configured read-only token is available; snapshots are review-only and are never executed by the application.

### Data and operational boundaries
- News and global intelligence remain source-dependent and may report partial coverage or cached observations; no missing coordinates or corroboration are fabricated.
- Community text/voice chat, live translation, teams, reputation, autonomous agent networks and marketplace settlement are specifications, not production capabilities in this release.
- Link Sentinel per-use pricing of 0.00005 Pi (500 stroops) remains a draft only; Mainnet and Testnet payment flags remain disabled pending real Pi Testnet wallet acceptance and server-side payment DTO read-back.
- Existing Premium remains 0.0001 Pi (1,000 stroops) for 30 days with manual renewal. No payment lifecycle, historic receipt, entitlement, wallet signing, PFO/PFOs balance/reward, smart-contract execution, or x402 settlement is changed by these features.

### Validation
- Exact-head Mainnet CI, Cloudflare Preview, Production build and OpenNext Worker artifact verification are required before merge.
- Vercel Production and Cloudflare Primary/Backup promotion remain staged and smoke-gated; GitHub Release publication follows only after a verified canonical Production deployment.

## [2.0.30] — 2026-12-15

### Added
- Add an interactive intelligence HUD over the Mainnet MapLibre map, showing live snapshot counts, source health, and recent geolocated observations with click-through to the event inspector.
- Add the auxiliary EMSC SeismicPortal FDSN feed with exact-host allow-listing, 2.5-second request timeout, 1 MB response bound, coordinate/time/magnitude validation, and conservative duplicate suppression against USGS.
- Add 6-hour, 24-hour and 7-day interactive analytics windows, with clickable time buckets and source/category distributions linked to the map inspector.
- Organize the nine specialist portals into Intelligence & Analysis, Security & Defense, Wallet & Economy, and Operations & Community, and show feature maturity separately from deployment availability.

### Improved
- Add EMSC to the neural source graph, animated signal filaments, source-mix indicators, Obsidian Canvas telemetry and map source-coverage panels.
- Preserve source evidence classifications separately from symbolic Pi/Gematria overlays.
- Keep the EMSC catalogue marked auxiliary rather than independent corroboration; suppress likely duplicate earthquake observations against USGS.

### Research and safety
- Document SpiderFoot as optional, passive defensive OSINT for authorized scope only; it is not a natural-disaster feed and is not deployed or run by this release.
- Document Firecrawl as optional, budget-bounded research discovery rather than a live map polling dependency. NASA FIRMS remains optional until its free MAP_KEY is supplied.
- Global coverage remains partial and source-dependent. Publisher/RSS/GDELT stories without verified coordinates are not plotted at guessed locations. Scenario weights remain heuristic, not calibrated forecasts.

### Validation and financial scope
- Verify exact-head Mainnet CI, 861 unit tests, TypeScript, Hermes validator, Supabase Edge Functions, production build, OpenNext artifacts, isolated Cloudflare Preview, and staged Vercel/Cloudflare Primary/Backup deployments.
- No Supabase schema/data, Pi payments, subscriptions, entitlements, wallet signing, A2U, outgoing transfers, PFO/PFOs settlement or issuance, x402 settlement, or smart-contract execution changed.

## [2.0.29] — 2026-12-15

### Improved
- Refresh the Mainnet global situation-room map with OpenFreeMap's dark vector basemap, higher-contrast observation markers and clusters, and clearer selected-event emphasis.
- Render great-circle paths only for existing parent-to-child event relationships, split antimeridian crossings safely, and keep relationship lines explicitly non-causal and distinct from subsea-cable reference layers.
- Improve the responsive proportions of the three-column zone monitor, map canvas and event inspector while preserving source attribution and the classic-map fallback.

### Validation and scope
- Add deterministic geometry coverage for dateline crossings, antipodal endpoints, invalid coordinates and bounded sampling, plus map-presentation regression tests.
- Verify Mainnet CI, lint, unit tests, TypeScript, Supabase Edge Functions, Next.js Production build, OpenNext Worker artifacts, isolated Cloudflare Preview, and staged Vercel/Cloudflare Production smoke tests.
- No Pi payments, subscriptions, entitlement records, wallet signing, outgoing transfers, PFO/PFOs accounting, Supabase schema/data, or runtime secrets were changed by this map release.

## [2.0.28] — 2026-12-14

### Added
- Add evidence-backed Pi and agent activity provenance to the Mainnet Observatory, using bounded public samples and privacy-preserving receipt fingerprints.
- Add nine independent portal extraction blueprints, shared UI/brand rules, source-reuse inventory, and cross-repository platform contracts. The destination repositories remain pending separate provisioning.

### Improved
- Keep public Simple Mode maps source-backed and distinguish observed events from approximate, uncalibrated scenario weights; keep Pro-only workspace data behind the server-verified entitlement path.
- Add an evidence-backed activity flow graph and keep public Observatory output limited to bounded, privacy-safe fields.
- Standardize consumer-facing economy terminology on Pi, PFO and PFOs; PFO/PFOs remain internal accounting units, not transferable on-chain assets.
- Exclude Cloudflare Preview events from Mainnet Production exception reporting.
- Keep the Mainnet production and backup Worker releases staged from the same reviewed source commit.

### Security
- Make the verified Pi receipt provenance view invoker-secure and inaccessible directly to anon and authenticated.
- Restrict the view's service_role grant to SELECT only, and query it only from the server-side Mainnet activity route using the validated server-only Supabase credential.
- Retain only receipt/transaction provenance fingerprints in the public projection; raw memo text, raw signatures, transaction envelope data and private Pioneer identifiers are not exposed.

### Financial and operational boundaries
- Pi checkout remains the one-time 30-day U2A pass at 0.0001 Pi with manual renewal; it is not native recurring billing.
- A2U payouts, app-side wallet signing, outgoing transfers, x402 settlement, PFO/PFOs grants/top-ups/transfers/redemption, marketplace settlement and token issuance remain disabled.
- Agent Workbench remains Pioneer-triggered read-only simulation; external actions and wallet signing remain disabled. Smart contracts remain draft-only.
- Observatory coverage is a recent rolling window plus cursor sync, not a complete historical archive. The 15-minute and 1-hour activity windows remain deferred. Public 24-hour chain totals are network activity, not Foresight revenue.

### Validation
- This release candidate must pass exact-head Mainnet CI, Cloudflare Preview, staged Vercel Production deployment, Primary/Backup Worker smoke tests and canonical-domain health checks before publication.

## [2.0.27] — 2026-12-13

### Improved
- Mark map forecast percentages as approximate heuristic scenario weights and show an explicit uncalibrated-model disclaimer in all five supported application languages.
- Add a maintained source registry for the external feeds, public APIs, application endpoints and data-safety boundaries used by Mainnet.

### Safety and scope
- Live source observations remain distinct from model-generated scenario branches; displayed scenario weights are not calibrated real-world probabilities.
- Binance 24-hour indicators remain external exchange movements only, not PI/PFO prices or application revenue.
- No payment, transfer, wallet signing, A2U payout, x402 settlement, PFO/PFOs issuance or settlement, autonomous agent action, or smart-contract deployment is enabled by this update.

### Validation
- Run the exact-head Mainnet CI and staged Vercel / Cloudflare production deployment gates before publishing the release.

## [2.0.26] — 2026-12-12

### Added
- Publish the localized 72-hour recovery and launch announcement in the main workspace and shared portal frame, covering the intelligence map, local 4D view, subscriber agent prototypes, usage limits, and wallet access in Arabic, English, French, Indonesian and Vietnamese.
- Grant a one-time three-day recovery extension to every active, paid Pi Mainnet monthly entitlement eligible on 2026-12-12. Record each gift in a private idempotent audit table and update the associated payment receipt expiry.

### Clarifications and safety
- The recovery gift changes only the application entitlement expiry; it does not create a Pi payment, internal balance, token, transfer or withdrawal.
- Agent workbench remains Pioneer-triggered read-only simulation with the existing Premium quota. External actions, wallet signing, outgoing Pi transfers, on-chain PFO minting and marketplace settlement remain disabled.
- PFO/PFOs wallet values remain internal application accounting units. No general Pi top-up, Pi-to-credit conversion, or in-app Pi transfer route is enabled in this release.
- Global news and hazard coverage remains source-dependent and can be partial or delayed. Scenario indicators are exploratory heuristics, not statistically calibrated forecasts or guaranteed price/collapse predictions.

### Validation
- Verify the Mainnet gift audit records and corresponding subscription/payment expiry updates after the migration.
- Validate source status and freshness on the live global-sense and intelligence-overview endpoints before release promotion.

## [2.0.25] — 2026-12-12

### Added
- Add a private Foresight Wallet portal with Pi-session verification, read-only internal PFO/PFOs balances, accounting-ledger history, completed Pi subscription receipts, and Premium entitlement status. Wallet data is queried server-side using the private Supabase key and scoped to the authenticated Pi UID.
- Add an opt-in Pi public wallet-address connection using the Pi Browser `wallet_address` scope. The address remains in page memory only and is not stored by Foresight.
- Expose all eight database-approved Mainnet read-only agent prototypes in the marketplace UI, including financial-distress media triage, global news topic coverage and source freshness audit. Keep market-risk forecasting hidden until a licensed market-data connector exists.
- Increase server-enforced Premium workbench capacity to 100 read-only simulation runs per 24-hour account window, with a 10-second minimum interval, and up to 50 saved agent profiles. The limits are checked after the private Pi/Hermes entitlement gate and reported back to the subscriber UI.
- Keep MapLibre as the default intelligence-map renderer and add a regression contract for the production map and Command Center 4D Neural Engine mount.

### Safety and limits
- Agent execution remains a Pioneer-triggered read-only simulation. External actions, autonomous execution, wallet signing, outgoing Pi transfers, withdrawals, on-chain PFO minting and marketplace PFO settlement remain disabled.
- PFO/PFOs wallet values remain internal application accounting units, not Pi balances or transferable on-chain tokens. No balances or ledger rows are seeded or modified.
- The Pi wallet-address link is opt-in and session-only. No seed phrase/private key is collected, stored, or exposed; no transaction submission is implemented.
- No Supabase subscription ledger, payment record, user wallet row or existing Pioneer data is modified by this release.

### Validation
- Exact-head Mainnet CI covers dependency audit, lint, unit/contract tests, TypeScript, Supabase Edge Function validation and production build.
- Cloudflare Preview and staged Mainnet deployment must pass the standard smoke tests before promotion; GitHub Release publication remains gated on Vercel Production promotion and canonical-domain smoke tests.

## [2.0.24] — 2026-12-12

### Improved
- Pause Service Status health and Pi network-readiness polling while the browser tab is hidden; refresh on visibility return and prevent overlapping requests.
- Give every Cloudflare pull-request Preview a deterministic, valid per-PR `workers.dev` canonical origin while preserving Testnet and Supabase Dev isolation.

### Release scope
- Includes the production Service Status polling improvement from #234 and the Preview-origin correction from #235.
- No Supabase schema/data migration, Pi payment or entitlement change, wallet signing, outgoing transfer, A2U, x402 settlement, PFO settlement, autonomous agent action, or smart-contract deployment is introduced.
- GitHub Release publication remains gated on exact-commit Mainnet CI, a successful Vercel Production promotion, and canonical-domain smoke tests.

## [2.0.23] — 2026-12-11

### Improved
- Replace Pi Mainnet heartbeat's expensive rolling-window and overview reads with bounded latest-ledger and indexer-status queries. Require both core indexer resources and validate freshness before reporting a live state.
- Defer rolling activity windows and unavailable 24-hour aggregates explicitly instead of presenting stale or synthetic zero values. Keep the Observatory and network-insight recommendations aligned with partial-data availability.
- Harden the public, nine-tool, read-only MCP endpoint for Streamable HTTP JSON-RPC notifications, including `notifications/initialized` without a request ID, while still requiring IDs for ordinary requests.
- Clarify that public Hermes MCP access does not require private device pairing; keep signed device liveness and pairing status Pioneer-private.

### Validation
- Mainnet CI, dependency audit, lint, unit tests, SoloHost validation, TypeScript, Supabase Edge Function checks, and production build passed on the merged commit.
- Vercel Production, Cloudflare primary Worker and Cloudflare backup Worker were staged, smoke-tested and promoted on the same commit; all three public `/api/health` endpoints returned HTTP 200.
- Production MCP initialize, initialized notification, ping, tools/list and all nine bounded read-only tool calls passed.
- No Supabase schema/data changes, payment activation, wallet signing, outgoing transfers, A2U, x402 settlement, autonomous agent execution or smart-contract deployment were enabled.

## [2.0.22] — 2026-12-11

### Added
- Add global administrative boundary overlays to the OpenFreeMap / OpenMapTiles vector map: enhanced country outlines at world zoom, local administrative subdivisions at closer zooms, and dashed disputed-boundary styling. Keep the classic country-polygon fallback explicitly labelled as Africa-only.
- Add descriptive Observatory charts for six UTC timestamp buckets, live signal distribution by source and signal domain, plus data-integrity indicators for timestamp and coordinate completeness, recognized provider families and records observed within 24 hours.
- Add source and model interpretation notes that distinguish current snapshot counts and completeness metrics from historical incident rates, global geographic coverage, provider credibility and calibrated forecast probabilities.

### Validation
- Add deterministic unit and UI contract tests for boundary-layer configuration, MapLibre source guards, time-bucket aggregation, provider/category distributions and data completeness.
- Verify exact-head CI, Cloudflare Preview, Vercel build, Cloudflare and Vercel staged Mainnet promotion, stable-domain smoke tests and Hermes MCP read-only production smoke.
- No database schema or Supabase function changes; no wallet signing, transfers, contract deployment or payment activation.
## [2.0.21] — 2026-12-10

### Added
- Add a localized in-app release announcement for new map, source coverage, news and analytical indicator improvements. It is shown per visitor for up to 72 hours from first display and can be dismissed; the timer is client-local and does not claim a server-enforced campaign start.
- Expand the bounded RSS fallback to BBC World, Technology, Business, Science & Environment, Health and Middle East feeds plus Al Jazeera, DW, The Guardian, NPR and France 24; update API normalization, regression tests and a review-only source-registry migration to preserve accurate publisher/fallback attribution. Existing XML response-size/time bounds and URL deduplication remain in place; this broadens publisher/topic discovery but does not certify editorial independence or guarantee provider availability.
- Add a detailed read-only Hermes volunteer onboarding brief with exact safety boundaries, test checklist, evidence expectations and a report template.

### Limitations
- News source expansion is implemented in the Edge Function source but is not live until the approved Supabase deployment workflow deploys it. No Production Edge Function was deployed in this change.
- The 72-hour announcement starts on each browser's first display and is stored locally; clearing browser storage can reset its timer. It is not a centrally scheduled 72-hour campaign.
- Pi Browser/device end-to-end verification and live upstream RSS health checks still require a separate approved preview/test run.

# Changelog

## [2.0.20] — 2026-12-08 (candidate; depends on v2.0.19 integration PR)

### Added
- Add a browser-only native WebGL 4D Neural Engine to the Command Center, driven by the currently available Observatory telemetry snapshot.
- Map source-to-analysis-to-draft flow to X, heuristic risk to Y, visual layering to depth/Z, and animated time to T; add phase filters and local .canvas / .md exports.
- Generate draft-only agent and hash-only Soroban concept metadata when the heuristic Rnext threshold or an explicitly paired Hermes telemetry flag is reached.

### Safety and performance
- No new third-party runtime, provider, database migration, or production data write is introduced.
- Unknown/unavailable source feeds never contribute live counts; filaments are visual cues and are not individual records, causal proof, Pi transaction pulses, or calibrated probabilities.
- Cap the visual thread budget at 72, device pixel ratio at 1.5, frame rate at 30 FPS; respect reduced-motion, hidden-tab and Save-Data modes.
- No agent execution, contract signing/deployment, wallet transfer, rental settlement, or automated response is enabled.

### Validation
- Add pure-model tests for source-status filtering, density cap, trigger conditions, Hermes flag semantics and draft-only output.
- Exact-head CI and physical Pi Browser/WebGL performance smoke remain required before release.

## [2.0.19] — 2026-12-08

### Added
- Add saved, no-charge marketplace rental previews with deterministic PFO accounting allocation and server-restored preview history. Real PFO rental and permanent-sale settlement remain behind a strict server-only default-off gate.
- Link selected Observatory risk indicators to parent/child events and nearby source context; expose partial-input coverage and timestamp-basis-safe velocity with 15-minute/45-minute comparison.
- Keep link-analyzer recommendations usable without Gemini by returning a clearly labelled deterministic passive-scan roadmap after Pi identity, entitlement and quota checks.
- Add exact integer PFO planning-budget allocation across discovery, implementation, security/integration, validation and handover; this is not wallet funding or a debit.
- Allow rejected governance proposals to be re-submitted as new proposal rows while preserving prior ballots; show separate owner, security, staging and release gates after a majority.
- Generate source-linked, manual CISA KEV defense drafts for selected CVEs, including asset-exposure confirmation, remediation planning and validation tasks.
- Expand Pi Mainnet network suggestions into actionable, evidence-scoped agent and hash-only Soroban contract draft specifications.

### Safety and activation boundaries
- Approved governance proposals remain `not_executed`; no autonomous execution, contract signing/deployment or transaction submission is enabled.
- CISA KEV membership is global evidence, not proof of local asset exposure; response tasks are manual and owner-approved.
- Pi network recommendations remain `draft_only` and preserve the recent-window/sample coverage boundary.
- PFO settlement remains disabled until independent funding provenance, wallet/ledger reconciliation, creator consent, abuse controls and owner release approval are complete. No test balances are seeded.
- Gemini AI runtime remains subject to provider billing/quota; deterministic fallback is not represented as Gemini output.

### Validation
- Integrated exact-head CI covers all 611 tests plus lint, TypeScript checks, Supabase Edge Function validation and production build. Re-run required after the release version bump before merge.
- Production deployment, Cloudflare backup promotion, Hermes smoke and release publication are gated on successful Mainnet CI and post-promotion checks.

## [2.0.18] — 2026-12-08

### Added
- Add a dedicated workspace PFO economics calculator with neutral zero assumptions, operating break-even, payback, and 50/100/150% volume scenarios. PFO remains a planning unit; no wallet is charged or reserved.
- Add Link Analyzer plan economics using user-entered cost, revenue confidence, risk-adjusted revenue, profit/loss, ROI, proposed PFO budget, and draft agent-role suggestions.
- Add Pi-authenticated governance voting through an atomic database RPC with four distinct voters, strict majority, tie deferral, duplicate-vote rejection, and explicit non-execution.
- Add server-side post-quantum envelope support using native ML-KEM-768 with HKDF-SHA-256 and AES-256-GCM, context binding, and tamper checks. No production keys are generated or stored.
- Expand selected map-event risk context with timestamps and velocity change; expand Pi Mainnet network analytics and layered operator-run cyber-defense playbooks.

### Security and activation boundaries
- Governance RPC migrations and Agent Workbench function version 13 are deployed to Supabase Production; the existing proposal remains open and not executed.
- PFO wallet/rental RPCs remain available, but Production currently has no positive PFO wallet balances, creator ownership/permission records, or published rental listings. No balances or assets were seeded.
- Post-quantum envelope support is a server-side primitive only; production KMS/HSM key custody and independent cryptographic review are prerequisites before encrypting live sensitive records.
- Cyber-defense playbooks are advisory operator procedures, not autonomous containment. Pi network analytics remain bounded to the indexer's sampled/recent coverage.

### Validation
- Exact-head CI and protected Preview passed for the feature PRs; Production route smoke tests returned HTTP 200 after promotion.
- Governance E2E was run in development in a rollback-only transaction: 3–1 approval, 2–2 tie deferral, 1–3 rejection, duplicate vote rejected, execution state stayed `not_executed`.
- Native Node.js ML-KEM-768 key generation, envelope round-trip, context mismatch, and tamper rejection passed in CI.


## [2.0.17] — 2026-12-08

### Added
- Add focused Observatory risk indicators that follow the selected map event or source signal, preserve source-supported values, and keep forecasts and symbolic markers separate from observed-event scoring.
- Add an adaptive HTML Canvas neural-filament layer behind the existing React Flow graph. Source records and scenario values control bounded visual density; selecting a source node highlights its strands, and pointer movement gently influences curve geometry.

### Improved
- Bound rendering to at most 72 filaments and 30 FPS, scale source density logarithmically, cap device pixel ratio on constrained devices, and pause animation for reduced-motion, Save-Data, hidden-tab, and off-screen states.
- Label analytical indicators as heuristic proxies and filament strands as visual cues only; they are not calibrated probabilities, Pi transactions, live network connections, or agent execution flows.

### Operations and limits
- Mainnet release commit `1d53997acadd6c0b259878f624db92ef450b6faef38bbc6d7b95e1de4b58163a` passed exact-head CI run #1089, Vercel Production workflow #912, Cloudflare backup workflow #188, and Hermes read-only Production smoke #19.
- Vercel Production deployment `dpl_8fcPuGCEx3QoT6PHqPXPmrmyowJc` is READY at `https://foresight-paths-mainnet.vercel.app`; canonical post-promotion smoke checks returned HTTP 200 for `/`, `/privacy`, `/api/health`, `/api/news`, `/api/intelligence/overview`, `/api/global-sense`, `/validation-key.txt`, `/api/pi/verify`, and `/api/pi/feature-readiness`.
- Cloudflare backup Worker version `42586d15-d86d-45ba-9565-ac1141ec4343` was candidate-tested, promoted to 100%, and passed the stable Worker route smoke tests at `https://foresight-paths-mainnet-backup.kamelkadah910.workers.dev`.
- No Supabase schema/data changes were required. No Pi payment, wallet signing/transfer, A2U, PFO/PFOs settlement, x402 settlement, native recurring subscription, or autonomous agent execution flags were enabled by this release.

## [2.0.16] — 2026-12-08

### Added
- Persist an immutable Pi Mainnet Horizon fee-estimate snapshot against an already-approved U2A monthly payment intent. The snapshot records the base/p50/p95 statistics, selected estimate basis, Horizon ledger reference, and server quote time; it is audit metadata, not a debit or fee override.
- Restrict the fee-snapshot RPC to Supabase `service_role`, lock the matching approved payment intent by owner UID and payment ID, and make retries idempotent.
- Require the staged Vercel Production release gate to verify Mainnet U2A checkout configuration, approval flags, payment/entitlement ledger reachability, and completed Pi Platform read-back evidence before promotion.

### Improved
- Refresh the PiOS/Mainnet readiness and payment release documents using the current production hostname and the live ledger counts.
- Keep the paid monthly product clearly described as a one-time 0.0001 Pi / 30-day U2A pass with manual renewal; native recurring contracts are not enabled on Mainnet.
- Keep A2U, wallet transfers, marketplace settlement, x402 settlement, and PFO/PFOs issuance/redemption disabled until separately approved and end-to-end tested.

### Operations and limits
- Mainnet commit `a14b826fe3ad7c854e9cee225f6bf3e7963bf022ca3562f3616c69777a39cce5` passed CI, Hermes MCP Production Smoke, Vercel staged/canonical route smoke, and Cloudflare backup Worker candidate/stable smoke.
- Vercel Production deployment `dpl_5hyrCvoVytZgakdV9e5WJUk8uPQv` was promoted to `https://foresight-paths-mainnet.vercel.app`.
- Cloudflare backup Worker version `147add3a-9381-411b-bc15-b95df3c6a6d7` passed its backup route smoke test. Its Pi payment and entitlement flags remain disabled; it is not a checkout failover.
- Supabase migration `20261208130000_pi_subscription_fee_estimate_snapshot` was applied. The private payment ledger still contains eight completed Mainnet U2A payments and eight active unexpired entitlements. Existing rows were not rewritten; fee snapshot rows will be created only for a future approved U2A event.
- Gemini fallback probe returned HTTP 402; the existing Vercel Production secret was left untouched. Gemini-powered analysis may remain quota/credit restricted.
- The marketplace has no published Pi-settled listings/sales/rentals yet. Agent Workbench remains read-only/simulation and the eight monitored templates remain prototypes, not autonomous agents.

## [2.0.15] — 2026-12-08

### Added
- Added three source-aware, read-only Mainnet quality monitors: Financial Distress Signal Watch, Global News Trend Watch and Source Freshness Auditor.
- Added regression tests and an activation pack documenting data provenance, prototype capability boundaries and deployment gates.

### Improved
- Expanded the database-enforced Mainnet prototype allowlist from five to eight reviewed templates. The migration replaces the allowlist constraint transactionally and fails closed unless exactly eight approved templates are enabled.
- Deployed Agent Workbench Edge Function version 12 with the new monitor runtimes.

### Operations and limits
- PRs [#165](https://github.com/Ze0ro99/Foresight-Paths-M/pull/165) and [#166](https://github.com/Ze0ro99/Foresight-Paths-M/pull/166) were merged after exact-head CI checks passed.
- Supabase migration `20261208120000_enable_safe_quality_monitor_agents` was applied and the eight approved prototype templates were verified in Production.
- Vercel Production deployment `dpl_8jpY1ti8xb8v4aQ6iptdMCxZgoA8` was promoted from commit `1d0764c860a5c9862465a3e47ca4d8dfd9534350748ea022cb35e83551221a11`; staged and canonical-domain route checks passed.
- Cloudflare backup Worker version `8c30d5bf-6ac0-41d5-b1d2-53144b24513f` was candidate-tested, promoted to 100% and passed stable-host route smoke tests.
- Hermes MCP Production Smoke passed against the stable MCP endpoint. This verifies public MCP transport and read-only tools, not Pioneer sign-in or the complete SoloHost lifecycle on a user device.
- The five existing and three new Mainnet-enabled templates remain qualitative/read-only prototypes. The 30,000 catalogue records remain draft references, not active agents.
- `market-risk-monitor` remains disabled. Pi wallet payments, A2U, transfers, signing, rewards, PFO/x402 settlement and autonomous external actions remain gated off. Micro-economy remains simulation-only.
- BBC, CISA KEV, USGS and NASA EONET have recent successful refreshes. GDELT has a timeout and GDACS, WHO and NASA CNEOS have intermittent timeout history; source completeness is therefore not claimed.

## [2.0.14] — 2026-12-08

### Added
- Added the bounded Pi Mainnet native-payment flow graph to the Observatory, backed by successful native payment operations from the public Horizon indexer.
- Corrected health capability reporting so agent runs are described as Pioneer-triggered, read-only simulations rather than preview-only or autonomous execution.
- Added the 8 December Mainnet production evidence snapshot, including deployment provenance, current operational boundaries and payment/indexer reconciliation.

### Improved
- Reworked `pi_chain_network_overview` and `pi_chain_activity_windows` into bounded aggregate views to prevent PostgREST statement timeouts. The views preserve their public column contract and `SECURITY INVOKER` semantics.
- Reduced the 24-hour analytics window query from approximately 1,013 ms to 262 ms in a read-only `anon`-role plan, with no comparable external sort spill.
- Kept the graph response sample bounded and the rendered graph capped to 20 accounts and 36 routes.

### Operations and limits
- Mainnet CI run `48040752373` passed on deployed SHA `8d850074be8272aa584a7938da7a71ebe1cbc515338a6c90c60e4b116bd6ebef`.
- Vercel Production deployment `dpl_Gzygk6C3nJUYMbidxzT6Eq7qyAm2` was promoted only after staged and canonical-domain HTTP 200 checks.
- Cloudflare backup Worker version `07b04af4-84bd-44f6-a66c-5017590dabf9` was smoke-tested and promoted to 100%; it remains a separate backup host, not proven Pi Browser checkout failover.
- Supabase migration `20261208103238_optimize_pi_mainnet_analytics_views` was applied. The production analytics endpoint returned `connected` with no unavailable sources after the migration.
- Current ledger, agent, catalogue, payment and reward limits are recorded in [Mainnet Production Evidence — 8 December 2026](docs/MAINNET_PRODUCTION_EVIDENCE_2026-12-08.md).
- The 30,000 catalogue records remain draft references, not 30,000 unique deployed agents/contracts. Hermes rewards, A2U, transfers, x402, PFO settlement and smart-contract deployment remain disabled.
- Gemini remains configured but not runtime-verified; a successful application deployment is not proof of provider billing or quota availability.

## [2.0.13] — 2026-12-06

### Added
- Added private, Pi-UID-owned Pro analysis history with a server-verified Pi session and active-entitlement gate.
- Added a localized history panel for English, Arabic, French, Indonesian and Vietnamese.
- Added bounded allow-list storage, credential/email/precise-location redaction, no-store API responses, and 30-day retention with scheduled cleanup.

### Security
- History lives in the non-exposed Supabase private schema; RLS is enabled and only service_role can access the history RPCs.
- Existing public/demo history tables, Pi payments, subscriptions, entitlements, wallets, marketplace records and PFO accounting remain unchanged.
- Snapshot persistence is best-effort and cannot block a successful AI analysis.

## [2.0.12] — 2026-12-06

### Added
- Added a read-only Pi Mainnet protocol readiness endpoint that reports the protocol version observed from the newest Pi Horizon ledger, without claiming that upstream Stellar capabilities are enabled on the Pi fork.
- Added a compatibility checklist for Protocol 28/29/30, XDR/address handling, and future Soroban integration gates.

### Improved
- Added a localized deterministic roadmap fallback when Gemini cannot complete a passive-scan recommendation request. Supported requested locales are English, Arabic, French, Indonesian and Vietnamese.

### Safety
- The protocol readiness route is read-only. It does not enable Soroban deployment, wallet signing, A2U transfers, or x402 settlement.
- Existing Pi Mainnet U2A subscriptions, payment intents, entitlements, and user financial records are unchanged. No API secrets or provider quotas were consumed by these changes.

## [2.0.11] — 2026-12-06

### Improved
- Updated the default Gemini fallback from `gemini-3.1-flash-lite` to the current stable `gemini-3.5-flash-lite` model, preserving the primary `gemini-3.8-flash` model and bounded single retry behavior.
- Added/updated regression assertions so fallback configuration and retry routing stay aligned with the current model IDs.

### Safety
- This is a server-side model configuration improvement only. No API keys, billing settings, user records, Pi payment flows or Mainnet settlement gates are changed.
- A live Gemini API call still requires a configured server-side key and runtime verification; CI cannot prove the external provider credential or quota is valid.

## [2.0.10] — 2026-12-06

### Added
- Read-only Pi Mainnet Horizon `/fee_stats` estimate in the Premium checkout panel, localized in English, Arabic, French, Indonesian and Vietnamese. The estimate is displayed separately and is never added to the fixed 0.0001 Pi one-time pass or passed as a Pi SDK fee override.
- SHA-256-safe, exact-head CI-gated Vercel Preview deployment for the contribution branch, with Production deployment staged and smoke-tested before promotion.

### Fixed
- Pi verification status now distinguishes a prior Pi Platform-completed payment that was read back from Mainnet from the identity/session of the current visitor. An existing payment record no longer causes the endpoint to claim that a first live transaction is still unverified.

### Operations and limits
- Exact Mainnet CI for the deployed application commit `e06702b79b7c748d42566b3065daadc4ad0ce3a87ba82a0b7142ff2ed4f0cb61` passed 413 tests with 0 failures, dependency audit, ESLint, TypeScript, Deno, Supabase Edge checks and Next.js production build.
- Vercel Production deployment `dpl_6WNSQUxBYmd72kPCK6k6pAaC3q18` was promoted only after all staged route smoke tests returned HTTP 200; the canonical production domain passed post-promotion checks.
- Cloudflare backup Worker version `5eb91aa5-e634-464f-8909-98bc8e48b55c` was candidate-tested, promoted to 100% and passed stable-host smoke tests. Vercel remains the primary Pi Developer Portal origin.
- Production currently supports the one-time U2A Premium pass for 30 days with manual renewal. The network-fee value is an estimate; Pi Wallet remains authoritative for the final signing cost.
- A2U payouts, wallet signing/transfers, native recurring billing, x402 settlement, live marketplace settlement and PFO conversion remain disabled. Agent templates remain draft-only and the micro-economy remains simulation-only.

## [2.0.9] — 2026-12-06 (released)

### Added
- Pi Mainnet U2A checkout for a one-time Premium pass: 0.0001 Pi for 30 days, manually renewed. Approval, completion/read-back, private payment-intent ledger, and idempotent entitlement delivery are configured in Production.
- Versioned JSON import/export for user-owned reviewed agent profiles. Bundles contain only an approved template key, profile name, and mission; imports are rechecked against the Mainnet template allowlist.
- Versioned smart-contract/agent catalogue reference bundles. Imports are revalidated against the existing Mainnet catalogue and saved as private draft references only.
- Release and readiness evidence for the Incoming Wallet, Production payment flags, Supabase payment ledger, and canonical deployment.

### Fixed
- Hermes heartbeat receipts update liveness only and no longer consume task-work quotas or create PFO rewards.
- Payment intent approval/completion callbacks are durably recorded with UID, payment ID, exact plan/recipient/metadata and unique transaction ID; retries are idempotent and mismatches fail closed.

### Operations and limits
- Exact Mainnet CI passed: 377 tests, 0 failures; dependency audit, lint, TypeScript, Deno Edge Function checks and Next.js production build passed. The official SoloHost validator was skipped.
- Production commit `dda339dba212673ab465defddb761562f5e31dffbad2123a0ab0d0a5d7e787c6` was promoted on Vercel after staged smoke tests and canonical-domain verification. The Cloudflare backup Worker was separately built, smoke-tested and promoted.
- The first real Pioneer Pi Browser U2A payment remains unverified. PFO purchases/top-ups and marketplace PFO settlement remain simulation-only; A2U payouts, native recurring subscriptions, on-chain PFO mint/redemption and deployed smart-contract execution are not enabled.
- The 30,000 catalogue entries are draft references, not 30,000 running agents or deployed contracts.

## [2.0.8] — 2026-12-05 (released)

### Added
- Permanent sale of eligible user-owned saved agents using PFOs, with explicit Creator Rights `permanent_transfer` consent, independent algorithmic/seller sale pricing capped at +15%, active-rental blocking, idempotent settlement, ownership transfer, and audit history.
- Snapshot-change invalidation: editing an attested agent revokes its permissions, marks ownership disputed, and disables sale until the owner re-attests the changed snapshot.
- A buyer-facing permanent-purchase action separate from agent rental.

### Safety
- Permanent sale transfers only the saved-agent application record, not legal copyright, private source code, Pi, or on-chain assets. Previous seller permissions are removed; the new owner must grant their own permissions.
- Smart-contract sale/rental remains unavailable while contract items are draft templates rather than owner-verified deployed assets.


## [2.0.7] — 2026-12-06 (released)

### Added
- Hermes `task_progress` receipts award PFOs proportionally for unique, non-overlapping work segments; only distinct completed task references count toward the free three-month threshold.
- Each Hermes award is recorded as an idempotent positive PFO movement in the shared economy ledger with its attestation reference and digest.

## [2.0.6] — 2026-12-06 (released)

### Added
- Independently attested `task_progress` receipts award PFOs proportionally for unique, non-overlapping work segments; only distinct completed task references count toward the free three-month threshold.
- Each Hermes award is recorded as an idempotent positive PFO movement in the shared economy ledger with its attestation reference and digest.

### Fixed
- Premium entitlement resolution now accepts independently verified Hermes three-month rewards as well as a completed Pi monthly pass.
- The membership status API and UI identify earned Hermes Premium as free and expose the shared Premium feature set.
- Added tests for active, expired, and unavailable paid/Hermes entitlement ledgers.

## [2.0.5] — 2026-12-06 (released)

### Added
- Proportional Hermes rewards in PFOs based on independent compute attestation, with partial-work credit and a three-month subscription after 100 verified completed tasks. The programme remains disabled until an attestation provider and owner approval are in place.
- Server-side marketplace pricing for user-owned agent listings: algorithmic workload/demand reference pricing or seller-set pricing capped at 15% above the current reference.
- PFO point burning and separate creator PFO accounting credits, plus price history and a Hermes progress panel.

### Safety
- Pi U2A checkout, blockchain token issuance/withdrawal, Hermes awards, and smart-contract asset trading remain disabled or unavailable pending their separate release gates.
- The current workload measure is a bounded data-processing proxy, not a physical CPU/GPU or energy meter.


## [2.0.4] — 2026-12-05

### Added
- Per-portal onboarding completion persistence: each portal guide is shown on the first visit to that portal, can be dismissed permanently for that portal, and can still be reopened manually.
- UTC solar apparent-longitude and mean lunar-phase context for events that contain complete ISO timestamps. Astronomical values are descriptive timing metadata only and do not affect scenario probabilities or establish causation.

### Improved
- Great-circle distances now retain millikilometre precision and validate WGS84 coordinates.
- Geodesic parent-event lookup uses an indexed map, avoiding repeated linear scans.
- Trajectory arcs expose elapsed-time propagation speed and omit malformed or non-chronological edges.
- Added regression coverage for portal guide persistence, antipodal geometry, invalid coordinates, lunar phase reference instants, solar equinox context, and incomplete timestamps.

### Operations
- Verified Mainnet CI, Vercel staged production smoke tests and promotion, and Cloudflare backup Worker candidate tests and promotion at 100% traffic.
- Pi Mainnet payments remain disabled pending a valid approved Incoming Multisig app wallet and a real Pi Browser U2A verification.
- Hermes PFO rewards remain disabled pending approved reward parameters and trusted external runtime attestation. No PFO rewards are created by Hermes.
