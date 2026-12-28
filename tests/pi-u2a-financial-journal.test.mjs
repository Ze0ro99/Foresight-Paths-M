import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261218093744_pi_u2a_financial_journal.sql', import.meta.url), 'utf8');
const denyPolicies = await readFile(new URL('../supabase/migrations/20261218093900_pi_u2a_financial_journal_deny_policies.sql', import.meta.url), 'utf8');
const walletRoute = await readFile(new URL('../app/api/pi/wallet/route.ts', import.meta.url), 'utf8');
const walletView = await readFile(new URL('../components/WalletCenter.tsx', import.meta.url), 'utf8');

test('Pi receipt journal lives in the private schema and is not a client-visible or spendable wallet', () => {
  assert.match(migration, /create table if not exists private\.pi_financial_transactions/i);
  assert.match(migration, /create table if not exists private\.pi_financial_entries/i);
  assert.match(migration, /alter table private\.pi_financial_transactions enable row level security/i);
  assert.match(migration, /alter table private\.pi_financial_entries enable row level security/i);
  assert.match(migration, /from public, anon, authenticated, service_role/i);
  assert.match(migration, /not a spendable wallet balance or transfer authorization/i);
  assert.doesNotMatch(migration, /create table if not exists public\.(wallets|pi_wallet_balances)/i);
  assert.doesNotMatch(migration, /update public\.user_wallets|insert into public\.user_wallets/i);
});

test('each verified receipt posts exactly one debit and one credit for the same stroop amount', () => {
  assert.match(migration, /pi_u2a_incoming_control/);
  assert.match(migration, /premium_subscription_revenue/);
  assert.match(migration, /link_inspection_revenue/);
  assert.match(migration, /'debit', p_amount_stroops/);
  assert.match(migration, /'credit', p_amount_stroops/);
  assert.match(migration, /v_debit_total <> v_credit_total/);
  assert.match(migration, /v_entry_count <> 2/);
  assert.match(migration, /deferrable initially deferred/i);
});

test('journal captures completed server-owned Premium and Link Sentinel intent transitions', () => {
  assert.match(migration, /private\.capture_pi_subscription_financial_receipt/);
  assert.match(migration, /private\.capture_pi_service_financial_receipt/);
  assert.match(migration, /after insert or update of status, txid, completed_at/i);
  assert.match(migration, /when \(new\.status = 'completed'\)/i);
  assert.match(migration, /amount_stroops = 1000/);
  assert.match(migration, /amount_stroops = 500/);
  assert.match(migration, /p_network is distinct from 'Pi Network'/);
  assert.match(migration, /private\.record_pi_u2a_financial_receipt/);
});

test('receipt writer is idempotent and fails closed on payment identity or amount mismatches', () => {
  assert.match(migration, /unique \(network, payment_id\)/i);
  assert.match(migration, /unique \(network, txid\)/i);
  assert.match(migration, /PI_FINANCIAL_RECEIPT_IDEMPOTENCY_MISMATCH/);
  assert.match(migration, /PI_FINANCIAL_RECEIPT_JOURNAL_INCOMPLETE/);
  assert.match(migration, /PI_FINANCIAL_JOURNAL_UNBALANCED/);
});

test('migration backfills only completed rows and guards the Mainnet-only subscription relation', () => {
  assert.match(migration, /to_regclass\('public\.pi_subscription_payment_intents'\)/);
  assert.match(migration, /where status = \$1/);
  assert.match(migration, /using 'completed'/);
  assert.match(migration, /to_regclass\('public\.pi_service_payment_intents'\)/);
});

test('verified U2A receipt retries serialize on the stored payment intent row', () => {
  const writerStart = migration.indexOf('create or replace function private.record_pi_u2a_financial_receipt');
  const writerEnd = migration.indexOf('create or replace function private.capture_pi_subscription_financial_receipt', writerStart);
  assert.ok(writerStart >= 0 && writerEnd > writerStart);
  const writer = migration.slice(writerStart, writerEnd);
  assert.match(writer, /on conflict \(network, payment_id\) do nothing/i);
  assert.match(writer, /for update/i);
  assert.match(writer, /PI_FINANCIAL_RECEIPT_IDEMPOTENCY_MISMATCH/);
  assert.match(writer, /PI_FINANCIAL_RECEIPT_JOURNAL_INCOMPLETE/);
  assert.match(writer, /insert into private\.pi_financial_entries/i);
});

test('ledger rows are append-only and the receipt-read RPC is service-role-only', () => {
  assert.match(migration, /create or replace function private\.reject_pi_financial_journal_mutation/i);
  assert.match(migration, /before update or delete on private\.pi_financial_transactions/i);
  assert.match(migration, /before update or delete on private\.pi_financial_entries/i);
  assert.match(migration, /create or replace function public\.get_pi_financial_journal_receipts/i);
  assert.match(migration, /revoke all on function public\.get_pi_financial_journal_receipts[\s\S]*?from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.get_pi_financial_journal_receipts[\s\S]*?to service_role/i);
  assert.match(migration, /greatest\(1, least\(coalesce\(p_limit, 25\), 50\)\)/i);
});

test('Wallet API reads only the signed-in Pioneer receipt scope through the server-only RPC', () => {
  assert.match(walletRoute, /getPiRequestIdentity\(request\)/);
  assert.match(walletRoute, /const uid = identity\.user\.uid/);
  assert.match(walletRoute, /get_pi_financial_journal_receipts/);
  assert.match(walletRoute, /p_pi_uid:\s*uid/);
  assert.match(walletRoute, /p_network:\s*'Pi Network'/);
  assert.match(walletRoute, /getSupabaseServerHeaders/);
  assert.match(walletRoute, /financialJournal/);
  assert.doesNotMatch(walletRoute, /request\.json\(\).*pi_uid|parsed\.value\.uid/i);
});

test('private journal API roles have explicit deny RLS policies and no table privileges', () => {
  assert.match(denyPolicies, /create policy pi_financial_accounts_deny_api_roles[\s\S]*?using \(false\)[\s\S]*?with check \(false\)/i);
  assert.match(denyPolicies, /create policy pi_financial_transactions_deny_api_roles[\s\S]*?using \(false\)[\s\S]*?with check \(false\)/i);
  assert.match(denyPolicies, /create policy pi_financial_entries_deny_api_roles[\s\S]*?using \(false\)[\s\S]*?with check \(false\)/i);
  assert.match(denyPolicies, /from public, anon, authenticated, service_role/i);
});

test('Wallet labels verified Pi receipts separately from PFO/PFOs balances and keeps privacy controls', () => {
  assert.match(walletView, /Verified Pi U2A receipts|إيصالات Pi U2A الموثقة/);
  assert.match(walletView, /financialJournal\.receipts/);
  assert.match(walletView, /amountStroops/);
  assert.match(walletView, /PFO\/PFOs amounts are internal application accounting units/i);
  assert.match(walletView, /copy\.noSigning/);
  assert.match(walletView, /copy\.noTransfers/);
  assert.match(walletView, /copy\.noSettlement/);
});
