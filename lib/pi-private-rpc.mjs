import {
  getSupabaseServerHeaders,
  getSupabaseServerKey,
  getSupabaseServerKeyKind,
  getSupabaseServerUrl,
} from './supabase-server-headers.mjs';

export async function callPiPrivateRpc(name, args, fetchImpl = fetch) {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{2,100}$/.test(name)) {
    throw new Error('Invalid private Pi RPC name.');
  }
  const base = getSupabaseServerUrl();
  const key = getSupabaseServerKey();
  const kind = getSupabaseServerKeyKind(key);
  if (!base || !key || (kind !== 'secret_key' && kind !== 'legacy_service_role_jwt')) {
    throw new Error('The private Pi service is not configured.');
  }
  let response;
  try {
    response = await fetchImpl(`${base.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        ...getSupabaseServerHeaders(key),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(args),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error('The private Pi service could not be reached.');
  }
  if (!response.ok) throw new Error('The private Pi service rejected the request.');
  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('The private Pi service returned an invalid response.');
  }
  return payload;
}
