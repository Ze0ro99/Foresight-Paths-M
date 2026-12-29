import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  authorizeScheduledRequest,
  signSchedulerRequest,
} from "../supabase/functions/_shared/scheduler-auth.mjs";

const SECRET = "test-only-scheduler-secret-with-more-than-32-characters";
const NOW_MS = Date.UTC(2026, 11, 29, 13, 0, 0);
const TIMESTAMP = String(Math.floor(NOW_MS / 1000));
const NONCE = "123e4567-e89b-42d3-a456-426614174000";
const BODY = "{}";
const PATH = "/functions/v1/news-refresh";

async function signedRequest({
  secret = SECRET,
  timestamp = TIMESTAMP,
  nonce = NONCE,
  method = "POST",
  pathname = PATH,
  body = BODY,
} = {}) {
  const signature = await signSchedulerRequest({
    secret,
    method,
    pathname,
    timestamp,
    nonce,
    body,
  });
  return new Request("https://zbnhrfndkonltgvwsiev.supabase.co" + pathname, {
    method,
    headers: {
      "content-type": "application/json",
      "x-foresight-scheduler-timestamp": timestamp,
      "x-foresight-scheduler-nonce": nonce,
      "x-foresight-scheduler-signature": signature,
    },
    body: method === "GET" ? undefined : body,
  });
}

test("accepts a valid short-lived HMAC request signed for the exact route and body", async () => {
  const request = await signedRequest();
  assert.deepEqual(
    await authorizeScheduledRequest(request, { secret: SECRET, body: BODY, nowMs: NOW_MS }),
    { ok: true, reason: "authorized" },
  );
});

test("fails closed when the scheduler secret is absent or too short", async () => {
  const request = await signedRequest();
  assert.equal((await authorizeScheduledRequest(request, { body: BODY, nowMs: NOW_MS })).ok, false);
  assert.equal((await authorizeScheduledRequest(request, { secret: "short", body: BODY, nowMs: NOW_MS })).ok, false);
});

test("rejects missing, malformed, expired, and future timestamps", async () => {
  const request = await signedRequest();
  assert.equal((await authorizeScheduledRequest(new Request(request.url, { method: "POST", body: BODY }), {
    secret: SECRET, body: BODY, nowMs: NOW_MS,
  })).ok, false);

  const stale = await signedRequest({ timestamp: String(Number(TIMESTAMP) - 61) });
  assert.equal((await authorizeScheduledRequest(stale, { secret: SECRET, body: BODY, nowMs: NOW_MS })).ok, false);

  const future = await signedRequest({ timestamp: String(Number(TIMESTAMP) + 61) });
  assert.equal((await authorizeScheduledRequest(future, { secret: SECRET, body: BODY, nowMs: NOW_MS })).ok, false);
});

test("rejects a replayed signature against a different path, body, method, nonce, or signature", async () => {
  const request = await signedRequest();
  assert.equal((await authorizeScheduledRequest(request, {
    secret: SECRET, body: "{\"override\":true}", nowMs: NOW_MS,
  })).ok, false);

  const wrongPath = new Request("https://zbnhrfndkonltgvwsiev.supabase.co/functions/v1/cisa-kev-refresh", {
    method: "POST", headers: request.headers, body: BODY,
  });
  assert.equal((await authorizeScheduledRequest(wrongPath, {
    secret: SECRET, body: BODY, nowMs: NOW_MS,
  })).ok, false);

  const changedNonceHeaders = new Headers(request.headers);
  changedNonceHeaders.set("x-foresight-scheduler-nonce", "223e4567-e89b-42d3-a456-426614174000");
  const changedNonce = new Request(request.url, {
    method: "POST", headers: changedNonceHeaders, body: BODY,
  });
  assert.equal((await authorizeScheduledRequest(changedNonce, {
    secret: SECRET, body: BODY, nowMs: NOW_MS,
  })).ok, false);

  const badSignature = new Request(request.url, {
    method: "POST",
    headers: { ...Object.fromEntries(request.headers), "x-foresight-scheduler-signature": "0".repeat(64) },
    body: BODY,
  });
  assert.equal((await authorizeScheduledRequest(badSignature, {
    secret: SECRET, body: BODY, nowMs: NOW_MS,
  })).ok, false);

  const wrongMethod = new Request(request.url, { method: "GET" });
  assert.equal((await authorizeScheduledRequest(wrongMethod, {
    secret: SECRET, body: "", nowMs: NOW_MS,
  })).ok, false);
});

test("requires a canonical UUID v4 nonce and valid SHA-256 signature encoding", async () => {
  await assert.rejects(() => signedRequest({ nonce: "not-a-uuid" }), /UUID v4/);
  const request = await signedRequest();
  const headers = new Headers(request.headers);
  headers.set("x-foresight-scheduler-nonce", "not-a-uuid");
  const malformed = new Request(request.url, { method: "POST", headers, body: BODY });
  assert.equal((await authorizeScheduledRequest(malformed, {
    secret: SECRET, body: BODY, nowMs: NOW_MS,
  })).ok, false);
});

test("all three Supabase refresh handlers verify HMAC before obtaining an admin credential", async () => {
  const paths = [
    "../supabase/functions/news-refresh/index.ts",
    "../supabase/functions/hazard-refresh/index.ts",
    "../supabase/functions/cisa-kev-refresh/index.ts",
  ];
  const sources = await Promise.all(paths.map((path) => readFile(new URL(path, import.meta.url), "utf8")));
  for (const source of sources) {
    const auth = source.indexOf("authorizeScheduledRequest(request");
    const admin = Math.max(source.indexOf("const credential = getAdminCredential()"), source.indexOf("const credential = adminCredential()"));
    assert.ok(auth >= 0, "scheduler HMAC check is present");
    assert.ok(admin > auth, "the function must authorize before obtaining admin persistence credentials");
    assert.match(source, /FORESIGHT_SCHEDULER_HMAC_SECRET/);
    assert.match(source, /schedulerAuth\.ok/);
  }
});

test("hazard source cadence locks are claimed before any upstream request", async () => {
  const source = await readFile(new URL("../supabase/functions/hazard-refresh/index.ts", import.meta.url), "utf8");
  const cases = [
    ["async function refreshUsgs", "claimSourceRefresh(base, credential, sourceKey)", "fetch(USGS_URL,"],
    ["async function refreshGdacs", "claimSourceRefresh(base, credential, sourceKey)", "fetchGdacsCollection("],
    ["async function refreshEonet", "claimSourceRefresh(base, credential, sourceKey)", "fetch(EONET_URL,"],
  ];
  for (const [start, claim, upstream] of cases) {
    const offset = source.indexOf(start);
    assert.ok(offset >= 0, start + " exists");
    const body = source.slice(offset, source.indexOf("\n}", offset) + 2);
    assert.ok(body.indexOf(claim) >= 0, claim + " exists in " + start);
    assert.ok(body.indexOf(claim) < body.indexOf(upstream), "cadence guard runs before the upstream fetch");
    assert.match(body, /persistBatch\(base, credential, sourceKey, rows, true\)/);
  }
});

test("News and CISA cadence guards run before any upstream source fetch", async () => {
  const [news, cisa] = await Promise.all([
    readFile(new URL("../supabase/functions/news-refresh/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/functions/cisa-kev-refresh/index.ts", import.meta.url), "utf8"),
  ]);

  const newsHandler = news.slice(news.indexOf("Deno.serve("));
  const newsClaim = newsHandler.indexOf('const claimed = await adminRpc<boolean>(base, credential, "claim_source_refresh"');
  const newsSupplemental = newsHandler.indexOf("await refreshSupplementalOfficialSources(base, credential);");
  const newsPrimary = newsHandler.indexOf("fetchGdeltArticles(GDELT_BROAD_QUERY");
  assert.ok(newsClaim >= 0 && newsClaim < newsSupplemental && newsSupplemental < newsPrimary);

  const cisaStart = cisa.indexOf("async function refreshCatalog(");
  const cisaEnd = cisa.indexOf("\n}", cisaStart) + 2;
  const cisaRefresh = cisa.slice(cisaStart, cisaEnd);
  const cisaClaim = cisaRefresh.indexOf("const claim = await adminRequest(");
  const cisaUpstream = cisaRefresh.indexOf("fetch(CISA_FEED_URL");
  assert.ok(cisaClaim >= 0 && cisaClaim < cisaUpstream);
});
