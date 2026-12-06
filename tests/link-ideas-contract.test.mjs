import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('AI project roadmap is Pi-authenticated, bounded, rate-limited, and suggestion-only', async () => {
  const route = await read('../app/api/links/ideas/route.ts');
  assert.match(route, /readBoundedJsonObject\(request, MAX_BODY_BYTES\)/);
  assert.match(route, /exchangePiAccessToken\(token\)/);
  assert.match(route, /consume_url_inspection_slot/);
  assert.match(route, /new GoogleGenAI/);
  assert.match(route, /untrusted public-page metadata/);
  assert.match(route, /automatic changes/i);
  assert.doesNotMatch(route, /Pi\.createPayment|payments\/approve|payments\/complete|wallet\.sign|child_process|exec\(/);
});

test('AI roadmap only sends bounded passive metadata, never full URLs or fetched page HTML', async () => {
  const route = await read('../app/api/links/ideas/route.ts');
  assert.match(route, /fetched HTML, access token/);
  assert.match(route, /requestedHost/);
  assert.doesNotMatch(route, /fetch\(scanSummary\.finalUrl|fetch\(report\.finalUrl/);
});

test('Gemini roadmap returns the deterministic fallback for provider errors and empty responses', async () => {
  const route = await read('../app/api/links/ideas/route.ts');
  assert.match(route, /buildDeterministicProjectRoadmap\(scanSummary, locale\)/);
  assert.match(route, /Gemini returned an empty roadmap; deterministic fallback returned/);
  assert.match(route, /Gemini project roadmap failed; deterministic fallback returned/);
  assert.match(route, /mode: 'deterministic_fallback'/);
  assert.doesNotMatch(route, /Gemini returned an empty recommendation\.'\s*\},\s*502/);
});
