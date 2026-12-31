# Map traffic and event layers

## Aircraft snapshot

The map can request a bounded, on-demand aircraft snapshot from ADS-B.lol. The adapter:

- Queries the selected regional map centre, quantized to a half-degree, within a fixed maximum radius of 250 nautical miles.
- Requests only when the user explicitly enables the Aircraft layer; the client refreshes at most every 30 minutes and skips refreshes while the tab is hidden.
- Uses a 30-minute shared server cache and a seven-second provider timeout. The provider's keyless tier currently documents 500 requests/day/IP, so avoid increasing polling or fan-out without an approved higher-capacity source.
- Returns only position, heading, altitude, speed and sample time. It does not expose registration, callsign, ICAO hex, squawk or provider flags to the browser.
- Omits records marked military, PIA or LADD by provider flags. This is a best-effort filter for known flags, not a guarantee that all aircraft are positively classified as civilian.
- Labels the feed as source-attributed ADS-B observations, not a complete global sky view or a safety/navigation service.

Attribution: **Data: ADS-B.lol (ODbL 1.0)**. Reuse and derived databases must respect the provider's open-database licence.

## Maritime traffic

The map can request a bounded, on-demand live AIS vessel snapshot from Digitraffic (Fintraffic), the Finnish Transport Infrastructure Agency's keyless open-data service. The adapter:

- Covers **Finnish waters and the northern Baltic Sea only** — the reach of Digitraffic shore stations. It is labelled regional in the UI and must never be presented as global ship coverage; waters outside that region simply have no vessel markers.
- Requests only when the user explicitly enables the Ships layer; the client refreshes at most every five minutes and skips refreshes while the tab is hidden. The server uses a fixed upstream URL (no user-supplied centre, radius or URL), a two-minute shared cache and a seven-second timeout, and identifies itself with the `Digitraffic-User` header plus gzip advertisement the provider requires.
- Returns only position, course, heading, speed, navigational status and observation time. MMSI and other vessel identifiers never leave the server.
- Honours AIS sentinel values (speed 102.3 kn, course 360°, heading 511 = not available) and drops reports older than 30 minutes, future-dated, untimestamped or outside the coverage box instead of showing last-known positions as live.
- Shows provider-unavailable state honestly; ship positions are never synthesized. Static maritime chokepoints and submarine-cable references remain reference layers, not live ships.

Attribution: **Finnish Transport Infrastructure Agency / Fintraffic, Digitraffic (CC BY 4.0)**. AISStream's published shutdown date is 2026-12-31 and AISHub requires contributing a qualifying physical receiver feed while prohibiting redistribution of raw positions, so neither is used; a wider-coverage provider still needs a separate licensing review before any global claim.

## Conflict, strikes and hazardous events

Existing USGS, EMSC, NASA EONET, GDACS, NASA FIRMS and source-attributed news/event layers remain the source for observations. This release does not add live missile tracks, weapon trajectories, precise strike targets, or tactical movement indicators. Any later conflict layer must use delayed, generalized regional aggregates with provenance and freshness labels; never present modelled or reported locations as verified impact coordinates.

## Operational boundary

This is a read-only visualization adapter. It adds no database tables, no Cron jobs, no user-location persistence, no wallet/payment integration and no agent execution. Provider rate limits and attribution must remain visible in future UI changes.

## Map modes and globe

There is one map. A segmented mode switcher (Events / Live aircraft /
Live · Ships · Baltic AIS) changes the overlay of that same events map:
events are always the base layer, and exactly one live-traffic overlay
(aircraft or vessels) can be on top at a time. Selecting a traffic mode
re-enables the vector map if the classic fallback was showing; it never
opens a separate map. Traffic feeds are requested only while their mode
is active, under the bounds above. Selecting Ships mode also frames the
actual AIS coverage area (Finnish waters / northern Baltic, centre
21°E 61°N) on that same map, because the vessels would otherwise sit
off-screen from any other region and the mode would look empty; leaving
Ships mode returns to the user's region camera.

The same map can switch between the flat (Mercator) view and a 3D Earth
globe using MapLibre GL JS globe projection (`setProjection`, runtime
pinned at 6.20.0 in `public/maplibre-runtime.js`; no extra library or
paid service). Events, aircraft and vessel indicators share the map's
GeoJSON sources, so they appear on the globe unchanged. The switch
crossfades and eases the camera to a globe-readable zoom; with
`prefers-reduced-motion` it is instant with no camera animation.
Rendering resolution is capped at 2x device pixel ratio for phone
performance. Globe is opt-in: the flat map remains the default.
