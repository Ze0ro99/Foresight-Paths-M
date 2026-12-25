import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createD1SubscriptionLedger, D1_MONTHLY_PLAN } from '../lib/db/d1-subscription-ledger.mjs';
import { resolveD1SubscriptionLedger } from '../lib/db/pi-d1-subscription-runtime.mjs';

class SqliteD1Harness {
  constructor() {
    this.db = new DatabaseSync(':memory:');
    this.db.exec('PRAGMA foreign_keys = ON');
    for (const path of [
      '../d1/migrations/0001_verified_only_mainnet_core.sql',
      '../d1/migrations/0002_verification_evidence.sql',
      '../d1/migrations/0003_identity_wallet_address_optional.sql',
      '../d1/migrations/0004_verified_pi_subscription_ledger.sql',
      '../d1/migrations/0005_link_inspection_service_and_five_use_promo.sql',
    ]) {
      this.db.exec(readFileSync(new URL(path, import.meta.url), 'utf8'));
    }
    this.failOnceOn = null;
  }

  prepare(sql) {
    const owner = this;
    return {
      run() {
        if (owner.failOnceOn && sql.includes(owner.failOnceOn)) {
          owner.failOnceOn = null;
          throw new Error('INJECTED_D1_STATEMENT_FAILURE');
        }
        return owner.db.prepare(sql).run();
      },
      first() { return owner.db.prepare(sql).get() ?? null; },
      all() { return { results: owner.db.prepare(sql).all() }; },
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
    memo: D1_MONTHLY_PLAN.memo,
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
  assert.match(migration, /PI_SUBSCRIPTION_RECEIPT_EVIDENCE_MISMATCH/);
  assert.match(migration, /PI_SUBSCRIPTION_GRANT_REQUIRES_VERIFIED_RECEIPT_AND_BALANCED_JOURNAL/);
  assert.match(migration, /pi_subscription_entitlement_grants_apply/);
  assert.match(migration, /ON CONFLICT\(pi_uid\) DO UPDATE/);
  assert.doesNotMatch(migration, /\bDROP\s+INDEX\b|\bDELETE\s+FROM\s+(pi_verified_chain_records|pi_chain_record_verifications)/i);
  const rebuiltTables = [...migration.matchAll(/\bDROP\s+TABLE\s+([A-Za-z_][A-Za-z0-9_]*)/gi)].map((match) => match[1]).sort();
  assert.deepEqual(rebuiltTables, [
    '__m004_pi_financial_entries_copy',
    'pi_financial_entries',
    'pi_financial_transactions',
    'pi_payment_intents',
  ].sort());
  assert.match(migration, /CREATE TABLE __m004_pi_financial_entries_copy AS\s+SELECT \* FROM pi_financial_entries/i);
  assert.match(migration, /INSERT INTO pi_financial_entries\s*\([\s\S]+?FROM __m004_pi_financial_entries_copy/i);
  assert.match(migration, /expected_amount_stroops IN \(300,500,1000\)/i);
  assert.match(migration, /amount_stroops IN \(300,500\)/i);
});

test('D1 readiness requires the payment, receipt, grant, journal and identity relations', async () => {
  const { harness, ledger } = setup();
  try {
    const diagnostics = await ledger.getSchemaDiagnostics();
    assert.deepEqual(diagnostics, { available: true, missingTables: [], missingTriggers: [] });
    assert.equal(await ledger.isReady(), true);
    assert.equal(harness.count('pi_verified_chain_records'), 0);
    assert.equal(harness.count('pi_chain_record_verifications'), 0);
  } finally { harness.close(); }
});

test('D1 aggregate readiness distinguishes a reachable empty ledger from an unavailable ledger', async () => {
  const { harness, ledger } = setup();
  try {
    const snapshot = await ledger.getReadinessSnapshot();
    assert.equal(snapshot.availability, 'available');
    assert.equal(snapshot.subscriptionLedgerReady, true);
    assert.equal(snapshot.paymentEvidence.checked, true);
    assert.equal(snapshot.paymentEvidence.verified, false);
    assert.equal(snapshot.paymentEvidence.completedAt, null);
  } finally { harness.close(); }
});

test('D1 subscription selector stays disabled by default and requires verified legacy entitlement import', async () => {
  const disabled = await resolveD1SubscriptionLedger({
    contextResolver: async () => ({ env: { PI_D1_PAYMENT_LEDGER_ENABLED: 'false' } }),
  });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.ready, false);
  assert.equal(disabled.ledger, null);

  const unverifiedLegacy = await resolveD1SubscriptionLedger({
    contextResolver: async () => ({ env: {
      PI_D1_PAYMENT_LEDGER_ENABLED: 'true',
      PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED: 'false',
    } }),
  });
  assert.equal(unverifiedLegacy.enabled, false);
  assert.equal(unverifiedLegacy.ready, false);
  assert.equal(unverifiedLegacy.ledger, null);
  assert.equal(unverifiedLegacy.reason, 'legacy_subscription_entitlements_not_verified');

  const enabledButUnavailable = await resolveD1SubscriptionLedger({
    contextResolver: async () => ({ env: {
      PI_D1_PAYMENT_LEDGER_ENABLED: 'true',
      PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED: 'true',
    } }),
  });
  assert.equal(enabledButUnavailable.enabled, true);
  assert.equal(enabledButUnavailable.ready, false);
  assert.equal(enabledButUnavailable.ledger, null);
});

test('D1 subscription selector accepts a ready schema only after legacy import is explicitly verified', async () => {
  const harness = new SqliteD1Harness();
  try {
    const resolved = await resolveD1SubscriptionLedger({
      contextResolver: async () => ({ env: {
        PI_D1_PAYMENT_LEDGER_ENABLED: 'true',
        PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED: 'true',
        DB: harness,
      } }),
    });
    assert.equal(resolved.enabled, true);
    assert.equal(resolved.ready, true);
    assert.ok(resolved.ledger);
  } finally {
    harness.close();
  }
});

test('Mainnet and Preview config keep the subscription D1 and legacy import gates disabled', () => {
  const wrangler = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  assert.equal((wrangler.match(/"PI_D1_PAYMENT_LEDGER_ENABLED"\s*:\s*"false"/g) ?? []).length, 2);
  assert.equal((wrangler.match(/"PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED"\s*:\s*"false"/g) ?? []).length, 2);
  assert.match(example, /^PI_D1_PAYMENT_LEDGER_ENABLED=false$/m);
  assert.match(example, /^PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED=false$/m);
});

test('subscription routes choose D1 only behind the explicit disabled-by-default Worker gate', () => {
  const approve = readFileSync(new URL('../app/api/pi/subscriptions/approve/route.ts', import.meta.url), 'utf8');
  const complete = readFileSync(new URL('../app/api/pi/subscriptions/complete/route.ts', import.meta.url), 'utf8');
  const status = readFileSync(new URL('../app/api/pi/subscriptions/status/route.ts', import.meta.url), 'utf8');
  const health = readFileSync(new URL('../app/api/health/route.ts', import.meta.url), 'utf8');
  const readiness = readFileSync(new URL('../app/api/pi/feature-readiness/route.ts', import.meta.url), 'utf8');
  for (const source of [approve, complete, status, health, readiness]) {
    assert.match(source, /resolveD1SubscriptionLedger/);
  }
  for (const source of [approve, complete, status]) {
    assert.match(source, /d1\.enabled && !d1\.ready/);
  }
  for (const source of [health, readiness]) {
    assert.match(source, /d1\.enabled/);
    assert.match(source, /d1\.ready/);
  }
  assert.match(approve, /d1\.ledger!\.recordApprovedIntent/);
  assert.match(complete, /d1\.ledger!\.recordCompletedPayment/);
  assert.match(status, /d1\.ledger!\.getSubscriptionStatus/);
  assert.match(health, /getReadinessSnapshot/);
  assert.match(readiness, /getReadinessSnapshot/);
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

test('a Pi UID cannot register a second sender wallet or leave an orphan intent on mismatch', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent('payment-12345678'), '2026-12-23T12:00:00.000Z');
    await assert.rejects(
      ledger.recordApprovedIntent({
        ...intent('payment-87654321'),
        senderWalletAddress: 'G' + 'C'.repeat(55),
      }, '2026-12-23T12:01:00.000Z'),
      (error) => error.code === 'WALLET_IDENTITY_MISMATCH',
    );
    assert.equal(harness.count('user_wallets'), 1);
    assert.equal(harness.count('pi_payment_intents'), 1);
    assert.equal(harness.count('pi_payment_intent_events'), 1);
    assert.equal(await ledger.readPaymentIntent('payment-87654321', UID), null);
  } finally { harness.close(); }
});

test('D1 receipt and entitlement triggers reject incomplete Pi verification and unbalanced or missing journals', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    const timestamp = '2026-12-23T12:01:00.000Z';
    harness.db.prepare(
      "INSERT INTO pi_subscription_payments (payment_id,txid,pi_uid,network,plan_key,amount_stroops,status,receiving_wallet_address,completed_at,verified_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run('payment-12345678', TXID_1, UID, 'Pi Network', 'monthly-30d', 1000, 'verified', RECEIVER, timestamp, timestamp);

    const metadataJson = JSON.stringify({
      app: 'foresight-paths-mainnet',
      durationDays: 30,
      planKey: 'monthly-30d',
      schemaVersion: 1,
    });
    assert.throws(() => harness.db.prepare(
      "INSERT INTO pi_subscription_payment_receipt_evidence (payment_id,pi_uid,network,direction,plan_key,amount_stroops,memo,metadata_json,metadata_sha256,sender_wallet_address,receiving_wallet_address,txid,developer_approved,developer_completed,transaction_verified,transaction_object_verified,completed_at,verified_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      'payment-12345678', UID, 'Pi Network', 'user_to_app', 'monthly-30d', 1000,
      D1_MONTHLY_PLAN.memo, metadataJson, 'a'.repeat(64), SENDER, RECEIVER, TXID_1,
      1, 1, 1, 1, timestamp, timestamp,
    ));

    assert.throws(() => harness.db.prepare(
      "INSERT INTO pi_subscription_entitlement_grants (grant_id,payment_id,pi_uid,plan_key,duration_seconds,grant_source,granted_at) VALUES (?,?,?,?,?,?,?)",
    ).run(
      'grant:manual', 'payment-12345678', UID, 'monthly-30d', 2592000, 'verified_pi_u2a', timestamp,
    ));
    assert.equal(harness.count('pi_subscription_payment_receipt_evidence'), 0);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 0);
    assert.equal(harness.count('pi_subscription_entitlements'), 0);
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
