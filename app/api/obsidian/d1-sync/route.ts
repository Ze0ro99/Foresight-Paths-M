import { NextResponse } from "next/server";
import { getPiRequestIdentity } from "@/lib/pi-appstudio-request-auth.mjs";
import { readBoundedJsonObject } from "@/lib/bounded-json.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_PI_D1_SYNC_WORKER_URL = "https://foresight-paths-m.kamelkadah910.workers.dev";
const ALLOWED_PI_D1_SYNC_WORKER_HOSTS = new Set([
  "foresight-paths-m.kamelkadah910.workers.dev",
  "foresight-paths-mainnet-backup.kamelkadah910.workers.dev",
]);
const MAX_REQUEST_BYTES = 1_550_000;
const MAX_RESPONSE_BYTES = 1_600_000;
const PROXY_TIMEOUT_MS = 15_000;

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function hasSameOrigin(request: Request, requireOrigin: boolean) {
  const origin = request.headers.get("origin");
  const expected = new URL(request.url).origin;
  if (origin && origin !== expected) return false;
  return !requireOrigin || origin === expected;
}

function resolveWorkerEndpoint(includeEnvelope: boolean) {
  const configured = (process.env.PI_OBSIDIAN_D1_SYNC_WORKER_URL || DEFAULT_PI_D1_SYNC_WORKER_URL).trim();
  try {
    const base = new URL(configured);
    if (
      base.protocol !== "https:" ||
      !ALLOWED_PI_D1_SYNC_WORKER_HOSTS.has(base.hostname) ||
      base.pathname !== "/" ||
      base.search ||
      base.hash ||
      base.username ||
      base.password
    ) return null;
    const endpoint = new URL("/api/obsidian/d1-sync", base);
    if (includeEnvelope) endpoint.searchParams.set("includeEnvelope", "1");
    return endpoint.toString();
  } catch {
    return null;
  }
}

async function proxy(request: Request, method: "GET" | "PUT") {
  if (!hasSameOrigin(request, method === "PUT")) {
    return reply({ ok: false, error: "Same-origin access is required." }, 403);
  }

  const identity = await getPiRequestIdentity(request).catch(() => null);
  const identityRecord = identity as unknown as Record<string, unknown> | null;
  const piAccessToken = typeof identityRecord?.accessToken === "string"
    ? identityRecord.accessToken
    : typeof identityRecord?.sessionToken === "string"
      ? identityRecord.sessionToken
      : "";
  if (!piAccessToken) {
    return reply({ ok: false, error: "Sign in with Pi to access your private encrypted cloud copy." }, 401);
  }

  const sourceUrl = new URL(request.url);
  const includeEnvelope = method === "GET" && sourceUrl.searchParams.get("includeEnvelope") === "1";
  const endpoint = resolveWorkerEndpoint(includeEnvelope);
  if (!endpoint) return reply({ ok: false, error: "Private D1 cloud backup endpoint is not configured." }, 503);

  let body: string | undefined;
  if (method === "PUT") {
    const parsed = await readBoundedJsonObject(request, MAX_REQUEST_BYTES);
    if (!parsed.ok) return reply({ ok: false, error: parsed.error }, parsed.status);
    const keys = Object.keys(parsed.value).sort();
    if (keys.length !== 2 || keys[0] !== "envelope" || keys[1] !== "expectedRevision") {
      return reply({ ok: false, error: "Only an encrypted envelope and expected revision are accepted." }, 400);
    }
    body = JSON.stringify(parsed.value);
  }

  try {
    const upstream = await fetch(endpoint, {
      method,
      headers: {
        Authorization: "Bearer " + piAccessToken,
        Origin: new URL(request.url).origin,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });
    const parsed = await readBoundedJsonObject(upstream, MAX_RESPONSE_BYTES);
    if (!parsed.ok) return reply({ ok: false, error: "The private D1 backup service returned an invalid response." }, 502);
    return reply(parsed.value, upstream.status);
  } catch {
    return reply({ ok: false, error: "The private D1 backup service is temporarily unavailable. Your local vault is unchanged." }, 503);
  }
}

export async function GET(request: Request) {
  return proxy(request, "GET");
}

export async function PUT(request: Request) {
  return proxy(request, "PUT");
}
