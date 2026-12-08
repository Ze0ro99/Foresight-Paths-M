import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveNeural4DModel, createNeural4DDraft } from '../lib/obsidian/neural4d-model.mjs';

const telemetry = {
  sources: { usgs: 20, nasaEonet: 5, nasaFirms: 0, gdacs: 0, gdelt: 2, cisaKev: 0, who: 0, cneos: 0 },
  sourceStatus: { usgs: 'live', nasaEonet: 'cached', nasaFirms: 'unknown', gdacs: 'unavailable', gdelt: 'live', cisaKev: 'unknown', who: 'unknown', cneos: 'unknown' },
  piNetwork: { sdkConnected: true, premiumActive: false, hermesPaired: false, localModel: 'not reported' },
  metrics: { analysisRecords: 4, evidenceDocumented: 3, evidenceDisputed: 1, evidenceSymbolic: 2, phiPi: 1.4, entropyHpi: 0.5, rNext: 0.46, disinfoPeak: 30, impactBps: 0, resilienceScore: 60, activeAgents: 0, draftContracts: 0, pfoBalanceReadOnly: 0 },
  metricAvailability: { activeAgents: 'unknown', draftContracts: 'unknown', pfoBalanceReadOnly: 'unknown' },
  scenarios: { chronicFragility: 60, digitalFragmentation: 40, structuralAdaptation: 30, cyberEscalation: null },
  fetchedAtUtc: '2026-12-08T12:00:00Z',
};

test('4D model derives source-backed counts and clamps density to constrained-device budget', () => {
  const result = deriveNeural4DModel(telemetry);
  assert.equal(result.sourceCount, 27);
  assert.equal(result.dataStatus, 'source-backed');
  assert.ok(result.threadCount <= 72);
  assert.equal(result.solutionTrigger, true);
  assert.equal(result.hermesConnected, false);
});

test('unavailable and unknown feeds do not contribute synthetic live counts', () => {
  const result = deriveNeural4DModel({ ...telemetry, sourceStatus: Object.fromEntries(Object.keys(telemetry.sourceStatus).map((key) => [key, 'unavailable'])) });
  assert.equal(result.sourceCount, 0);
  assert.equal(result.dataStatus, 'no-verified-source-data');
});

test('Hermes flag only changes rendering density and draft metadata, never authorizes execution', () => {
  const result = deriveNeural4DModel({ ...telemetry, piNetwork: { ...telemetry.piNetwork, hermesPaired: true } });
  const draft = createNeural4DDraft({ ...telemetry, piNetwork: { ...telemetry.piNetwork, hermesPaired: true } });
  assert.equal(result.hermesConnected, true);
  assert.ok(result.threadCount >= deriveNeural4DModel(telemetry).threadCount);
  assert.equal(draft.status, 'draft_only');
  assert.match(draft.sorobanSpec, /no signing or deployment/);
});

test('draft exposes timestamp and evidence categories without treating risk as calibrated confidence', () => {
  const draft = createNeural4DDraft(telemetry);
  assert.equal(draft.sourceTimestamp, telemetry.fetchedAtUtc);
  assert.equal(draft.documented, 3);
  assert.equal(draft.disputed, 1);
  assert.equal(draft.symbolic, 2);
  assert.equal(draft.confidence, undefined);
  assert.equal(draft.status, 'draft_only');
});
