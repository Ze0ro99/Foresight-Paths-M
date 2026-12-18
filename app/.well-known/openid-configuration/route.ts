import { NextRequest, NextResponse } from 'next/server';
import { createPiSupabaseOidcDiscovery, getPiSupabaseOidcIssuer } from '@/lib/pi-supabase-oidc.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const issuer = getPiSupabaseOidcIssuer({
      requestOrigin: request.nextUrl.origin,
      configuredIssuer: process.env.PI_SUPABASE_OIDC_ISSUER,
    });
    return NextResponse.json(createPiSupabaseOidcDiscovery({ issuer }), {
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=60',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'The Pi identity issuer is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
