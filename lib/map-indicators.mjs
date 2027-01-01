/**
 * Verified map-indicator catalog. Every layer names its real source and
 * honest status; a layer without a connected provider stays offline and
 * shows no invented positions. Free/public sources only.
 */
export const MAP_INDICATORS = Object.freeze([
  { id: 'aircraft_adsb', source: 'ADS-B.lol', status: 'live_opt_in', note: 'Civilian aircraft with heading vectors; bounded radius, user-enabled.' },
  { id: 'ships_ais', source: 'Digitraffic (Fintraffic) AIS', status: 'live_opt_in', note: 'Live AIS only for Finnish waters / northern Baltic (free shore-station coverage); freshness-tiered, stale snapshots labelled, no global coverage claimed.' },
  { id: 'earthquakes', source: 'USGS + EMSC + GeoNet + INGV + BMKG + JMA + AFAD + Geoscience Australia + IMO Iceland + NOA Greece', status: 'live', note: 'Source-attributed seismic events from 10 catalogues; regional catalogues are auxiliary and deduplicated against USGS, never double-counted.' },
  { id: 'hazards', source: 'NASA EONET / GDACS / NOAA NWS', status: 'live', note: 'Wildfires, storms, floods, disaster alerts and NOAA US weather alerts (alert-area centroid pins).' },
  { id: 'cyber_kev', source: 'CISA KEV', status: 'live_cached', note: 'Known exploited vulnerabilities; cached subset labelled with completeness.' },
  { id: 'news_events', source: 'Public news index', status: 'live', note: 'Source-attributed headlines; not tactical strike data.' },
  { id: 'tactical_strikes', source: null, status: 'not_available', note: 'No verified free source for missile/explosion tracking; never simulated.' },
  { id: 'pi_ledger', source: 'Pi Horizon', status: 'live_direct', note: 'Latest ledger read directly; motion only from measured cadence.' },
]);

export function indicatorById(id) {
  return MAP_INDICATORS.find((item) => item.id === id) ?? null;
}
export function liveIndicators() {
  return MAP_INDICATORS.filter((item) => item.status.startsWith('live'));
}
