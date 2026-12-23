# Map Predictive Outlook — implementation and evidence contract

## Purpose

The predictive outlook is a visible, evidence-linked map companion. It joins source-attributed geospatial observations, recent source-feed velocity, and an optional public digital-asset spot-market breadth snapshot.

It is **not** a calibrated economic forecast, incident probability, emergency alert, or causal model.

## Inputs and provenance

- Geospatial observations are reused from the existing USGS, EMSC, NASA EONET, GDACS and OSINT adapters.
- Each observation retains its own source identifier, coordinates and event/publication/observation timestamps.
- Feed velocity compares six-hour windows only after selecting one common timestamp basis. Event time is never mixed with publication or collection time.
- Repeated observation IDs are deduplicated. Future-dated, out-of-bounds, unknown-source and invalid-category records are excluded.
- Market input is the existing bounded public 24-hour spot-movement feed with provider/source label, fetch time and observation close time. At least three markets are required before breadth or average movement is calculated.

## Output states

| State | Meaning | Scenario weights |
|---|---|---|
| ready | Recent observation snapshot, three or more valid records and a usable timestamp basis | Shown as uncalibrated scenario weights |
| cached | Same minimum evidence, but source statuses show only cached data | Shown with an explicit cached/not-live label |
| insufficient_evidence | Fewer than three recent observations or no comparable time baseline | Withheld |
| stale | Snapshot is beyond the freshness budget | Withheld |
| unavailable | No usable timestamp/source snapshot | Withheld |

The existing rule-based trajectory engine supplies scenario weights only; the new layer renames them `scenarioWeightPct` and marks every item `calibrationStatus='uncalibrated'`. It does not call them probabilities. The projected city/hub is a reference anchor for scenario context, not a forecast of where an event will occur.

## Cross-domain watch

A convergent-watch label requires fresh market observations, at least three market symbols, at least 70% of that sample moving downward, negative average movement, and rising source-feed activity. A mixed/not-observed/insufficient label is used otherwise.

This is an operational watch condition over selected public digital-asset indicators and geospatial feed activity; it is not a proxy for GDP, inflation, sovereign debt, employment, or the entire economy. It establishes no causality.

## Economic-collapse probability

`calibratedEconomicCollapseProbability` is always `null` in this version, and the user interface displays “NOT CALIBRATED”. A numerical collapse probability requires a separately specified target event, time horizon, historical labeled outcomes, point-in-time source snapshots, leakage-safe evaluation, out-of-sample validation, calibration curves/Brier score, uncertainty intervals and a documented retraining policy. It must not be inferred from news volume or crypto spot movement.

## UI integration

- The map intelligence workbench defaults to the Forecasts view.
- The predictive outlook remains visible above its tabs, including when scenario forecasts are withheld.
- The existing MapLibre/World Monitor-style layer controls, time range, regional focus, event selection and Pro gating are preserved.
- The market panel publishes its latest existing snapshot to the workbench; no extra market polling loop or paid provider was introduced.
- Selecting a scenario from the outlook focuses the same forecast record in the map.
- The workspace computes one shared outlook snapshot and passes it to the Map Intelligence Workbench, Opsaeden Command Center and Neural 4D.
- Opsaeden displays source coverage, six-hour momentum, cross-domain watch state and scenario weights as read-only context.
- Neural 4D receives a separate map-activity glow derived from recent source observation volume. The Pi heartbeat pulse remains independently sourced from the read-only Pi Ledger/indexer; map activity never changes the Pi pulse or the risk index.
- Neural 4D draft JSON and Obsidian Canvas exports carry only aggregate map-outlook metadata, explicitly marked uncalibrated. This is context for review, not model training, signing, deployment or a live agent execution.

## Rollout

This work is isolated on `feature/intelligence-map-forecast-desk-20261224`. It adds no database migration, no secrets, no payment path, no AI-provider spend and no Production Worker change. It requires CI, type checks, build and Cloudflare Preview validation before review.
