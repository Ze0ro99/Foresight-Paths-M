import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('observatory surfaces network velocity and recent operations from the existing payload', async () => {
  const page = await read('../app/portals/pi-mainnet-observatory/page.tsx');

  // Velocity section renders the already-fetched aggregate insights.
  assert.ok(page.includes('{c.velocity}'));
  assert.ok(page.includes('shortWindow?.operationsPerMinute'));
  assert.ok(page.includes('shortWindow?.paymentsPerMinute'));
  assert.ok(page.includes('networkInsights.shortWindowMomentumPct'));
  assert.ok(page.includes('networkInsights.nodeSample.uniqueNodes'));
  assert.ok(page.includes('networkInsights.recentOperationLayers.map'));
  assert.ok(page.includes('copyNetworkReport'));
  assert.ok(page.includes('{c.sampleNote}'));

  // Recent operations table is bounded and shows honest success state.
  assert.ok(page.includes('{c.recent}'));
  assert.ok(page.includes('recent.slice(0, 15)'));
  assert.ok(page.includes('row.transaction_successful === false'));
  assert.ok(page.includes('account(row.from_account ?? row.source_account)'));

  // No extra network fetch was added for these sections.
  assert.equal(page.match(/fetch\(/g)?.length, 1);
  assert.ok(page.includes("fetch('/api/pi/mainnet-activity'"));
});
