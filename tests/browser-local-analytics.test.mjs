import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const component = readFileSync(new URL('../components/BrowserLocalAnalyticsWorkbench.tsx', import.meta.url), 'utf8');
const route = readFileSync(new URL('../app/local-analytics/page.tsx', import.meta.url), 'utf8');
const middleware = readFileSync(new URL('../middleware.ts', import.meta.url), 'utf8');
const navigation = readFileSync(new URL('../components/GatewayNavigation.tsx', import.meta.url), 'utf8');
const portalDirectory = readFileSync(new URL('../app/portals/page.tsx', import.meta.url), 'utf8');
const planeDoc = readFileSync(new URL('../docs/FREE_TIER_DATA_PLANE.md', import.meta.url), 'utf8');

test('browser-local workbench pins the stable MIT DuckDB-Wasm runtime and loads it only after user action', () => {
  assert.match(component, /@duckdb\/duckdb-wasm@1\.32\.0\/\+esm/);
  assert.match(component, /async function initializeEngine\(\)/);
  assert.match(component, /await import\(/);
  assert.match(component, /new Worker\(workerUrl\)/);
  assert.match(component, /new DuckDB|AsyncDuckDB/);
  assert.match(component, /maximumThreads:\s*1/);
});

test('local file ingestion is bounded and stays in the browser', () => {
  assert.match(component, /MAX_FILE_BYTES = 10 \* 1024 \* 1024/);
  assert.match(component, /registerFileBuffer/);
  assert.match(component, /read_csv_auto/);
  assert.match(component, /read_json_auto/);
  assert.match(component, /read_parquet/);
  assert.match(component, /path:\s*':memory:'/);
  assert.doesNotMatch(component, /\bfetch\s*\(/i);
  assert.doesNotMatch(component, /FormData|XMLHttpRequest|sendBeacon/i);
});

test('interactive SQL is limited to bounded read-only local_data queries', () => {
  assert.match(component, /MAX_RESULT_ROWS = 200/);
  assert.match(component, /MAX_QUERY_CHARACTERS = 3000/);
  assert.match(component, /QUERY_TIMEOUT_MS = 15000/);
  assert.match(component, /FROM\\s\+local_data/);
  assert.match(component, /BLOCKED_SQL/);
  assert.match(component, /SELECT \* FROM \(/);
  assert.match(component, /LIMIT '\s*\+ \(MAX_RESULT_ROWS \+ 1\)/);
  assert.match(component, /active\.db\.terminate\(\)/);
});

test('local analytics CDN and extension origins are scoped to its route in CSP', () => {
  assert.match(middleware, /request\.nextUrl\.pathname === '\/local-analytics'/);
  assert.match(middleware, /https:\/\/cdn\.jsdelivr\.net/);
  assert.match(middleware, /https:\/\/extensions\.duckdb\.org/);
  assert.match(middleware, /worker-src 'self' blob:/);
});

test('local analytics route is reachable from the app navigation and portal directory', () => {
  assert.match(route, /BrowserLocalAnalyticsWorkbench/);
  assert.match(navigation, /href: '\/local-analytics'/);
  assert.match(portalDirectory, /href: '\/local-analytics'/);
});

test('free-tier data-plane documentation records the local-only boundaries', () => {
  assert.match(planeDoc, /Browser-local analytics workspace/);
  assert.match(planeDoc, /No local file, query text or result is transmitted/);
  assert.match(planeDoc, /10 MiB/);
  assert.match(planeDoc, /200 rows/);
});
