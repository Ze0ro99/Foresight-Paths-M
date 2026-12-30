import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const component = readFileSync(new URL('../components/LocalSnapshotArchive.tsx', import.meta.url), 'utf8');
const page = readFileSync(new URL('../app/portals/local-data-lab/page.tsx', import.meta.url), 'utf8');
const documentation = readFileSync(new URL('../docs/FREE_TIER_DATA_PLANE.md', import.meta.url), 'utf8');
const archive = readFileSync(new URL('../lib/public-snapshot-archive.mjs', import.meta.url), 'utf8');

test('snapshot archive is integrated into the existing Local Data Lab route', () => {
  assert.ok(page.includes("import LocalSnapshotArchive from '@/components/LocalSnapshotArchive'"));
  assert.ok(page.includes('<LocalSnapshotArchive locale={locale} />'));
});

test('snapshot blobs use IndexedDB and are never uploaded by the archive component', () => {
  assert.ok(archive.includes('indexedDBImpl.open(PUBLIC_SNAPSHOT_ARCHIVE_DB'));
  assert.ok(archive.includes('store.add(record)'));
  assert.doesNotMatch(component, /\bfetch\s*\(/i);
  assert.doesNotMatch(component, /FormData|XMLHttpRequest|sendBeacon/i);
  assert.doesNotMatch(component, /supabase\.from|service_role|PUBLIC_DB|PRIVATE_DB/i);
});

test('snapshot comparison verifies both file checksums before opening DuckDB', () => {
  const compareStart = component.indexOf('async function compareSnapshots()');
  const compareEnd = component.indexOf('\n  function downloadReport()', compareStart);
  assert.ok(compareStart >= 0 && compareEnd > compareStart);
  const block = component.slice(compareStart, compareEnd);
  assert.ok(block.includes('sha256Hex(olderRecord.blob)'));
  assert.ok(block.includes('sha256Hex(newerRecord.blob)'));
  assert.ok(block.indexOf("throw new Error('snapshot_checksum_mismatch')") < block.indexOf('withDuckDB('));
});

test('snapshot capture and comparison retain strict archive, row, and query limits', () => {
  assert.ok(component.includes('MAX_PUBLIC_SNAPSHOTS'));
  assert.ok(component.includes('MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES'));
  assert.ok(component.includes('MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS'));
  assert.ok(component.includes('QUERY_TIMEOUT_MS = 15_000'));
  assert.ok(component.includes('maximumThreads: 1'));
  assert.ok(component.includes("path: ':memory:'"));
  assert.ok(archive.includes('MAX_PUBLIC_SNAPSHOT_FILE_BYTES = 8 * 1024 * 1024'));
  assert.ok(archive.includes('MAX_PUBLIC_SNAPSHOTS = 3'));
});

test('portable comparison report excludes row samples and documents declared source timestamps', () => {
  assert.ok(archive.includes('Sample row contents are omitted from this portable report.'));
  assert.ok(archive.includes('user-declared and are not independently verified'));
  assert.ok(documentation.includes('Browser-local public-data snapshot time travel'));
  assert.ok(documentation.includes('No dataset bytes, SQL, comparison rows or snapshot blobs'));
});

test('snapshot comparison input carries JSDoc types for TypeScript consumers', () => {
  // Regression: without these types TS inferred never[] for the defaulted
  // column arrays and LocalSnapshotArchive failed with TS2322.
  assert.ok(archive.includes('olderColumns?: string[]'));
  assert.ok(archive.includes('newerColumns?: string[]'));
  assert.ok(archive.includes('olderRows: PublicSnapshotRow[]'));
  assert.ok(archive.includes('@returns {PublicSnapshotComparison}'));
});
