import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Pi Mainnet observatory renders a draggable graph from indexed Horizon operations', async () => {
  const component = await read('../components/PiNeuralNetwork.tsx');
  const page = await read('../app/portals/pi-mainnet-observatory/page.tsx');
  assert.match(component, /from '@xyflow\/react'/);
  assert.match(component, /nodesDraggable/);
  assert.match(component, /zoomOnScroll/);
  assert.match(component, /row\.transaction_hash/);
  assert.match(component, /row\.from_account/);
  assert.match(component, /row\.to_account/);
  assert.match(page, /<PiNeuralNetwork recent=\{recent\} locale=\{locale\} \/>/);
  assert.match(component, /read-only simulation/);
  assert.match(component, /do not submit or sign transactions/);
});

test('the observatory links to the authenticated agent workbench without claiming autonomous execution', async () => {
  const component = await read('../components/PiNeuralNetwork.tsx');
  const workbench = await read('../supabase/functions/agent-workbench/workbench.mjs');
  assert.match(component, /href="\/portals\/command-center"/);
  assert.match(workbench, /executionMode: "simulation"/);
  assert.match(workbench, /isMainnetReadOnlyAgentTemplate/);
});
