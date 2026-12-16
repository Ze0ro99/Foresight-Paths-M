import { NextRequest, NextResponse } from 'next/server';
import { exchangePiAccessToken, PiAppStudioAuthError } from '@/lib/pi-appstudio-auth.mjs';
import {
  openPiAppStudioSession,
  readPiAppStudioSessionCookies,
  PI_APP_SESSION_COOKIE,
  PI_APP_SESSION_TTL_SECONDS,
  PI_OAUTH_SESSION_COOKIE,
  sealPiAppStudioSession,
} from '@/lib/pi-appstudio-session.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function hasSameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  return Boolean(origin && origin === req.nextUrl.origin);
}

function noStore(response: NextResponse) {
  response.headers.set('Cache-Control', 'no-store, private');
  response.headers.set('Vary', 'Cookie');
  return response;
}

function clearCookies(response: NextResponse) {
  for (const name of [PI_APP_SESSION_COOKIE, PI_OAUTH_SESSION_COOKIE]) {
    response.cookies.set(name, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 0,
    });
  }
  return response;
}

export async function GET(req: NextRequest) {
  const secret = process.env.PI_APP_SESSION_SECRET || '';
  if (secret.length < 32) {
    return noStore(NextResponse.json({ authenticated: false, error: 'App session encryption is not configured.' }, { status: 503 }));
  }

  const stored = readPiAppStudioSessionCookies(
    req.cookies.get(PI_APP_SESSION_COOKIE)?.value,
    req.cookies.get(PI_OAUTH_SESSION_COOKIE)?.value,
    secret,
  );
  if (!stored) return noStore(NextResponse.json({ authenticated: false }, { status: 401 }));

  try {
    const verified = await exchangePiAccessToken(stored.session.sessionToken);
    if (verified.user.uid !== stored.session.uid) {
      return clearCookies(noStore(NextResponse.json({ authenticated: false, error: 'Pi session identity changed.' }, { status: 401 })));
    }

    const response = NextResponse.json({
      authenticated: true,
      user: verified.user,
      scopes: verified.scopes,
      expiresAt: stored.session.expiresAt,
    });

    // Migrate legacy OAuth sessions into the one application-wide cookie.
    if (stored.source === 'legacy_oauth') {
      const remainingSeconds = Math.max(1, stored.session.expiresAt - Math.floor(Date.now() / 1000));
      response.cookies.set(PI_APP_SESSION_COOKIE, stored.encryptedCookie, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: remainingSeconds,
      });
      response.cookies.set(PI_OAUTH_SESSION_COOKIE, '', {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: 0,
      });
    }

    return noStore(response);
  } catch {
    return clearCookies(noStore(NextResponse.json({ authenticated: false, error: 'Pi session could not be verified.' }, { status: 401 })));
  }
}

export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) {
    return noStore(NextResponse.json({ error: 'Same-origin authentication is required.' }, { status: 403 }));
  }

  const secret = process.env.PI_APP_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    return noStore(NextResponse.json({ error: 'App session encryption is not configured.' }, { status: 503 }));
  }

  let body: { accessToken?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 12000) {
      return noStore(NextResponse.json({ error: 'Authentication request is too large.' }, { status: 413 }));
    }
    body = JSON.parse(raw);
  } catch {
    return noStore(NextResponse.json({ error: 'A valid JSON body is required.' }, { status: 400 }));
  }

  // Browser-supplied uid and username are ignored. Pi Platform establishes identity.
  try {
    const verified = await exchangePiAccessToken(body.accessToken);
    const encryptedSession = sealPiAppStudioSession(verified, secret);
    if (encryptedSession.length > 3800) {
      return noStore(NextResponse.json({ error: 'Pi session is too large for a secure browser cookie.' }, { status: 502 }));
    }

    const response = NextResponse.json({
      authenticated: true,
      user: verified.user,
      scopes: verified.scopes,
    });
    response.cookies.set(PI_APP_SESSION_COOKIE, encryptedSession, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: PI_APP_SESSION_TTL_SECONDS,
    });
    response.cookies.set(PI_OAUTH_SESSION_COOKIE, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 0,
    });
    return noStore(response);
  } catch (error) {
    const status = error instanceof PiAppStudioAuthError ? error.status : 502;
    return noStore(NextResponse.json({
      authenticated: false,
      error: error instanceof Error ? error.message : 'Pi authentication failed.',
    }, { status }));
  }
}

export async function DELETE(req: NextRequest) {
  if (!hasSameOrigin(req)) {
    return noStore(NextResponse.json({ error: 'Same-origin logout is required.' }, { status: 403 }));
  }
  return clearCookies(noStore(NextResponse.json({ authenticated: false })));
}
