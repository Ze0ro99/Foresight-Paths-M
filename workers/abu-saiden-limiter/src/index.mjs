const encoder = new TextEncoder();
const DAILY_MS = 86_400_000;
const GLOBAL_DAILY_LIMIT = 5_000;
const USER_PER_MINUTE_LIMIT = 3;
const USER_PER_DAY_LIMIT = 10;
const TIMESTAMP_TOLERANCE_SECONDS = 30;
const USER_RETENTION_MS = 30 * DAILY_MS;
const ALARM_INTERVAL_MS = DAILY_MS;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function isValidUserHash(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function isFreshTimestamp(value, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof value !== "string" || !/^\d{10}$/.test(value)) return false;
  const timestamp = Number(value);
  return Number.isSafeInteger(timestamp) && Math.abs(nowSeconds - timestamp) <= TIMESTAMP_TOLERANCE_SECONDS;
}

export function buildLimiterSignaturePayload(timestamp, userHash) {
  return "abu-saiden-request:v1\n" + timestamp + "\n" + userHash;
}

function hexToBytes(value) {
  if (typeof value !== "string" || value.length !== 64 || !/^[a-f0-9]{64}$/.test(value)) return null;
  const output = new Uint8Array(32);
  for (let i = 0; i < output.length; i += 1) output[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return output;
}

export async function verifyLimiterSignature(secret, timestamp, userHash, signature) {
  if (typeof secret !== "string" || secret.length < 64 || !isValidUserHash(userHash)) return false;
  const signatureBytes = hexToBytes(signature);
  if (!signatureBytes) return false;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      "HMAC",
      key,
      signatureBytes,
      encoder.encode(buildLimiterSignaturePayload(timestamp, userHash)),
    );
  } catch {
    return false;
  }
}

async function gatewayFetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/health" && request.method === "GET") {
    return json({ ok: true, service: "abu-saiden-global-limiter", storage: "sqlite-durable-object" });
  }
  if (url.pathname !== "/v1/consume") return json({ error: "not_found" }, 404);
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) return json({ error: "unsupported_media_type" }, 415);

  const secret = typeof env.ABU_SAIDEN_LIMITER_SECRET === "string" ? env.ABU_SAIDEN_LIMITER_SECRET : "";
  if (secret.length < 64) return json({ error: "limiter_not_configured" }, 503);

  const timestamp = request.headers.get("x-abu-timestamp") || "";
  const signature = request.headers.get("x-abu-signature") || "";
  if (!isFreshTimestamp(timestamp)) return json({ error: "invalid_request_auth" }, 401);

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 256) return json({ error: "request_too_large" }, 413);

  let payload;
  try {
    const raw = await request.text();
    if (encoder.encode(raw).byteLength > 256) return json({ error: "request_too_large" }, 413);
    payload = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const userHash = payload && typeof payload === "object" && !Array.isArray(payload) ? payload.userHash : null;
  if (Object.keys(payload || {}).length !== 1 || !isValidUserHash(userHash)) {
    return json({ error: "invalid_request" }, 400);
  }
  const valid = await verifyLimiterSignature(secret, timestamp, userHash, signature);
  if (!valid) return json({ error: "invalid_request_auth" }, 401);

  if (!env.RATE_LIMITER || typeof env.RATE_LIMITER.idFromName !== "function") {
    return json({ error: "limiter_binding_unavailable" }, 503);
  }

  try {
    const id = env.RATE_LIMITER.idFromName("abu-saiden-mainnet-global-v1");
    const stub = env.RATE_LIMITER.get(id);
    const response = await stub.fetch("https://abu-saiden-rate-limiter.internal/consume", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userHash }),
    });
    const raw = await response.text();
    if (encoder.encode(raw).byteLength > 1024) return json({ error: "invalid_limiter_response" }, 502);
    return new Response(raw, {
      status: response.status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return json({ error: "limiter_unavailable" }, 503);
  }
}

export class AbuSaidenRateLimiter {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.ready = this.ctx.blockConcurrencyWhile(async () => {
      const sql = this.ctx.storage.sql;
      sql.exec(
        "CREATE TABLE IF NOT EXISTS global_usage (" +
          "id INTEGER PRIMARY KEY CHECK(id = 1), " +
          "day_window INTEGER NOT NULL, " +
          "request_count INTEGER NOT NULL)",
      );
      sql.exec("INSERT OR IGNORE INTO global_usage (id, day_window, request_count) VALUES (1, -1, 0)");
      sql.exec(
        "CREATE TABLE IF NOT EXISTS user_usage (" +
          "user_hash TEXT PRIMARY KEY, " +
          "minute_window INTEGER NOT NULL, " +
          "minute_count INTEGER NOT NULL, " +
          "day_window INTEGER NOT NULL, " +
          "daily_count INTEGER NOT NULL, " +
          "last_seen_ms INTEGER NOT NULL)",
      );
      sql.exec("CREATE INDEX IF NOT EXISTS user_usage_last_seen ON user_usage(last_seen_ms)");
      const alarm = await this.ctx.storage.getAlarm();
      if (alarm === null) await this.ctx.storage.setAlarm(Date.now() + ALARM_INTERVAL_MS);
    });
  }

  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    if (url.pathname !== "/consume") return json({ error: "not_found" }, 404);
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

    let payload;
    try {
      const raw = await request.text();
      if (encoder.encode(raw).byteLength > 256) return json({ error: "request_too_large" }, 413);
      payload = JSON.parse(raw);
    } catch {
      return json({ error: "invalid_json" }, 400);
    }
    const userHash = payload && typeof payload === "object" && !Array.isArray(payload) ? payload.userHash : null;
    if (Object.keys(payload || {}).length !== 1 || !isValidUserHash(userHash)) {
      return json({ error: "invalid_request" }, 400);
    }

    const now = Date.now();
    const dayWindow = Math.floor(now / DAILY_MS);
    const minuteWindow = Math.floor(now / 60_000);
    const minuteRetry = Math.max(1, 60 - Math.floor((now % 60_000) / 1000));
    const dayRetry = Math.max(1, Math.ceil(((dayWindow + 1) * DAILY_MS - now) / 1000));

    try {
      const decision = this.ctx.storage.transactionSync(() => {
        const sql = this.ctx.storage.sql;
        const globalRows = sql.exec("SELECT day_window, request_count FROM global_usage WHERE id = 1").toArray();
        const global = globalRows[0] || { day_window: dayWindow, request_count: 0 };
        const globalCount = Number(global.day_window) === dayWindow ? Number(global.request_count) : 0;
        if (globalCount >= GLOBAL_DAILY_LIMIT) {
          return {
            allowed: false,
            reason: "global_daily_limit",
            retryAfterSeconds: dayRetry,
            globalRemaining: 0,
          };
        }

        const updatedUsers = sql.exec(
          "INSERT INTO user_usage " +
            "(user_hash, minute_window, minute_count, day_window, daily_count, last_seen_ms) " +
            "VALUES (?, ?, 1, ?, 1, ?) " +
            "ON CONFLICT(user_hash) DO UPDATE SET " +
            "minute_count = CASE WHEN user_usage.minute_window = excluded.minute_window " +
            "THEN user_usage.minute_count + 1 ELSE 1 END, " +
            "minute_window = excluded.minute_window, " +
            "daily_count = CASE WHEN user_usage.day_window = excluded.day_window " +
            "THEN user_usage.daily_count + 1 ELSE 1 END, " +
            "day_window = excluded.day_window, " +
            "last_seen_ms = excluded.last_seen_ms " +
            "WHERE (CASE WHEN user_usage.minute_window = excluded.minute_window " +
            "THEN user_usage.minute_count ELSE 0 END) < ? " +
            "AND (CASE WHEN user_usage.day_window = excluded.day_window " +
            "THEN user_usage.daily_count ELSE 0 END) < ? " +
            "RETURNING minute_count, daily_count",
          userHash, minuteWindow, dayWindow, now, USER_PER_MINUTE_LIMIT, USER_PER_DAY_LIMIT,
        ).toArray();

        if (updatedUsers.length === 0) {
          const rows = sql.exec(
            "SELECT minute_window, minute_count, day_window, daily_count FROM user_usage WHERE user_hash = ?",
            userHash,
          ).toArray();
          const user = rows[0] || {};
          const sameDay = Number(user.day_window) === dayWindow;
          const sameMinute = Number(user.minute_window) === minuteWindow;
          const dailyCount = sameDay ? Number(user.daily_count || 0) : 0;
          const minuteCount = sameMinute ? Number(user.minute_count || 0) : 0;
          const dailyBlocked = dailyCount >= USER_PER_DAY_LIMIT;
          return {
            allowed: false,
            reason: dailyBlocked ? "user_daily_limit" : "user_minute_limit",
            retryAfterSeconds: dailyBlocked ? dayRetry : minuteRetry,
            minuteRemaining: Math.max(0, USER_PER_MINUTE_LIMIT - minuteCount),
            dailyRemaining: Math.max(0, USER_PER_DAY_LIMIT - dailyCount),
          };
        }

        const minuteCount = Number(updatedUsers[0].minute_count);
        const dailyCount = Number(updatedUsers[0].daily_count);
        sql.exec(
          "INSERT INTO global_usage (id, day_window, request_count) VALUES (1, ?, 1) " +
            "ON CONFLICT(id) DO UPDATE SET " +
            "request_count = CASE WHEN global_usage.day_window = excluded.day_window " +
            "THEN global_usage.request_count + 1 ELSE 1 END, " +
            "day_window = excluded.day_window",
          dayWindow,
        );
        return {
          allowed: true,
          minuteRemaining: Math.max(0, USER_PER_MINUTE_LIMIT - minuteCount),
          dailyRemaining: Math.max(0, USER_PER_DAY_LIMIT - dailyCount),
          globalRemaining: Math.max(0, GLOBAL_DAILY_LIMIT - globalCount - 1),
        };
      });
      return json(decision, decision.allowed ? 200 : 429);
    } catch {
      return json({ allowed: false, reason: "limiter_storage_error" }, 503);
    }
  }

  async alarm() {
    const cutoff = Date.now() - USER_RETENTION_MS;
    try {
      this.ctx.storage.sql.exec("DELETE FROM user_usage WHERE last_seen_ms < ?", cutoff);
    } finally {
      await this.ctx.storage.setAlarm(Date.now() + ALARM_INTERVAL_MS);
    }
  }
}

export default { fetch: gatewayFetch };
