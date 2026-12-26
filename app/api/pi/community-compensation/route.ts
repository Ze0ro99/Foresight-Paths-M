import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import {
  confirmPiCommunityCompensationReferrer,
  getPiCommunityCompensationStatus,
  submitPiCommunityCompensationNominations,
} from '@/lib/pi-community-compensation.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
}

function isCommunityCompensationEnabled() {
  return process.env.PI_COMMUNITY_COMPENSATION_ENABLED === 'true';
}

export async function GET(request: NextRequest) {
  if (!isCommunityCompensationEnabled()) {
    return reply({ authenticated: false, enabled: false, status: 'disabled', campaignActive: false });
  }
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ authenticated: false }, 401);
    const status = await getPiCommunityCompensationStatus(identity.user.uid);
    return reply({ authenticated: true, ...status });
  } catch {
    return reply({ authenticated: false, error: 'Community campaign status is temporarily unavailable.' }, 503);
  }
}

export async function POST(request: NextRequest) {
  if (!isCommunityCompensationEnabled()) {
    return reply({ ok: false, enabled: false, status: 'disabled', error: 'Community compensation is not enabled on this network.' }, 503);
  }
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return reply({ ok: false, error: 'Same-origin campaign submission is required.' }, 403);
  }
  const parsed = await readBoundedJsonObject(request, 4096);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  try {
    const identity = await getPiRequestIdentity(request);
    if (!identity) return reply({ ok: false, error: 'A verified Pi sign-in session is required.' }, 401);
    const action = parsed.value.action;
    if (action === 'submit_nominations') {
      const result = await submitPiCommunityCompensationNominations({
        referrerUid: identity.user.uid,
        referredUids: parsed.value.referredUids as string[],
      });
      return reply(result, result.ok === true ? 200 : 422);
    }
    if (action === 'confirm_referrer') {
      const result = await confirmPiCommunityCompensationReferrer({
        referredUid: identity.user.uid,
        referrerUid: parsed.value.referrerUid as string,
      });
      return reply(result, result.ok === true ? 200 : 422);
    }
    return reply({ ok: false, error: 'Unsupported campaign action.' }, 400);
  } catch {
    return reply({ ok: false, error: 'The campaign could not be saved. No reward was granted; please retry.' }, 503);
  }
}
