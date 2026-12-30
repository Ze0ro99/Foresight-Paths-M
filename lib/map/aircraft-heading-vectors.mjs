const MAX_AIRCRAFT_HEADING_VECTORS = 400;
const DEFAULT_SPEED_KNOTS = 240;
const EARTH_RADIUS_KM = 6371.0088;
const HORIZON_MINUTES = 2;
const MAX_VECTOR_DISTANCE_KM = 40;

function finiteNumber(value) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function wrapLongitude(value) {
  return ((value + 540) % 360) - 180;
}

/**
 * Project a short two-minute heading indicator from one public ADS-B snapshot.
 * This is deliberately not a filed route, flight plan, ETA or destination.
 *
 * @param {{id:string,lat:number,lng:number,track:number,speedKnots:number|null}} point
 * @returns {null | {type:'Feature',geometry:{type:'LineString'|'MultiLineString',coordinates:any},properties:{id:string,layer:'aircraft-heading',name:string,status:'projected',capacityTbps:number,horizonMinutes:number,speedEstimated:boolean}}}
 */
export function buildAircraftHeadingVector(point) {
  if (!point || typeof point !== 'object') return null;

  const lat = finiteNumber(point.lat);
  const lng = finiteNumber(point.lng);
  const track = finiteNumber(point.track);
  const rawSpeed = point.speedKnots === null || point.speedKnots === undefined
    ? null
    : finiteNumber(point.speedKnots);

  if (
    lat === null || lng === null || track === null ||
    lat < -85 || lat > 85 || lng < -180 || lng > 180 ||
    track < 0 || track > 360
  ) return null;

  const speedEstimated = rawSpeed === null;
  const speedKnots = speedEstimated ? DEFAULT_SPEED_KNOTS : rawSpeed;
  // Do not project stationary/ground aircraft or impossible provider values.
  if (speedKnots < 30 || speedKnots > 900) return null;

  const distanceKm = Math.min(
    MAX_VECTOR_DISTANCE_KM,
    speedKnots * 1.852 * (HORIZON_MINUTES / 60),
  );
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return null;

  const angularDistance = distanceKm / EARTH_RADIUS_KM;
  const bearing = ((track === 360 ? 0 : track) * Math.PI) / 180;
  const latitude1 = (lat * Math.PI) / 180;
  const longitude1 = (lng * Math.PI) / 180;

  const latitude2 = Math.asin(
    Math.sin(latitude1) * Math.cos(angularDistance) +
    Math.cos(latitude1) * Math.sin(angularDistance) * Math.cos(bearing),
  );
  const longitude2 = longitude1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latitude1),
    Math.cos(angularDistance) - Math.sin(latitude1) * Math.sin(latitude2),
  );

  const endLat = (latitude2 * 180) / Math.PI;
  const endLng = wrapLongitude((longitude2 * 180) / Math.PI);
  let geometry;

  // Split the short line at the antimeridian so the map does not draw a
  // misleading segment across the entire world.
  if (Math.abs(endLng - lng) > 180) {
    const adjustedEndLng = endLng > 0 ? endLng - 360 : endLng + 360;
    const boundary = lng >= 0 ? 180 : -180;
    const ratio = (boundary - lng) / (adjustedEndLng - lng);
    const crossingLat = lat + (endLat - lat) * ratio;
    const oppositeBoundary = boundary === 180 ? -180 : 180;
    geometry = {
      type: 'MultiLineString',
      coordinates: [
        [[lng, lat], [boundary, crossingLat]],
        [[oppositeBoundary, crossingLat], [endLng, endLat]],
      ],
    };
  } else {
    geometry = {
      type: 'LineString',
      coordinates: [[lng, lat], [endLng, endLat]],
    };
  }

  return {
    type: 'Feature',
    geometry,
    properties: {
      id: 'heading-' + String(point.id || 'aircraft'),
      layer: 'aircraft-heading',
      name: speedEstimated
        ? 'ADS-B 2-minute heading projection (estimated speed; not a filed route)'
        : 'ADS-B 2-minute heading projection (not a filed route)',
      status: 'projected',
      capacityTbps: 0,
      horizonMinutes: HORIZON_MINUTES,
      speedEstimated,
    },
  };
}

/**
 * @param {Array<{id:string,lat:number,lng:number,track:number,speedKnots:number|null}>} points
 */
export function buildAircraftHeadingVectorFeatures(points) {
  if (!Array.isArray(points)) return [];
  return points
    .slice(0, MAX_AIRCRAFT_HEADING_VECTORS)
    .map(buildAircraftHeadingVector)
    .filter(Boolean);
}

export const AIRCRAFT_HEADING_VECTOR_LIMITS = Object.freeze({
  maxVectors: MAX_AIRCRAFT_HEADING_VECTORS,
  horizonMinutes: HORIZON_MINUTES,
  maximumDistanceKm: MAX_VECTOR_DISTANCE_KM,
  defaultEstimatedSpeedKnots: DEFAULT_SPEED_KNOTS,
});
