import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createD1ServiceUsageLedger, D1ServiceUsageLedgerError } from '../lib/db/d1-service-usage-ledger.mjs';
import { resolveD1ServiceUsageLedger } from '../lib/db/pi-d1-service-runtime.mjs';

class SqliteD1Harness {
  constructor({ beforeMigration = null } = {}) {
    this.db = new DatabaseSync(':memory:');
    this.db.exec('PRAGMA foreign_keys = ON');
    for (const path of [
      '../d1/migrations/0001_verified_only_mainnet_core.sql',
      '../d1/migrations/0002_verification_evidence.sql',
      '../d1/migrations/0003_identity_wallet_address_optional.sql',
      '../d1/migrations/0004_verified_pi_subscription_ledger.sql',
      '../d1/migrations/0005_link_inspection_service_and_five_use_promo.sql',
    ]) {
      if (path.endsWith('0004_verified_pi_subscription_ledger.sql') && typeof beforeMigration === 'function') {
        beforeMigration(this.db);
      }
      this.db.exec(readFileSync(new URL(path, import.meta.url), 'utf8'));
    }
  }

  prepare(sql) {
    const owner = this;
    return {
      run() { return owner.db.prepare(sql).run(); },
      first() { return owner.db.prepare(sql).get() ?? null; },
      all() { return { results: owner.db.prepare(sql).all() }; },
      bind(...values) {
        return {
          run() { return owner.db.prepare(sql).run(...values); },
          first() { return owner.db.prepare(sql).get(...values) ?? null; },
          all() { return { results: owner.db.prepare(sql).all(...values) }; },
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

  one(sql, ...params) {
    return this.db.prepare(sql).get(...params) ?? null;
  }

  close() { this.db.close(); }
}

const RECEIVER = 'G' + 'B'.repeat(55);
const SENDER = 'G' + 'A'.repeat(55);
const UID = 'pi-user-service-123';
const META = {
  app: 'foresight-paths-mainnet',
  productKey: 'link-inspection',
  serviceKey: 'link-inspection',
  schemaVersion: 1,
};
const TXID = (letter) => letter.repeat(64);

function intent(paymentId = 'links-pay-12345678', piUid = UID, senderWalletAddress = SENDER) {
  return {
    paymentId,
    piUid,
    senderWalletAddress,
    receivingWalletAddress: RECEIVER,
    network: 'Pi Network',
    direction: 'user_to_app',
    serviceKey: 'link-inspection',
    amountStroops: 300,
    memo: 'Foresight Paths — Link inspection',
    developerApproved: true,
    cancelled: false,
    metadata: { ...META },
  };
}

function completed(paymentId, txid, at = '2026-12-23T12:00:00.000Z', piUid = UID, senderWalletAddress = SENDER) {
  return {
    ...intent(paymentId, piUid, senderWalletAddress),
    txid,
    completedAt: at,
    verifiedAt: at,
    developerApproved: true,
    developerCompleted: true,
    transactionVerified: true,
    transactionObjectVerified: true,
    cancelled: false,
  };
}

function setup({ promotionEnabled = false } = {}) {
  const harness = new SqliteD1Harness();
  return { harness, ledger: createD1ServiceUsageLedger(harness, { promotionEnabled }) };
}

async function createAvailableCredit(ledger, paymentId, txLetter, at, piUid = UID, senderWalletAddress = SENDER) {
  await ledger.recordApprovedIntent(intent(paymentId, piUid, senderWalletAddress), at);
  return ledger.recordCompletedPayment(completed(paymentId, TXID(txLetter), at, piUid, senderWalletAddress));
}

async function runPaidServiceUse(ledger, paymentId, suffix, at, piUid = UID) {
  const requestId = '123e4567-e89b-42d3-a456-' + suffix.padStart(12,'0');
  const targetHash = suffix.padStart(64,'a').slice(-64);
  const reserved = await ledger.reserveUsageCredit({ piUid, paymentId, requestId, targetHash, now: at });
  assert.equal(reserved.ok, true);
  return ledger.consumeUsageCredit({ piUid, paymentId, requestId, targetHash, now: at });
}

test('service D1 migration is additive, isolated, append-only and does not alter paid subscription receipts', () => {
  const migration = readFileSync(new URL('../d1/migrations/0005_link_inspection_service_and_five_use_promo.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_service_payment_receipt_evidence/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_service_usage_credits/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_service_usage_events/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_service_promotion_campaigns/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_service_promotion_events/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pi_service_promotion_grants/);
  assert.match(migration, /PI_SERVICE_RECEIPT_REQUIRES_VERIFIED_U2A_AND_BALANCED_JOURNAL/);
  assert.match(migration, /PI_SERVICE_USAGE_CREDIT_TRANSITION_INVALID/);
  assert.match(migration, /PI_SERVICE_PROMOTION_REQUIRES_FIVE_COMPLETED_USES_IN_WINDOW/);
  assert.match(migration, /entitlement_source='service_promotion'/);
  assert.match(migration, /reward_days INTEGER NOT NULL CHECK\(reward_days=14\)/);
  assert.match(migration, /required_uses INTEGER NOT NULL CHECK\(required_uses=5\)/);
  assert.doesNotMatch(migration, /\bDROP\s+TABLE\b|\bDELETE\s+FROM\s+(pi_verified_chain_records|pi_chain_record_verifications)/i);
  assert.doesNotMatch(migration, /INSERT INTO pi_subscription_payments/i);
});

test('D1 migration 0004 preserves historic 500-stroop intents and balanced entries while enabling new 300-stroop service intents', async () => {
  const legacyTxid = TXID('a');
  const legacyWallet = RECEIVER;
  const harness = new SqliteD1Harness({
    beforeMigration(db) {
      db.prepare(
        'INSERT INTO user_wallets (pi_uid,wallet_address,network,updated_at) VALUES (?,?,?,?)',
      ).run(UID, SENDER, 'Pi Network', '2026-12-20T00:00:00.000Z');
      db.prepare(
        'INSERT INTO pi_payment_intents (payment_id,idempotency_key,pi_uid,network,product_key,expected_amount_stroops,receiving_wallet_address,status,txid,verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      ).run(
        'legacy-links-500', 'legacy-links-idem-500', UID, 'Pi Network', 'link-inspection', 500,
        legacyWallet, 'completed', legacyTxid, '2026-12-20T00:00:00.000Z',
        '2026-12-20T00:00:00.000Z', '2026-12-20T00:00:00.000Z',
      );
      db.prepare(
        'INSERT INTO pi_financial_transactions (transaction_group_id,network,source_kind,source_reference,payment_id,pi_uid,amount_stroops,txid,receiving_wallet_address,completed_at,recorded_at,journal_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      ).run(
        'legacy-journal-500', 'Pi Network', 'link_inspection', 'link-inspection',
        'legacy-links-500', UID, 500, legacyTxid, legacyWallet,
        '2026-12-20T00:00:00.000Z', '2026-12-20T00:00:00.000Z', 'awaiting_entries',
      );
      db.prepare(
        'INSERT INTO pi_financial_entries (entry_id,transaction_group_id,idempotency_key,pi_uid,account_code,side,amount_stroops,created_at) VALUES (?,?,?,?,?,?,?,?)',
      ).run('legacy-entry-debit', 'legacy-journal-500', 'legacy-entry-idem-debit', UID,
        'pi_u2a_incoming_control', 'debit', 500, '2026-12-20T00:00:00.000Z');
      db.prepare(
        'INSERT INTO pi_financial_entries (entry_id,transaction_group_id,idempotency_key,pi_uid,account_code,side,amount_stroops,created_at) VALUES (?,?,?,?,?,?,?,?)',
      ).run('legacy-entry-credit', 'legacy-journal-500', 'legacy-entry-idem-credit', UID,
        'link_inspection_revenue', 'credit', 500, '2026-12-20T00:00:00.000Z');
    },
  });
  const ledger = createD1ServiceUsageLedger(harness);
  try {
    const oldIntent = harness.one(
      'SELECT payment_id,expected_amount_stroops,status,txid FROM pi_payment_intents WHERE payment_id=?',
      'legacy-links-500',
    );
    assert.deepEqual({ ...oldIntent }, {
      payment_id: 'legacy-links-500',
      expected_amount_stroops: 500,
      status: 'completed',
      txid: legacyTxid,
    });
    const oldJournal = harness.one(
      'SELECT transaction_group_id,amount_stroops,journal_status FROM pi_financial_transactions WHERE transaction_group_id=?',
      'legacy-journal-500',
    );
    assert.deepEqual({ ...oldJournal }, {
      transaction_group_id: 'legacy-journal-500',
      amount_stroops: 500,
      journal_status: 'verified',
    });
    assert.deepEqual(
      harness.db.prepare('SELECT entry_id,amount_stroops FROM pi_financial_entries WHERE transaction_group_id=? ORDER BY entry_id')
        .all('legacy-journal-500').map((row) => ({ entry_id: row.entry_id, amount_stroops: row.amount_stroops })),
      [
        { entry_id: 'legacy-entry-credit', amount_stroops: 500 },
        { entry_id: 'legacy-entry-debit', amount_stroops: 500 },
      ],
    );
    const approved = await ledger.recordApprovedIntent(
      intent('links-pay-new-30000001'),
      '2026-12-25T12:00:00.000Z',
    );
    assert.equal(approved.status, 'approved');
    assert.equal(
      harness.one('SELECT expected_amount_stroops FROM pi_payment_intents WHERE payment_id=?', 'links-pay-new-30000001').expected_amount_stroops,
      300,
    );
    assert.deepEqual(harness.db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    harness.close();
  }
});

test('D1 service ledger readiness requires verified receipts, balanced journal, append-only evidence and promotion guards', async () => {
  const { harness, ledger } = setup();
  try {
    const diagnostics = await ledger.getSchemaDiagnostics();
    assert.deepEqual(diagnostics, { available: true, missingTables: [], missingTriggers: [], missingColumns: [] });
    assert.equal(await ledger.isReady(), true);
    assert.equal(harness.count('pi_verified_chain_records'), 0);
    assert.equal(harness.count('pi_subscription_payments'), 0);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 0);
  } finally { harness.close(); }
});

test('D1 service runtime remains disabled by default and fails closed with a missing D1 binding', async () => {
  const disabled = await resolveD1ServiceUsageLedger({
    contextResolver: async () => ({ env: { PI_D1_SERVICE_LEDGER_ENABLED: 'false' } }),
  });
  assert.deepEqual(disabled, { enabled: false, ready: false, ledger: null });

  const missingBinding = await resolveD1ServiceUsageLedger({
    contextResolver: async () => ({ env: { PI_D1_SERVICE_LEDGER_ENABLED: 'true' } }),
  });
  assert.deepEqual(missingBinding, { enabled: true, ready: false, ledger: null });
});

test('D1 service runtime selects only the Worker DB binding and requires the full migrated schema', async () => {
  const { harness } = setup();
  try {
    const result = await resolveD1ServiceUsageLedger({
      contextResolver: async () => ({ env: {
        PI_D1_SERVICE_LEDGER_ENABLED: 'true',
        PI_SERVICE_FIVE_USE_PROMOTION_ENABLED: 'true',
        DB: harness,
      } }),
    });
    assert.equal(result.enabled, true);
    assert.equal(result.ready, true);
    assert.ok(result.ledger);
  } finally { harness.close(); }
});

test('a Link Sentinel U2A approval creates one intent but no receipt, financial entry or usage credit', async () => {
  const { harness, ledger } = setup();
  try {
    await assert.rejects(
      ledger.recordApprovedIntent({ ...intent(), developerApproved: false }, '2026-12-23T12:00:00.000Z'),
      (error) => error.code === 'PI_PLATFORM_APPROVAL_REQUIRED',
    );
    const first = await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    const second = await ledger.recordApprovedIntent(intent(), '2026-12-23T12:01:00.000Z');
    assert.equal(first.status, 'approved');
    assert.equal(first.idempotent, false);
    assert.equal(second.idempotent, true);
    assert.equal(harness.count('user_wallets'), 1);
    assert.equal(harness.count('pi_payment_intents'), 1);
    assert.equal(harness.count('pi_payment_intent_events'), 1);
    assert.equal(harness.count('pi_service_payment_receipt_evidence'), 0);
    assert.equal(harness.count('pi_financial_transactions'), 0);
    assert.equal(harness.count('pi_service_usage_credits'), 0);
  } finally { harness.close(); }
});

test('a Pi UID cannot register another sender wallet or change the fixed service price/memo/network', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    await assert.rejects(
      ledger.recordApprovedIntent({ ...intent('links-pay-87654321'), senderWalletAddress: 'G' + 'C'.repeat(55) }, '2026-12-23T12:01:00.000Z'),
      (error) => error.code === 'WALLET_IDENTITY_MISMATCH',
    );
    await assert.rejects(
      ledger.recordApprovedIntent({ ...intent('links-pay-87654322'), amountStroops: 1000 }, '2026-12-23T12:02:00.000Z'),
      (error) => error.code === 'SERVICE_PLAN_MISMATCH',
    );
    await assert.rejects(
      ledger.recordApprovedIntent({ ...intent('links-pay-87654323'), network: 'Pi Testnet' }, '2026-12-23T12:03:00.000Z'),
      (error) => error.code === 'SERVICE_PLAN_MISMATCH',
    );
    await assert.rejects(
      ledger.recordApprovedIntent({ ...intent('links-pay-87654324'), memo: 'Premium subscription' }, '2026-12-23T12:04:00.000Z'),
      (error) => error.code === 'SERVICE_PLAN_MISMATCH',
    );
    assert.equal(harness.count('pi_payment_intents'), 1);
    assert.equal(harness.count('user_wallets'), 1);
  } finally { harness.close(); }
});

test('verified service completion writes one receipt, one balanced double-entry journal and exactly one usage credit', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    const result = await ledger.recordCompletedPayment(completed('links-pay-12345678', TXID('a')));
    assert.equal(result.status, 'recorded');
    assert.deepEqual(result.journal, { status: 'verified', entryCount: 2, debitStroops: 300, creditStroops: 300 });
    assert.equal(harness.count('pi_service_payment_receipt_evidence'), 1);
    assert.equal(harness.count('pi_financial_transactions'), 1);
    assert.equal(harness.count('pi_financial_entries'), 2);
    assert.equal(harness.count('pi_service_usage_credits'), 1);
    assert.equal(harness.count('pi_service_usage_events'), 1);
    assert.equal(harness.one('SELECT source_kind,source_reference,journal_status FROM pi_financial_transactions').source_kind,'link_inspection');
    assert.equal(harness.one('SELECT account_code FROM pi_financial_entries WHERE side=\'debit\'').account_code,'pi_u2a_incoming_control');
    assert.equal(harness.one('SELECT account_code FROM pi_financial_entries WHERE side=\'credit\'').account_code,'link_inspection_revenue');
    assert.equal(harness.count('pi_subscription_payments'), 0);
    assert.equal(harness.count('pi_subscription_entitlement_grants'), 0);
  } finally { harness.close(); }
});

test('replaying a completed U2A service payment cannot duplicate receipts, journal entries or credits', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    const proof = completed('links-pay-12345678', TXID('a'));
    await ledger.recordCompletedPayment(proof);
    const replay = await ledger.recordCompletedPayment(proof);
    assert.equal(replay.status, 'already_recorded');
    assert.equal(harness.count('pi_service_payment_receipt_evidence'), 1);
    assert.equal(harness.count('pi_financial_transactions'), 1);
    assert.equal(harness.count('pi_financial_entries'), 2);
    assert.equal(harness.count('pi_service_usage_credits'), 1);
  } finally { harness.close(); }
});

test('a different txid cannot replace an already completed service receipt', async () => {
  const { harness, ledger } = setup();
  try {
    await ledger.recordApprovedIntent(intent(), '2026-12-23T12:00:00.000Z');
    await ledger.recordCompletedPayment(completed('links-pay-12345678', TXID('a')));
    await assert.rejects(
      ledger.recordCompletedPayment(completed('links-pay-12345678', TXID('b'))),
      (error) => error.code === 'SERVICE_TXID_MISMATCH',
    );
    assert.equal(harness.count('pi_service_payment_receipt_evidence'), 1);
    assert.equal(harness.count('pi_financial_entries'), 2);
  } finally { harness.close(); }
});

test('verified credits are one-use, reserved against a target hash and idempotent for the same request', async () => {
  const { harness, ledger } = setup();
  try {
    await createAvailableCredit(ledger,'links-pay-12345678','a','2026-12-23T12:00:00.000Z');
    const requestId='123e4567-e89b-42d3-a456-426614174000';
    const targetHash='a'.repeat(64);
    const first=await ledger.reserveUsageCredit({piUid:UID,paymentId:'links-pay-12345678',requestId,targetHash,now:'2026-12-23T12:01:00.000Z'});
    const second=await ledger.reserveUsageCredit({piUid:UID,paymentId:'links-pay-12345678',requestId,targetHash,now:'2026-12-23T12:01:01.000Z'});
    assert.equal(first.status,'reserved');
    assert.equal(second.status,'reserved');
    assert.equal(second.idempotent,true);
    const consumed=await ledger.consumeUsageCredit({piUid:UID,paymentId:'links-pay-12345678',requestId,targetHash,now:'2026-12-23T12:01:02.000Z'});
    assert.equal(consumed.status,'consumed');
    const replay=await ledger.consumeUsageCredit({piUid:UID,paymentId:'links-pay-12345678',requestId,targetHash,now:'2026-12-23T12:01:03.000Z'});
    assert.equal(replay.status,'already_consumed');
    assert.equal(replay.idempotent,true);
    const other=await ledger.reserveUsageCredit({piUid:UID,paymentId:'links-pay-12345678',requestId:'123e4567-e89b-42d3-a456-426614174001',targetHash:'b'.repeat(64),now:'2026-12-23T12:02:00.000Z'});
    assert.equal(other.status,'already_used');
    assert.equal(harness.count('pi_service_usage_credits'),1);
    assert.equal(harness.count('pi_service_usage_events'),3);
  } finally { harness.close(); }
});

test('reservation leases expire safely and can be re-acquired by a different request', async () => {
  const { harness, ledger } = setup();
  try {
    await createAvailableCredit(ledger,'links-pay-12345678','a','2026-12-23T12:00:00.000Z');
    const first=await ledger.reserveUsageCredit({piUid:UID,paymentId:'links-pay-12345678',requestId:'123e4567-e89b-42d3-a456-426614174000',targetHash:'a'.repeat(64),now:'2026-12-23T12:01:00.000Z',reservationSeconds:10});
    assert.equal(first.ok,true);
    const blocked=await ledger.reserveUsageCredit({piUid:UID,paymentId:'links-pay-12345678',requestId:'123e4567-e89b-42d3-a456-426614174001',targetHash:'b'.repeat(64),now:'2026-12-23T12:01:05.000Z'});
    assert.equal(blocked.status,'in_progress');
    const renewed=await ledger.reserveUsageCredit({piUid:UID,paymentId:'links-pay-12345678',requestId:'123e4567-e89b-42d3-a456-426614174001',targetHash:'b'.repeat(64),now:'2026-12-23T12:01:11.000Z'});
    assert.equal(renewed.status,'reserved');
  } finally { harness.close(); }
});

test('the rate limiter enforces five inspections per rolling minute in D1', async () => {
  const { harness, ledger } = setup();
  try {
    const subjectHash='c'.repeat(64);
    const attempts=[];
    for(let i=0;i<6;i++){
      attempts.push(await ledger.consumeInspectionSlot({subjectHash,limit:5,windowSeconds:60,now:new Date(Date.parse('2026-12-23T12:00:00.000Z')+i*1000)}));
    }
    assert.deepEqual(attempts.map(x=>x.allowed),[true,true,true,true,true,false]);
    const nextWindow=await ledger.consumeInspectionSlot({subjectHash,limit:5,windowSeconds:60,now:'2026-12-23T12:01:01.000Z'});
    assert.equal(nextWindow.allowed,true);
  } finally { harness.close(); }
});

test('five completed and consumed paid Link Sentinel uses inside seven days grant exactly fourteen Premium days once', async () => {
  const { harness, ledger } = setup({promotionEnabled:true});
  try {
    const base=Date.parse('2026-12-23T12:00:00.000Z');
    for(let i=0;i<5;i++){
      const paymentId='links-promo-'+String(i).padStart(8,'0');
      const at=new Date(base+i*24*60*60*1000).toISOString();
      await createAvailableCredit(ledger,paymentId,String.fromCharCode(97+i),at);
      const used=await runPaidServiceUse(ledger,paymentId,String(i+1),at);
      assert.equal(used.ok,true);
    }
    assert.equal(harness.count('pi_service_promotion_events'),5);
    assert.equal(harness.count('pi_service_promotion_grants'),1);
    assert.equal(harness.count('pi_subscription_entitlement_grants'),0);
    assert.equal(harness.count('pi_subscription_payments'),0);
    const entitlement=harness.one('SELECT status,entitlement_source,source_reference,expires_at FROM pi_subscription_entitlements WHERE pi_uid=?',UID);
    assert.equal(entitlement.status,'active');
    assert.equal(entitlement.entitlement_source,'service_promotion');
    assert.equal(entitlement.source_reference,'five-paid-service-uses-7d-v1');
    assert.equal(Date.parse(entitlement.expires_at),base+4*24*60*60*1000+14*24*60*60*1000);
    const progress=await ledger.getPromotionStatus({piUid:UID,now:new Date(base+4*24*60*60*1000).toISOString()});
    assert.equal(progress.completedUses,5);
    assert.equal(progress.granted,true);
    assert.equal(progress.rewardDays,14);
  } finally { harness.close(); }
});

test('one post-expiry campaign reconciliation grants every Pioneer who met the threshold in-window', async () => {
  const harness = new SqliteD1Harness();
  try {
    const disabledLedger = createD1ServiceUsageLedger(harness, { promotionEnabled: false });
    const base = Date.parse('2026-12-23T12:00:00.000Z');
    const users = [
      { uid: UID, sender: SENDER, prefix: 'links-u1-' },
      { uid: 'pi-user-service-456', sender: 'G' + 'C'.repeat(55), prefix: 'links-u2-' },
    ];

    // Simulate successful paid consumptions whose promotion reconciliation
    // was temporarily unavailable. The immutable consumed-credit records are
    // the source of truth when the campaign is reconciled after the outage.
    for (let userIndex = 0; userIndex < users.length; userIndex++) {
      const user = users[userIndex];
      for (let i = 0; i < 5; i++) {
        const paymentId = user.prefix + String(i).padStart(8, '0');
        const at = new Date(base + (userIndex * 10 + i) * 60_000).toISOString();
        await createAvailableCredit(disabledLedger, paymentId, 'abcde01234'[userIndex * 5 + i], at, user.uid, user.sender);
        const used = await runPaidServiceUse(disabledLedger, paymentId, String(201 + userIndex * 5 + i), at, user.uid);
        assert.equal(used.ok, true);
      }
    }

    const startsAt = new Date(base).toISOString();
    const endsAt = new Date(base + 7 * 24 * 60 * 60 * 1000).toISOString();
    await harness.prepare(
      "UPDATE pi_service_promotion_campaigns SET status='active',starts_at=?,ends_at=? WHERE campaign_key=?",
    ).bind(startsAt, endsAt, 'five-paid-service-uses-7d-v1').run();

    const recoveryLedger = createD1ServiceUsageLedger(harness, { promotionEnabled: true });
    const firstStatus = await recoveryLedger.getPromotionStatus({
      piUid: UID,
      now: new Date(base + 8 * 24 * 60 * 60 * 1000).toISOString(),
    });

    assert.equal(firstStatus.status, 'ended');
    assert.equal(firstStatus.granted, true);
    assert.equal(harness.count('pi_service_promotion_events'), 10);
    assert.equal(harness.count('pi_service_promotion_grants'), 2);
    assert.equal(harness.count('pi_subscription_entitlements'), 2);

    const secondStatus = await recoveryLedger.getPromotionStatus({
      piUid: users[1].uid,
      now: new Date(base + 8 * 24 * 60 * 60 * 1000).toISOString(),
    });
    assert.equal(secondStatus.status, 'ended');
    assert.equal(secondStatus.completedUses, 5);
    assert.equal(secondStatus.granted, true);
  } finally {
    harness.close();
  }
});

test('a sixth consumed service use does not produce a second reward grant', async () => {
  const { harness, ledger } = setup({promotionEnabled:true});
  try {
    const base=Date.parse('2026-12-23T12:00:00.000Z');
    for(let i=0;i<6;i++){
      const paymentId='links-six-'+String(i).padStart(8,'0');
      const at=new Date(base+i*60_000).toISOString();
      await createAvailableCredit(ledger,paymentId,String.fromCharCode(97+i),at);
      await runPaidServiceUse(ledger,paymentId,String(i+1),at);
    }
    assert.equal(harness.count('pi_service_promotion_events'),6);
    assert.equal(harness.count('pi_service_promotion_grants'),1);
    assert.equal(harness.count('pi_subscription_entitlements'),1);
  } finally { harness.close(); }
});

test('a fifth service use after the seven-day window does not create a Premium grant', async () => {
  const { harness, ledger } = setup({promotionEnabled:true});
  try {
    const base=Date.parse('2026-12-23T12:00:00.000Z');
    for(let i=0;i<5;i++){
      const paymentId='links-expire-'+String(i).padStart(8,'0');
      const at=new Date(base+(i===4?7*24*60*60*1000+1000:i*60_000)).toISOString();
      await createAvailableCredit(ledger,paymentId,String.fromCharCode(97+i),at);
      await runPaidServiceUse(ledger,paymentId,String(i+1),at);
    }
    assert.equal(harness.count('pi_service_promotion_events'),4);
    assert.equal(harness.count('pi_service_promotion_grants'),0);
    assert.equal(harness.count('pi_subscription_entitlements'),0);
    const progress=await ledger.getPromotionStatus({piUid:UID,now:new Date(base+8*24*60*60*1000).toISOString()});
    assert.equal(progress.status,'ended');
    assert.equal(progress.granted,false);
  } finally { harness.close(); }
});

test('promotion is independently disabled when its environment gate is off', async () => {
  const { harness, ledger } = setup({promotionEnabled:false});
  try {
    await createAvailableCredit(ledger,'links-no-promo-123456','a','2026-12-23T12:00:00.000Z');
    await runPaidServiceUse(ledger,'links-no-promo-123456','1','2026-12-23T12:00:01.000Z');
    assert.equal(harness.count('pi_service_promotion_events'),0);
    assert.equal(harness.count('pi_service_promotion_grants'),0);
    const campaign=harness.one('SELECT status FROM pi_service_promotion_campaigns WHERE campaign_key=?','five-paid-service-uses-7d-v1');
    assert.equal(campaign.status,'pending');
  } finally { harness.close(); }
});
