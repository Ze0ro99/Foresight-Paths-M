/**
 * Verified map-indicator catalog. Every layer names its real source and
 * honest status; a layer without a connected provider stays offline and
 * shows no invented positions. Free/public sources only.
 */
export const MAP_INDICATORS = Object.freeze([
  { id: 'aircraft_adsb', source: 'ADS-B.lol', status: 'live_opt_in', note: 'Civilian aircraft with heading vectors; bounded radius, user-enabled.' },
  { id: 'ships_ais', source: null, status: 'offline_no_provider', note: 'No AIS provider connected; no ship positions are shown.' },
  { id: 'earthquakes', source: 'USGS', status: 'live', note: 'Source-attributed seismic events.' },
  { id: 'hazards', source: 'NASA EONET / GDACS', status: 'live', note: 'Wildfires, storms, floods and disaster alerts.' },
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
