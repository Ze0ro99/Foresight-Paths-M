import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { registerPiReferralUser, getPiReferralDashboard, isValidPiReferralCode } from '@/lib/pi-referrals.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

/** Private referral dashboard for the currently verified Pioneer only. */
export async function GET(request: NextRequest) {
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ authenticated: false, error: 'Sign in with Pi to view referral rewards.' }, 401);
    const uid = identity.user.uid;
    const dashboard = await getPiReferralDashboard(uid);
    if (typeof dashboard.referralCode !== 'string') {
      return reply({ authenticated: true, enrolled: false, error: 'Referral enrollment is not available yet.' }, 409);
    }
    return reply({ authenticated: true, enrolled: true, ...dashboard });
  } catch {
    return reply({ authenticated: false, error: 'Referral information is temporarily unavailable.' }, 503);
  }
}

/** Enrollment is allowed only after a fresh server-side Pi Platform identity check. */
export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return reply({ ok: false, error: 'Same-origin enrollment is required.' }, 403);
  }

  const parsed = await readBoundedJsonObject(request, 1024);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);

  const rawCode = parsed.value.referralCode;
  if (rawCode !== undefined && rawCode !== null && rawCode !== '') {
    if (typeof rawCode !== 'string' || !isValidPiReferralCode(rawCode)) {
      return reply({ ok: false, referralStatus: 'invalid_code', error: 'The referral code is invalid.' }, 400);
    }
  }

  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'A verified Pi sign-in session is required.' }, 401);
    const uid = identity.user.uid;

    const registration = await registerPiReferralUser({
      uid,
      referralCode: typeof rawCode === 'string' ? rawCode : null,
    });
    return reply({
      ok: registration.ok === true,
      referralStatus: registration.referral_status ?? 'unavailable',
      referralCode: registration.referral_code ?? null,
      qualifiedReferrals: registration.qualified_referrals ?? 0,
      rewardsGrantedNow: registration.awards_granted_now ?? 0,
    });
  } catch {
    return reply({ ok: false, error: 'Referral enrollment could not be saved. Please retry.' }, 503);
  }
}
