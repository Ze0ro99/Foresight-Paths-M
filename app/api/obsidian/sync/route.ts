import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';
import {
  getSupabaseServerHeaders,
  getSupabaseServerKey,
  getSupabaseServerKeyKind,
  getSupabaseServerUrl,
} from '@/lib/supabase-server-headers.mjs';
import { validateEncryptedVaultEnvelope } from '@/lib/obsidian/cloud-vault-crypto.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TABLE = 'pioneer_vault_syncs';
const MAX_REQUEST_BYTES = 1_450_000;
const MAX_RESPONSE_BYTES = 1_500_000;

type SyncRow = {
  revision: number | string;
  envelope: unknown;
  updated_at: string;
};

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store, private', Vary: 'Cookie, Origin' },
  });
}

function isCloudSyncEnabled() {
  return process.env.PI_OBSIDIAN_CLOUD_SYNC_ENABLED === 'true';
}

function cloudSyncDisabled() {
  return reply({
    ok: false,
    enabled: false,
    status: 'disabled',
    code: 'OBSIDIAN_CLOUD_SYNC_DISABLED',
  }, 503);
}

function hasSameOrigin(request: NextRequest, requireOrigin: boolean) {
  const origin = request.headers.get('origin');
  if (!origin) return !requireOrigin;
  return origin === request.nextUrl.origin;
}

function getPrivateSupabaseConfig() {
  const url = getSupabaseServerUrl();
  const key = getSupabaseServerKey();
  const keyKind = getSupabaseServerKeyKind(key);
  if (!url || !key || keyKind !== 'secret_key') return null;
  return { url, headers: getSupabaseServerHeaders(key) };
}

function buildTableUrl(baseUrl: string, filters: Record<string, string>) {
  const url = new URL('/rest/v1/' + TABLE, baseUrl);
  for (const [key, value] of Object.entries(filters)) url.searchParams.set(key, value);
  return url.toString();
}

async function readJsonResponse(response: Response) {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength !== null) {
    if (!/^\\d+$/.test(declaredLength.trim()) || Number(declaredLength) > MAX_RESPONSE_BYTES) {
      throw new Error('vault_response_too_large');
    }
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    throw new Error('vault_response_invalid');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw new Error('vault_response_invalid');
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error('vault_response_too_large');
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* response stream already released */ }
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let raw: string;
  try {
    raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('vault_response_invalid');
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('vault_response_invalid');
  }
}

async function readOwnedRow(baseUrl: string, headers: Record<string, string>, uid: string) {
  const url = buildTableUrl(baseUrl, {
    select: 'revision,envelope,updated_at',
    owner_pi_uid: 'eq.' + uid,
    limit: '1',
  });
  const response = await fetch(url, {
    method: 'GET',
    headers: { ...headers, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error('vault_read_failed');
  const rows = await readJsonResponse(response);
  if (!Array.isArray(rows) || rows.length > 1) throw new Error('vault_response_invalid');
  return (rows[0] ?? null) as SyncRow | null;
}

function parseRevision(value: unknown, allowZero = false) {
  const revision = typeof value === 'number' ? value : Number(value);
  const minimum = allowZero ? 0 : 1;
  if (!Number.isSafeInteger(revision) || revision < minimum || revision > Number.MAX_SAFE_INTEGER) return null;
  return revision;
}

async function getSync(request: NextRequest) {
  if (!isCloudSyncEnabled()) return cloudSyncDisabled();
  if (!hasSameOrigin(request, false)) return reply({ ok: false, error: 'Same-origin access is required.' }, 403);
  const identity = await getPiRequestIdentity(request);
  if (!identity) return reply({ ok: false, error: 'Sign in with Pi to access your private vault copy.' }, 401);
  const config = getPrivateSupabaseConfig();
  if (!config) return reply({ ok: false, error: 'Encrypted cloud vault storage is not configured for this network.' }, 503);

  try {
    const row = await readOwnedRow(config.url, config.headers, identity.user.uid);
    if (!row) return reply({ ok: true, hasCloudCopy: false, revision: 0, updatedAt: null, envelope: null });
    const revision = parseRevision(row.revision);
    if (revision === null || typeof row.updated_at !== 'string' || !Number.isFinite(Date.parse(row.updated_at))) {
      throw new Error('vault_response_invalid');
    }
    const envelope = validateEncryptedVaultEnvelope(row.envelope);
    return reply({
      ok: true,
      hasCloudCopy: true,
      revision,
      updatedAt: new Date(row.updated_at).toISOString(),
      envelope,
    });
  } catch {
    return reply({ ok: false, error: 'The encrypted cloud copy is temporarily unavailable.' }, 503);
  }
}

async function putSync(request: NextRequest) {
  if (!isCloudSyncEnabled()) return cloudSyncDisabled();
  if (!hasSameOrigin(request, true)) return reply({ ok: false, error: 'Same-origin access is required.' }, 403);
  const parsed = await readBoundedJsonObject(request, MAX_REQUEST_BYTES);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  const keys = Object.keys(parsed.value).sort();
  if (keys.length !== 2 || keys[0] !== 'envelope' || keys[1] !== 'expectedRevision') {
    return reply({ ok: false, error: 'Only an encrypted envelope and its expected revision are accepted.' }, 400);
  }
  const expectedRevision = parseRevision(parsed.value.expectedRevision, true);
  if (expectedRevision === null) return reply({ ok: false, error: 'The cloud revision is invalid.' }, 400);
  let envelope;
  try {
    envelope = validateEncryptedVaultEnvelope(parsed.value.envelope);
  } catch {
    return reply({ ok: false, error: 'The encrypted vault envelope is invalid.' }, 400);
  }

  const identity = await getPiRequestIdentity(request);
  if (!identity) return reply({ ok: false, error: 'Sign in with Pi to save your private vault copy.' }, 401);
  const config = getPrivateSupabaseConfig();
  if (!config) return reply({ ok: false, error: 'Encrypted cloud vault storage is not configured for this network.' }, 503);
  const now = new Date().toISOString();

  try {
    if (expectedRevision === 0) {
      const url = buildTableUrl(config.url, { on_conflict: 'owner_pi_uid' });
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          ...config.headers,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Prefer: 'resolution=ignore-duplicates,return=representation',
        },
        body: JSON.stringify({
          owner_pi_uid: identity.user.uid,
          revision: 1,
          envelope,
          created_at: now,
          updated_at: now,
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) throw new Error('vault_write_failed');
      const rows = await readJsonResponse(response);
      if (!Array.isArray(rows) || rows.length !== 1) {
        return reply({ ok: false, error: 'A newer cloud copy already exists. Check its revision before uploading again.' }, 409);
      }
      return reply({ ok: true, revision: 1, updatedAt: rows[0].updated_at });
    }

    if (expectedRevision >= Number.MAX_SAFE_INTEGER) {
      return reply({ ok: false, error: 'The cloud revision has reached its supported limit. Export the vault and start a new cloud copy.' }, 409);
    }
    const url = buildTableUrl(config.url, {
      owner_pi_uid: 'eq.' + identity.user.uid,
      revision: 'eq.' + expectedRevision,
    });
    const response = await fetch(url, {
      method: 'PATCH',
      headers: {
        ...config.headers,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ revision: expectedRevision + 1, envelope, updated_at: now }),
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw new Error('vault_write_failed');
    const rows = await readJsonResponse(response);
    if (!Array.isArray(rows) || rows.length !== 1) {
      return reply({ ok: false, error: 'The cloud copy changed on another device. Check its revision and retry.' }, 409);
    }
    return reply({ ok: true, revision: expectedRevision + 1, updatedAt: rows[0].updated_at });
  } catch {
    return reply({ ok: false, error: 'The encrypted cloud copy could not be saved. Your local vault is unchanged.' }, 503);
  }
}

async function deleteSync(request: NextRequest) {
  if (!isCloudSyncEnabled()) return cloudSyncDisabled();
  if (!hasSameOrigin(request, true)) return reply({ ok: false, error: 'Same-origin access is required.' }, 403);
  const parsed = await readBoundedJsonObject(request, 1024);
  if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
  if (Object.keys(parsed.value).length !== 1 || !Object.hasOwn(parsed.value, 'expectedRevision')) {
    return reply({ ok: false, error: 'The expected cloud revision is required.' }, 400);
  }
  const expectedRevision = parseRevision(parsed.value.expectedRevision);
  if (expectedRevision === null) return reply({ ok: false, error: 'The cloud revision is invalid.' }, 400);
  const identity = await getPiRequestIdentity(request);
  if (!identity) return reply({ ok: false, error: 'Sign in with Pi to remove your private vault copy.' }, 401);
  const config = getPrivateSupabaseConfig();
  if (!config) return reply({ ok: false, error: 'Encrypted cloud vault storage is not configured for this network.' }, 503);

  try {
    const url = buildTableUrl(config.url, {
      owner_pi_uid: 'eq.' + identity.user.uid,
      revision: 'eq.' + expectedRevision,
    });
    const response = await fetch(url, {
      method: 'DELETE',
      headers: { ...config.headers, Accept: 'application/json', Prefer: 'return=representation' },
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw new Error('vault_delete_failed');
    const rows = await readJsonResponse(response);
    if (!Array.isArray(rows) || rows.length !== 1) {
      return reply({ ok: false, error: 'The cloud copy changed on another device. Refresh its status before deleting.' }, 409);
    }
    return reply({ ok: true, deleted: true });
  } catch {
    return reply({ ok: false, error: 'The encrypted cloud copy could not be removed.' }, 503);
  }
}

export async function GET(request: NextRequest) {
  return getSync(request);
}

export async function PUT(request: NextRequest) {
  return putSync(request);
}

export async function DELETE(request: NextRequest) {
  return deleteSync(request);
}
