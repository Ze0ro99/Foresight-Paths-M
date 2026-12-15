import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { exchangePiAccessToken } from '@/lib/pi-appstudio-auth.mjs';
import { validatePublicUrlTarget, UrlInspectionError } from '@/lib/safe-url-inspector.mjs';
import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerKeyKind, getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';
import { getLinkInspectionRuntimeConfig } from '@/lib/pi-service-payments.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const PREFLIGHT_LIMIT = 20;
const PREFLIGHT_WINDOW_SECONDS = 60;

function reply(body: unknown, status = 200, headers?: HeadersInit) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private', ...headers } });
}

function getSupabaseConfig(env: Record<string, string | undefined>) {
  const base = getSupabaseServerUrl(env);
  const key = getSupabaseServerKey(env);
  const keyKind = getSupabaseServerKeyKind(key);
  if (!base || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) ||
      (keyKind !== 'secret_key' && keyKind !== 'legacy_service_role_jwt')) return null;
  return { base: base.replace(/\/$/, ''), key };
}

async function consumePreflightSlot(uid: string, env: Record<string, string | undefined>) {
  const config = getSupabaseConfig(env);
  if (!config) return null;
  const subjectHash = createHash('sha256').update('foresight-paths:url-preflight:v1:' + uid).digest('hex');
  try {
    const response = await fetch(config.base + '/rest/v1/rpc/consume_url_inspection_slot', {
      method: 'POST',
      headers: { ...getSupabaseServerHeaders(config.key), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        p_subject_hash: subjectHash,
        p_limit: PREFLIGHT_LIMIT,
        p_window_seconds: PREFLIGHT_WINDOW_SECONDS,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return null;
    const payload = await response.json().catch(() => null);
    const row = Array.isArray(payload) ? payload[0] : null;
    if (typeof row?.allowed !== 'boolean') return null;
    return {
      allowed: row.allowed,
      retryAfterSeconds: typeof row.retry_after_seconds === 'number'
        ? Math.max(1, Math.min(3600, Math.ceil(row.retry_after_seconds)))
        : PREFLIGHT_WINDOW_SECONDS,
    };
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S{20,8192})$/i)?.[1];
  if (!token) return reply({ ok: false, error: 'Sign in with Pi before validating an inspection target.' }, 401);
  const parsed = await readBoundedJsonObject(request, 4096);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  const url = typeof parsed.value.url === 'string' ? parsed.value.url.trim() : '';
  if (!url) return reply({ ok: false, error: 'Enter the public application URL you want to inspect.' }, 400);

  try {
    const runtimeConfig = getLinkInspectionRuntimeConfig();
    const identity = await exchangePiAccessToken(token);
    const slot = await consumePreflightSlot(identity.user.uid, runtimeConfig.env);
    if (!slot) return reply({ ok: false, error: 'The secure target-validation quota is unavailable. No target request was made.' }, 503);
    if (!slot.allowed) {
      return reply({ ok: false, error: 'Too many target validations. Please retry after the indicated interval.' }, 429, {
        'Retry-After': String(slot.retryAfterSeconds),
      });
    }
    const target = await validatePublicUrlTarget(url, { dnsTimeoutMs: 2500 });
    return reply({ ok: true, target });
  } catch (error) {
    if (error instanceof UrlInspectionError) {
      const clientErrors = new Set([
        'INVALID_URL', 'UNSUPPORTED_PROTOCOL', 'URL_CREDENTIALS_NOT_ALLOWED',
        'PORT_NOT_ALLOWED', 'LOCAL_HOSTNAME_NOT_ALLOWED', 'INVALID_HOSTNAME',
        'NON_PUBLIC_ADDRESS', 'DNS_NO_ADDRESS',
      ]);
      const status = clientErrors.has(error.code) ? 422 : error.code === 'DNS_TIMEOUT' ? 504 : 502;
      return reply({ ok: false, error: error.message }, status);
    }
    return reply({ ok: false, error: 'The target could not be validated safely. No HTTP request was made.' }, 502);
  }
}
