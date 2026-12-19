import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  getSupabaseServerHeaders,
  getSupabaseServerKeyKind,
  getSupabaseServerUrl,
} from '../lib/supabase-server-headers.mjs';
import {
  isMainnetSupabaseUrl,
  MAINNET_SUPABASE_URL,
} from '../lib/supabase/project-policy.mjs';

test('modern secret keys are sent only in apikey', () => {
  assert.deepEqual(getSupabaseServerHeaders('sb_secret_server_key'), { apikey: 'sb_secret_server_key' });
});

test('legacy service_role JWTs are accepted, but anon JWTs are rejected', () => {
  const serviceRole = 'header.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signature';
  const anon = 'header.eyJyb2xlIjoiYW5vbiJ9.signature';
  assert.equal(getSupabaseServerKeyKind(serviceRole), 'legacy_service_role_jwt');
  assert.deepEqual(getSupabaseServerHeaders(serviceRole), { apikey: serviceRole, Authorization: 'Bearer ' + serviceRole });
  assert.equal(getSupabaseServerKeyKind(anon), 'legacy_anon_jwt');
  assert.throws(() => getSupabaseServerHeaders(anon), /elevated Supabase server key/);
});

test('publishable, unknown, malformed and empty keys are rejected', () => {
  for (const key of ['sb_publishable_public_key', 'not-a-key', 'header.payload.signature', '']) {
    assert.throws(() => getSupabaseServerHeaders(key), /Supabase server API key|elevated Supabase server key/);
  }
});

test('Mainnet project policy accepts only the canonical HTTPS Supabase origin', () => {
  assert.equal(isMainnetSupabaseUrl(MAINNET_SUPABASE_URL), true);
  assert.equal(isMainnetSupabaseUrl(`${MAINNET_SUPABASE_URL}///`), true);
  for (const value of [
    'https://mlrbbnjoczpfmbgewgrm.supabase.co',
    'https://customproject.supabase.co',
    'http://zbnhrfndkonltgvwsiev.supabase.co',
    'https://user:password@zbnhrfndkonltgvwsiev.supabase.co',
    'https://zbnhrfndkonltgvwsiev.supabase.co:8443',
    'https://zbnhrfndkonltgvwsiev.supabase.co/rest/v1',
    'https://zbnhrfndkonltgvwsiev.supabase.co?redirect=elsewhere',
  ]) assert.equal(isMainnetSupabaseUrl(value), false, value);
});

test('Mainnet server URL resolver rejects Testnet, untrusted and split-brain URL configuration', () => {
  assert.equal(getSupabaseServerUrl({ SUPABASE_URL: MAINNET_SUPABASE_URL }), MAINNET_SUPABASE_URL);
  assert.equal(getSupabaseServerUrl({ NEXT_PUBLIC_SUPABASE_URL: MAINNET_SUPABASE_URL }), MAINNET_SUPABASE_URL);
  assert.equal(getSupabaseServerUrl({
    SUPABASE_URL: MAINNET_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: `${MAINNET_SUPABASE_URL}/`,
  }), MAINNET_SUPABASE_URL);
  assert.equal(getSupabaseServerUrl({
    SUPABASE_URL: 'https://mlrbbnjoczpfmbgewgrm.supabase.co',
    NEXT_PUBLIC_SUPABASE_URL: MAINNET_SUPABASE_URL,
  }), '');
  assert.equal(getSupabaseServerUrl({
    SUPABASE_URL: 'https://customproject.supabase.co',
  }), '');
});

test('Pi browser Supabase client enforces the same Mainnet project boundary', async () => {
  const source = await readFile(new URL('../lib/supabase/pi-client.ts', import.meta.url), 'utf8');
  assert.match(source, /isMainnetSupabaseUrl\(url\)/);
  assert.match(source, /supabase\/project-policy\.mjs/);
});
