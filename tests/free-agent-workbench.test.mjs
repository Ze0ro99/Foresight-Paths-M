import assert from "node:assert/strict";
import test from "node:test";
import {
  FREE_AGENT_TEMPLATES,
  FREE_AGENT_STORAGE_KEY,
  MAX_FREE_AGENT_PROFILES,
  createLocalFreeAgent,
  exportLocalFreeAgentBackup,
  parseLocalFreeAgentBackup,
  readLocalFreeAgents,
  runLocalFreeAgentSimulation,
  writeLocalFreeAgents,
} from "../lib/free-agent-workbench.mjs";

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test("free templates are the reviewed read-only Mainnet prototype allowlist", () => {
  assert.equal(FREE_AGENT_TEMPLATES.length, 8);
  for (const template of FREE_AGENT_TEMPLATES) {
    assert.equal(template.mainnet_enabled, true);
    assert.equal(template.capability_level, "prototype");
    assert.equal(template.requires_external_credentials, false);
  }
});

test("local profiles round-trip only approved template metadata through browser storage", () => {
  const storage = memoryStorage();
  const profile = createLocalFreeAgent({
    templateKey: "news-source-verifier",
    name: "My news review",
    mission: "Review public reports with source attribution.",
    now: "2026-12-26T12:00:00.000Z",
    id: "free-test-profile-1",
  });
  const saved = writeLocalFreeAgents([profile], storage);
  assert.equal(saved.length, 1);
  assert.deepEqual(readLocalFreeAgents(storage), saved);
  assert.ok(storage.getItem(FREE_AGENT_STORAGE_KEY));
});

test("local agent backup exports a versioned portable file and restores validated profiles", () => {
  const profile = createLocalFreeAgent({
    templateKey: "news-source-verifier",
    name: "Offline research agent",
    mission: "Review public reports and preserve links for later.",
    now: "2026-12-26T12:00:00.000Z",
    id: "free-backup-profile-1",
  });
  const backup = exportLocalFreeAgentBackup([profile], "2026-12-26T13:00:00.000Z");
  const restored = parseLocalFreeAgentBackup(backup);
  assert.deepEqual(restored, [profile]);
  assert.match(backup, /foresight-paths-free-agent-backup/);
  assert.match(backup, /"version": 1/);
});

test("local agent backup rejects unsupported versions and tampered templates atomically", () => {
  const profile = {
    id: "free-backup-profile-2",
    templateKey: "news-source-verifier",
    name: "Backup profile",
    mission: "Review public information from trusted sources.",
    createdAt: "2026-12-26T12:00:00.000Z",
  };
  const good = JSON.parse(exportLocalFreeAgentBackup([profile], "2026-12-26T13:00:00.000Z"));
  assert.throws(
    () => parseLocalFreeAgentBackup(JSON.stringify({ ...good, version: 99 })),
    /not a supported/i,
  );
  const tampered = {
    ...good,
    profiles: [{ ...profile, templateKey: "arbitrary-code-runner" }],
  };
  assert.throws(
    () => parseLocalFreeAgentBackup(JSON.stringify(tampered)),
    /invalid or unsupported profile/i,
  );
});

test("local agent backup rejects duplicate IDs and files above the bounded size", () => {
  const profile = {
    id: "free-backup-duplicate",
    templateKey: "news-source-verifier",
    name: "Backup profile",
    mission: "Review public information from trusted sources.",
    createdAt: "2026-12-26T12:00:00.000Z",
  };
  const duplicate = {
    schema: "foresight-paths-free-agent-backup",
    version: 1,
    exported_at: "2026-12-26T13:00:00.000Z",
    profiles: [profile, profile],
  };
  assert.throws(() => parseLocalFreeAgentBackup(JSON.stringify(duplicate)), /duplicate/i);
  assert.throws(() => parseLocalFreeAgentBackup("x".repeat(96 * 1024 + 1)), /96 KiB/i);
});

test("local profile validation rejects unapproved templates and missing mission data", () => {
  assert.throws(() => createLocalFreeAgent({
    templateKey: "arbitrary-code-runner",
    name: "Unsafe",
    mission: "Run anything on the host.",
  }), /not approved/i);
  assert.throws(() => createLocalFreeAgent({
    templateKey: "news-source-verifier",
    name: "Valid name",
    mission: "no",
  }), /mission/i);
});

test("local profile storage enforces the fixed profile cap and never silently truncates", () => {
  const storage = memoryStorage();
  const profiles = Array.from({ length: MAX_FREE_AGENT_PROFILES + 1 }, (_, index) => ({
    id: "free-profile-" + index,
    templateKey: "news-source-verifier",
    name: "Agent " + index,
    mission: "Review source-attributed public reports.",
    createdAt: "2026-12-26T12:00:00.000Z",
  }));
  assert.throws(() => writeLocalFreeAgents(profiles, storage), /maximum of 20/i);
  assert.equal(readLocalFreeAgents(storage).length, 0);
});

test("free simulation uses validated public cache reads and never requests write or payment actions", async () => {
  const profile = createLocalFreeAgent({
    templateKey: "news-source-verifier",
    name: "Public news reviewer",
    mission: "Review indexed reports and verify publisher attribution.",
    now: "2026-12-26T12:00:00.000Z",
    id: "free-run-profile",
  });
  const requested = [];
  const payloads = {
    news: {
      status: "ok",
      dataset: "news",
      count: 1,
      data: [{
        id: "news-row-1",
        source_key: "bbc-news-rss",
        source_domain: "example.org",
        title: "Public report",
        summary: "A public report for deterministic simulation.",
        category: "other",
        canonical_url: "https://example.org/report",
        published_at: "2026-12-25T10:00:00.000Z",
        observed_at: "2026-12-25T10:05:00.000Z",
        evidence_class: "unverified",
        metadata_json: JSON.stringify({ source_name: "Example Publisher" }),
      }],
    },
    hazards: { status: "empty", dataset: "hazards", count: 0, data: [] },
    kev: { status: "empty", dataset: "kev", count: 0, data: [] },
    sources: {
      status: "ok",
      dataset: "sources",
      count: 1,
      data: [{
        source_key: "bbc-news-rss",
        display_name: "Public RSS source",
        source_type: "news",
        enabled: 1,
        last_success_at: "2026-12-25T10:05:00.000Z",
        coverage_note: "Public RSS source",
      }],
    },
  };
  const fetchMock = async (url, options) => {
    requested.push({ url, options });
    const dataset = new URL(url, "https://local.test").searchParams.get("dataset");
    return {
      ok: true,
      async json() { return payloads[dataset]; },
    };
  };

  const output = await runLocalFreeAgentSimulation(
    profile,
    "en",
    fetchMock,
    "2026-12-26T12:01:00.000Z",
  );
  assert.equal(requested.length, 4);
  assert.ok(requested.every((item) => Number(new URL(item.url, "https://local.test").searchParams.get("limit")) <= 8));
  assert.ok(requested.every((item) => item.options.method === "GET"));
  assert.ok(requested.every((item) => item.options.cache === "no-store"));
  assert.ok(requested.every((item) => !("body" in item.options)));
  assert.equal(output.run.execution_mode, "local_read_only_simulation");
  assert.equal(output.result.storageMode, "browser_local_only");
  assert.equal(output.result.externalActionsExecuted, 0);
  assert.equal(output.result.transactionsSubmitted, 0);
  assert.equal(output.result.entitlementsGranted, 0);
  assert.equal(output.result.riskScore, null);
  assert.equal(output.result.forecast, null);
  assert.equal(output.result.coverage.recordsReviewed, 1);
});

test("template-specific public filters retain source identity from the public-read contract", async () => {
  const profile = createLocalFreeAgent({
    templateKey: "public-health-watch",
    name: "WHO public report review",
    mission: "Review source-attributed public-health announcements.",
    now: "2026-12-26T12:00:00.000Z",
    id: "free-health-profile",
  });
  const payloads = {
    news: {
      status: "ok",
      dataset: "news",
      count: 1,
      data: [{
        id: "who-news-1",
        source_key: "who-disease-outbreak-news",
        source_domain: "who.int",
        title: "Public health report",
        summary: "A source-attributed public health notice.",
        category: "health",
        canonical_url: "https://www.who.int/emergencies/disease-outbreak-news/item/example",
        published_at: "2026-12-25T10:00:00.000Z",
        observed_at: "2026-12-25T10:05:00.000Z",
        evidence_class: "unverified",
      }],
    },
    hazards: { status: "empty", dataset: "hazards", count: 0, data: [] },
    kev: { status: "empty", dataset: "kev", count: 0, data: [] },
    sources: {
      status: "ok",
      dataset: "sources",
      count: 1,
      data: [{
        source_key: "who-disease-outbreak-news",
        display_name: "WHO Disease Outbreak News",
        source_type: "news",
        enabled: 1,
        last_success_at: "2026-12-25T10:05:00.000Z",
        coverage_note: "Public publisher feed",
      }],
    },
  };
  const fetchMock = async (url) => {
    const dataset = new URL(url, "https://local.test").searchParams.get("dataset");
    return { ok: true, async json() { return payloads[dataset]; } };
  };
  const output = await runLocalFreeAgentSimulation(
    profile,
    "en",
    fetchMock,
    "2026-12-26T12:01:00.000Z",
  );
  assert.equal(output.result.coverage.recordsReviewed, 1);
  assert.match(output.result.summary, /WHO/i);
});

test("free simulation fails honestly when all public data endpoints are unavailable", async () => {
  const profile = createLocalFreeAgent({
    templateKey: "global-disaster-watch",
    name: "Hazard review",
    mission: "Review available public hazard records.",
    now: "2026-12-26T12:00:00.000Z",
    id: "free-unavailable-profile",
  });
  const fetchMock = async () => ({ ok: false, async json() { return {}; } });
  await assert.rejects(
    () => runLocalFreeAgentSimulation(profile, "en", fetchMock, "2026-12-26T12:01:00.000Z"),
    /temporarily unreachable/i,
  );
});
