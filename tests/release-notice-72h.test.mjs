import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../components/ReleaseNotice72h.tsx', import.meta.url), 'utf8');

test('release notice schedules automatic dismissal at the remaining 72-hour deadline', () => {
  assert.match(source, /const DISPLAY_MS = 72 \* 60 \* 60 \* 1000/);
  assert.match(source, /const remainingMs = Math\.max\(0, DISPLAY_MS - \(now - startedAt\)\)/);
  assert.match(source, /window\.setTimeout\(\(\) => setVisible\(false\), remainingMs\)/);
  assert.match(source, /window\.clearTimeout\(hideTimer\)/);
});

test('release notice persists first-seen and dismissed state per release version', () => {
  assert.match(source, /foresight-release-notice-2\.0\.21/);
  assert.match(source, /:firstSeen/);
  assert.match(source, /:dismissed/);
});
