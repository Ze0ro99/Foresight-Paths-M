import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createD1SubscriptionLedger, D1_MONTHLY_PLAN } from '../lib/db/d1-subscription-ledger.mjs';

class SqliteD1Harness {
  constructor() {
    this.db = new DatabaseSync(':memory:');
    this.db.exec('PRAGMA foreign_keys = ON');
    for (const path of [
      '../d1/migrations/0001_verified_only_mainnet_core.sql',
      '../d1/migrations/0002_verification_evidence.sql',
      '../d1/migrations/0003_identity_wallet_address_optional.sql',
      '../d1/migrations/0004_verified_pi_subscription_ledger.sql',
    ]) {
      this.db.exec(readFileSync(new URL(path, import.meta.url), 'utf8'));
    }
    this.failOnceOn = null;
  }

  prepare(sql) {
    const owner = this;
    return {
      bind(...values) {
        return {
          sql,
          run() {
            if (owner.failOnceOn && sql.includes(owner.failOnceOn)) {
              owner.failOnceOn = null;
              throw new Error('INJECTED_D1_STATEMENT_FAILURE');
            }
            return owner.db.prepare(sql).run(...values);
          },
          first() {
            return owner.db.prepare(sql).get(...values) ?? null;
          },
          all() {
            return { results: owner.db.prepare(sql).all(...values) };
          },
        };
      },
    };
  }

  batch(statements) {
    this.db.exec('BEGIN');
    try {
      const results = statements.map((statement) => statement.run());
      this.db.exec('COMMIT');
      return results;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  count(table) {
    return Number(this.db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n);
  }

  close() {
    this.db.close();
  }
}

const RECEIVER = 'G' + 'B'.repeat(55);
const SENDER = 'G' + 'A'.repeat(55);
const UID = 'pi-user-123456';
const TXID_1 = 'a'.repeat(64);
const TXID_2 = 'b'.repeat(64);

function intent(paymentId = 'payment-12345678') {
  return {
    paymentId,
    piUid: UID,
    senderWalletAddress: SENDER,
    receivingWalletAddress: RECEIVER,
    network: D1_MONTHLY_PLAN.network,
    direction: D1_MONTHLY_PLAN.direction,
    planKey: D1_MONTHLY_PLAN.planKey,
    amountStroops: D1_MONTHLY_PLAN.amountStroops,
    developerApproved: true,
    cancelled: false,
    metadata: { ...D1_MONTHLY_PLAN.metadata },
  };
}

function completed(paymentId, txid, completedAt = '2026-12-23T12:00:00.000Z') {
  return {
    ...intent(paymentId),
    txid,
    completedAt,
    verifiedAt: '2026-12-23T12:00:02.000Z',
    developerApproved: true,
    developerCompleted: true,
    transactionVerified: true,
    transactionObjectVerified: true,
    cancelled: false,
  };
}

function setup() {
  const harness = new SqliteD1Harness();
  return { harness, ledger: createD1SubscriptionLedger(harness) };
}

test('D1 payment ledger migration is additive, append-only and preserves the chain-evidence tables', () => {
  const migration = readFileSync(new URL('../d1/migrations/0004_verified_pi_subscription_ledger.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_payment_intent_events/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_subscription_payment_receipt_evidence/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_subscription_entitlement_grants/);
  assert.match(migration, /PI_SUBSCRIPTION_ENTITLEMENT_GRANTS_APPEND_ONLY/);
  assert.match(migration, /pi_subscription_entitlement_grants_apply/);
  assert.match(migration, /ON CONFLICT\(pi_uid\) DO UPDATE/);
  assert.doesNotMatch(migration, /\bDROP\s+(TABLE|INDEX)\b|\bDELETE\s+FROM\s+(pi_verified_chain_records|pi_chain_record_verifications)/i);
});

test('D1 readiness requires the payment, receipt, grant, journal and identity relations', async () => {
  const { harness, ledger } = setup();
  try {
    assert.equal(await ledger.isReady(), true);
    assert.equal(harness.count('pi_verified_chain_records'), 0);
    assert.equal(harness.count('pi_chain_record_verifications'), 0);
  } finally { harness.close(); }
});

test('approval is idempotent and records only a Pi-approved server intent', async () => {
  const { harness, ledger } = setup();
  try {
    await assert.rejects(
      ledger.recordApprovedIntent({ ...intent(), developerApproved: false }, '2026-12-23T12:00:00.000Z'),
      (error) => error.code === 'PI_PLATFORM_APPROVAL_REQUIRED',
    );
    const first = await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    const second = await ledger.recordApprovedIntent(intent(), '2026-12-23T12:01:00.000Z');
    const stored = await ledger.readPaymentIntent('payment-12345678', UID);
    assert.equal(first.status, 'approved');
    assert.equal(first.idempotent, false);
    assert.equal(second.status, 'approved');
    assert.equal(second.idempotent, true);
    assert.equal(stored.senderWalletAddress, SENDER);
    assert.equal(harness.count('pi_payment_intent_events'), 1);
    assert.equal(harness.count('pi_subscription_payments'), 0);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 0);
  } finally { harness.close(); }
});

test('a verified official Mainnet U2A completion writes one receipt, a balanced journal and one 30-day grant', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    const result = await ledger.recordCompletedPayment(completed('payment-12345678', TXID_1));
    assert.equal(result.status, 'recorded');
    assert.equal(result.journal.status, 'verified');
    assert.equal(result.journal.entryCount, 2);
    assert.equal(result.journal.debitStroops, 1000);
    assert.equal(result.journal.creditStroops, 1000);
    assert.equal(harness.count('pi_payment_intents'), 1);
    assert.equal(harness.count('pi_subscription_payments'), 1);
    assert.equal(harness.count('pi_subscription_payment_receipt_evidence'), 1);
    assert.equal(harness.count('pi_financial_transactions'), 1);
    assert.equal(harness.count('pi_financial_entries'), 2);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 1);
    assert.equal(harness.count('pi_subscription_entitlements'), 1);
    assert.equal(harness.count('pi_verified_chain_records'), 0);

    const status = await ledger.getSubscriptionStatus(UID, Date.parse('2026-12-24T12:00:00.000Z'));
    assert.equal(status.status, 'active');
    assert.equal(status.entitlement.plan_key, 'monthly-30d');
    assert.equal(Date.parse(status.entitlement.expires_at), Date.parse('2027-01-22T12:00:00.000Z'));
  } finally { harness.close(); }
});

test('replayed completion and concurrent retries cannot double-grant or duplicate journal entries', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    const evidence = completed('payment-12345678', TXID_1);
    const results = await Promise.all([
      ledger.recordCompletedPayment(evidence),
      ledger.recordCompletedPayment(evidence),
      ledger.recordCompletedPayment(evidence),
    ]);
    assert.ok(results.every((row) => row.journal.status === 'verified'));
    assert.equal(harness.count('pi_subscription_payments'), 1);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 1);
    assert.equal(harness.count('pi_financial_transactions'), 1);
    assert.equal(harness.count('pi_financial_entries'), 2);
    assert.equal(harness.count('pi_payment_intent_events'), 2);
  } finally { harness.close(); }
});

test('a second distinct verified payment extends the expiry without losing grant history', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent('payment-12345678'), '2026-12-23T12:00:00.000Z');
    await ledger.recordCompletedPayment(completed('payment-12345678', TXID_1, '2026-12-23T12:00:00.000Z'));
    await ledger.recordApprovedIntent(intent('payment-87654321'), '2026-12-24T12:00:00.000Z');
    await ledger.recordCompletedPayment(completed('payment-87654321', TXID_2, '2026-12-24T12:00:00.000Z'));

    assert.equal(harness.count('pi_subscription_payments'), 2);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 2);
    assert.equal(harness.count('pi_financial_transactions'), 2);
    assert.equal(harness.count('pi_financial_entries'), 4);
    const status = await ledger.getSubscriptionStatus(UID, Date.parse('2026-12-25T12:00:00.000Z'));
    assert.equal(Date.parse(status.entitlement.expires_at), Date.parse('2027-02-21T12:00:00.000Z'));
  } finally { harness.close(); }
});

test('incorrect UID, recipient, amount, Testnet, direction, metadata or Pi read-back flags are rejected', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    const cases = [
      { piUid: 'different-pi-user' },
      { receivingWalletAddress: 'G' + 'C'.repeat(55) },
      { amountStroops: 500 },
      { network: 'Pi Testnet' },
      { direction: 'app_to_user' },
      { metadata: { ...D1_MONTHLY_PLAN.metadata, durationDays: 365 } },
      { developerCompleted: false },
      { transactionVerified: false },
      { transactionObjectVerified: false },
      { cancelled: true },
    ];
    for (const patch of cases) {
      await assert.rejects(
        ledger.recordCompletedPayment({ ...completed('payment-12345678', TXID_1), ...patch }),
      );
    }
    assert.equal(harness.count('pi_subscription_payments'), 0);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 0);
  } finally { harness.close(); }
});

test('a transaction ID cannot be changed after approval or reused by another payment', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    await ledger.recordCompletedPayment(completed('payment-12345678', TXID_1));
    await ledger.recordApprovedIntent(intent('payment-87654321'), '2026-12-24T12:00:00.000Z');
    await assert.rejects(ledger.recordCompletedPayment(completed('payment-87654321', TXID_1)));
    assert.equal(harness.count('pi_subscription_payments'), 1);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 1);
  } finally { harness.close(); }
});

test('an interrupted atomic D1 batch rolls back every receipt, journal and grant write and safely retries', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    harness.failOnceOn = 'INSERT INTO pi_financial_entries';
    await assert.rejects(ledger.recordCompletedPayment(completed('payment-12345678', TXID_1)));
    assert.equal(harness.count('pi_subscription_payments'), 0);
    assert.equal(harness.count('pi_subscription_payment_receipt_evidence'), 0);
    assert.equal(harness.count('pi_financial_transactions'), 0);
    assert.equal(harness.count('pi_financial_entries'), 0);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 0);
    assert.equal((await ledger.readPaymentIntent('payment-12345678', UID)).status, 'approved');

    const recovered = await ledger.recordCompletedPayment(completed('payment-12345678', TXID_1));
    assert.equal(recovered.status, 'recorded');
    assert.equal(harness.count('pi_subscription_payments'), 1);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 1);
  } finally { harness.close(); }
});

test('cancelled or unapproved intents cannot create a receipt, journal or Premium grant', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    await ledger.recordCancelledIntent({ paymentId: 'payment-12345678', piUid: UID }, '2026-12-23T12:02:00.000Z');
    await assert.rejects(ledger.recordCompletedPayment(completed('payment-12345678', TXID_1)));
    assert.equal((await ledger.readPaymentIntent('payment-12345678', UID)).status, 'cancelled');
    assert.equal(harness.count('pi_subscription_payments'), 0);
    assert.equal(harness.count('pi_financial_entries'), 0);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 0);
  } finally { harness.close(); }
});

test('grant, receipt and intent audit tables reject update and delete operations', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    await ledger.recordCompletedPayment(completed('payment-12345678', TXID_1));
    assert.throws(() => harness.db.prepare("UPDATE pi_subscription_entitlement_grants SET grant_source='manual'").run());
    assert.throws(() => harness.db.prepare('DELETE FROM pi_subscription_payment_receipt_evidence').run());
    assert.throws(() => harness.db.prepare('DELETE FROM pi_payment_intent_events').run());
    assert.throws(() => harness.db.prepare('DELETE FROM pi_subscription_payments').run());
  } finally { harness.close(); }
});
