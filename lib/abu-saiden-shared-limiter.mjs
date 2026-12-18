import { createHmac } from 'node:crypto';

export const ABU_SAIDEN_LIMITER_ORIGIN =
  'https://foresight-abu-saiden-limiter.kamelkadah910.workers.dev';
export const ABU_SAIDEN_LIMITER_PATH = '/v1/consume';

function hmac(secret, value) {
  return createHmac('sha256', secret).update(value, 'utf8').digest('hex');
}

export async function consumeSharedAbuSaidenRateLimit({
  uid,
  secret,
  url,
  fetchImpl = globalThis.fetch,
  nowMs = Date.now(),
} = {}) {
  if (typeof uid !== 'string' || !uid.trim() || uid.length > 160) {
    return { available: false, allowed: false, reason: 'identity_invalid' };
  }
  if (typeof secret !== 'string' || secret.length < 64) {
    return { available: false, allowed: false, reason: 'limiter_secret_missing' };
  }
  if (typeof fetchImpl !== 'function') {
    return { available: false, allowed: false, reason: 'fetch_unavailable' };
  }

  let endpoint;
  try {
    endpoint = new URL(url || '');
  } catch {
    return { available: false, allowed: false, reason: 'limiter_url_invalid' };
  }
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.origin !== ABU_SAIDEN_LIMITER_ORIGIN ||
    endpoint.pathname !== ABU_SAIDEN_LIMITER_PATH ||
    endpoint.search || endpoint.hash || endpoint.username || endpoint.password
  ) {
    return { available: false, allowed: false, reason: 'limiter_url_not_allowed' };
  }

  const timestamp = String(Math.floor(nowMs / 1000));
  const userHash = hmac(secret, 'abu-saiden-user:v1:' + uid);
  const message = 'abu-saiden-request:v1\n' + timestamp + '\n' + userHash;
  const signature = hmac(secret, message);

  try {
    const response = await fetchImpl(endpoint.toString(), {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Abu-Timestamp': timestamp,
        'X-Abu-Signature': signature,
      },
      body: JSON.stringify({ userHash }),
      signal: AbortSignal.timeout(1800),
    });
    const raw = await response.text();
    if (new TextEncoder().encode(raw).byteLength > 1024) {
      return { available: false, allowed: false, reason: 'limiter_response_too_large' };
    }
    let payload;
    try { payload = JSON.parse(raw); }
    catch { return { available: false, allowed: false, reason: 'limiter_response_invalid' }; }

    if (response.status === 429 && payload?.allowed === false) {
      return {
        available: true,
        allowed: false,
        reason: typeof payload.reason === 'string' ? payload.reason : 'rate_limited',
        retryAfterSeconds: Number.isSafeInteger(payload.retryAfterSeconds)
          ? Math.max(1, Math.min(payload.retryAfterSeconds, 86_400)) : 60,
        minuteRemaining: Number.isSafeInteger(payload.minuteRemaining) ? payload.minuteRemaining : 0,
        dailyRemaining: Number.isSafeInteger(payload.dailyRemaining) ? payload.dailyRemaining : 0,
      };
    }
    if (!response.ok || payload?.allowed !== true) {
      return { available: false, allowed: false, reason: 'limiter_unavailable' };
    }
    return {
      available: true,
      allowed: true,
      minuteRemaining: Number.isSafeInteger(payload.minuteRemaining) ? payload.minuteRemaining : 0,
      dailyRemaining: Number.isSafeInteger(payload.dailyRemaining) ? payload.dailyRemaining : 0,
      globalRemaining: Number.isSafeInteger(payload.globalRemaining) ? payload.globalRemaining : 0,
    };
  } catch {
    return { available: false, allowed: false, reason: 'limiter_unavailable' };
  }
}
