import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizeScheduledRequest,
} from "../supabase/functions/_shared/scheduler-auth.mjs";
import {
  MAINNET_SUPABASE_ORIGIN,
  SOURCE_REFRESH_TARGETS,
  runSourceRefreshScheduler,
} from "../scripts/run-supabase-source-refresh.mjs";

const SECRET = "scheduler-test-secret-with-at-least-32-characters";
const KEY = "sb_publishable_test_only_public_project_key";
const NOW_MS = Date.UTC(2026, 11, 29, 13, 35, 0);
const NONCES = [
  "123e4567-e89b-42d3-a456-426614174000",
  "223e4567-e89b-42d3-a456-426614174000",
  "323e4567-e89b-42d3-a456-426614174000",
];

test("signed manual runner calls only the three fixed Mainnet refresh routes", async () => {
  const calls = [];
  const result = await runSourceRefreshScheduler({
    supabaseUrl: MAINNET_SUPABASE_ORIGIN,
    publishableKey: KEY,
    hmacSecret: SECRET,
    nowMs: NOW_MS,
    nonceFactory: () => NONCES[calls.length],
    fetchImpl: async (url, init) => {
      const request = new Request(url, init);
      const body = await request.clone().text();
      const authorized = await authorizeScheduledRequest(request, {
        secret: SECRET,
        body,
        nowMs: NOW_MS,
      });
      assert.deepEqual(authorized, { ok: true, reason: "authorized" });
      assert.equal(request.headers.get("apikey"), KEY);
      assert.equal(body, "{}");
      calls.push(new URL(url).pathname);
      return new Response(JSON.stringify({ status: "skipped", persistedCount: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(calls, SOURCE_REFRESH_TARGETS.map((target) => target.pathname));
  assert.equal(new Set(NONCES).size, 3);
  assert.equal(result.results.length, 3);
  assert.ok(result.results.every((item) => item.ok && item.applicationStatus === "skipped"));
});

test("manual runner refuses a missing or undersized HMAC secret before network calls", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    throw new Error("network must not be reached");
  };
  await assert.rejects(() => runSourceRefreshScheduler({
    supabaseUrl: MAINNET_SUPABASE_ORIGIN,
    publishableKey: KEY,
    hmacSecret: undefined,
    fetchImpl,
  }), /FORESIGHT_SCHEDULER_HMAC_SECRET/);
  await assert.rejects(() => runSourceRefreshScheduler({
    supabaseUrl: MAINNET_SUPABASE_ORIGIN,
    publishableKey: KEY,
    hmacSecret: "too-short",
    fetchImpl,
  }), /FORESIGHT_SCHEDULER_HMAC_SECRET/);
  assert.equal(calls, 0);
});

test("manual runner rejects any non-canonical Supabase origin before network calls", async () => {
  let calls = 0;
  await assert.rejects(() => runSourceRefreshScheduler({
    supabaseUrl: "https://other-project.supabase.co",
    publishableKey: KEY,
    hmacSecret: SECRET,
    fetchImpl: async () => {
      calls += 1;
      return new Response("{}");
    },
  }), /canonical Foresight Mainnet project/);
  assert.equal(calls, 0);
});

test("manual runner reports sanitized failures and continues across all fixed targets", async () => {
  const calls = [];
  const result = await runSourceRefreshScheduler({
    supabaseUrl: MAINNET_SUPABASE_ORIGIN,
    publishableKey: KEY,
    hmacSecret: SECRET,
    nowMs: NOW_MS,
    nonceFactory: (() => {
      let index = 0;
      return () => NONCES[index++];
    })(),
    fetchImpl: async (url) => {
      calls.push(new URL(url).pathname);
      if (calls.length === 2) return new Response(JSON.stringify({ status: "unavailable", error: "sensitive upstream detail" }), { status: 503 });
      return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.results.length, 3);
  assert.deepEqual(calls, SOURCE_REFRESH_TARGETS.map((target) => target.pathname));
  assert.deepEqual(result.results[1], {
    name: "hazard-refresh",
    ok: false,
    httpStatus: 503,
    applicationStatus: "unavailable",
    reason: "http_request_failed",
  });
  assert.equal(JSON.stringify(result).includes("sensitive upstream detail"), false);
});

test("manual runner rejects service-role JWTs even when they are syntactically valid", async () => {
  let calls = 0;
  const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
  const serviceRoleJwt = "e30." + payload + ".signature";
  await assert.rejects(() => runSourceRefreshScheduler({
    supabaseUrl: MAINNET_SUPABASE_ORIGIN,
    publishableKey: serviceRoleJwt,
    hmacSecret: SECRET,
    fetchImpl: async () => {
      calls += 1;
      return new Response("{}");
    },
  }), /service-role or non-public/);
  assert.equal(calls, 0);
});

test("manual workflow is opt-in dispatch only and has no unattended schedule", async () => {
  const { readFile } = await import("node:fs/promises");
  const workflow = await readFile(new URL("../.github/workflows/supabase-source-refresh-manual.yml", import.meta.url), "utf8");
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /confirm_mainnet_refresh:/);
  assert.doesNotMatch(workflow, /^\s+schedule:/m);
  assert.match(workflow, /SUPABASE_MAINNET_PUBLISHABLE_KEY:\s*\$\{\{ vars\.SUPABASE_MAINNET_PUBLISHABLE_KEY \}\}/);
  assert.match(workflow, /FORESIGHT_SCHEDULER_HMAC_SECRET:\s*\$\{\{ secrets\.FORESIGHT_SCHEDULER_HMAC_SECRET \}\}/);
});
