import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isExpectedSupabaseProjectUrl } from '../supabase/functions/_shared/project-boundary.mjs';

const MAINNET_HOST = 'zbnhrfndkonltgvwsiev.supabase.co';

test('Supabase project boundary accepts only the canonical HTTPS Mainnet project origin', () => {
  assert.equal(isExpectedSupabaseProjectUrl('https://' + MAINNET_HOST, MAINNET_HOST), true);
  assert.equal(isExpectedSupabaseProjectUrl('https://' + MAINNET_HOST + '/', MAINNET_HOST), true);
  assert.equal(isExpectedSupabaseProjectUrl('http://' + MAINNET_HOST, MAINNET_HOST), false);
  assert.equal(isExpectedSupabaseProjectUrl('https://mlrbbnjoczpfmbgewgrm.supabase.co', MAINNET_HOST), false);
  assert.equal(isExpectedSupabaseProjectUrl('https://user:pass@' + MAINNET_HOST, MAINNET_HOST), false);
  assert.equal(isExpectedSupabaseProjectUrl('https://' + MAINNET_HOST + ':8443', MAINNET_HOST), false);
  assert.equal(isExpectedSupabaseProjectUrl('https://' + MAINNET_HOST + '/rest/v1', MAINNET_HOST), false);
  assert.equal(isExpectedSupabaseProjectUrl('https://' + MAINNET_HOST + '?redirect=other', MAINNET_HOST), false);
  assert.equal(isExpectedSupabaseProjectUrl('not a URL', MAINNET_HOST), false);
});

test('Mainnet Supabase source refresh and Hermes functions enforce the fixed project host', async () => {
  const paths = [
    '../supabase/functions/news-refresh/index.ts',
    '../supabase/functions/hazard-refresh/index.ts',
    '../supabase/functions/cisa-kev-refresh/index.ts',
    '../supabase/functions/pi-mainnet-indexer/index.ts',
    '../supabase/functions/hermes-runtime/index.ts',
  ];
  const sources = await Promise.all(paths.map((path) =>
    readFile(new URL(path, import.meta.url), 'utf8'),
  ));
  for (const source of sources) {
    assert.match(source, /isExpectedSupabaseProjectUrl/);
    assert.match(source, /zbnhrfndkonltgvwsiev\.supabase\.co/);
  }
});
