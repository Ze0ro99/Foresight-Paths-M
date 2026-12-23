import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workspace = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');
const commandCenter = readFileSync(new URL('../components/observatory/CommandCenterCanvas.tsx', import.meta.url), 'utf8');
const neural4d = readFileSync(new URL('../components/observatory/Neural4DEngine.tsx', import.meta.url), 'utf8');
const neuralModel = readFileSync(new URL('../lib/obsidian/neural4d-model.mjs', import.meta.url), 'utf8');

test('one shared map outlook snapshot flows from the workspace into Opsaeden and Neural 4D', () => {
  assert.match(workspace, /const livePredictiveOutlook = useMemo<MapPredictiveOutlook>/);
  assert.match(workspace, /predictiveOutlook=\{livePredictiveOutlook\}/);
  assert.match(commandCenter, /<Neural4DEngine telemetry=\{telemetry\} predictiveOutlook=\{predictiveOutlook\} \/>/);
  assert.match(neural4d, /deriveNeural4DModel\(engineTelemetry, piHeartbeat, predictiveOutlook\)/);
});

test('Opsaeden displays source coverage, momentum and cross-domain context without claiming causal proof', () => {
  assert.match(commandCenter, /data-testid="opsaeden-map-outlook"/);
  assert.match(commandCenter, /Source observations · 24h/);
  assert.match(commandCenter, /Signal momentum/);
  assert.match(commandCenter, /Cross-domain watch/);
  assert.match(commandCenter, /Not a causal finding/);
  assert.match(commandCenter, /economic-collapse probability is not calculated/i);
});

test('Neural 4D uses map observation volume for a separate glow layer and preserves the Pi pulse input', () => {
  assert.match(neural4d, /uniform float uMapActivity/);
  assert.match(neural4d, /getUniformLocation\(program, 'uMapActivity'\), model\.mapOutlook\.activityIntensity/);
  assert.match(neural4d, /getUniformLocation\(program, 'uPulse'\), model\.pulseHz/);
  assert.match(neural4d, /The cyan map glow reflects source-observation volume only/);
  assert.match(neuralModel, /const mapActivityIntensity = mapEvidenceCount === null \? 0 : clamp01\(mapEvidenceCount \/ 30\)/);
  assert.match(neuralModel, /mapCrossDomainSignal === 'convergent_watch'/);
});

test('Neural 4D stores map context only as an uncalibrated, draft-only read-only summary', () => {
  assert.match(neuralModel, /mapOutlook: model\.mapOutlook/);
  assert.match(neuralModel, /Map scenario weights: .*uncalibrated/);
  assert.match(neuralModel, /draft_only/);
  assert.match(neuralModel, /no signing, deployment or payment/i);
});
