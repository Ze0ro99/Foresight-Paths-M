import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261219172000_mainnet_retention_low_temp_batches.sql', import.meta.url),
  'utf8',
);

test('retention bounds batches and avoids a full candidate sort', () => {
  assert.match(migration, /limit 20000/i);
  assert.match(migration, /limit 2500/i);
  assert.match(migration, /limit 5000/i);
  assert.doesNotMatch(migration, /order\s+by\s+(?:o\.created_at|t\.created_at|d\.start_time)/i);
  assert.match(migration, /for update skip locked/i);
});

test('retention preserves all historical payment and payment-intent transaction hashes', () => {
  assert.match(migration, /pi_subscription_payments/i);
  assert.match(migration, /pi_subscription_payment_intents/i);
  assert.match(migration, /array_agg\(distinct/i);
  assert.match(migration, /any\(v_protected_hashes\)/i);
  assert.match(migration, /pi_chain_verified_app_receipts/i) === false;
});

test('retention does not modify protected wallet, subscription, or financial records', () => {
  for (const target of [
    'pi_subscription_payments',
    'pi_subscription_payment_intents',
    'pi_subscription_entitlements',
    'user_wallets',
    'pi_financial_entries',
    'pi_financial_accounts',
    'pi_financial_transactions',
  ]) {
    const pattern = new RegExp(
      String.raw`(?:delete\s+from|truncate\s+(?:table\s+)?|drop\s+table|alter\s+table|update\s+|insert\s+into)\s+(?:public\.|private\.)?${target}`,
      'i',
    );
    assert.doesNotMatch(migration, pattern);
  }
});
