import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildPiMainnetNetworkInsights } from "../lib/pi-mainnet-network-insights.mjs";

const page = await readFile(new URL("../app/portals/pi-mainnet-observatory/page.tsx", import.meta.url), "utf8");

test("Mainnet Observatory exposes deterministic draft-only workplans from bounded public samples", () => {
  const result = buildPiMainnetNetworkInsights({
    windows: [],
    recent: [],
    flow: [],
    generatedAtUtc: "2026-12-27T20:00:00.000Z",
  });
  assert.ok(result.recommendations.length >= 2);
  assert.ok(result.recommendations.every((item) => item.status === "draft_only"));
  assert.ok(result.recommendations.every((item) => item.requiredInputs.length > 0));
  assert.match(result.recommendations[0].evidence, /Design-only draft/);
});

test("Mainnet Observatory renders translated agent/contract drafts and never adds an execution path", () => {
  assert.match(page, /buildPiMainnetNetworkInsights\(/);
  assert.match(page, /draftRecommendations\.map/);
  assert.match(page, /DRAFT ONLY|مسودة فقط/);
  assert.match(page, /لا تنشر عقوداً أو تشغّل وكلاء/);
  assert.match(page, /View draft specification|عرض مواصفات المقترح/);
  assert.match(page, /draftTranslations/);
  assert.doesNotMatch(page, /submitTransaction|sendTransaction|invokeContract|signTransaction/);
});

test("draft recommendations are generated from the already loaded public datasets only", () => {
  assert.match(page, /windows,\s*flow: data\?\.flow \?\? \[\],\s*recent/);
  assert.doesNotMatch(page, /data\?\.proposals|pi_mainnet_agent_proposals|supabase\.from/);
});
