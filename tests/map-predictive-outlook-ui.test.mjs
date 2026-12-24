import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const panel = readFileSync(new URL('../components/MapPredictiveOutlookPanel.tsx', import.meta.url), 'utf8');
const workbench = readFileSync(new URL('../components/MapIntelligenceWorkbench.tsx', import.meta.url), 'utf8');
const workspace = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');
const types = readFileSync(new URL('../lib/types.ts', import.meta.url), 'utf8');

test('predictive outlook remains visible above the workbench tabs and is the default desk view', () => {
  assert.match(workbench, /<MapPredictiveOutlookPanel locale=\{locale\} outlook=\{outlook\}/);
  assert.match(workbench, /useState<DeskTab>\('forecasts'\)/);
  assert.match(workspace, /buildMapPredictiveOutlook/);
  assert.match(workspace, /outlook=\{livePredictiveOutlook\}/);
  assert.match(workspace, /<MarketIndicatorsPanel locale=\{locale\} onSnapshotChange=\{setMarketSnapshot\} \/>/);
});

test('the predictive panel distinguishes scenario weights from calibrated probabilities', () => {
  assert.match(panel, /scenarioWeightPct\.toFixed\(1\)/);
  assert.match(panel, /copy\.noCollapse/);
  assert.match(panel, /NOT CALIBRATED/);
  assert.match(panel, /copy\.economicProbability/);
  assert.match(types, /calibratedEconomicCollapseProbability: null/);
});

test('cached, stale and insufficient-evidence states remain visible', () => {
  assert.match(panel, /outlook\.status === 'cached'/);
  assert.match(panel, /copy\.stale/);
  assert.match(panel, /copy\.insufficient/);
  assert.match(panel, /copy\.unavailable/);
  assert.match(panel, /outlook\.forecasts\.length > 0/);
});

test('scenario selection links to the existing map selection state', () => {
  assert.match(panel, /onSelectItem\(\{ kind: 'forecast', id: forecast\.id \}\)/);
  assert.match(workbench, /onSelectItem=\{onSelectItem\}/);
});
