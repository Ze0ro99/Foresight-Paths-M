import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Mainnet activity, service status, map sources and Neural 4D use a five-minute automatic refresh interval', async () => {
  const [observatory, serviceStatus, globalPolling, neural] = await Promise.all([
    read('../app/portals/pi-mainnet-observatory/page.tsx'),
    read('../components/ServiceStatusPanel.tsx'),
    read('../lib/global-sense-polling.mjs'),
    read('../components/observatory/Neural4DEngine.tsx'),
  ]);
  assert.match(observatory, /setInterval\(\(\) => \{ void refresh\(\); \}, 300_000\)/);
  assert.match(serviceStatus, /setInterval\(refreshWhenVisible, 300_000\)/);
  assert.match(globalPolling, /GLOBAL_SENSE_POLL_INTERVAL_MS = 300_000/);
  assert.match(neural, /refreshPiHeartbeat\(\), 300_000/);
  assert.match(neural, /refreshHermesStatus\(\), 300_000/);
});

test('Mainnet automatic polling remains single-flight or pauses when the tab is hidden', async () => {
  const [observatory, serviceStatus, workspace] = await Promise.all([
    read('../app/portals/pi-mainnet-observatory/page.tsx'),
    read('../components/ServiceStatusPanel.tsx'),
    read('../components/ResearchWorkspace.tsx'),
  ]);
  assert.match(observatory, /inFlightRef\.current/);
  assert.match(observatory, /document\.visibilityState !== 'visible'/);
  assert.match(serviceStatus, /shouldRefreshServiceStatus\\(document\\.visibilityState, refreshingRef\\.current\\)/);
  assert.match(serviceStatus, /document\\.addEventListener\\('visibilitychange', refreshWhenVisible\\)/);
  assert.match(workspace, /document\.visibilityState !== 'visible'/);
});
