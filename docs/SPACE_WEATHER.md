# Space weather adapter (NOAA SWPC) — phase 1, flag off

Planetary space-weather signal for Foresight Paths: official SWPC
alerts/watches/warnings plus the planetary Kp index, shown as a global
signal separate from local map pins (Kp and the G/S/R scales describe
the whole Earth; nothing here carries coordinates).

## Permission evidence (verified 2027-01-02)

- Official data access page:
  https://www.spaceweather.gov/content/data-access — publishes the
  SWPC Data Service base URL `services.swpc.noaa.gov` with Products and
  JSON directories. Products used (public JSON, no key/registration):
  - `https://services.swpc.noaa.gov/products/alerts.json`
  - `https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json`
  - `https://services.swpc.noaa.gov/products/noaa-scales.json`
  (shape verified live 2027-01-02: keys `-1`..`3`, current observed
  G/R/S under key `0` with `DateStamp`/`TimeStamp`)
- No numeric rate limit is published by NWS/SWPC; none is invented
  here. The design instead follows the appropriate-use guidance with
  conservative per-product cadence (below). The 1-minute Kp and
  3-day forecast products are deliberately not used in phase 1.
- robots.txt: `https://services.swpc.noaa.gov/robots.txt` returns 404
  (no robots rules on the data host).
  `https://www.spaceweather.gov/robots.txt` disallows only
  admin/user/search-style paths, not the data-access page.
- Terms: https://www.weather.gov/disclaimer — NWS web-page information
  is public domain unless specifically noted and may be used without
  charge for any lawful purpose, provided we do not claim it as our
  own, imply NOAA/NWS endorsement or affiliation, or present modified
  content as official government material. The payload and panel carry
  attribution with an explicit non-endorsement statement.
- Appropriate use (same page): know the refresh frequency, request
  only the data needed, limit retries to >=1 minute intervals; abusive
  IPs may be blocked. Kp is a 3-hourly product; alerts update on a
  minutes scale.

## Design

- `SPACE_WEATHER_ENABLED` feature flag, **off by default**. Off means:
  zero upstream requests, `/api/space-weather` returns
  `{"status":"disabled", ...}` with no fabricated signal,
  `/space-weather` renders no panel, and production surfaces are
  unchanged. This is also the instant kill switch.
- Server-side fetch only (`lib/space-weather.mjs`), fixed allowlisted
  URLs, identifying User-Agent, 5s timeout, 1MB body cap, strict shape
  validation (malformed rows rejected and counted, never guessed),
  dedupe by product+serial keeping the latest corrected issue,
  superseding-watch retirement, expired alerts excluded and counted.
- Cache: edge/CDN response headers (`s-maxage=300`,
  `stale-while-revalidate=900` when connected) plus per-product
  in-process caches at conservative cadence — alerts 5m, scales 5m,
  3-hourly Kp 15m — with single-flight, >=60s retry spacing and a
  circuit breaker (3 consecutive failures => 5-minute open). Stale
  cache fallback is always labelled `stale`. **No Supabase writes in
  phase 1** — nothing touches production data or the free-tier budget.
- Kp is displayed exactly as published; the G/R/S level comes only
  from the official `noaa-scales.json` product and is never derived
  from Kp, because sources disagree at the Kp 4.67/5.00 G1 boundary.
- Provenance and honest time on every item: source, product id,
  message code, serial, `issuedAtUtc`, validity window, `fetchedAtUtc`,
  data age in minutes, and explicit `live` / `stale` / `expired`
  freshness. Alert headlines are verbatim SWPC text; selection,
  deduplication and freshness labelling are labelled as processing
  by this application, not NOAA. Kp freshness:
  live <=6h, stale <=24h, expired beyond. Alerts without explicit
  validity leave `live` after 6h; expired validity is never active.
- UI: `components/SpaceWeatherPanel.tsx` on the standalone
  `/space-weather` page (Arabic/English), separate from map pins. The
  panel hides itself entirely when the API reports disabled or
  unavailable — no developer/configuration detail reaches users.

## Enabling (owner decision, not part of this change)

1. Set `SPACE_WEATHER_ENABLED=true` on Preview first; verify
   `/api/space-weather` returns `connected`/`partial` with current
   `issuedAtUtc`/`fetchedAtUtc` and `/space-weather` renders Kp +
   alerts with attribution.
2. Watch upstream behaviour for a day (request volume is bounded by
   the shared cache: at most ~2 upstream requests per 5 minutes per
   warm instance).
3. Promote the same variable to Production. Rollback = unset the
   variable (or set it to anything other than `true`).

## Tests

`tests/space-weather.test.mjs` covers: flag off => zero fetch and no
signal, successful parse with provenance, cache reuse, partial and
full upstream failure, retry cooldown, stale-labelled fallback,
expired/stale alerts, duplicate corrected issues, superseding
watches, malformed shapes, Kp freshness, official-scales parsing
(current key only, strict shape, freshness), per-product cadence,
oversized body refusal, and route/panel contracts (no Supabase, no
developer info in the UI).
