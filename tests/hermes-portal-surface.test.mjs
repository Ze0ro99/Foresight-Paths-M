import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../app/portals/hermes/page.tsx', import.meta.url), 'utf8');
const guide = await readFile(new URL('../app/portals/page.tsx', import.meta.url), 'utf8');

test('Hermes pairing workbench is reachable from an internal portal page', () => {
  assert.match(page, /CloudAgentView/);
  assert.match(page, /Remote execution stays disabled/);
  assert.match(guide, /href: '\/portals\/hermes'/);
});
