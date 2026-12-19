import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261219170000_mainnet_chain_retention_48h.sql', import.meta.url),
  'utf8',
);

test('Mainnet chain retention is bounded and preserves historical Pi payment evidence', () => {
  assert.match(migration, /now\(\)\s*-\s*interval '48 hours'/i);
  assert.match(migration, /interval '7 days'/i);
  assert.match(migration, /pi_subscription_payments/i);
  assert.match(migration, /pi_subscription_payment_intents/i);
  assert.match(migration, /pg_catalog\.lower\(p\.txid\).*pg_catalog\.lower\(/is);
  assert.match(migration, /limit 50000/i);
  assert.match(migration, /for update skip locked/i);
  assert.match(migration, /limit 5/i);
  assert.match(migration, /cron\.schedule/i);
});

test('retention never mutates protected subscription, wallet or private ledger tables', () => {
  for (const protectedName of [
    'pi_subscription_payments',
    'pi_subscription_payment_intents',
    'user_wallets',
    'pi_financial_entries',
    'pi_financial_accounts',
    'pi_financial_transactions',
  ]) {
    const writeTargets = new RegExp(
      String.raw`(?:delete\s+from|truncate\s+(?:table\s+)?|drop\s+table|alter\s+table|update|insert\s+into)\s+(?:public\.|private\.)?${protectedName}`,
      'i',
    );
    assert.doesNotMatch(migration, writeTargets, `unexpected write to ${protectedName}`);
  }
});

test('retention is server-role only and has no public execution grant', () => {
  assert.match(migration, /revoke all on function public\.prune_operational_chain_window\(\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.prune_operational_chain_window\(\) to service_role/i);
});
