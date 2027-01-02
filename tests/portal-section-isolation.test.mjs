import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { settleSections } from '../lib/section-load.mjs';

const root = new URL('../', import.meta.url);

test('one failing section never discards the healthy sections', async () => {
  const { results, failed } = await settleSections({
    rooms: async () => ['room-a'],
    memberships: async () => { throw new Error('membership query failed'); },
    market: async () => ({ listings: [1, 2] }),
  });
  assert.deepEqual(results.rooms, { available: true, data: ['room-a'] });
  assert.deepEqual(results.market, { available: true, data: { listings: [1, 2] } });
  assert.deepEqual(results.memberships, { available: false, data: null });
  assert.deepEqual(failed, ['memberships']);
});

test('a synchronously throwing loader is isolated like a rejection', async () => {
  const { results, failed } = await settleSections({
    ok: () => 42,
    boom: () => { throw new Error('sync boom'); },
  });
  assert.equal(results.ok.available, true);
  assert.equal(results.ok.data, 42);
  assert.equal(results.boom.available, false);
  assert.deepEqual(failed, ['boom']);
});

test('all sections failing still resolves with every failure named', async () => {
  const { results, failed } = await settleSections({
    a: async () => { throw new Error('a down'); },
    b: async () => { throw new Error('b down'); },
  });
  assert.equal(results.a.available, false);
  assert.equal(results.b.available, false);
  assert.deepEqual(failed.sort(), ['a', 'b']);
});

test('a hung section times out as failed while healthy sections apply', async () => {
  const { results, failed } = await settleSections({
    hung: () => new Promise(() => {}),
    ok: async () => 'ready',
  }, { timeoutMs: 25 });
  assert.equal(results.hung.available, false);
  assert.deepEqual(results.ok, { available: true, data: 'ready' });
  assert.deepEqual(failed, ['hung']);
});

test('rate-limit and malformed-JSON failures are isolated per section', async () => {
  const { results, failed } = await settleSections({
    limited: async () => { throw Object.assign(new Error('HTTP 429'), { status: 429 }); },
    malformed: async () => JSON.parse('{not json'),
    ok: async () => [1],
  }, { timeoutMs: 1000 });
  assert.equal(results.limited.available, false);
  assert.equal(results.malformed.available, false);
  assert.deepEqual(results.ok, { available: true, data: [1] });
  assert.deepEqual(failed.sort(), ['limited', 'malformed']);
});

test('empty loader map resolves empty', async () => {
  assert.deepEqual(await settleSections({}), { results: {}, failed: [] });
});

// Source contracts: the two panels that discarded healthy sections
// must load through settleSections and must not reintroduce a shared
// Promise.all refresh or definitive unavailable claims on failure.
test('CommunityPortal isolates rooms from memberships and never claims not-configured on probe failure', async () => {
  const source = await readFile(new URL('components/CommunityPortal.tsx', root), 'utf8');
  assert.match(source, /settleSections\(\{/);
  assert.doesNotMatch(source, /Promise\.all\(\[/);
  assert.doesNotMatch(source, /if \(memberResult\.error\) throw/);
  assert.doesNotMatch(source, /copy\.bridgeUnavailable/);
  assert.match(source, /bridgeFailed \? copy\.loadError : copy\.checking/);
});

test('AgentMarketplacePanel isolates every refresh section and keeps unknown availability unknown', async () => {
  const source = await readFile(new URL('components/AgentMarketplacePanel.tsx', root), 'utf8');
  assert.match(source, /settleSections\(\{/);
  assert.doesNotMatch(source, /Promise\.all\(\[/);
  // Transient failures must not be reported as definitive states.
  assert.doesNotMatch(source, /setEconomyAvailable\(false\)/);
  assert.doesNotMatch(source, /setCreatorRightsAvailable\(false\)/);
  // The single remaining definitive claim comes from the server's own
  // INTENT_STORE_UNAVAILABLE code, never from a generic failure.
  assert.equal((source.match(/setIntentStoreAvailable\(false\)/g) ?? []).length, 1);
  assert.match(source, /INTENT_STORE_UNAVAILABLE/);
});
