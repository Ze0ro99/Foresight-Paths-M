// OpenNext generates this module during the Cloudflare build.
// @ts-ignore -- generated OpenNext worker entrypoint
import { default as handler } from "./.open-next/worker.js";
import { indexPiMainnetOperationsToD1 } from "./lib/pi-mainnet-d1-indexer.mjs";
import { handlePublicDataRequest } from "./lib/public-data-http.mjs";
import { refreshPublicCache } from "./lib/public-data-refresh.mjs";
import { isPublicCacheSchemaReady } from "./lib/public-cache-schema-readiness.mjs";
import { handlePiObsidianD1SyncRequest } from "./lib/obsidian/d1-cloud-sync.mjs";
import { withEdgeCache } from "./lib/edge-cache.mjs";

type WorkerServiceBinding = {
  fetch(request: Request): Promise<Response>;
};
type D1PreparedStatementLike = {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all(): Promise<{ results?: unknown[] }>;
  first(): Promise<Record<string, unknown> | null>;
  run(): Promise<{ success?: boolean }>;
};
type D1DatabaseLike = {
  prepare(query: string): D1PreparedStatementLike;
  batch(statements: D1PreparedStatementLike[]): Promise<Array<{ success?: boolean }>>;
};
type Env = {
  PI_SANDBOX_MODE?: string;
  PI_MAINNET_APP_ENABLED?: string;
  PI_NETWORK?: string;
  PI_HORIZON_D1_INDEXER_ENABLED?: string;
  PUBLIC_CACHE_AUTO_REFRESH_ENABLED?: string;
  PI_OBSIDIAN_D1_SYNC_ENABLED?: string;
  PI_APP_WALLET_ADDRESS?: string;
  DB?: unknown;
  PUBLIC_DB?: D1DatabaseLike;
  WORKER_SELF_REFERENCE?: WorkerServiceBinding;
};
type ScheduledControllerLike = { cron: string; scheduledTime: number };
type ExecutionContextLike = { waitUntil(promise: Promise<unknown>): void };
type JsonRecord = Record<string, unknown>;

const SELF_ORIGIN = "https://foresight-paths-m";
const REFRESH_PATHS = ["/api/news", "/api/global-sense"] as const;
const MAX_RESPONSE_CHARS = 512_000;

function parseSummary(body: string): JsonRecord | null {
  if (body.length > MAX_RESPONSE_CHARS) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as JsonRecord
      : null;
  } catch {
    return null;
  }
}

function countRecords(payload: JsonRecord | null): number | null {
  if (!payload) return null;
  for (const key of ["articles", "signals", "events"]) {
    if (Array.isArray(payload[key])) return (payload[key] as unknown[]).length;
  }
  const sources = payload.sources;
  if (sources && typeof sources === "object" && !Array.isArray(sources)) {
    const counts = Object.values(sources as Record<string, unknown>)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    return counts.length ? counts.reduce((sum, value) => sum + value, 0) : null;
  }
  return null;
}

async function refreshEndpoint(
  service: WorkerServiceBinding,
  path: typeof REFRESH_PATHS[number],
  controller: ScheduledControllerLike,
) {
  const response = await service.fetch(new Request(SELF_ORIGIN + path, {
    method: "GET",
    headers: { Accept: "application/json" },
  }));
  const payload = parseSummary(await response.text());
  const summary = {
    path,
    httpStatus: response.status,
    payloadStatus: typeof payload?.status === "string" ? payload.status : "unknown",
    records: countRecords(payload),
    fetchedAtUtc: typeof payload?.fetchedAtUtc === "string" ? payload.fetchedAtUtc : null,
    cron: controller.cron,
    scheduledTime: controller.scheduledTime,
  };
  if (response.ok) console.log("[scheduled-refresh] completed", summary);
  else console.warn("[scheduled-refresh] endpoint returned non-success", summary);
}

async function refreshAll(service: WorkerServiceBinding, controller: ScheduledControllerLike) {
  const results = await Promise.allSettled(
    REFRESH_PATHS.map((path) => refreshEndpoint(service, path, controller)),
  );
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error("[scheduled-refresh] endpoint invocation failed", {
        path: REFRESH_PATHS[index],
        errorName: result.reason instanceof Error ? result.reason.name : "UnknownError",
        cron: controller.cron,
        scheduledTime: controller.scheduledTime,
      });
    }
  });
}

async function refreshPiMainnetD1Index(env: Env, controller: ScheduledControllerLike) {
  if (env.PI_HORIZON_D1_INDEXER_ENABLED !== "true") return;
  if (env.PI_SANDBOX_MODE === "true" || env.PI_MAINNET_APP_ENABLED !== "true" || env.PI_NETWORK !== "Pi Network") return;
  if (!env.DB || !env.PI_APP_WALLET_ADDRESS) {
    console.warn("[scheduled-pi-d1-indexer] skipped because DB or receiving wallet binding is unavailable", {
      cron: controller.cron,
      scheduledTime: controller.scheduledTime,
    });
    return;
  }

  try {
    const result = await indexPiMainnetOperationsToD1({
      db: env.DB as never,
      walletAddress: env.PI_APP_WALLET_ADDRESS,
    });
    console.log("[scheduled-pi-d1-indexer] completed " + JSON.stringify({
      status: result.status,
      recordsScanned: result.recordsScanned,
      recordsVerified: result.recordsVerified,
      skippedMultiOperationTransactions: result.skippedMultiOperationTransactions,
      lastLedgerSequence: result.lastLedgerSequence,
      cron: controller.cron,
      scheduledTime: controller.scheduledTime,
    }));
  } catch (error) {
    const errorRecord = error && typeof error === "object"
      ? error as { name?: unknown; cause?: unknown }
      : {};
    const causeRecord = errorRecord.cause && typeof errorRecord.cause === "object"
      ? errorRecord.cause as { name?: unknown; code?: unknown }
      : {};
    const errorName = typeof errorRecord.name === "string" && /^[A-Za-z0-9_]{1,40}$/.test(errorRecord.name)
      ? errorRecord.name
      : "UnknownError";
    const causeName = typeof causeRecord.name === "string" && /^[A-Za-z0-9_]{1,40}$/.test(causeRecord.name)
      ? causeRecord.name
      : null;
    const causeCode = typeof causeRecord.code === "string" && /^[A-Z0-9_]{1,40}$/.test(causeRecord.code)
      ? causeRecord.code
      : null;
    console.error("[scheduled-pi-d1-indexer] failed " + JSON.stringify({
      errorCode: error instanceof Error ? error.message.slice(0, 80) : "PI_HORIZON_INDEXER_FAILED",
      errorName,
      causeName,
      causeCode,
      cron: controller.cron,
      scheduledTime: controller.scheduledTime,
    }));
  }
}

export async function fetchRequest(request: Request, env: Env, context: ExecutionContextLike) {
  const dispatch = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname === "/api/obsidian/d1-sync") {
      return handlePiObsidianD1SyncRequest(request, env);
    }
    if (url.pathname === "/api/public-data") {
      return handlePublicDataRequest(request, env.PUBLIC_DB);
    }
    return handler.fetch(request, env, context);
  };
  // Phase30a: `s-maxage` alone never cached anything on the Workers —
  // every public poll re-ran the full route (global-sense measured
  // ~12s / ~78 KB live on Primary while Vercel served HIT/STALE).
  // The allowlisted Cache API layer in lib/edge-cache.mjs stores only
  // public GET JSON the route itself marked cacheable; auth, payment,
  // MCP and personalized requests bypass it entirely, and any cache
  // failure degrades to the plain dispatch above.
  // caches.default is the Cloudflare Cache API entry point; the DOM
  // lib types in this repo do not declare it.
  const cache = typeof caches !== "undefined"
    ? (caches as unknown as { default?: Cache }).default
    : undefined;
  return withEdgeCache(request, dispatch, {
    cache,
    waitUntil: (promise: Promise<unknown>) => context.waitUntil(promise),
  });
}

export async function scheduled(
  controller: ScheduledControllerLike,
  env: Env,
  context: ExecutionContextLike,
) {
    if (env.PI_SANDBOX_MODE === "true" || env.PI_MAINNET_APP_ENABLED !== "true") {
      console.log("[scheduled-refresh] skipped outside the approved Mainnet Worker");
      return;
    }
    const service = env.WORKER_SELF_REFERENCE;
    if (!service || typeof service.fetch !== "function") {
      console.error("[scheduled-refresh] WORKER_SELF_REFERENCE binding is missing");
      throw new Error("WORKER_SELF_REFERENCE_BINDING_MISSING");
    }
    const scheduledTasks: Promise<unknown>[] = [
      refreshPiMainnetD1Index(env, controller),
    ];
    if (env.PUBLIC_CACHE_AUTO_REFRESH_ENABLED === "true") {
      if (await isPublicCacheSchemaReady(env.PUBLIC_DB)) {
        scheduledTasks.push(refreshPublicCache(env.PUBLIC_DB, {
          scheduledTime: controller.scheduledTime,
        }));
      } else {
        // The dedicated Production PUBLIC_DB is intentionally empty until its
        // reviewed migration and public-only seed are complete. Do not call the
        // writer against an uninitialized or partially initialized schema.
        console.warn("[scheduled-public-cache] skipped because the dedicated PUBLIC_DB schema is not ready", {
          cron: controller.cron,
          scheduledTime: controller.scheduledTime,
        });
      }
    } else {
      // Preserve the existing read-only refresh path until the new D1 writer
      // is explicitly enabled after its Production acceptance checks.
      scheduledTasks.push(refreshAll(service, controller));
    }
    context.waitUntil(Promise.allSettled(scheduledTasks));
}

const worker = { fetch: fetchRequest, scheduled };

export default worker;
