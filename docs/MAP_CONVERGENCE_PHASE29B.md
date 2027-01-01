# Map convergence desk (phase29b) — clean-room notes

## Origin and licence boundary

The owner asked for map/indicator ideas in the spirit of a layered
situational-awareness monitor (World Monitor, https://www.worldmonitor.app/).
That project is **AGPL-3.0-only** per its site/coordinator research, so this
phase is **clean-room**: general ideas only (layered map, searchable signals,
grouping nearby signals, a convergence view, click-for-detail). No code,
assets, text, data, layout, or naming were copied from it. Everything below
is implemented from scratch in `lib/map-convergence.mjs` over signals
Foresight Paths already senses itself.

Ideas taken (general concepts): layer toggles + search over map signals;
phone-readable clustering; a convergence panel that explains its method;
rich per-signal detail (source, event time, fetch time, age, source link,
nearby context); turning a selected group into a scenario draft.

Ideas rejected: any copied UI/code/data; a single opaque "global risk/fear
score"; conflict/explosion markers without a licensed official source;
treating many seismic catalogues as independent confirmations; presenting a
heuristic index as a probability.

## Data actually used (no new source, zero cost)

Only the existing global-sense signals: USGS, EMSC, GeoNet, INGV, BMKG, JMA,
AFAD, Geoscience Australia, IMO, NOA (seismic catalogues), NASA EONET, GDACS,
NOAA NWS, plus the OSINT relay when present. Aircraft (ADS-B), Baltic AIS
vessels, news, markets, dollar stress, CISA KEV and the Pi observatory keep
their existing panels/layers; they are **not** merged into convergence yet
because they do not share this signal shape/coordinate contract — merging
them without per-source coordinate/time honesty would fabricate proximity.
That merge is the documented next step, gated on a shared typed contract.

Phase29b also fixes a real drop: the map intelligence snapshot allowlist
still named only five sources, silently discarding NOAA and the eight
regional catalogues from the desk even though they were sensed and mapped.
All thirteen sources (+ relay) now pass through with their health states.

## Method (declared in the UI, Arabic + English)

- Clustering: fixed ~2.5° geographic cells, split when consecutive events
  are more than 72 h apart. Longitude uses a circular mean (antimeridian).
- Source families: all seismic catalogues = one family; EONET/GDACS = one
  natural-hazard family; NOAA = weather-alert family; OSINT relay = its own.
- Convergence: a cluster with ≥2 independent families or ≥2 categories.
  Single-family multi-signal clusters are labelled "activity only".
- Attention index (reading order only, uncalibrated, not a probability):
  families ≤40 + categories ≤25 + recency `exp(-ageHours/72)` ≤20 +
  signal count ≤15. Every component point is shown next to the score.
- Severity maxima are reported per category, never blended (magnitude and
  alert levels are not commensurable).
- Event age (recent ≤24 h / aging 24–72 h / older) is labelled separately
  from feed freshness; cached/stale feed states keep their existing labels.
- Scenario seed: editable text with observed facts, declared assumptions and
  unknowns. Nothing is saved, sent, or scored; no probability is claimed.

## Explosion/conflict-event gate

No explosion or conflict-event layer exists. Gate for ever adding one: a
free, official or clearly licensed source with documented terms, stable
coordinates/times, and attribution — reviewed before integration. Until
then, events keep their source's honest category and news is never
relabelled as explosions. The UI states this gate where users would look
for such a layer.

## Overlap note (#576/#577)

This phase deliberately touches only `MapIntelligenceWorkbench`,
`lib/map-convergence.*`, `lib/map-intelligence-workbench.mjs`, its test and
docs — not the HUD (`MapSignalHud`/`FullScreenMapCanvas`) or
`ResearchWorkspace`, to minimise merge overlap with the pending PRs.

## Still in development / not claimed

- Convergence over aircraft/vessels/news/markets/CISA/Pi signals (needs the
  shared contract above; coverage limits per source must be declared).
- Map-canvas cluster rendering changes (existing MapLibre layers unchanged).
- French/Indonesian/Vietnamese wording for the new desk (English fallback,
  not unreviewed machine translation of method/limits text).
- Any calibrated probability: the attention index must never be read as one.
