import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { signSchedulerRequest } from "../supabase/functions/_shared/scheduler-auth.mjs";

export const MAINNET_SUPABASE_ORIGIN = "https://zbnhrfndkonltgvwsiev.supabase.co";
export const SOURCE_REFRESH_TARGETS = Object.freeze([
  { name: "news-refresh", pathname: "/functions/v1/news-refresh" },
  { name: "hazard-refresh", pathname: "/functions/v1/hazard-refresh" },
  { name: "cisa-kev-refresh", pathname: "/functions/v1/cisa-kev-refresh" },
]);

const ACCEPTED_STATUSES = new Set(["ok", "partial", "skipped", "empty"]);
const MAX_RESPONSE_BYTES = 128 * 1024;

function validateSchedulerConfig({ supabaseUrl, publishableKey, hmacSecret }) {
  if (typeof supabaseUrl !== "string") throw new Error("SUPABASE_MAINNET_URL is required.");
  let parsed;
  try {
    parsed = new URL(supabaseUrl);
  } catch {
    throw new Error("SUPABASE_MAINNET_URL must be a valid HTTPS URL.");
  }
  if (parsed.origin !== MAINNET_SUPABASE_ORIGIN || parsed.pathname !== "/" ||
      parsed.search || parsed.hash || parsed.username || parsed.password) {
    throw new Error("SUPABASE_MAINNET_URL must match the canonical Foresight Mainnet project origin.");
  }
  if (typeof publishableKey !== "string" || publishableKey.length < 12) {
    throw new Error("SUPABASE_MAINNET_PUBLISHABLE_KEY is required.");
  }
  if (publishableKey.startsWith("sb_publishable_")) {
    // Current Supabase publishable-key format.
  } else {
    const jwtParts = publishableKey.split(".");
    if (jwtParts.length !== 3) {
      throw new Error("SUPABASE_MAINNET_PUBLISHABLE_KEY must be a Supabase publishable or legacy anon key.");
    }
    let claims;
    try {
      claims = JSON.parse(Buffer.from(jwtParts[1], "base64url").toString("utf8"));
    } catch {
      throw new Error("SUPABASE_MAINNET_PUBLISHABLE_KEY is not a valid legacy anon key.");
    }
    if (claims?.role !== "anon") {
      throw new Error("A service-role or non-public Supabase key is not accepted by the scheduler runner.");
    }
  }
  if (typeof hmacSecret !== "string" || hmacSecret.length < 32) {
    throw new Error("FORESIGHT_SCHEDULER_HMAC_SECRET must contain at least 32 characters.");
  }
  return parsed;
}

export async function runSourceRefreshScheduler({
  supabaseUrl,
  publishableKey,
  hmacSecret,
  fetchImpl = fetch,
  nowMs = Date.now(),
  nonceFactory = randomUUID,
  timeoutMs = 15000,
} = {}) {
  const baseUrl = validateSchedulerConfig({ supabaseUrl, publishableKey, hmacSecret });
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");

  const results = [];
  for (const target of SOURCE_REFRESH_TARGETS) {
    const timestamp = String(Math.floor(nowMs / 1000));
    const nonce = nonceFactory();
    const body = "{}";
    const signature = await signSchedulerRequest({
      secret: hmacSecret,
      method: "POST",
      pathname: target.pathname,
      timestamp,
      nonce,
      body,
    });

    const url = new URL(target.pathname, baseUrl);
    try {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          apikey: publishableKey,
          "x-foresight-scheduler-timestamp": timestamp,
          "x-foresight-scheduler-nonce": nonce,
          "x-foresight-scheduler-signature": signature,
        },
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
        results.push({ name: target.name, ok: false, httpStatus: response.status, reason: "response_too_large" });
        continue;
      }
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        results.push({ name: target.name, ok: false, httpStatus: response.status, reason: "invalid_json_response" });
        continue;
      }

      const applicationStatus = typeof payload?.status === "string" ? payload.status : "missing";
      const ok = response.ok && ACCEPTED_STATUSES.has(applicationStatus);
      results.push({
        name: target.name,
        ok,
        httpStatus: response.status,
        applicationStatus,
        ...(Number.isSafeInteger(payload?.persistedCount) ? { persistedCount: payload.persistedCount } : {}),
        ...(!ok ? { reason: response.ok ? "application_status_not_accepted" : "http_request_failed" } : {}),
      });
    } catch {
      // Do not log request headers, secrets, response bodies, or provider payloads.
      results.push({ name: target.name, ok: false, httpStatus: null, reason: "request_failed" });
    }
  }

  return {
    ok: results.every((result) => result.ok),
    results,
  };
}

async function main() {
  const outcome = await runSourceRefreshScheduler({
    supabaseUrl: process.env.SUPABASE_MAINNET_URL,
    publishableKey: process.env.SUPABASE_MAINNET_PUBLISHABLE_KEY,
    hmacSecret: process.env.FORESIGHT_SCHEDULER_HMAC_SECRET,
  });
  for (const result of outcome.results) {
    const fields = [
      result.name,
      "ok=" + String(result.ok),
      "http=" + String(result.httpStatus ?? "none"),
      "status=" + String(result.applicationStatus ?? result.reason ?? "unknown"),
    ];
    if (Number.isSafeInteger(result.persistedCount)) fields.push("persisted=" + result.persistedCount);
    console.log(fields.join(" "));
  }
  if (!outcome.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Source refresh scheduler failed.");
    process.exitCode = 1;
  });
}
