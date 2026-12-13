import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workspace = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');
const marketRoute = readFileSync(new URL('../app/api/market-indicators/route.ts', import.meta.url), 'utf8');
const marketPanel = readFileSync(new URL('../components/MarketIndicatorsPanel.tsx', import.meta.url), 'utf8');

test('global scenario pipeline consumes live source observations, not demo seeds when live signals exist', () => {
  assert.match(workspace, /createForecastEventsFromSignals\(globalSignals\)/);
  assert.match(workspace, /const analysisEvents = useMemo/);
  assert.match(workspace, /const authoredEvents = localizedEvents\.filter\(\(event\) => !seedIds\.has\(event\.id\)\)/);
  assert.match(workspace, /computeScenarioProbabilities\(analysisEvents\)/);
  assert.match(workspace, /generateNextForecasts\(analysisEvents/);
  assert.match(workspace, /events=\{analysisEvents\}/);
  assert.match(workspace, /eventCount=\{analysisEvents\.length\}/);
});

test('live market indicators are displayed separately from Pi and PFO economics', () => {
  assert.match(workspace, /<MarketIndicatorsPanel locale=\{locale\} \/>/);
  assert.match(marketRoute, /data-api\.binance\.vision/);
  assert.match(marketRoute, /revalidate: 300/);
  assert.match(marketPanel, /not PI\/PFO prices/i);
  assert.match(marketPanel, /24-hour spot-market movement|تغيرات سوق التداول الفوري/);
});

test('hypothetical scenario generation does not fabricate real market or telemetry measurements', () => {
  assert.match(workspace, /sourceName: String\([\s\S]{0,140}Hypothetical scenario model/);
  assert.match(workspace, /marketImpactBps: 0/);
  assert.match(workspace, /latencySpikeMs: 0/);
  assert.match(workspace, /disinfoVelocity: 0/);
});
