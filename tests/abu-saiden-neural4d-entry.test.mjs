import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Neural 4D exposes a direct Abu Saiden entry that requests current observatory context', async () => {
  const engine = await read('../components/observatory/Neural4DEngine.tsx');
  const guide = await read('../components/UserGuideAssistant.tsx');
  const route = await read('../app/api/abu-saiden/route.ts');
  assert.ok(engine.includes('href="/guide?from=neural4d"'));
  assert.ok(engine.includes('Open Obsidian AI Brain'));
  assert.ok(guide.includes("searchParams.get('from') === 'neural4d'"));
  assert.ok(guide.includes('NEURAL4D_STARTER_QUESTION'));
  const page = await read('../app/guide/page.tsx');
  assert.ok(page.includes('<Suspense'));
  assert.ok(page.includes('<UserGuideAssistant />'));
  assert.ok(guide.includes('حلّل حالة مرصد 4D الحالية'));
  assert.ok(route.includes('loadFourDSnapshot(network, cloudflareEnv)'));
});

test('4D handoff carries no telemetry, Pi UID, wallet, payment or bearer credential in the URL', async () => {
  const engine = await read('../components/observatory/Neural4DEngine.tsx');
  const guide = await read('../components/UserGuideAssistant.tsx');
  assert.ok(engine.includes('href="/guide?from=neural4d"'));
  assert.doesNotMatch(engine, /href=\{[^}]+(?:telemetry|uid|wallet|token|receipt|payment)/i);
  assert.doesNotMatch(guide, /localStorage|sessionStorage|accessToken/);
  assert.ok(guide.includes("body: JSON.stringify({ question: text, include4DSnapshot })"));
});

test('the assistant remains truthfully local when model gates are closed', async () => {
  const route = await read('../app/api/abu-saiden/route.ts');
  assert.ok(route.includes("mode: 'local_fallback'"));
  assert.ok(route.includes("reason: !enabled ? 'assistant_disabled'"));
  assert.ok(route.includes(": !workersAiReady && !geminiFreeTierConfirmed ? 'free_tier_not_confirmed'"));
  assert.ok(route.includes(": !sharedLimiterReady ? 'shared_limiter_not_ready'"));
});

test('Neural 4D requests a one-time local snapshot handoff and labels its source', async () => {
  const guide = await read('../components/UserGuideAssistant.tsx');
  assert.match(guide, /useState\(\(\) => searchParams\.get\('from'\) === 'neural4d'\)/);
  assert.match(guide, /JSON\.stringify\(\{ question: text, include4DSnapshot \}\)/);
  assert.match(guide, /setInclude4DSnapshot\(false\)/);
  assert.match(guide, /local guide · 4D /);
  assert.doesNotMatch(guide, /accessToken|sessionStorage|localStorage/);
});


test('Neural 4D handoff request is one-shot, including network errors', async () => {
  const guide = await read('../components/UserGuideAssistant.tsx');
  assert.match(guide, /finally\s*\{[\s\S]*?setInclude4DSnapshot\(false\);[\s\S]*?setBusy\(false\);/);
});