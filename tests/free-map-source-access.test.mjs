import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getMapPresentation } from '../lib/presentation-mode.mjs';

const map = readFileSync(new URL('../components/FullScreenMapCanvas.tsx', import.meta.url), 'utf8');

test('free map presentation contains only source-derived events and forecasts', () => {
  const sourceEvents = [{ id: 'source-event' }];
  const sourceForecasts = [{ id: 'source-forecast' }];
  const result = getMapPresentation('simple', {
    events: [{ id: 'premium-simulation' }],
    forecasts: [{ id: 'premium-simulation-forecast' }],
    geodesicArcs: [{ id: 'premium-arc' }],
    liveEvents: sourceEvents,
    liveForecasts: sourceForecasts,
  });

  assert.deepEqual(result, {
    events: sourceEvents,
    forecasts: sourceForecasts,
    geodesicArcs: [],
  });
});

test('source-derived event layer and map filters are available without Pro entitlement', () => {
  assert.match(map, /live_events: layers\.live_events/);
  assert.doesNotMatch(map, /live_events: isProMode\s*&&/);

  // Events are a layer of the one map; their toggle is never Pro-gated
  // or hidden (independent layer toggles replaced exclusive modes).
  const eventToggle = map.match(/onClick=\{\(\) => toggleLayer\('live_events'\)\}([\s\S]{0,500})/);
  assert.ok(eventToggle, 'the source-derived events layer control exists');
  assert.doesNotMatch(eventToggle[1], /isProMode|['" ]hidden['" ]/);
  assert.match(map, /<div className="hidden sm:flex items-center gap-1">/);
});

test('encrypted/symbolic layers and cloud or AI actions remain gated by verified Pro mode', () => {
  assert.match(map, /encrypted_maps: isProMode && layers\.encrypted_maps/);
  assert.match(map, /\{isProMode && \(\s*<button[\s\S]{0,400}onClick=\{onOpenCloudAgents\}/);
  assert.match(map, /\{isProMode && \(\s*<button[\s\S]{0,400}onClick=\{onSimulateAiEvent\}/);
});
