export const NEURAL4D_PHASES = ['DETECT', 'AUDIT', 'INVESTIGATE', 'SOLVE'];

export function clamp01(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

export function deriveNeural4DModel(telemetry) {
  const sourceKeys = ['usgs', 'nasaEonet', 'nasaFirms', 'gdacs', 'gdelt', 'cisaKev', 'who', 'cneos'];
  const availableSources = sourceKeys.filter((key) => {
    const status = telemetry.sourceStatus?.[key];
    return (status === 'live' || status === 'cached') && Number(telemetry.sources?.[key]) > 0;
  });
  const sourceCount = availableSources.reduce((sum, key) => sum + Math.max(0, telemetry.sources[key] || 0), 0);
  const evidenceCount = Math.max(0, telemetry.metrics.evidenceDocumented)
    + Math.max(0, telemetry.metrics.evidenceDisputed)
    + Math.max(0, telemetry.metrics.evidenceSymbolic);
  const risk = clamp01(telemetry.metrics.rNext);
  const hermesConnected = telemetry.piNetwork.hermesPaired === true;
  const baseThreads = Math.min(72, Math.max(8, availableSources.length * 4 + Math.ceil(Math.log2(sourceCount + 1)) * 2 + Math.ceil(evidenceCount / 4)));
  return {
    availableSources,
    sourceCount,
    evidenceCount,
    risk,
    hermesConnected,
    threadCount: Math.min(72, Math.round(baseThreads * (hermesConnected ? 1.5 : 1))),
    pulseHz: Math.max(0, Math.min(8, telemetry.metrics.phiPi * (hermesConnected ? 1.25 : 1))),
    dataTimestamp: telemetry.fetchedAtUtc || null,
    dataStatus: availableSources.length ? 'source-backed' : 'no-verified-source-data',
    solutionTrigger: risk > 0.45 || hermesConnected,
    confidenceLabel: 'heuristic-not-calibrated',
  };
}

export function createNeural4DDraft(telemetry) {
  const model = deriveNeural4DModel(telemetry);
  return {
    createdAt: new Date().toISOString(),
    sourceStatus: model.dataStatus,
    sourceTimestamp: model.dataTimestamp,
    riskIndex: Number((model.risk * 100).toFixed(1)),
    phiPi: telemetry.metrics.phiPi,
    documented: telemetry.metrics.evidenceDocumented,
    disputed: telemetry.metrics.evidenceDisputed,
    symbolic: telemetry.metrics.evidenceSymbolic,
    hermesPaired: model.hermesConnected,
    recommendedAgent: telemetry.metrics.disinfoPeak > 65
      ? 'Evidence & Narrative Verification Agent (draft)'
      : 'Temporal Risk & Source Coverage Sentinel (draft)',
    sorobanSpec: telemetry.scenarios.chronicFragility >= telemetry.scenarios.digitalFragmentation
      ? 'Monitoring / Alert Oracle concept (hash-only draft; no signing or deployment)'
      : 'Circuit-breaker monitoring concept (hash-only draft; no signing or deployment)',
    status: 'draft_only',
    caveat: 'Derived from available workspace telemetry; not calibrated probability, verified causal proof, or authorization to execute.',
  };
}
