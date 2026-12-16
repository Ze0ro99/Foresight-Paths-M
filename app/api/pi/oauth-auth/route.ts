import { NextRequest, NextResponse } from 'next/server';
import { verifyPiOAuthAccessToken, PiOAuthAuthError } from '@/lib/pi-oauth-auth.mjs';
import {
  PI_APP_SESSION_COOKIE,
  PI_APP_SESSION_TTL_SECONDS,
  PI_OAUTH_SESSION_COOKIE,
  sealPiAppStudioSession,
} from '@/lib/pi-appstudio-session.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function noStore(response: NextResponse) {
  response.headers.set('Cache-Control', 'no-store, private');
  response.headers.set('Vary', 'Cookie');
  return response;
}

function clearLegacyCookie(response: NextResponse) {
  response.cookies.set(PI_OAUTH_SESSION_COOKIE, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  });
  return response;
}

/** Compatibility endpoint for older OAuth callers; all sessions now use one app cookie. */
export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return noStore(NextResponse.json({ error: 'Same-origin authentication is required.' }, { status: 403 }));
  }

  const secret = process.env.PI_APP_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    return noStore(NextResponse.json({ error: 'App session encryption is not configured.' }, { status: 503 }));
  }

  let body: { accessToken?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 12000) return noStore(NextResponse.json({ error: 'Authentication request is too large.' }, { status: 413 }));
    body = JSON.parse(raw);
  } catch {
    return noStore(NextResponse.json({ error: 'A valid JSON body is required.' }, { status: 400 }));
  }

  try {
    const identity = await verifyPiOAuthAccessToken(body.accessToken);
    const encryptedSession = sealPiAppStudioSession(identity, secret, Date.now(), PI_APP_SESSION_TTL_SECONDS);
    const response = NextResponse.json({
      authenticated: true,
      user: identity.user,
      scopes: identity.scopes ?? ['username'],
    });
    response.cookies.set(PI_APP_SESSION_COOKIE, encryptedSession, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: PI_APP_SESSION_TTL_SECONDS,
    });
    clearLegacyCookie(response);
    return noStore(response);
  } catch (error) {
    const status = error instanceof PiOAuthAuthError ? error.status : 502;
    return noStore(NextResponse.json({
      authenticated: false,
      error: error instanceof Error ? error.message : 'Pi OAuth sign-in failed.',
    }, { status }));
  }
}

/** Session reads and migration are handled by the canonical /api/pi/auth endpoint. */
export async function GET(req: NextRequest) {
  const target = new URL('/api/pi/auth', req.url);
  const response = await fetch(target, {
    method: 'GET',
    headers: { cookie: req.headers.get('cookie') || '' },
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => ({ authenticated: false }));
  return noStore(NextResponse.json(payload, { status: response.status }));
}

/** Log out of the application-wide Pi session. */
export async function DELETE(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return noStore(NextResponse.json({ error: 'Same-origin logout is required.' }, { status: 403 }));
  }
  const response = NextResponse.json({ authenticated: false });
  for (const name of [PI_APP_SESSION_COOKIE, PI_OAUTH_SESSION_COOKIE]) {
    response.cookies.set(name, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 0,
    });
  }
  return noStore(response);
}
