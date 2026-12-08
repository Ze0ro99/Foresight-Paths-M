import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveNeural4DModel,
  MAX_NEURAL4D_THREADS,
  NEURAL4D_STAGES,
} from "../lib/obsidian/neural4d-model.mjs";
import { serializeJsonCanvas } from "../lib/obsidian/json-canvas.mjs";

function telemetry(overrides = {}) {
  return {
    sources: { usgs: 12, nasaEonet: 8, gdelt: 0, cisaKev: 0 },
    sourceStatus: { usgs: "live", nasaEonet: "cached", gdelt: "registered", cisaKev: "unavailable" },
    piNetwork: { sdkConnected: true, premiumActive: false, hermesPaired: false, localModel: "local" },
    metrics: {
      analysisRecords: 64, evidenceDocumented: 12, evidenceDisputed: 3, evidenceSymbolic: 1,
      rNext: 0.2, disinfoPeak: 30, resilienceScore: 72,
    },
    scenarios: { chronicFragility: 52, digitalFragmentation: 34 },
    ...overrides,
  };
}

test("4D model exposes the four causal stages in order", () => {
  const model = deriveNeural4DModel(telemetry());
  assert.deepEqual(model.stages.map((stage) => stage.id), ["detect", "audit", "ach", "solve"]);
  assert.equal(NEURAL4D_STAGES.length, 4);
});

test("source density counts only live and cached evidence feeds", () => {
  const model = deriveNeural4DModel(telemetry());
  assert.equal(model.availableSources, 20);
  assert.equal(model.sourceCoverage.live, 1);
  assert.equal(model.sourceCoverage.cached, 1);
  assert.equal(model.sourceCoverage.unavailable, 1);
});

test("solution synthesis activates at the normalized 45 percent Rnext threshold", () => {
  assert.equal(deriveNeural4DModel(telemetry({ metrics: { ...telemetry().metrics, rNext: 0.449 } })).trigger, false);
  assert.equal(deriveNeural4DModel(telemetry({ metrics: { ...telemetry().metrics, rNext: 0.45 } })).trigger, true);
});

test("verified Hermes pairing increases visual density but never exceeds the hard cap", () => {
  const standard = deriveNeural4DModel(telemetry());
  const paired = deriveNeural4DModel(telemetry({
    piNetwork: { sdkConnected: true, premiumActive: false, hermesPaired: true, localModel: "local" },
  }));
  assert.equal(paired.hermesMultiplier, 2.5);
  assert.equal(paired.threadCount, Math.min(MAX_NEURAL4D_THREADS, standard.baseThreads * 2.5));
  assert.ok(paired.threadCount <= MAX_NEURAL4D_THREADS);
  assert.equal(paired.trigger, true);
});

test("risk values are bounded and do not allow malformed telemetry to create unbounded threads", () => {
  const model = deriveNeural4DModel(telemetry({
    metrics: { rNext: 99, disinfoPeak: -20, analysisRecords: 1e50, resilienceScore: 1000 },
  }));
  assert.equal(model.risk, 1);
  assert.equal(model.disinfoPeak, 0);
  assert.equal(model.readinessIndex, 100);
  assert.ok(model.threadCount <= MAX_NEURAL4D_THREADS);
});

test("empty or unavailable inputs do not fabricate live source counts", () => {
  const model = deriveNeural4DModel({
    sources: { usgs: 500 },
    sourceStatus: { usgs: "unavailable" },
    piNetwork: { hermesPaired: false },
    metrics: { rNext: Number.NaN, analysisRecords: -1 },
    scenarios: {},
  });
  assert.equal(model.availableSources, 0);
  assert.equal(model.risk, 0);
  assert.equal(model.trigger, false);
});


test("four-stage Obsidian canvas serializes with valid node and edge references", () => {
  const nodes = NEURAL4D_STAGES.map((stage, index) => ({
    id: "n4d-" + stage.id,
    type: "text",
    x: index * 360,
    y: 0,
    width: 320,
    height: 140,
    color: "6",
    text: "# " + stage.label + "\\nDraft-only Observatory stage.",
  }));
  const edges = nodes.slice(0, 3).map((node, index) => ({
    id: "n4d-edge-" + index,
    fromNode: node.id,
    toNode: nodes[index + 1].id,
    fromSide: "right",
    toSide: "left",
    color: "6",
  }));
  const serialized = serializeJsonCanvas({ nodes, edges });
  const parsed = JSON.parse(serialized);
  assert.equal(parsed.nodes.length, 4);
  assert.equal(parsed.edges.length, 3);
  assert.match(parsed.nodes[3].text, /SOLUTION SYNTHESIS/);
});
