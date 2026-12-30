import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  BROWSER_LOCAL_ANALYTICS_LIMITS,
  buildBrowserLocalSelectQuery,
  resolveBrowserLocalFile,
} from '../lib/browser-local-analytics.mjs';

const component = readFileSync(new URL('../components/BrowserLocalAnalyticsWorkbench.tsx', import.meta.url), 'utf8');
const route = readFileSync(new URL('../app/local-analytics/page.tsx', import.meta.url), 'utf8');
const middleware = readFileSync(new URL('../middleware.ts', import.meta.url), 'utf8');
const navigation = readFileSync(new URL('../components/GatewayNavigation.tsx', import.meta.url), 'utf8');
const portalDirectory = readFileSync(new URL('../app/portals/page.tsx', import.meta.url), 'utf8');
const planeDoc = readFileSync(new URL('../docs/FREE_TIER_DATA_PLANE.md', import.meta.url), 'utf8');

test('stable DuckDB-Wasm runtime is pinned and initialized only after explicit user action', () => {
  assert.ok(component.includes('@duckdb/duckdb-wasm@1.32.0/+esm'));
  assert.ok(component.includes('async function initializeEngine()'));
  assert.ok(component.includes('await import('));
  assert.ok(component.includes('new Worker(workerUrl)'));
  assert.ok(component.includes('AsyncDuckDB'));
  assert.ok(component.includes('maximumThreads: 1'));
});

test('local file resolver accepts only bounded CSV, JSON and Parquet with fixed internal paths', () => {
  assert.deepEqual(resolveBrowserLocalFile('Pioneers.CSV', 1024), {
    format: 'csv',
    internalName: 'foresight-local-upload.csv',
    importSql: "CREATE TABLE local_data AS SELECT * FROM read_csv_auto('foresight-local-upload.csv')",
  });
  assert.equal(resolveBrowserLocalFile('hazards.json', 2).format, 'json');
  assert.equal(resolveBrowserLocalFile('sample.parquet', 3).format, 'parquet');
  assert.equal(BROWSER_LOCAL_ANALYTICS_LIMITS.maxFileBytes, 10 * 1024 * 1024);
  assert.throws(() => resolveBrowserLocalFile('large.csv', BROWSER_LOCAL_ANALYTICS_LIMITS.maxFileBytes + 1), /LOCAL_FILE_TOO_LARGE/);
  assert.throws(() => resolveBrowserLocalFile('private.txt', 10), /LOCAL_FILE_FORMAT_UNSUPPORTED/);
  assert.throws(() => resolveBrowserLocalFile('', 10), /LOCAL_FILE_INVALID/);
});

test('query policy accepts only bounded SELECT statements against the local table', () => {
  assert.equal(
    buildBrowserLocalSelectQuery('SELECT COUNT(*) AS records FROM local_data'),
    'SELECT * FROM (SELECT COUNT(*) AS records FROM local_data) AS local_result LIMIT 201',
  );
  assert.throws(() => buildBrowserLocalSelectQuery('SELECT * FROM another_table'), /LOCAL_QUERY_SCOPE/);
  assert.throws(() => buildBrowserLocalSelectQuery('DELETE FROM local_data'), /LOCAL_QUERY_SCOPE/);
  assert.throws(() => buildBrowserLocalSelectQuery('SELECT * FROM local_data; DROP TABLE local_data'), /LOCAL_QUERY_SCOPE/);
  assert.throws(() => buildBrowserLocalSelectQuery("SELECT * FROM local_data WHERE id IN (SELECT id FROM read_csv_auto('https://example.org/x.csv'))"), /LOCAL_QUERY_SCOPE/);
  assert.throws(() => buildBrowserLocalSelectQuery("SELECT * FROM local_data WHERE id IN (SELECT id FROM parquet_scan('/tmp/other.parquet'))"), /LOCAL_QUERY_SCOPE/);
  assert.throws(() => buildBrowserLocalSelectQuery('SELECT * FROM local_data JOIN local_data AS x ON true'), /LOCAL_QUERY_SCOPE/);
  assert.throws(() => buildBrowserLocalSelectQuery('SELECT * FROM local_data -- comment'), /LOCAL_QUERY_SCOPE/);
  assert.throws(() => buildBrowserLocalSelectQuery('SELECT * FROM local_data ' + ' '.repeat(3001)), /LOCAL_QUERY_LENGTH/);
});

test('query limits bound both execution time and returned rows', () => {
  assert.equal(BROWSER_LOCAL_ANALYTICS_LIMITS.maxResultRows, 200);
  assert.equal(BROWSER_LOCAL_ANALYTICS_LIMITS.queryTimeoutMs, 15000);
  assert.equal(BROWSER_LOCAL_ANALYTICS_LIMITS.maxQueryCharacters, 3000);
  assert.ok(component.includes('runWithTimeout'));
  assert.ok(component.includes('active.db.terminate()'));
});

test('local file ingestion uses a browser buffer and never uploads the selected file', () => {
  assert.ok(component.includes('registerFileBuffer'));
  assert.doesNotMatch(component, /\bfetch\s*\(/i);
  assert.doesNotMatch(component, /FormData|XMLHttpRequest|sendBeacon/i);
  assert.ok(component.includes("path: ':memory:'"));
});

test('DuckDB CDN and extension origins are scoped to the local analytics route in CSP', () => {
  assert.ok(middleware.includes("request.nextUrl.pathname === '/local-analytics'"));
  assert.ok(middleware.includes('https://cdn.jsdelivr.net'));
  assert.ok(middleware.includes('https://extensions.duckdb.org'));
  assert.ok(middleware.includes("worker-src 'self' blob:"));
});

test('local analytics route is reachable from the app navigation and portal directory', () => {
  assert.ok(route.includes('BrowserLocalAnalyticsWorkbench'));
  assert.ok(navigation.includes("href: '/local-analytics'"));
  assert.ok(portalDirectory.includes("href: '/local-analytics'"));
});

test('free-tier data-plane documentation records the local-only boundaries', () => {
  assert.ok(planeDoc.includes('Browser-local analytics workspace'));
  assert.ok(planeDoc.includes('No local file, query text or result is transmitted'));
  assert.ok(planeDoc.includes('10 MiB'));
  assert.ok(planeDoc.includes('200 rows'));
});
