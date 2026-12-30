import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const middleware = await readFile(new URL('../middleware.ts', import.meta.url), 'utf8');
const navigation = await readFile(new URL('../components/GatewayNavigation.tsx', import.meta.url), 'utf8');

test('Wasm execution permission is scoped to the local data lab route', () => {
  assert.match(middleware, /const isLocalDataLabPath = request\.nextUrl\.pathname === '\/portals\/local-data-lab'/);
  assert.match(middleware, /isLocalDataLabPath \? "'wasm-unsafe-eval' "/);
  assert.match(middleware, /isLocalDataLabPath \? ' https:\/\/cdn\.jsdelivr\.net' : ''/);
  assert.match(middleware, /"worker-src 'self' blob:"/);
});

test('the Local Data Lab is linked in the portal navigation', () => {
  assert.match(navigation, /id: 'local-data-lab', href: '\/portals\/local-data-lab'/);
  assert.match(navigation, /Database,/);
});
