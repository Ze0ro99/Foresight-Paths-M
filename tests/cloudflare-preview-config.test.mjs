import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(
  readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'),
);

test('Cloudflare Worker Previews are configured with isolated non-production values', () => {
  assert.equal(config.name, 'foresight-paths-mainnet-backup');
  assert.ok(config.previews && typeof config.previews === 'object');

  const vars = config.previews.vars;
  const required = [
    'PI_NETWORK',
    'PI_MAINNET_APP_ENABLED',
    'PI_SANDBOX_MODE',
    'NEXT_PUBLIC_PI_SANDBOX_MODE',
    'NEXT_PUBLIC_SITE_URL',
    'SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'GEMINI_MODEL',
    'PLATFORM_FEE_BPS',
    'PI_PAYMENTS_ENABLED',
    'PI_PAYMENT_INTENT_LEDGER_READY',
    'PI_ENTITLEMENT_LEDGER_ENABLED',
    'PI_MAINNET_PAYMENTS_APPROVED',
  ];

  for (const key of required) {
    assert.equal(typeof vars[key], 'string', key + ' must be a string');
    assert.notEqual(vars[key].trim(), '', key + ' must not be empty');
  }

  assert.equal(vars.PI_MAINNET_APP_ENABLED, 'false');
  assert.equal(vars.PI_SANDBOX_MODE, 'true');
  assert.equal(vars.NEXT_PUBLIC_PI_SANDBOX_MODE, 'true');
  assert.equal(vars.PI_PAYMENTS_ENABLED, 'false');
  assert.equal(vars.PI_PAYMENT_INTENT_LEDGER_READY, 'false');
  assert.equal(vars.PI_ENTITLEMENT_LEDGER_ENABLED, 'false');
  assert.equal(vars.PI_MAINNET_PAYMENTS_APPROVED, 'false');

  assert.equal(vars.SUPABASE_URL, 'https://mlrbbnjoczpfmbgewgrm.supabase.co');
  assert.equal(vars.NEXT_PUBLIC_SUPABASE_URL, vars.SUPABASE_URL);
  assert.notEqual(vars.SUPABASE_URL, config.vars.SUPABASE_URL);
  assert.match(vars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, /^sb_publishable_/);
  assert.equal(vars.NEXT_PUBLIC_SITE_URL, 'https://preview.invalid');

  for (const secretName of [
    'PI_APP_SESSION_SECRET',
    'PI_APP_VALIDATION_KEY',
    'SUPABASE_SECRET_KEY',
    'GEMINI_API_KEY',
  ]) {
    assert.equal(Object.hasOwn(vars, secretName), false, secretName + ' must not be stored as a Wrangler var');
  }
});
