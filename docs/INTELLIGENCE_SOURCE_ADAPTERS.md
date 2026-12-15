# Intelligence Source and OSINT Adapter Policy

Updated: 15 December 2026

## Live geospatial signal sources

The Mainnet map consumes bounded, read-only feeds and preserves provider attribution:

| Provider | Signal family | Use in the map | Important limitation |
|---|---|---|---|
| USGS GeoJSON | Earthquakes | Primary seismic feed | The current integration uses the 4.5+ daily feed; counts are a snapshot, not a global completeness measure. |
| NASA EONET | Wildfires, storms, volcanoes and other natural events | Natural-hazard event geometry | Event geometries can vary by event; only valid provider coordinates and timestamps are plotted. |
| GDACS GeoJSON | Earthquakes, cyclones, floods, volcanoes, wildfires, drought and tsunami | Current hazard alert and point feed | Provider alert classes remain provider labels; they are not converted into universal severity probabilities. |
| EMSC SeismicPortal FDSN GeoJSON | Earthquakes | Auxiliary 48-hour, magnitude 4.5+ catalogue | EMSC is an additional catalogue endpoint, not assumed to be independent of USGS. Likely matches within 15 minutes, 100 km and 0.5 magnitude are suppressed to avoid duplicate incidents. |

EMSC requests are capped at 20 records, bounded by a 2.5-second timeout and a 1 MB response limit. A failed EMSC request does not make the three core map feeds unavailable. The API reports EMSC status and counts separately.

News RSS and GDELT stay in the news/evidence workflow unless they supply trustworthy event coordinates. The map must not geocode a headline to a guessed city or assign a coordinate from a publisher's headquarters. Records without valid timestamps or coordinates are not mapped.

## Interpretation and analytical integrity

- Provider source observations and derived symbolic overlays are separate concepts. A source-documented event must not be marked symbolic merely because a Pi/Gematria visualization is drawn near it.
- The Pi/Gematria resonance overlay is symbolic and is not evidence of causality, a calibrated forecast, or a measured network statistic.
- Provider alert level, earthquake magnitude, event count, source freshness and evidence classification remain distinct fields.
- Scenario weights remain heuristic until calibrated against a validated historical dataset with documented methodology.
- Source availability, record freshness, and coordinate completeness describe the returned snapshot, not worldwide coverage.

## SpiderFoot and web-crawling tools

The tool the project owner likely had in mind is [SpiderFoot](https://github.com/smicallef/spiderfoot), an open-source OSINT automation project. It is useful for defensive exposure research, public-source discovery and threat-intelligence context. It is not a natural-disaster event feed and must not be used as a substitute for USGS, NASA EONET, GDACS or seismic catalogues.

A future adapter must be opt-in and isolated:
1. Run locally or in a separately managed, user-controlled container; do not add it to the public map request path.
2. Use passive modules and an explicit scope allow-list only. Do not enable port scanning, banner grabbing, DNS zone transfer, Nuclei, Nmap, brute-force, exploit or other intrusive modules as a default.
3. Require the operator to authorize each target and scan; keep audit metadata, timestamps, module provenance and the original source URL.
4. Ingest only reviewed, normalized findings through a separate authenticated adapter. Do not let SpiderFoot findings create geolocated disasters or write to the Pi payment, subscription, wallet or economy ledgers.
5. Present findings as leads requiring verification, not as confirmed incidents.

Firecrawl's search, scrape and crawl capabilities are appropriate for controlled research and source discovery. They must not be called from each map refresh. Keep them optional, budget-bounded and outside the live event API path.

## Optional data sources with credentials or approval requirements

- NASA FIRMS offers wildfire/thermal-anomaly data, but its API requires a free MAP_KEY registration. It is not enabled until the project owner supplies a key and the integration is separately tested with strict rate limits.
- ReliefWeb requires an approved application name; do not call it as an anonymous public feed.
- No paid API or new runtime secret is introduced by the current EMSC integration.

## Release and security boundaries

The EMSC adapter is a read-only external HTTP fetch; this change does not introduce a database migration, a new Supabase table, a new environment variable, or any payment or wallet behavior. Existing service-role persistence continues only for its already-approved USGS and NASA EONET paths. Never persist third-party OSINT data into payment, entitlement, wallet, PFO/PFOs or creator-economy ledgers.
