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

There is no enabled live vessel-position provider in this implementation. AISStream's published shutdown date is 2026-12-31. AISHub requires an operator to contribute a qualifying physical AIS receiver feed before it grants combined API access; its current terms also prohibit redistributing raw live or historical vessel positions. Therefore the map must show the AIS source as disconnected instead of synthesizing ship markers or redistributing unlicensed positions. Existing static maritime chokepoints and submarine-cable references remain reference layers, not live ships.

## Conflict, strikes and hazardous events

Existing USGS, EMSC, NASA EONET, GDACS, NASA FIRMS and source-attributed news/event layers remain the source for observations. This release does not add live missile tracks, weapon trajectories, precise strike targets, or tactical movement indicators. Any later conflict layer must use delayed, generalized regional aggregates with provenance and freshness labels; never present modelled or reported locations as verified impact coordinates.

## Operational boundary

This is a read-only visualization adapter. It adds no database tables, no Cron jobs, no user-location persistence, no wallet/payment integration and no agent execution. Provider rate limits and attribution must remain visible in future UI changes.
