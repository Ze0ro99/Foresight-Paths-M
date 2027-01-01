// One map, three modes. The events layer is always the base of the same
// map; switching mode only changes which live-traffic overlay is shown on
// top of it. There are no separate aircraft or vessel maps, and a traffic
// feed is requested only while its mode is active (the existing bounded,
// on-demand fetch effects key off these flags).

export const MAP_MODES = Object.freeze(['events', 'aircraft', 'vessels']);

export function isMapMode(value) {
  return MAP_MODES.includes(value);
}

/**
 * @param {string} mode
 * Resolve a map mode to the layer flags of the single shared map.
 * Unknown values fall back to the events mode rather than hiding the base
 * layer or enabling a traffic feed nobody asked for.
 */
export function resolveMapModeLayers(mode) {
  const active = isMapMode(mode) ? mode : 'events';
  return Object.freeze({
    mode: active,
    showEvents: true,
    showAircraft: active === 'aircraft',
    showVessels: active === 'vessels',
  });
}

// The vessel feed only covers Finnish waters and the northern Baltic
// (Digitraffic shore stations, bounds in lib/map/vessel-feed.mjs). If the
// camera stayed on the user's events region, selecting Ships mode would
// show an empty map and look broken, so vessels mode frames the actual
// coverage area on the same map. Other modes keep the events camera.
export const VESSEL_COVERAGE_VIEW = Object.freeze({
  center: Object.freeze([21, 61]),
  zoom: 4.5,
});

/**
 * @param {string} mode
 * @param {{ center: [number, number], zoom: number }} fallback
 * Camera for a map mode: vessels frame the Baltic coverage area, every
 * other mode keeps the caller's current events camera unchanged.
 */
export function resolveMapModeCamera(mode, fallback) {
  if (mode === 'vessels') return VESSEL_COVERAGE_VIEW;
  return fallback;
}

// Entering the globe from a regional zoom would keep MapLibre in its
// high-zoom Mercator-like interpolation, so the ball would never appear.
// Ease out to a globe-readable zoom instead; returning to the flat map
// keeps the current camera so the user does not lose their place.
export const GLOBE_ENTRY_MAX_ZOOM = 2;
export const PROJECTION_FADE_MS = 180;
export const PROJECTION_CAMERA_MS = 650;

/**
 * @param {{ current?: string, next?: string, reducedMotion?: boolean, currentZoom?: number }} [options]
 * Plan a flat <-> globe projection switch.
 *
 * Returns { changed: false } when the requested projection is already
 * active. With reduced motion the switch is instant: no fade, no camera
 * animation (the target zoom still applies so the globe is visible).
 */
export function planProjectionTransition({ current, next, reducedMotion = false, currentZoom } = {}) {
  if (next !== 'globe' && next !== 'mercator') return Object.freeze({ changed: false });
  if (current === next) return Object.freeze({ changed: false });

  const zoom = Number.isFinite(currentZoom) ? currentZoom : null;
  const targetZoom = next === 'globe'
    ? (zoom === null ? GLOBE_ENTRY_MAX_ZOOM : Math.min(zoom, GLOBE_ENTRY_MAX_ZOOM))
    : zoom;

  return Object.freeze({
    changed: true,
    projection: next,
    animate: !reducedMotion,
    fadeMs: reducedMotion ? 0 : PROJECTION_FADE_MS,
    cameraDurationMs: reducedMotion ? 0 : PROJECTION_CAMERA_MS,
    targetZoom,
  });
}

// ---------------------------------------------------------------------------
// Layer toggles (current model): one map, independent layers.
//
// The earlier exclusive modes forced a choice between aircraft and vessels
// and made the events base layer look like a mode of its own. Ka asked for
// one map where each indicator is a layer that can be switched on or off,
// so events/aircraft/vessels are now independent toggles that can all be
// visible at once. resolveMapModeLayers above is kept for compatibility.
// ---------------------------------------------------------------------------

/**
 * Normalise raw toggle state. Events default on; traffic layers default
 * off and are only enabled by an explicit true, so a feed is never
 * requested for a layer nobody switched on.
 */
export function resolveMapLayerToggles(toggles = {}) {
  return Object.freeze({
    showEvents: toggles?.events !== false,
    showAircraft: toggles?.aircraft === true,
    showVessels: toggles?.vessels === true,
  });
}

/**
 * Camera for the toggle model: framing the Baltic AIS coverage happens
 * only while the vessel layer is on (its data exists nowhere else);
 * every other combination keeps the caller's region camera unchanged.
 */
export function resolveLayerCamera(toggles, fallback) {
  return resolveMapLayerToggles(toggles).showVessels ? VESSEL_COVERAGE_VIEW : fallback;
}
