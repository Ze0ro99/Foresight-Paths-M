import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const engine = await readFile(new URL('../lib/world-monitor-engine.ts', import.meta.url), 'utf8');
const types = await readFile(new URL('../lib/types.ts', import.meta.url), 'utf8');

test('source event evidence classification is distinct from symbolic Pi/Gematria overlays', () => {
  assert.match(engine, /epistemicTier: 'documented'/);
  assert.match(engine, /overlayEpistemicTier: 'symbolic'/);
  assert.match(types, /overlayEpistemicTier\?: EpistemicTier/);
});
