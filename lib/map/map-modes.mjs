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
