import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Obsidian AI Brain is the only user-facing assistant brand', async () => {
  const [assistant, neural4d, guidePage, readme, canonicalDoc] = await Promise.all([
    read('../components/UserGuideAssistant.tsx'),
    read('../components/observatory/Neural4DEngine.tsx'),
    read('../app/guide/page.tsx'),
    read('../README.md'),
    read('../docs/OBSIDIAN_AI_BRAIN.md'),
  ]);
  for (const content of [assistant, neural4d, guidePage, readme]) {
    assert.match(content, /Obsidian AI Brain/);
    assert.doesNotMatch(content, /Abu Saiden|أبو سايدن|أبا سايدن/i);
  }
  assert.match(canonicalDoc, /^# Obsidian AI Brain/m);
  assert.match(canonicalDoc, /legacy implementation compatibility/i);
});

test('the existing assistant endpoint remains available as a compatibility route', async () => {
  const assistant = await read('../components/UserGuideAssistant.tsx');
  const canonicalDoc = await read('../docs/OBSIDIAN_AI_BRAIN.md');
  assert.ok(assistant.includes("fetch('/api/abu-saiden'"));
  assert.ok(canonicalDoc.includes('`/api/abu-saiden`'));
  assert.match(canonicalDoc, /preserve route compatibility and existing SQLite quota state/i);
});

test('Neural 4D opens the canonical assistant brand without changing the handoff route', async () => {
  const neural4d = await read('../components/observatory/Neural4DEngine.tsx');
  const contract = await read('../tests/abu-saiden-neural4d-entry.test.mjs');
  assert.match(neural4d, /Open Obsidian AI Brain/);
  assert.ok(neural4d.includes('href="/guide?from=neural4d"'));
  assert.match(contract, /Open Obsidian AI Brain/);
});
