import { exchangePiAccessToken } from './pi-appstudio-auth.mjs';
import {
  PI_APP_SESSION_COOKIE,
  PI_OAUTH_SESSION_COOKIE,
  readPiAppStudioSessionCookies,
} from './pi-appstudio-session.mjs';

function readRequestCookie(request, name) {
  const nextRequestCookie = request.cookies?.get?.(name)?.value;
  if (typeof nextRequestCookie === 'string' && nextRequestCookie) return nextRequestCookie;

  const header = request.headers.get('cookie') || '';
  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=');
    if (separator < 0 || pair.slice(0, separator).trim() !== name) continue;
    const raw = pair.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return '';
}

/**
 * Resolve a verified Pi identity for any same-origin service route.
 * Browser services use the HttpOnly application cookie; Bearer support remains
 * temporarily available for older clients during the migration.
 */
export async function getPiRequestIdentity(request) {
  const authorization = request.headers.get('authorization') || '';
  const bearerToken = authorization.match(/^Bearer\s+(\S{20,8192})$/i)?.[1] || '';
  const secret = process.env.PI_APP_SESSION_SECRET || '';
  const origin = request.headers.get('origin');

  let accessToken = bearerToken;
  let expectedUid = null;
  let source = bearerToken ? 'bearer' : 'cookie';

  if (!accessToken) {
    // Cookie-authenticated writes must carry a same-origin browser Origin.
    const expectedOrigin = new URL(request.url).origin;
    if (origin && origin !== expectedOrigin) return null;
    if (request.method !== 'GET' && origin !== expectedOrigin) return null;
    if (secret.length < 32) return null;
    const cookies = readPiAppStudioSessionCookies(
      readRequestCookie(request, PI_APP_SESSION_COOKIE),
      readRequestCookie(request, PI_OAUTH_SESSION_COOKIE),
      secret,
    );
    if (!cookies) return null;
    accessToken = cookies.session.sessionToken;
    expectedUid = cookies.session.uid;
    source = cookies.source;
  }

  try {
    const identity = await exchangePiAccessToken(accessToken);
    if (expectedUid && identity.user.uid !== expectedUid) return null;
    return { ...identity, accessToken, source };
  } catch {
    return null;
  }
}
