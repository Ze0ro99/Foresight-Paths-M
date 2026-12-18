import { NextResponse } from 'next/server';
import { createPiSupabaseJwks } from '@/lib/pi-supabase-oidc.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const privateKey = process.env.PI_SUPABASE_OIDC_PRIVATE_KEY || '';
    return NextResponse.json(createPiSupabaseJwks({ privateKey }), {
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=60',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'The Pi identity signing key is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
