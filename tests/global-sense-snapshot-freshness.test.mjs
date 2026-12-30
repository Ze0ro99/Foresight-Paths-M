import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workspace = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');
const snapshotRoute = readFileSync(new URL('../app/api/global-sense/snapshot/route.ts', import.meta.url), 'utf8');

function cachedSnapshotRefreshCallback() {
  const start = workspace.indexOf('const refreshCachedHazards = useCallback');
  const end = workspace.indexOf('const handleSenseNow', start);
  assert.ok(start >= 0 && end > start, 'cached snapshot refresh callback must exist');
  return workspace.slice(start, end);
}

test('read-only hazard snapshots merge observations without changing live source freshness', () => {
  const callback = cachedSnapshotRefreshCallback();
  assert.match(callback, /fetch\('\/api\/global-sense\/snapshot'/);
  assert.match(callback, /setGlobalSignals/);
  assert.doesNotMatch(callback, /setLastSenseUtc/);
  assert.match(callback, /setSenseSourceStatus\(\(current\) => current \?\?/);
  assert.match(callback, /setSenseCoverageNote\(\(current\) => current \?\?/);
});

test('snapshot route explicitly identifies a read-only cached observation response', () => {
  assert.match(snapshotRoute, /snapshotMode: 'read_only_persisted_observations'/);
  assert.match(snapshotRoute, /const fetchedAtUtc = new Date\(\)\.toISOString\(\)/);
  assert.match(snapshotRoute, /Cached records are not live telemetry/);
});
