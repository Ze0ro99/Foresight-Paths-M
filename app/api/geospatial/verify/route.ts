import { NextRequest, NextResponse } from 'next/server';
import { createMcpRateLimiter } from '@/lib/foresight-mcp.mjs';
import {
  buildGeoJsonFeatures,
  cleanSearchText,
  findNearbyEarthquakes,
  gradeMediaCorroboration,
  normalizeCoordinates,
  normalizeGdeltArticles,
} from '@/lib/geospatial-evidence.mjs';

export const dynamic = 'force-dynamic';
export const maxDuration = 20;

const MAX_BODY_BYTES = 8 * 1024;
const MAX_GDELT_BYTES = 512 * 1024;
const TIMEOUT_MS = 9000;
const consumeGeospatialRateLimit = createMcpRateLimiter({ maxRequests: 12, windowMs: 60_000 });

function json(payload: unknown, status = 200) {
  return NextResponse.json(payload, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

async function readBoundedJson(response: Response, maxBytes: number) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new Error('UPSTREAM_RESPONSE_TOO_LARGE');
  const raw = await response.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new Error('UPSTREAM_RESPONSE_TOO_LARGE');
  return JSON.parse(raw) as Record<string, unknown>;
}

export async function POST(request: NextRequest) {
  const forwardedFor = request.headers.get('x-forwarded-for') || '';
  const clientKey = forwardedFor.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
  const rateLimit = consumeGeospatialRateLimit(clientKey);
  if (!rateLimit.allowed) {
    return json({ error: 'RATE_LIMITED', retryAfterSeconds: rateLimit.retryAfterSeconds }, 429);
  }

  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return json({ error: 'REQUEST_TOO_LARGE' }, 413);

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'REQUEST_TOO_LARGE' }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'INVALID_REQUEST' }, 400);
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: 'INVALID_JSON' }, 400);
  }

  const title = cleanSearchText(body.title, 180);
  const location = cleanSearchText(body.location, 120);
  const eventType = cleanSearchText(body.eventType, 40).toLowerCase() || 'other';
  if (title.length < 4 || location.length < 2) return json({ error: 'TITLE_AND_LOCATION_REQUIRED' }, 400);
  const coordinates = body.latitude === undefined && body.longitude === undefined
    ? null
    : normalizeCoordinates(body.latitude as number | string, body.longitude as number | string);
  if ((body.latitude !== undefined || body.longitude !== undefined) && !coordinates) {
    return json({ error: 'INVALID_COORDINATES' }, 400);
  }

  const query = [title, location].join(' ').slice(0, 260);
  const params = new URLSearchParams({
    query,
    mode: 'ArtList',
    format: 'json',
    maxrecords: '12',
    sort: 'DateDesc',
    timespan: '3d',
  });

  let mediaArticles: ReturnType<typeof normalizeGdeltArticles> = [];
  let mediaStatus: 'ok' | 'unavailable' = 'unavailable';
  try {
    const response = await fetch('https://api.gdeltproject.org/api/v2/doc/doc?' + params.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: 300 },
    });
    if (response.ok) {
      const payload = await readBoundedJson(response, MAX_GDELT_BYTES);
      mediaArticles = normalizeGdeltArticles(payload.articles);
      mediaStatus = 'ok';
    }
  } catch {
    // An unavailable upstream is surfaced explicitly; never fabricate a fallback.
  }

  let earthquakeMatches: ReturnType<typeof findNearbyEarthquakes> = [];
  let usgsStatus: 'not_applicable' | 'ok' | 'unavailable' = 'not_applicable';
  if (eventType === 'earthquake' && coordinates) {
    try {
      const response = await fetch('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson', {
        headers: { Accept: 'application/geo+json, application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        next: { revalidate: 60 },
      });
      if (response.ok) {
        const payload = await readBoundedJson(response, 4 * 1024 * 1024);
        earthquakeMatches = findNearbyEarthquakes(payload.features, coordinates);
        usgsStatus = 'ok';
      } else {
        usgsStatus = 'unavailable';
      }
    } catch {
      usgsStatus = 'unavailable';
    }
  }

  const mediaEvidence = gradeMediaCorroboration(mediaArticles);
  const geoGrade = earthquakeMatches.length > 0 ? 'Documented' : 'Speculative';
  const geoExplanation = earthquakeMatches.length > 0
    ? 'USGS independently records one or more earthquakes within 75 km during the last 48 hours. This documents nearby seismic activity, not every detail of the submitted news claim.'
    : eventType === 'earthquake' && usgsStatus === 'ok'
      ? 'No matching USGS earthquake was found within 75 km in the last 48 hours. This does not rule out smaller, older, or differently located events.'
      : 'No independent geospatial source has confirmed the submitted location or event type.';

  const geojson = buildGeoJsonFeatures({ location, coordinates }, earthquakeMatches);

  const requiredSourceStatuses = [mediaStatus, ...(eventType === 'earthquake' && coordinates ? [usgsStatus] : [])];
  const availableSourceCount = requiredSourceStatuses.filter((status) => status === 'ok').length;
  const overallStatus = availableSourceCount === requiredSourceStatuses.length
    ? 'ok'
    : availableSourceCount > 0 ? 'partial' : 'unavailable';

  return json({
    status: overallStatus,
    generatedAt: new Date().toISOString(),
    query: { title, location, eventType, coordinates },
    location: {
      coordinates,
      provenance: coordinates ? 'user_supplied_unverified' : 'not_provided',
      note: coordinates
        ? 'Coordinates were supplied by the requester and have not been independently geocoded or verified.'
        : 'No coordinates were supplied. The service deliberately does not invent coordinates or call a public geocoder automatically.',
    },
    evidence: {
      media: { ...mediaEvidence, articles: mediaArticles },
      geospatial: { grade: geoGrade, explanation: geoExplanation, matches: earthquakeMatches },
    },
    sources: {
      gdelt: { status: mediaStatus, url: 'https://api.gdeltproject.org/api/v2/doc/doc' },
      usgs: { status: usgsStatus, url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson' },
      acled: { status: 'not_configured', note: 'Requires an approved myACLED account and API authentication.' },
      nasaFirms: { status: 'not_configured', note: 'Requires a server-side NASA FIRMS MAP_KEY.' },
      gdacs: { status: 'not_configured', note: 'Not yet connected to this verification endpoint.' },
    },
    map: {
      format: 'GeoJSON',
      data: geojson,
      layers: [
        { id: 'reported-location', label: 'Reported location', provenance: 'user supplied', verified: false },
        { id: 'usgs-earthquakes', label: 'USGS earthquakes', provenance: 'USGS', verified: true },
      ],
    },
    limitations: [
      'Media coverage is not independent confirmation; outlets may share syndicated or upstream reporting.',
      'A nearby hazard is contextual evidence, not proof of the entire news claim or causation.',
      'Documented applies only to the matched USGS seismic observation, not the submitted headline as a whole.',
      'Missing coordinates or unavailable sources remain explicitly unresolved.',
    ],
  });
}
