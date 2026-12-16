import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';
import { getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private', Vary: 'Cookie' } });
}

function safeText(value: unknown, maxLength: number) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

/** Store a private catalogue draft using the app-wide Pi session. */
export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return reply({ ok: false, error: 'Same-origin request required.' }, 403);
  }

  const identity = await getPiRequestIdentity(request);
  if (!identity) return reply({ ok: false, error: 'Sign in with Pi once from the app header to save a private draft.' }, 401);

  const parsed = await readBoundedJsonObject(request, 4096);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);

  const catalogTemplateId = safeText(parsed.value.catalogTemplateId, 128);
  const catalogKey = safeText(parsed.value.catalogKey, 128);
  const catalogKind = safeText(parsed.value.catalogKind, 64);
  const instanceName = safeText(parsed.value.instanceName, 80);
  const requestId = safeText(parsed.value.requestId, 64);

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) ||
      !catalogTemplateId || !/^[a-z0-9._-]+$/i.test(catalogKey) ||
      !['smart_contract_agent', 'smart_contract', 'ai_agent'].includes(catalogKind) ||
      instanceName.length < 2) {
    return reply({ ok: false, error: 'A valid catalogue draft request is required.' }, 400);
  }

  const base = getSupabaseServerUrl();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  if (!base || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) || publishableKey.length < 20) {
    return reply({ ok: false, error: 'The private draft service is not configured.' }, 503);
  }

  try {
    const response = await fetch(base.replace(/\/$/, '') + '/functions/v1/agent-workbench', {
      method: 'POST',
      headers: {
        apikey: publishableKey,
        Authorization: 'Bearer ' + identity.accessToken,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        action: 'catalog_install_draft',
        catalogTemplateId,
        catalogKey,
        catalogKind,
        requestId,
        instanceName,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload || payload.ok !== true) {
      const message = typeof payload?.error === 'string' ? payload.error.slice(0, 240) : 'The private catalogue draft could not be saved.';
      return reply({ ok: false, error: message }, response.status >= 400 && response.status < 500 ? response.status : 502);
    }
    return reply({ ok: true, draft: payload.draft ?? null });
  } catch {
    return reply({ ok: false, error: 'The private draft service is temporarily unavailable.' }, 503);
  }
}
