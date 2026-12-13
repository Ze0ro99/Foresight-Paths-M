import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Pi app receipt provenance migration publishes only sanitized exact matches', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/20261213110000_pi_chain_app_receipt_provenance.sql', import.meta.url),
    'utf8',
  );

  assert.match(sql, /revoke select on public\.pi_chain_transactions from anon, authenticated/i);
  assert.match(sql, /grant select\s*\(\s*hash,\s*paging_token,\s*ledger_sequence/i);
  assert.match(sql, /t\.signatures_sha256 is not null/i);
  assert.match(sql, /t\.signature_count > 0/i);
  assert.match(sql, /o\.transaction_successful is true/i);
  assert.match(sql, /o\.operation_type = 'payment'/i);
  assert.match(sql, /o\.asset_type = 'native'/i);
  assert.match(sql, /o\.to_account = i\.receiving_wallet_address/i);
  assert.match(sql, /o\.amount \* 10000000 = p\.amount_stroops::numeric/i);
  assert.match(sql, /grant select on public\.pi_chain_verified_app_receipts to anon, authenticated/i);
  assert.doesNotMatch(sql, /select\s+[^;]*owner_pi_uid/is);
  assert.doesNotMatch(sql, /select\s+[^;]*p\.metadata/is);
});

test('receipt provenance view grants only public SELECT access after least-privilege migration', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/20261214110000_restrict_pi_receipt_provenance_view_grants.sql', import.meta.url),
    'utf8',
  );

  assert.match(sql, /revoke all privileges on table public\.pi_chain_verified_app_receipts from anon, authenticated/i);
  assert.match(sql, /grant select on table public\.pi_chain_verified_app_receipts to anon, authenticated/i);
  assert.doesNotMatch(sql, /grant\s+(insert|update|delete|truncate|references|trigger)\s+on\s+(table\s+)?public\.pi_chain_verified_app_receipts\s+to\s+(anon|authenticated)/i);
});
