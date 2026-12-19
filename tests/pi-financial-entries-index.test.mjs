import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  new URL('../supabase/migrations/20261219125000_pi_financial_entries_account_code_idx.sql', import.meta.url),
  'utf8',
);

test('Pi financial entries account_code foreign key has a leading-column B-tree index', () => {
  assert.match(
    migration,
    /create index if not exists pi_financial_entries_account_code_idx\s+on private\.pi_financial_entries using btree \(account_code\)/i,
  );
});

test('account_code index migration is additive and does not change journal security or financial data', () => {
  assert.doesNotMatch(migration, /\b(drop|delete|update|insert|alter|grant|revoke)\b/i);
  assert.match(migration, /performance-only change/i);
});
