import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PI_MONTHLY_PASS,
  amountToStroops,
  getPiPaymentConfiguration,
  validateMonthlyPayment,
} from '../lib/pi-mainnet-payments.mjs';

const validPayment = {
  identifier: 'payment-12345678',
  user_uid: 'pi-user-123',
  amount: 0.0001,
  memo: PI_MONTHLY_PASS.memo,
  metadata: { ...PI_MONTHLY_PASS.metadata },
  to_address: 'G' + 'A'.repeat(55),
  direction: 'user_to_app',
  network: 'Pi Network',
  status: { developer_approved: false, developer_completed: false, cancelled: false, user_cancelled: false },
  transaction: null,
};

const approvedPaymentEnv = {
  PI_MAINNET_PAYMENTS_ENABLED: 'true',
  PI_MAINNET_PAYMENTS_APPROVED: 'true',
  PI_PAYMENT_INTENT_LEDGER_READY: 'true',
  PI_ENTITLEMENT_LEDGER_ENABLED: 'true',
  PI_API_KEY: 'server-key',
  PI_APP_WALLET_ADDRESS: 'G' + 'A'.repeat(55),
};

test('0.0001 Pi is exactly 1,000 stroops', () => {
  assert.equal(amountToStroops(0.0001), 1000n);
  assert.equal(PI_MONTHLY_PASS.amountStroops, 1000n);
});

test('rejects values that cannot be represented as whole stroops', () => {
  assert.equal(amountToStroops(0.00010001), null);
  assert.equal(amountToStroops(Number.NaN), null);
  assert.equal(amountToStroops(-0.0001), null);
});

test('requires an explicit Mainnet approval, both ledger gates, server key, and app wallet', () => {
  assert.equal(getPiPaymentConfiguration(approvedPaymentEnv).configured, true);
  assert.equal(getPiPaymentConfiguration({ ...approvedPaymentEnv, PI_MAINNET_PAYMENTS_ENABLED: 'false' }).configured, false);
  assert.equal(getPiPaymentConfiguration({ ...approvedPaymentEnv, PI_MAINNET_PAYMENTS_APPROVED: 'false' }).configured, false);
  assert.equal(getPiPaymentConfiguration({ ...approvedPaymentEnv, PI_PAYMENT_INTENT_LEDGER_READY: 'false' }).configured, false);
  assert.equal(getPiPaymentConfiguration({ ...approvedPaymentEnv, PI_ENTITLEMENT_LEDGER_ENABLED: 'false' }).configured, false);
  assert.equal(getPiPaymentConfiguration({ ...approvedPaymentEnv, PI_APP_WALLET_ADDRESS: '' }).configured, false);
  assert.equal(getPiPaymentConfiguration({ ...approvedPaymentEnv, PI_API_KEY: '' }).configured, false);
});

test('accepts only the exact correct Pi Mainnet U2A monthly payment', () => {
  assert.deepEqual(validateMonthlyPayment(validPayment, 'pi-user-123', validPayment.to_address), { ok: true, error: null });
  assert.equal(validateMonthlyPayment({ ...validPayment, network: 'Pi Testnet' }, 'pi-user-123').ok, false);
  assert.equal(validateMonthlyPayment({ ...validPayment, direction: 'app_to_user' }, 'pi-user-123').ok, false);
  assert.equal(validateMonthlyPayment({ ...validPayment, user_uid: 'other-user' }, 'pi-user-123').ok, false);
  assert.equal(validateMonthlyPayment({ ...validPayment, amount: 0.001 }, 'pi-user-123').ok, false);
  assert.equal(validateMonthlyPayment({ ...validPayment, metadata: { ...validPayment.metadata, durationDays: 365 } }, 'pi-user-123').ok, false);
  assert.equal(validateMonthlyPayment({ ...validPayment, to_address: 'G' + 'B'.repeat(55) }, 'pi-user-123', validPayment.to_address).ok, false);
  assert.equal(validateMonthlyPayment({ ...validPayment, to_address: undefined }, 'pi-user-123', validPayment.to_address).ok, false);
  assert.equal(validateMonthlyPayment({ ...validPayment, status: { ...validPayment.status, cancelled: true } }, 'pi-user-123', validPayment.to_address).ok, false);
});

test('approval and completion callbacks persist a private payment intent before any entitlement grant', () => {
  const approve = readFileSync(new URL('../app/api/pi/subscriptions/approve/route.ts', import.meta.url), 'utf8');
  const complete = readFileSync(new URL('../app/api/pi/subscriptions/complete/route.ts', import.meta.url), 'utf8');
  const migration = readFileSync(new URL('../supabase/migrations/20261206190000_pi_subscription_payment_intents.sql', import.meta.url), 'utf8');

  assert.match(approve, /recordPiSubscriptionPaymentIntent/);
  assert.match(approve, /status: 'approved'/);
  assert.match(complete, /recordPiSubscriptionPaymentIntent/);
  assert.match(complete, /status: 'completed'/);
  assert.ok(complete.indexOf('const paymentIntent = await recordPiSubscriptionPaymentIntent') < complete.indexOf('const entitlement = await grantMonthlySubscription'));
  assert.match(migration, /create table if not exists public\.pi_subscription_payment_intents/i);
  assert.match(migration, /alter table public\.pi_subscription_payment_intents enable row level security/i);
  assert.match(migration, /revoke all on public\.pi_subscription_payment_intents from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.record_pi_subscription_payment_intent[\s\S]*to service_role/i);
  assert.match(migration, /txid text unique/i);
});
