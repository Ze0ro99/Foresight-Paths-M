const MAX_CLOCK_SKEW_SECONDS = 60;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/i;
const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value) {
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function canonicalMessage({ method, pathname, timestamp, nonce, body }) {
  return [timestamp, nonce, method.toUpperCase(), pathname, body].join("\n");
}

async function importHmacKey(secret, usages) {
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages,
  );
}

export async function signSchedulerRequest({
  secret,
  method = "POST",
  pathname,
  timestamp,
  nonce,
  body = "{}",
}) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new TypeError("A scheduler HMAC secret of at least 32 characters is required.");
  }
  if (typeof pathname !== "string" || !pathname.startsWith("/")) {
    throw new TypeError("An absolute request pathname is required.");
  }
  if (!UUID_PATTERN.test(nonce)) throw new TypeError("A UUID v4 scheduler nonce is required.");
  const key = await importHmacKey(secret, ["sign"]);
  const message = canonicalMessage({ method, pathname, timestamp: String(timestamp), nonce, body });
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

/**
 * Verify a short-lived internal scheduler signature.
 *
 * The source-specific claim_source_refresh RPC remains the durable cadence /
 * duplicate-work guard after authentication. This helper intentionally has no
 * database dependency and fails closed when the secret is absent.
 *
 * @param {Request} request
 * @param {{ secret?: string, body?: string, nowMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, reason: string }>}
 */
export async function authorizeScheduledRequest(
  request,
  {
    secret,
    body = "",
    nowMs = Date.now(),
  } = {},
) {
  if (typeof secret !== "string" || secret.length < 32) {
    return { ok: false, reason: "scheduler_secret_unavailable" };
  }
  if (!request || request.method !== "POST") {
    return { ok: false, reason: "method_not_allowed" };
  }

  const timestamp = request.headers.get("x-foresight-scheduler-timestamp") || "";
  const nonce = request.headers.get("x-foresight-scheduler-nonce") || "";
  const signature = request.headers.get("x-foresight-scheduler-signature") || "";
  if (!/^\d{10}$/.test(timestamp) || !UUID_PATTERN.test(nonce) || !SIGNATURE_PATTERN.test(signature)) {
    return { ok: false, reason: "signature_headers_invalid" };
  }

  const timestampSeconds = Number(timestamp);
  const nowSeconds = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(timestampSeconds) ||
      Math.abs(nowSeconds - timestampSeconds) > MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "signature_expired" };
  }

  let pathname;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return { ok: false, reason: "request_url_invalid" };
  }

  try {
    const key = await importHmacKey(secret, ["verify"]);
    const message = canonicalMessage({
      method: request.method,
      pathname,
      timestamp,
      nonce,
      body,
    });
    const verified = await crypto.subtle.verify(
      "HMAC",
      key,
      fromHex(signature),
      encoder.encode(message),
    );
    return verified
      ? { ok: true, reason: "authorized" }
      : { ok: false, reason: "signature_invalid" };
  } catch {
    return { ok: false, reason: "signature_verification_failed" };
  }
}
