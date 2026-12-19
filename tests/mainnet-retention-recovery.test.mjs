import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261219220000_mainnet_pause_retention_cron_for_recovery.sql', import.meta.url),
  'utf8',
);

test('Mainnet recovery migration unschedules only the named retention cron job', () => {
  assert.match(migration, /from\s+cron\.job[\s\S]*where\s+jobname\s*=\s*'prune-mainnet-operational-chain-window'/i);
  assert.match(migration, /cron\.unschedule\(v_jobid\)/i);
  assert.doesNotMatch(migration, /cron\.schedule\s*\(/i);
  assert.doesNotMatch(migration, /prune_operational_chain_window\s*\(/i);
});

test('Mainnet recovery migration never mutates protected Pi financial data', () => {
  for (const protectedName of [
    'pi_subscription_payments',
    'pi_subscription_payment_intents',
    'user_wallets',
    'pi_entitlements',
    'pi_financial_entries',
    'pi_financial_accounts',
    'pi_financial_transactions',
  ]) {
    const writeTargets = new RegExp(
      String.raw`(?:delete\\s+from|truncate\\s+(?:table\\s+)?|drop\\s+table|alter\\s+table|update|insert\\s+into)\\s+(?:public\\.|private\\.)?${protectedName}`,
      'i',
    );
    assert.doesNotMatch(migration, writeTargets, `unexpected write to ${protectedName}`);
  }
});
