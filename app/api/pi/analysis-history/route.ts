import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { getPiMonthlyEntitlement } from '@/lib/pi-monthly-entitlement.mjs';
import { listPiAnalysisHistory } from '@/lib/pi-private-analysis-history.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

export async function GET(req: NextRequest) {
  const identity = await getPiRequestIdentity(req);
  if (!identity) {
    return NextResponse.json({ ok: false, error: 'Sign in with Pi Browser to view your private analysis history.' }, {
      status: 401,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const uid = identity.user.uid;

  const entitlement = await getPiMonthlyEntitlement(uid);
  if (entitlement.status === 'ledger_unavailable') {
    return NextResponse.json({ ok: false, error: 'The secure subscription ledger is unavailable.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  if (!entitlement.active) {
    return NextResponse.json({ ok: false, error: 'An active Pro subscription is required to view private analysis history.' }, {
      status: 402,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const rawLimit = req.nextUrl.searchParams.get('limit');
  const limit = rawLimit === null ? 20 : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    return NextResponse.json({ ok: false, error: 'History limit must be between 1 and 50.' }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const result = await listPiAnalysisHistory({ uid, limit });
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: 'Private analysis history is temporarily unavailable.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  return NextResponse.json({
    ok: true,
    access: 'active_pi_entitlement',
    retentionDays: 30,
    snapshots: result.snapshots,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
