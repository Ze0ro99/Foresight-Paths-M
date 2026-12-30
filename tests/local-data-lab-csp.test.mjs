import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const middleware = await readFile(new URL('../middleware.ts', import.meta.url), 'utf8');
const navigation = await readFile(new URL('../components/GatewayNavigation.tsx', import.meta.url), 'utf8');
const localDataLab = await readFile(new URL('../components/LocalDataLab.tsx', import.meta.url), 'utf8');
const snapshotArchive = await readFile(new URL('../components/LocalSnapshotArchive.tsx', import.meta.url), 'utf8');

const DUCKDB_PINNED_PATH = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/';
// jsDelivr +esm module graph for @duckdb/duckdb-wasm@1.32.0, verified
// 2026-12-30: duckdb -> apache-arrow@17.0.0 -> flatbuffers@24.3.25, tslib@2.6.3.
const DUCKDB_ESM_GRAPH_PATHS = [
  DUCKDB_PINNED_PATH,
  'https://cdn.jsdelivr.net/npm/apache-arrow@17.0.0/',
  'https://cdn.jsdelivr.net/npm/flatbuffers@24.3.25/',
  'https://cdn.jsdelivr.net/npm/tslib@2.6.3/',
];

test('Wasm execution permission is scoped to the local data lab route', () => {
  assert.match(middleware, /const isLocalDataLabPath = request\.nextUrl\.pathname === '\/portals\/local-data-lab'/);
  assert.match(middleware, /isLocalDataLabPath \? "'wasm-unsafe-eval' /);
  assert.match(middleware, /"worker-src 'self' blob:"/);
});

test('DuckDB-Wasm loads from version-pinned jsDelivr paths, never the whole CDN host', () => {
  // Both consumers import the exact pinned module the CSP allows.
  for (const source of [localDataLab, snapshotArchive]) {
    assert.ok(source.includes(`'${DUCKDB_PINNED_PATH}+esm'`));
    assert.match(source, /importScripts\(/);
  }
  const scriptSrc = middleware.match(/`script-src[^`]+`/)?.[0] ?? '';
  const connectSrc = middleware.match(/`connect-src[^`]+`/)?.[0] ?? '';
  // script-src (route-scoped): the +esm graph plus the blob worker's
  // importScripts(mainWorker) target under the same pinned DuckDB path.
  for (const path of DUCKDB_ESM_GRAPH_PATHS) {
    assert.ok(scriptSrc.includes(path), `script-src must allow ${path}`);
  }
  assert.match(scriptSrc, /isLocalDataLabPath \? "'wasm-unsafe-eval' https:\/\/cdn\.jsdelivr\.net\/npm\/@duckdb\/duckdb-wasm@1\.32\.0\//);
  // connect-src (route-scoped): only the pinned DuckDB path for the .wasm fetch.
  assert.ok(connectSrc.includes(`isLocalDataLabPath ? ' ${DUCKDB_PINNED_PATH}' : ''`));
  // No bare CDN host source anywhere in the policy: every jsDelivr source is
  // a version-pinned /npm/<package>@<version>/ path.
  for (const directive of [scriptSrc, connectSrc]) {
    for (const match of directive.matchAll(/https:\/\/cdn\.jsdelivr\.net(\S*)/g)) {
      assert.match(match[1], /^\/npm\/(?:@[\w-]+\/)?[\w-]+@[\d.]+\//);
    }
  }
  assert.doesNotMatch(middleware, /' https:\/\/cdn\.jsdelivr\.net'/);
});

test('the Local Data Lab is linked in the portal navigation', () => {
  assert.match(navigation, /id: 'local-data-lab', href: '\/portals\/local-data-lab'/);
  assert.match(navigation, /Database,/);
});
