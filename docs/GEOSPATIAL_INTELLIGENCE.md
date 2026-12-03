# Foresight Paths — Geospatial Intelligence Standard

Status: implementation baseline for the Mainnet branch. This document distinguishes connected sources from planned integrations.

## Operating principles

1. Open and no-cost sources first; optional paid or credentialed providers only after terms, limits, and credentials are reviewed.
2. Never infer exact coordinates from a city or ambiguous place name. Coordinates supplied by a user remain unverified until an independent geospatial source supports them.
3. Keep media corroboration separate from physical/geospatial corroboration. Multiple domains may syndicate the same wire story.
4. A nearby event is context, not proof of causation or of every claim in a headline.
5. Every record must preserve original source URL, publisher/provider, source timestamp, observation/collection timestamp, geometry, coordinate provenance, and limitations.
6. Missing, stale, contradictory, and unavailable evidence must remain visible. Never fill gaps with synthetic events.
7. Evidence labels apply to a specific evidence object, not automatically to the entire news claim:
   - **Documented** — a named primary/official source directly records the specific observation being described.
   - **Plausible** — multiple relevant signals support a claim, but important independent verification is incomplete.
   - **Disputed** — credible sources materially conflict; show the conflicting records.
   - **Speculative** — evidence is insufficient or indirect.
   - **Symbolic** — interpretive material only; never operational evidence or severity.

## Current integration in this branch

POST /api/geospatial/verify accepts a headline, a place label, an optional event type, and optional requester-supplied coordinates.

- GDELT DOC search: recent related media coverage, publisher domains, article URLs. Domain count is not proof of independent reporting.
- USGS GeoJSON: queried only for earthquake investigations with coordinates; nearby observations are matched within 75 km and 48 hours.
- GeoJSON FeatureCollection: reported location is marked user-supplied and verified=false; USGS matches retain their source URLs and metadata.
- Source availability is returned explicitly. ACLED, FIRMS, and GDACS are not silently represented as connected when credentials/integration are absent.

Example request:

    {
      "title": "Reported earthquake near Amman",
      "location": "Amman, Jordan",
      "eventType": "earthquake",
      "latitude": 31.95,
      "longitude": 35.91
    }

The endpoint is a research aid, not an emergency alert or authoritative incident verification service.

## Source roadmap and access gates

| Priority | Provider | Intended use | Access and constraints | Status |
|---|---|---|---|---|
| 1 | GDELT DOC 2.0 | Media discovery, related reporting, source-domain diversity | Public API; cache and bound queries; coverage is not truth | Connected |
| 2 | USGS Earthquake GeoJSON | Official seismic observations and coordinates | Public GeoJSON feeds | Connected |
| 3 | NASA EONET | Open natural-event catalogue and event geometries | Public API; geometry semantics vary by event | Existing Global Sense integration |
| 4 | NASA FIRMS | Satellite thermal anomalies for fire/hotspot context | Free MAP_KEY required; keep key server-side and respect rate windows | Planned |
| 5 | GDACS | Global disaster alerts and event geometry | Public feeds/API; verify schema and freshness before ingestion | Planned |
| 6 | ACLED | Political violence and protest event records | myACLED account and authenticated API access required; verify licence/redistribution terms | Planned |
| 7 | Copernicus Data Space / Browser | Sentinel imagery inspection and change-context links | Free account for Browser; API access has its own auth and quotas | External review link / planned API |
| 8 | OpenStreetMap / Overpass | Roads, buildings, place context | OSM data licence/attribution; Overpass capacity limits | Planned |
| 9 | Overture Maps | Buildings, places, transportation datasets | Open datasets; typically downloaded/queried through cloud-hosted GeoParquet | Planned |
| 10 | Cloudflare Radar | Internet outage and traffic context | Token and product access may be required | Planned |
| 11 | Geoapify | Optional geocoding, places, routing | Free-tier quota and terms can change; requires key | Optional |
| 12 | MapLibre GL JS | Interactive vector-map rendering and multiple layers | Open-source BSD-3-Clause library; basemap/style provider has separate terms | Recommended map renderer |
| 13 | NASA Worldview | Visual inspection of satellite observations | Browser-based public visualization; imagery timing/resolution varies | External review link |
| 14 | OpenAerialMap | Open aerial imagery discovery | Coverage/licence varies by image | Planned |
| 15 | SunCalc | Sun position/shadow plausibility checks | Useful only with image timestamp and known camera/location; not standalone proof | Planned |
| 16 | What3Words | Field-report location exchange | Proprietary service; optional only, never canonical coordinate authority | Optional |

## Geocoding policy

The public Nominatim endpoint is not an unrestricted production geocoding backend. Its policy limits usage to at most one request per second, requires an identifying User-Agent/Referer, requires caching, and disallows generic autocomplete use. Do not add automatic Nominatim lookups or user-facing autocomplete to this application. Prefer requester-provided coordinates, a self-hosted Nominatim instance, or a credentialed provider whose terms and quota have been reviewed.

## Map rendering and attribution

- Prefer MapLibre GL JS for scalable vector rendering, clustering, GeoJSON overlays, and independent layers.
- Treat the map style and tile provider as separate dependencies with separate service terms.
- If using OpenStreetMap standard raster tiles, display visible © OpenStreetMap contributors attribution, preserve browser Referer, respect caching, and do not bulk-download or use the community tile server as an unlimited production CDN.
- Satellite imagery must carry provider attribution, acquisition time, resolution, and licence/usage constraints.
- Recommended layers: base streets; satellite imagery (optional); reported locations (unverified); official hazards; media-linked event markers; source coverage/quality; and user-selected context layers.
- Layer toggles must be independent. Clustering and viewport filtering should happen client-side where appropriate; do not request every feature on each map interaction.

## Confidence and scoring

Do not create one opaque percentage called truth confidence. Keep separate dimensions:

- Media coverage: distinct publisher domains, with syndication caveat.
- Primary-source corroboration: source-specific official record match.
- Geospatial match: distance, temporal window, geometry type, and coordinate provenance.
- Claim assessment: human-reviewed synthesis with supporting and contradicting evidence.

The API in this branch currently calculates media-domain diversity and a bounded USGS proximity match only. It does not claim ACLED, FIRMS, GDACS, Copernicus, or geocoding support.

## Security and operations

- Do not accept arbitrary URLs from clients for server-side fetching.
- Bound request/response sizes, upstream timeouts, record counts, and query lengths.
- Keep provider keys server-side only; never place secrets in NEXT_PUBLIC_*.
- Add per-user/IP rate limits before enabling public high-volume use.
- Treat all external titles, summaries, URLs, and coordinates as untrusted data.
- Cache upstream feeds and deduplicate by provider record ID.
- Preserve partial/unavailable status rather than synthesizing results.
- Do not allow symbolic or simulated values to change operational severity, emergency guidance, payment eligibility, or automated actions.

## Official references

- GDELT DOC API: https://api.gdeltproject.org/api/v2/doc/doc
- USGS GeoJSON feeds: https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php
- NASA EONET: https://eonet.gsfc.nasa.gov/
- NASA FIRMS MAP_KEY: https://firms.modaps.eosdis.nasa.gov/api/map_key/
- ACLED API access: https://acleddata.com/api-documentation/getting-started
- Copernicus Browser: https://dataspace.copernicus.eu/browser/
- MapLibre GL JS: https://maplibre.org/maplibre-gl-js/docs/
- Nominatim usage policy: https://operations.osmfoundation.org/policies/nominatim/
- OSM tile usage policy: https://operations.osmfoundation.org/policies/tiles/
