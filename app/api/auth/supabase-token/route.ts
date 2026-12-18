import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import {
  getPiSupabaseOidcIssuer,
  isPiCommunityModerator,
  signPiSupabaseAccessToken,
} from '@/lib/pi-supabase-oidc.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function noStore(response: NextResponse) {
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Vary', 'Cookie');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) {
    return noStore(NextResponse.json({ error: 'Same-origin token requests are required.' }, { status: 403 }));
  }

  const identity = await getPiRequestIdentity(request);
  if (!identity) {
    return noStore(NextResponse.json({ error: 'A verified Pi session is required.' }, { status: 401 }));
  }

  try {
    const privateKey = process.env.PI_SUPABASE_OIDC_PRIVATE_KEY || '';
    const issuer = getPiSupabaseOidcIssuer({
      requestOrigin: request.nextUrl.origin,
      configuredIssuer: process.env.PI_SUPABASE_OIDC_ISSUER,
    });
    const isModerator = isPiCommunityModerator(
      identity.user.uid,
      process.env.PI_COMMUNITY_MODERATOR_UIDS || '',
    );
    const token = signPiSupabaseAccessToken({
      identity,
      issuer,
      privateKey,
      isModerator,
      ttlSeconds: 300,
    });

    return noStore(NextResponse.json({
      accessToken: token.accessToken,
      tokenType: 'Bearer',
      expiresAt: token.expiresAt,
      expiresIn: 300,
    }));
  } catch {
    return noStore(NextResponse.json(
      { error: 'The Pi-to-Supabase identity bridge is not configured.' },
      { status: 503 },
    ));
  }
}
