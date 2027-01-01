import { AFRICA_COUNTRY_BOUNDARIES } from '../africa-country-boundaries.mjs';

/**
 * Phase 29d — black-map fix.
 *
 * Root causes found on the phone (4G, ordinary browser):
 * 1. The previous basemap was a remote style URL whose background is
 *    rgb(12,12,12) and water rgb(27,27,29): even when it loaded, land and
 *    sea were nearly indistinguishable black, and while its heavy vector
 *    tiles (a single z2 tile is ~0.7 MB gzipped) were still in flight the
 *    whole map — globe included — was a black rectangle.
 * 2. Every overlay (events, aircraft, vessels) was installed only inside
 *    `style.load`, so a slow/failed remote style also hid data that had
 *    already arrived from our own API.
 * 3. Overlay symbol layers requested the "Open Sans Bold" fontstack,
 *    which the tile host does not serve (404), and every map error set a
 *    tile warning that was never cleared — a permanent warning.
 *
 * Fix: the style is built locally and inline. It always contains a
 * visible ocean background plus local land geometry that is already in
 * this repository (continent silhouettes below, and the Natural Earth
 * public-domain Africa boundaries), so continents and every data point
 * render immediately with zero network. OpenFreeMap/OpenMapTiles vector
 * tiles (free, attribution below) only *enhance* the map — coastlines,
 * borders, roads, place labels — when they arrive. If they never arrive,
 * the map stays readable and the warning is honest and temporary.
 */

export const OPENFREEMAP_TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
export const OPENFREEMAP_GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
// The only fontstack the tile host actually serves for our labels.
// ("Open Sans Bold" 404s there and produced a permanent tile warning.)
export const BASEMAP_LABEL_FONT = 'Noto Sans Regular';
export const BASEMAP_ATTRIBUTION =
  '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors · Natural Earth';

// Visible, phone-readable palette: ocean and land differ by far more
// than the old rgb(12) vs rgb(27) near-black pair.
export const BASEMAP_COLORS = Object.freeze({
  ocean: '#0B2239',
  land: '#1E3A4C',
  landOutline: '#4E86AC',
  africaLand: '#24465E',
  africaOutline: '#6FA3C4',
  water: '#0B2239',
  waterway: '#155E75',
  road: '#33566E',
  label: '#D7E6F2',
  labelHalo: '#0B2239',
  countryLabel: '#A9C6DA',
});

// World continental silhouettes in 1200x580 equirectangular coordinates.
// Shared by the classic SVG map and the local MapLibre land underlay so
// both fallbacks draw the same continents.
export const CLASSIC_MAP_W = 1200;
export const CLASSIC_MAP_H = 580;
export const CONTINENT_PATHS = Object.freeze([
  {
    id: 'north-america',
    d: 'M 94 88 L 186 70 L 288 74 L 354 98 L 390 135 L 354 172 L 342 204 L 318 230 L 294 256 L 266 268 L 246 248 L 222 232 L 192 212 L 162 172 L 115 138 Z',
  },
  {
    id: 'greenland',
    d: 'M 402 38 L 470 32 L 502 58 L 462 94 L 418 86 Z',
  },
  {
    id: 'south-america',
    d: 'M 314 278 L 378 280 L 442 312 L 470 352 L 438 412 L 398 474 L 370 515 L 350 505 L 342 438 L 326 372 L 302 324 Z',
  },
  {
    id: 'europe',
    d: 'M 558 86 L 624 70 L 690 78 L 710 118 L 682 154 L 650 163 L 614 166 L 583 159 L 562 135 Z',
  },
  {
    id: 'africa',
    // Simplified Natural-Earth-style continental outline in the shared equirectangular map space.
    // The extra vertices preserve the Gulf of Guinea, Sahel, Horn, Great Lakes and Cape outlines.
    d: 'M 545 234 L 550 243 L 547 246 L 550 258 L 563 263 L 567 274 L 573 274 L 590 274 L 603 270 L 607 270 L 610 277 L 630 277 L 637 293 L 640 306 L 643 316 L 657 361 L 667 400 L 681 410 L 695 398 L 707 383 L 717 345 L 733 309 L 740 274 L 770 251 L 743 254 L 733 241 L 730 238 L 720 219 L 710 190 L 683 184 L 633 171 L 600 171 L 580 177 L 568 192 L 557 210 Z',
  },
  {
    id: 'africa-islands',
    // Madagascar and nearby island groups are kept distinct from the mainland silhouette.
    d: 'M 760 326 L 769 340 L 767 366 L 759 389 L 750 379 L 752 353 Z M 522 235 L 526 237 L 524 241 Z M 790 236 L 794 238 L 792 241 Z',
  },
  {
    id: 'asia',
    d: 'M 706 78 L 828 65 L 984 70 L 1094 94 L 1122 136 L 1070 172 L 1026 196 L 994 236 L 942 256 L 894 270 L 852 256 L 802 252 L 754 232 L 714 194 L 698 139 Z',
  },
  {
    id: 'maritime-se-asia',
    d: 'M 922 280 L 962 276 L 986 298 L 946 308 Z M 1002 285 L 1042 288 L 1046 308 L 1006 304 Z',
  },
  {
    id: 'australia',
    d: 'M 970 358 L 1050 348 L 1099 377 L 1090 432 L 1027 444 L 974 418 Z',
  },
  {
    id: 'antarctica',
    d: 'M 140 544 L 380 532 L 680 536 L 980 530 L 1110 546 L 1110 572 L 140 572 Z',
  },
]);

/**
 * Convert one of the repository's simple M/L/Z equirectangular SVG paths
 * into GeoJSON polygon rings in [lng, lat]. Latitude is clamped to the
 * Web-Mercator limit so the globe/flat projections stay finite.
 */
export function svgPathToPolygonRings(path, width = CLASSIC_MAP_W, height = CLASSIC_MAP_H) {
  const rings = [];
  let ring = null;
  const tokens = String(path).match(/[MLZ]|-?\d+(?:\.\d+)?/g) || [];
  let command = null;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === 'M' || token === 'L' || token === 'Z') {
      command = token;
      if (token === 'M') {
        ring = [];
        rings.push(ring);
      }
      continue;
    }
    const x = Number(token);
    const y = Number(tokens[index + 1]);
    index += 1;
    if (!ring || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const lng = Math.max(-180, Math.min(180, (x / width) * 360 - 180));
    const lat = Math.max(-85, Math.min(85, 90 - (y / height) * 180));
    ring.push([Number(lng.toFixed(3)), Number(lat.toFixed(3))]);
    if (command === 'M') command = 'L';
  }
  return rings
    .filter((candidate) => candidate.length >= 3)
    .map((candidate) => {
      const first = candidate[0];
      const last = candidate[candidate.length - 1];
      return first[0] === last[0] && first[1] === last[1]
        ? candidate
        : [...candidate, first];
    });
}

function pathFeature(id, path) {
  const rings = svgPathToPolygonRings(path);
  if (!rings.length) return null;
  return {
    type: 'Feature',
    properties: { id },
    geometry: rings.length === 1
      ? { type: 'Polygon', coordinates: rings }
      : { type: 'MultiPolygon', coordinates: rings.map((ring) => [ring]) },
  };
}

/** Local land underlay: every continent, no network required. */
export function buildLocalLandGeoJson() {
  return {
    type: 'FeatureCollection',
    features: CONTINENT_PATHS
      .map((continent) => pathFeature(continent.id, continent.d))
      .filter(Boolean),
  };
}

/**
 * Local Africa country geometry (Natural Earth 5.1.1 1:50m Admin-0,
 * public domain; already vendored in this repository for the classic
 * map). Gives real borders in Africa even when tiles never arrive.
 */
export function buildLocalAfricaGeoJson() {
  return {
    type: 'FeatureCollection',
    features: AFRICA_COUNTRY_BOUNDARIES
      .map((country) => pathFeature(country.mapCode, country.path))
      .filter(Boolean),
  };
}

function placeLabelField(locale) {
  // Arabic place names when the UI is Arabic; the tile data carries
  // name:ar for most countries/cities. Fall back honestly to the
  // English/local name rather than showing nothing.
  return locale === 'ar'
    ? ['coalesce', ['get', 'name:ar'], ['get', 'name:en'], ['get', 'name']]
    : ['coalesce', ['get', 'name:en'], ['get', 'name']];
}

/**
 * Inline basemap style. Local layers come first and always render;
 * OpenMapTiles layers enhance. No sprite is referenced (icons we do
 * not use were another needless request/failure surface on 4G).
 */
export function buildBasemapStyle(locale = 'en') {
  const labelField = placeLabelField(locale);
  return {
    version: 8,
    name: 'Foresight local-first basemap',
    glyphs: OPENFREEMAP_GLYPHS_URL,
    sources: {
      'fp-local-land': { type: 'geojson', data: buildLocalLandGeoJson() },
      'fp-local-africa': { type: 'geojson', data: buildLocalAfricaGeoJson() },
      openmaptiles: {
        type: 'vector',
        url: OPENFREEMAP_TILEJSON_URL,
        attribution: BASEMAP_ATTRIBUTION,
      },
    },
    layers: [
      {
        id: 'fp-ocean-background',
        type: 'background',
        paint: { 'background-color': BASEMAP_COLORS.ocean },
      },
      {
        id: 'fp-local-land-fill',
        type: 'fill',
        source: 'fp-local-land',
        paint: { 'fill-color': BASEMAP_COLORS.land, 'fill-opacity': 1 },
      },
      {
        id: 'fp-local-africa-fill',
        type: 'fill',
        source: 'fp-local-africa',
        paint: { 'fill-color': BASEMAP_COLORS.africaLand, 'fill-opacity': 1 },
      },
      {
        id: 'fp-local-land-outline',
        type: 'line',
        source: 'fp-local-land',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': BASEMAP_COLORS.landOutline,
          'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.8, 4, 1.4, 8, 2],
          'line-opacity': 0.95,
        },
      },
      {
        id: 'fp-local-africa-outline',
        type: 'line',
        source: 'fp-local-africa',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': BASEMAP_COLORS.africaOutline,
          'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.4, 4, 0.8, 8, 1.2],
          'line-opacity': 0.85,
        },
      },
      // --- Enhancement layers (only when tiles arrive) ---
      {
        id: 'fp-tiles-water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        filter: ['all',
          ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
          ['!=', ['get', 'brunnel'], 'tunnel'],
        ],
        paint: { 'fill-color': BASEMAP_COLORS.water, 'fill-antialias': false },
      },
      {
        id: 'fp-tiles-landcover',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        maxzoom: 10,
        filter: ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
        paint: { 'fill-color': '#23465E', 'fill-opacity': 0.55 },
      },
      {
        id: 'fp-tiles-waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 4,
        paint: { 'line-color': BASEMAP_COLORS.waterway, 'line-width': 0.7, 'line-opacity': 0.8 },
      },
      {
        id: 'fp-tiles-roads',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 5,
        filter: ['all',
          ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
          ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], true, false],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': BASEMAP_COLORS.road,
          'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.4, 10, 1.6, 14, 3],
          'line-opacity': 0.75,
        },
      },
      {
        id: 'fp-tiles-country-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        maxzoom: 8,
        filter: ['all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['==', ['get', 'class'], 'country'],
        ],
        layout: {
          'text-field': labelField,
          'text-font': [BASEMAP_LABEL_FONT],
          'text-size': ['interpolate', ['linear'], ['zoom'], 0, 9, 4, 12, 7, 13],
          'text-max-width': 9,
        },
        paint: {
          'text-color': BASEMAP_COLORS.countryLabel,
          'text-halo-color': BASEMAP_COLORS.labelHalo,
          'text-halo-width': 1.2,
        },
      },
      {
        id: 'fp-tiles-city-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 4,
        maxzoom: 14,
        filter: ['all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['match', ['get', 'class'], ['city', 'town'], true, false],
        ],
        layout: {
          'text-field': labelField,
          'text-font': [BASEMAP_LABEL_FONT],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 9, 8, 11, 12, 13],
          'text-max-width': 9,
        },
        paint: {
          'text-color': BASEMAP_COLORS.label,
          'text-halo-color': BASEMAP_COLORS.labelHalo,
          'text-halo-width': 1.1,
        },
      },
    ],
  };
}

/**
 * Tile-health state machine (pure, unit-tested with simulated slow /
 * failing tiles). The warning is shown only while tile requests are
 * actually failing and clears as soon as tiles succeed again — it is
 * never permanent. Glyph/sprite hiccups do not raise the tile warning.
 * Retries are bounded so a dead provider is not hammered on 4G.
 */
export const TILE_RETRY_LIMIT = 2;
export const TILE_RETRY_DELAYS_MS = Object.freeze([6_000, 15_000]);

export function createTileHealth() {
  return {
    tileSuccesses: 0,
    tileErrors: 0,
    lastErrorAtMs: null,
    lastSuccessAtMs: null,
    retriesUsed: 0,
    warning: false,
  };
}

export function classifyMapError(event) {
  const message = String(event?.error?.message || event?.error || '');
  if (/glyph|font|sprite/i.test(message)) return 'glyph';
  if (event?.sourceId === 'openmaptiles' || event?.tile) return 'tile';
  if (/tile|source|fetch|network|load/i.test(message)) return 'tile';
  return 'other';
}

export function applyTileEvent(state, event, nowMs = Date.now()) {
  const next = { ...state };
  if (event?.type === 'tile-success') {
    next.tileSuccesses += 1;
    next.lastSuccessAtMs = nowMs;
    // Recovered: the warning must not outlive the failure.
    next.warning = false;
    return next;
  }
  if (event?.type === 'tile-error') {
    next.tileErrors += 1;
    next.lastErrorAtMs = nowMs;
    next.warning = true;
    return next;
  }
  if (event?.type === 'retry') {
    next.retriesUsed += 1;
    return next;
  }
  if (event?.type === 'idle') {
    // MapLibre idle = everything requested has settled. If tiles have
    // succeeded at least once, a stale warning is cleared.
    if (next.tileSuccesses > 0) next.warning = false;
    return next;
  }
  return next;
}

/**
 * Decide a bounded retry: only when no tile has ever succeeded (the
 * enhancement layer is entirely missing) and retries remain. The local
 * land + data points are already visible either way, so retrying is a
 * quiet background improvement, never a blocking spinner.
 */
export function nextTileRetryDelayMs(state, elapsedSinceStartMs) {
  if (state.tileSuccesses > 0) return null;
  if (state.retriesUsed >= TILE_RETRY_LIMIT) return null;
  const delay = TILE_RETRY_DELAYS_MS[state.retriesUsed];
  return elapsedSinceStartMs >= delay ? 0 : delay - elapsedSinceStartMs;
}
