export const NEURAL4D_STAGES = Object.freeze([
  { id: "detect", label: "DETECTION", axisX: -1.35 },
  { id: "audit", label: "AUDITING", axisX: -0.45 },
  { id: "ach", label: "INVESTIGATION · ACH", axisX: 0.45 },
  { id: "solve", label: "SOLUTION SYNTHESIS", axisX: 1.35 },
]);

export const MAX_NEURAL4D_THREADS = 180;

function finite(value, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

/**
 * Build a bounded, deterministic rendering model from the Observatory's current
 * telemetry. This model is a visualization aid, not a calibrated risk score.
 */
export function deriveNeural4DModel(telemetry) {
  const sources = telemetry?.sources && typeof telemetry.sources === "object" ? telemetry.sources : {};
  const statuses = telemetry?.sourceStatus && typeof telemetry.sourceStatus === "object" ? telemetry.sourceStatus : {};
  const metrics = telemetry?.metrics && typeof telemetry.metrics === "object" ? telemetry.metrics : {};
  const scenarios = telemetry?.scenarios && typeof telemetry.scenarios === "object" ? telemetry.scenarios : {};
  const piNetwork = telemetry?.piNetwork && typeof telemetry.piNetwork === "object" ? telemetry.piNetwork : {};

  const availableSources = Object.keys(sources).reduce((sum, key) => {
    const status = statuses[key];
    const count = finite(sources[key]);
    return sum + ((status === "live" || status === "cached") ? Math.max(0, count) : 0);
  }, 0);

  const evidenceRecords = Math.max(0,
    finite(metrics.evidenceDocumented) +
    finite(metrics.evidenceDisputed) +
    finite(metrics.evidenceSymbolic),
  );
  const analysisRecords = Math.max(0, finite(metrics.analysisRecords));
  const risk = clamp(finite(metrics.rNext), 0, 1);
  const disinfoPeak = clamp(finite(metrics.disinfoPeak), 0, 100);
  const hermesPaired = piNetwork.hermesPaired === true;

  const sourceDensity = Math.min(28, Math.ceil(Math.log2(availableSources + 1) * 4));
  const evidenceDensity = Math.min(20, Math.ceil(Math.log2(evidenceRecords + 1) * 3));
  const analysisDensity = Math.min(44, Math.ceil(Math.log2(analysisRecords + 1) * 5));
  const baseThreads = clamp(32 + sourceDensity + evidenceDensity + analysisDensity, 32, 96);
  const hermesMultiplier = hermesPaired ? 2.5 : 1;
  const threadCount = Math.min(MAX_NEURAL4D_THREADS, Math.round(baseThreads * hermesMultiplier));

  const trigger = risk >= 0.45 || hermesPaired;
  const chronicFragility = finite(scenarios.chronicFragility, -1);
  const digitalFragmentation = finite(scenarios.digitalFragmentation, -1);
  const recommendedAgent = disinfoPeak > 65
    ? "Narrative Verification & Evidence Auditor"
    : risk >= 0.45
      ? "Geospatial Risk & Infrastructure Sentinel"
      : "Observatory Signal Quality & Continuity Agent";
  const sorobanContractType = chronicFragility >= 0 && chronicFragility >= digitalFragmentation
    ? "Read-only Parametric Escrow & Alert Oracle specification"
    : "Read-only Circuit-breaker & Telemetry Notary specification";

  return {
    stages: NEURAL4D_STAGES,
    availableSources,
    evidenceRecords,
    analysisRecords,
    risk,
    disinfoPeak,
    hermesPaired,
    hermesMultiplier,
    baseThreads,
    threadCount,
    trigger,
    recommendedAgent,
    sorobanContractType,
    readinessIndex: Math.round(clamp(finite(metrics.resilienceScore), 0, 100)),
    sourceCoverage: {
      live: Object.values(statuses).filter((status) => status === "live").length,
      cached: Object.values(statuses).filter((status) => status === "cached").length,
      unavailable: Object.values(statuses).filter((status) => status === "unavailable").length,
    },
  };
}
