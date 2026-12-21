import test from 'node:test';
import assert from 'node:assert/strict';
import { getSupabaseServerHeaders, getSupabaseServerKeyKind, getSupabaseServerUrl } from '../lib/supabase-server-headers.mjs';
import { getExpectedSupabaseProjectHost, isConfiguredSupabaseProjectUrl, MAINNET_SUPABASE_HOST, TESTNET_SUPABASE_HOST } from '../supabase/functions/_shared/project-boundary.mjs';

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

const mainnetUrl = 'https://' + MAINNET_SUPABASE_HOST;
const testnetUrl = 'https://' + TESTNET_SUPABASE_HOST;

test('network-aware Supabase policy selects Mainnet and the isolated Testnet project', () => {
  assert.equal(getExpectedSupabaseProjectHost({
    PI_NETWORK: 'Pi Network',
    NEXT_PUBLIC_PI_NETWORK: 'Pi Network',
    PI_MAINNET_APP_ENABLED: 'true',
    PI_SANDBOX_MODE: 'false',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'false',
  }), MAINNET_SUPABASE_HOST);
  assert.equal(getExpectedSupabaseProjectHost({
    PI_NETWORK: 'Pi Testnet',
    NEXT_PUBLIC_PI_NETWORK: 'Pi Testnet',
    PI_MAINNET_APP_ENABLED: 'false',
    PI_SANDBOX_MODE: 'true',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'true',
  }), TESTNET_SUPABASE_HOST);
  assert.equal(getExpectedSupabaseProjectHost({
    PI_NETWORK: 'Pi Testnet',
    PI_MAINNET_APP_ENABLED: 'false',
    PI_SANDBOX_MODE: 'false',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'false',
  }), TESTNET_SUPABASE_HOST);
});

test('Supabase network policy rejects split-brain flags, mixed network names, and Mainnet/Sandbox contradictions', () => {
  assert.equal(getExpectedSupabaseProjectHost({
    PI_MAINNET_APP_ENABLED: 'true',
    PI_SANDBOX_MODE: 'true',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'true',
  }), null);
  assert.equal(getExpectedSupabaseProjectHost({
    PI_SANDBOX_MODE: 'false',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'true',
  }), null);
  assert.equal(getExpectedSupabaseProjectHost({
    PI_NETWORK: 'Pi Network',
    NEXT_PUBLIC_PI_NETWORK: 'Pi Testnet',
  }), null);
  assert.equal(getExpectedSupabaseProjectHost({ PI_SANDBOX_MODE: 'sometimes' }), null);
});

test('server URL resolver allows only the selected Supabase project and rejects split URL configuration', () => {
  const mainnetEnv = {
    SUPABASE_URL: mainnetUrl,
    NEXT_PUBLIC_SUPABASE_URL: mainnetUrl + '/',
    PI_NETWORK: 'Pi Network',
    NEXT_PUBLIC_PI_NETWORK: 'Pi Network',
    PI_MAINNET_APP_ENABLED: 'true',
    PI_SANDBOX_MODE: 'false',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'false',
  };
  assert.equal(getSupabaseServerUrl(mainnetEnv), mainnetUrl);
  assert.equal(getSupabaseServerUrl({ SUPABASE_URL: mainnetUrl }), mainnetUrl);
  assert.equal(getSupabaseServerUrl({
    SUPABASE_URL: testnetUrl,
    PI_NETWORK: 'Pi Testnet',
    PI_MAINNET_APP_ENABLED: 'false',
    PI_SANDBOX_MODE: 'true',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'true',
  }), testnetUrl);
  assert.equal(getSupabaseServerUrl({
    SUPABASE_URL: testnetUrl,
    PI_NETWORK: 'Pi Network',
    PI_MAINNET_APP_ENABLED: 'true',
    PI_SANDBOX_MODE: 'false',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'false',
  }), '');
  assert.equal(getSupabaseServerUrl({
    SUPABASE_URL: mainnetUrl,
    NEXT_PUBLIC_SUPABASE_URL: testnetUrl,
  }), '');
  for (const invalid of [
    'http://' + MAINNET_SUPABASE_HOST,
    'https://user:pass@' + MAINNET_SUPABASE_HOST,
    'https://' + MAINNET_SUPABASE_HOST + ':8443',
    'https://' + MAINNET_SUPABASE_HOST + '/rest/v1',
    'https://' + MAINNET_SUPABASE_HOST + '?redirect=elsewhere',
    'https://custom-project.supabase.co',
  ]) {
    assert.equal(getSupabaseServerUrl({ SUPABASE_URL: invalid }), '');
  }
  assert.equal(isConfiguredSupabaseProjectUrl(mainnetUrl, {
    PI_MAINNET_APP_ENABLED: 'true',
    PI_SANDBOX_MODE: 'false',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'false',
  }), true);
  assert.equal(isConfiguredSupabaseProjectUrl(testnetUrl, {
    PI_SANDBOX_MODE: 'true',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'true',
  }), true);
});

test('Pi browser client validates the project origin with public network flags', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../lib/supabase/pi-client.ts', import.meta.url), 'utf8');
  assert.match(source, /isConfiguredSupabaseProjectUrl\(url/);
  assert.match(source, /NEXT_PUBLIC_PI_SANDBOX_MODE/);
});
