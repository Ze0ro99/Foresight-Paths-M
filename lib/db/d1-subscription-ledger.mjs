import { createHash } from 'node:crypto';

const MONTHLY_PLAN = Object.freeze({
  planKey: 'monthly-30d',
  network: 'Pi Network',
  direction: 'user_to_app',
  amountStroops: 1000,
  durationSeconds: 30 * 24 * 60 * 60,
  memo: 'Foresight Paths Premium — 30 days',
  metadata: Object.freeze({
    app: 'foresight-paths-mainnet',
    planKey: 'monthly-30d',
    durationDays: 30,
    schemaVersion: 1,
  }),
});

const WALLET_RE = /^G[A-Z2-7]{55}$/;
const PAYMENT_ID_RE = /^[A-Za-z0-9_-]{8,160}$/;
const UID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{2,159}$/;
const TXID_RE = /^[A-Fa-f0-9]{32,160}$/;
const SHA256_RE = /^[a-f0-9]{64}$/;

export class D1SubscriptionLedgerError extends Error {
  constructor(message, code = 'D1_SUBSCRIPTION_LEDGER_ERROR', status = 503) {
    super(message);
    this.name = 'D1SubscriptionLedgerError';
    this.code = code;
    this.status = status;
  }
}

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
}

function stableJson(value) {
  return JSON.stringify(stableValue(value));
}

function canonicalTimestamp(value, field) {
  const date = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : null;
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new D1SubscriptionLedgerError('A valid ' + field + ' timestamp is required.', 'INVALID_TIMESTAMP', 400);
  }
  return date.toISOString();
}

function requiredString(value, pattern, field, max = 256) {
  if (typeof value !== 'string') {
    throw new D1SubscriptionLedgerError('A valid ' + field + ' is required.', 'INVALID_' + field.toUpperCase(), 400);
  }
  const normalized = value.trim();
  if (normalized.length > max || !pattern.test(normalized)) {
    throw new D1SubscriptionLedgerError('A valid ' + field + ' is required.', 'INVALID_' + field.toUpperCase(), 400);
  }
  return normalized;
}

function normalizeMetadata(value) {
  if (!isRecord(value)) {
    throw new D1SubscriptionLedgerError('Official Pi payment metadata is required.', 'INVALID_PAYMENT_METADATA', 422);
  }
  const normalized = {
    app: value.app,
    planKey: value.planKey,
    durationDays: Number(value.durationDays),
    schemaVersion: Number(value.schemaVersion),
  };
  if (
    normalized.app !== MONTHLY_PLAN.metadata.app ||
    normalized.planKey !== MONTHLY_PLAN.metadata.planKey ||
    normalized.durationDays !== MONTHLY_PLAN.metadata.durationDays ||
    normalized.schemaVersion !== MONTHLY_PLAN.metadata.schemaVersion
  ) {
    throw new D1SubscriptionLedgerError('Pi payment metadata does not match the monthly Premium plan.', 'PAYMENT_METADATA_MISMATCH', 422);
  }
  return normalized;
}

function normalizeIntent(input) {
  if (!isRecord(input)) throw new D1SubscriptionLedgerError('A server-verified payment intent is required.', 'INVALID_INTENT', 400);
  if (input.direction !== MONTHLY_PLAN.direction || input.developerApproved !== true || input.cancelled === true) {
    throw new D1SubscriptionLedgerError('A Pi-approved, non-cancelled Mainnet U2A payment is required.', 'PI_PLATFORM_APPROVAL_REQUIRED', 422);
  }
  if (input.memo !== MONTHLY_PLAN.memo) {
    throw new D1SubscriptionLedgerError('Pi payment memo does not match the monthly Premium pass.', 'PAYMENT_MEMO_MISMATCH', 422);
  }
  const paymentId = requiredString(input.paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
  const piUid = requiredString(input.piUid, UID_RE, 'Pi UID', 160);
  const senderWalletAddress = requiredString(input.senderWalletAddress, WALLET_RE, 'sender wallet address', 56);
  const receivingWalletAddress = requiredString(input.receivingWalletAddress, WALLET_RE, 'app receiving wallet address', 56);
  const network = input.network;
  const planKey = input.planKey;
  const amountStroops = Number(input.amountStroops);
  const metadata = normalizeMetadata(input.metadata);
  if (network !== MONTHLY_PLAN.network || planKey !== MONTHLY_PLAN.planKey || amountStroops !== MONTHLY_PLAN.amountStroops) {
    throw new D1SubscriptionLedgerError('Only the exact Pi Mainnet 1,000-stroop monthly U2A plan is accepted.', 'PAYMENT_PLAN_MISMATCH', 422);
  }
  return {
    paymentId,
    piUid,
    senderWalletAddress,
    receivingWalletAddress,
    network,
    planKey,
    amountStroops,
    metadata,
    metadataJson: stableJson(metadata),
    idempotencyKey: 'pi-u2a-monthly:' + paymentId,
  };
}

function walletUpsert(db, record, timestamp) {
  return db.prepare(
    "INSERT INTO user_wallets (pi_uid,wallet_address,network,updated_at) VALUES (?,?,?,?) " +
    "ON CONFLICT(pi_uid) DO UPDATE SET " +
    "wallet_address=COALESCE(user_wallets.wallet_address,excluded.wallet_address), updated_at=excluded.updated_at " +
    "WHERE user_wallets.wallet_address IS NULL OR user_wallets.wallet_address=excluded.wallet_address",
  ).bind(record.piUid, record.senderWalletAddress, record.network, timestamp);
}

function intentFromRow(row) {
  if (!row) return null;
  let metadata = null;
  try { metadata = JSON.parse(row.payment_metadata_json); } catch { metadata = null; }
  return {
    paymentId: row.payment_id,
    ownerPiUid: row.pi_uid,
    planKey: row.product_key,
    amountStroops: Number(row.expected_amount_stroops),
    receivingWalletAddress: row.receiving_wallet_address,
    senderWalletAddress: row.sender_wallet_address ?? null,
    metadata,
    status: row.status,
    txid: row.txid ?? null,
    approvedAt: row.approved_at ?? null,
    completedAt: row.completed_at ?? null,
    verifiedAt: row.verified_at ?? null,
  };
}

function assertIntentMatches(intent, record) {
  if (
    !intent ||
    intent.ownerPiUid !== record.piUid ||
    intent.planKey !== record.planKey ||
    intent.amountStroops !== record.amountStroops ||
    intent.receivingWalletAddress !== record.receivingWalletAddress ||
    stableJson(normalizeMetadata(intent.metadata ?? {})) !== record.metadataJson
  ) {
    throw new D1SubscriptionLedgerError('The saved approval intent does not match the official Pi payment.', 'INTENT_MISMATCH', 409);
  }
  if (intent.status === 'cancelled') {
    throw new D1SubscriptionLedgerError('The payment intent was cancelled and cannot be completed.', 'INTENT_CANCELLED', 409);
  }
}

export function createD1SubscriptionLedger(db) {
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function') {
    throw new TypeError('A Cloudflare D1 binding with prepare() and batch() is required.');
  }

  async function readPaymentIntent(paymentId, piUid) {
    const id = requiredString(paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
    const uid = piUid == null ? null : requiredString(piUid, UID_RE, 'Pi UID', 160);
    const row = await db.prepare(
      'SELECT i.payment_id,i.pi_uid,i.product_key,i.expected_amount_stroops,i.receiving_wallet_address,i.status,i.txid,i.payment_metadata_json,i.approved_at,i.completed_at,i.verified_at,w.wallet_address AS sender_wallet_address ' +
      'FROM pi_payment_intents i LEFT JOIN user_wallets w ON w.pi_uid=i.pi_uid WHERE i.payment_id=?' +
      (uid ? ' AND i.pi_uid=?' : '') + ' LIMIT 1',
    ).bind(...(uid ? [id, uid] : [id])).first();
    return intentFromRow(row);
  }

  async function getSchemaDiagnostics() {
    const requiredTables = [
      'pi_payment_intents',
      'pi_payment_intent_events',
      'pi_subscription_payment_receipt_evidence',
      'pi_subscription_payments',
      'pi_subscription_entitlement_grants',
      'pi_subscription_entitlements',
      'pi_financial_transactions',
      'pi_financial_entries',
      'user_wallets',
    ];
    const requiredTriggers = [
      'pi_payment_intent_events_no_update',
      'pi_subscription_receipt_evidence_no_update',
      'pi_subscription_receipt_evidence_validate_before_insert',
      'pi_subscription_entitlement_grants_no_update',
      'pi_subscription_entitlement_grants_validate_before_insert',
      'pi_subscription_entitlement_grants_apply',
      'pi_payment_intents_identity_immutable',
    ];
    try {
      const tableRows = await db.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN (" + requiredTables.map(() => '?').join(',') + ')',
      ).bind(...requiredTables).all();
      const tableNames = new Set((tableRows?.results ?? []).map((row) => row.name));
      const triggerRows = await db.prepare(
        "SELECT name FROM sqlite_master WHERE type='trigger' AND name IN (" + requiredTriggers.map(() => '?').join(',') + ')',
      ).bind(...requiredTriggers).all();
      const triggerNames = new Set((triggerRows?.results ?? []).map((row) => row.name));
      return {
        available: true,
        missingTables: requiredTables.filter((name) => !tableNames.has(name)),
        missingTriggers: requiredTriggers.filter((name) => !triggerNames.has(name)),
      };
    } catch (error) {
      return {
        available: false,
        missingTables: requiredTables,
        missingTriggers: requiredTriggers,
        error: error instanceof Error ? error.message : 'D1_SCHEMA_QUERY_FAILED',
      };
    }
  }

  async function isReady() {
    const diagnostics = await getSchemaDiagnostics();
    return diagnostics.available &&
      diagnostics.missingTables.length === 0 &&
      diagnostics.missingTriggers.length === 0;
  }

  async function recordApprovedIntent(input, now = new Date()) {
    const record = normalizeIntent(input);
    const timestamp = canonicalTimestamp(now, 'approval');
    const existing = await readPaymentIntent(record.paymentId, record.piUid);
    const existingWallet = await db.prepare(
      'SELECT wallet_address FROM user_wallets WHERE pi_uid=? LIMIT 1',
    ).bind(record.piUid).first();
    if (existingWallet?.wallet_address && existingWallet.wallet_address !== record.senderWalletAddress) {
      throw new D1SubscriptionLedgerError('The sender wallet does not match the registered Pi identity.', 'WALLET_IDENTITY_MISMATCH', 409);
    }
    if (existing) {
      assertIntentMatches(existing, record);
      if (existing.status === 'cancelled') {
        throw new D1SubscriptionLedgerError('The payment intent was cancelled.', 'INTENT_CANCELLED', 409);
      }
      const wallet = await db.prepare('SELECT wallet_address FROM user_wallets WHERE pi_uid=? LIMIT 1')
        .bind(record.piUid).first();
      if (wallet?.wallet_address !== record.senderWalletAddress) {
        throw new D1SubscriptionLedgerError('The sender wallet does not match the registered Pi identity.', 'WALLET_IDENTITY_MISMATCH', 409);
      }
      return { status: existing.status, paymentId: record.paymentId, idempotent: true };
    }

    await db.batch([
      walletUpsert(db, record, timestamp),
      db.prepare(
        "INSERT INTO pi_payment_intents (" +
        "payment_id,idempotency_key,pi_uid,network,product_key,expected_amount_stroops," +
        "receiving_wallet_address,status,created_at,updated_at,payment_metadata_json,approved_at" +
        ") SELECT ?,?,?,?,?,?,?,'approved',?,?,?,? FROM user_wallets w " +
        "WHERE w.pi_uid=? AND w.wallet_address=? ON CONFLICT(payment_id) DO NOTHING",
      ).bind(
        record.paymentId, record.idempotencyKey, record.piUid, record.network,
        record.planKey, record.amountStroops, record.receivingWalletAddress,
        timestamp, timestamp, record.metadataJson, timestamp,
        record.piUid, record.senderWalletAddress,
      ),
      db.prepare(
        "INSERT INTO pi_payment_intent_events (event_id,payment_id,pi_uid,event_type,idempotency_key,txid,created_at) " +
        "SELECT ?,payment_id,pi_uid,'approved',?,NULL,? FROM pi_payment_intents " +
        "WHERE payment_id=? AND pi_uid=? AND status IN ('approved','completed') " +
        "ON CONFLICT(idempotency_key) DO NOTHING",
      ).bind(
        'event:' + record.paymentId + ':approved',
        'pi-payment-event:' + record.paymentId + ':approved',
        timestamp,
        record.paymentId,
        record.piUid,
      ),
    ]);

    const saved = await readPaymentIntent(record.paymentId, record.piUid);
    assertIntentMatches(saved, record);
    if (!saved || !['approved', 'completed'].includes(saved.status)) {
      throw new D1SubscriptionLedgerError('The approved payment intent could not be read back.', 'INTENT_READBACK_FAILED', 503);
    }
    if (saved.senderWalletAddress !== record.senderWalletAddress) {
      throw new D1SubscriptionLedgerError('The sender wallet is already associated with a different Pi identity.', 'WALLET_IDENTITY_MISMATCH', 409);
    }
    return { status: saved.status, paymentId: record.paymentId, idempotent: false };
  }

  async function recordCancelledIntent({ paymentId, piUid }, now = new Date()) {
    const id = requiredString(paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
    const uid = requiredString(piUid, UID_RE, 'Pi UID', 160);
    const timestamp = canonicalTimestamp(now, 'cancellation');
    const current = await readPaymentIntent(id, uid);
    if (!current) return { status: 'not_found', paymentId: id };
    if (current.status === 'completed') {
      throw new D1SubscriptionLedgerError('A completed payment cannot be cancelled in the local ledger.', 'PAYMENT_ALREADY_COMPLETED', 409);
    }
    if (current.status === 'cancelled') return { status: 'cancelled', paymentId: id, idempotent: true };

    await db.batch([
      db.prepare(
        "UPDATE pi_payment_intents SET status='cancelled',updated_at=? " +
        "WHERE payment_id=? AND pi_uid=? AND status='approved'",
      ).bind(timestamp, id, uid),
      db.prepare(
        "INSERT INTO pi_payment_intent_events (event_id,payment_id,pi_uid,event_type,idempotency_key,txid,created_at) " +
        "SELECT ?,payment_id,pi_uid,'cancelled',?,NULL,? FROM pi_payment_intents " +
        "WHERE payment_id=? AND pi_uid=? AND status='cancelled' " +
        "ON CONFLICT(idempotency_key) DO NOTHING",
      ).bind('event:' + id + ':cancelled', 'pi-payment-event:' + id + ':cancelled', timestamp, id, uid),
    ]);
    const saved = await readPaymentIntent(id, uid);
    return { status: saved?.status ?? 'not_found', paymentId: id, idempotent: saved?.status === 'cancelled' };
  }

  async function recordCompletedPayment(input) {
    const record = normalizeIntent(input);
    const txid = requiredString(input.txid, TXID_RE, 'transaction ID', 160);
    const requestedCompletedAt = canonicalTimestamp(input.completedAt, 'completion');
    const requestedVerifiedAt = canonicalTimestamp(input.verifiedAt ?? new Date(), 'verification');
    const metadataHash = createHash('sha256').update(record.metadataJson).digest('hex');

    if (
      input.direction !== MONTHLY_PLAN.direction ||
      input.developerApproved !== true ||
      input.developerCompleted !== true ||
      input.transactionVerified !== true ||
      input.transactionObjectVerified !== true ||
      input.cancelled === true
    ) {
      throw new D1SubscriptionLedgerError('Pi did not confirm a completed, verified Mainnet U2A payment.', 'PI_PLATFORM_VERIFICATION_REQUIRED', 422);
    }

    const current = await readPaymentIntent(record.paymentId, record.piUid);
    if (!current) {
      throw new D1SubscriptionLedgerError('No server-approved D1 intent exists for this payment.', 'APPROVED_INTENT_REQUIRED', 409);
    }
    assertIntentMatches(current, record);
    if (!['approved', 'completed'].includes(current.status)) {
      throw new D1SubscriptionLedgerError('Only an approved payment intent can be completed.', 'INTENT_NOT_APPROVED', 409);
    }
    if (current.senderWalletAddress !== record.senderWalletAddress) {
      throw new D1SubscriptionLedgerError('The official Pi sender wallet does not match the approved Pioneer identity.', 'WALLET_IDENTITY_MISMATCH', 409);
    }
    if (current.txid && current.txid !== txid) {
      throw new D1SubscriptionLedgerError('The transaction ID conflicts with the completed payment intent.', 'TXID_MISMATCH', 409);
    }
    const completedAt = current.status === 'completed' && current.completedAt
      ? canonicalTimestamp(current.completedAt, 'saved completion')
      : requestedCompletedAt;
    const verifiedAt = current.status === 'completed' && current.verifiedAt
      ? canonicalTimestamp(current.verifiedAt, 'saved verification')
      : requestedVerifiedAt;

    const timestamp = verifiedAt;
    const grantTimestamp = completedAt;
    const txGroup = 'pift:' + record.paymentId;
    const paymentEventId = 'event:' + record.paymentId + ':completed';
    const paymentEventKey = 'pi-payment-event:' + record.paymentId + ':completed';

    await db.batch([
      walletUpsert(db, record, timestamp),
      db.prepare(
        "UPDATE pi_payment_intents SET status='completed',txid=?,verified_at=?,completed_at=?,updated_at=? " +
        "WHERE payment_id=? AND pi_uid=? AND network='Pi Network' AND product_key='monthly-30d' " +
        "AND expected_amount_stroops=1000 AND receiving_wallet_address=? " +
        "AND status IN ('approved','completed') AND (txid IS NULL OR txid=?)",
      ).bind(
        txid, verifiedAt, completedAt, timestamp,
        record.paymentId, record.piUid, record.receivingWalletAddress, txid,
      ),
      db.prepare(
        "INSERT INTO pi_payment_intent_events (event_id,payment_id,pi_uid,event_type,idempotency_key,txid,created_at) " +
        "SELECT ?,payment_id,pi_uid,'completed',?,?,? FROM pi_payment_intents " +
        "WHERE payment_id=? AND pi_uid=? AND status='completed' AND txid=? " +
        "ON CONFLICT(idempotency_key) DO NOTHING",
      ).bind(
        paymentEventId, paymentEventKey, txid, timestamp,
        record.paymentId, record.piUid, txid,
      ),
      db.prepare(
        "INSERT INTO pi_subscription_payments (" +
        "payment_id,txid,pi_uid,network,plan_key,amount_stroops,status,receiving_wallet_address,completed_at,verified_at" +
        ") SELECT i.payment_id,?,i.pi_uid,i.network,i.product_key,i.expected_amount_stroops,'verified'," +
        "i.receiving_wallet_address,?,? FROM pi_payment_intents i " +
        "WHERE i.payment_id=? AND i.pi_uid=? AND i.status='completed' AND i.txid=? " +
        "ON CONFLICT(payment_id) DO NOTHING",
      ).bind(txid, completedAt, verifiedAt, record.paymentId, record.piUid, txid),
      db.prepare(
        "INSERT INTO pi_subscription_payment_receipt_evidence (" +
        "payment_id,pi_uid,network,direction,plan_key,amount_stroops,memo,metadata_json,metadata_sha256," +
        "sender_wallet_address,receiving_wallet_address,txid,developer_approved,developer_completed," +
        "transaction_verified,transaction_object_verified,completed_at,verified_at" +
        ") SELECT p.payment_id,p.pi_uid,p.network,'user_to_app',p.plan_key,p.amount_stroops,?,?,?,?,?,?,1,1,1,1,?,? " +
        "FROM pi_subscription_payments p WHERE p.payment_id=? AND p.pi_uid=? AND p.txid=? " +
        "AND p.network='Pi Network' AND p.plan_key='monthly-30d' AND p.amount_stroops=1000 " +
        "ON CONFLICT(payment_id) DO NOTHING",
      ).bind(
        MONTHLY_PLAN.memo,
        record.metadataJson, metadataHash, record.senderWalletAddress,
        record.receivingWalletAddress, txid, completedAt, verifiedAt,
        record.paymentId, record.piUid, txid,
      ),
      db.prepare(
        "INSERT INTO pi_financial_transactions (" +
        "transaction_group_id,network,source_kind,source_reference,payment_id,pi_uid,amount_stroops," +
        "txid,receiving_wallet_address,completed_at,recorded_at,journal_status" +
        ") SELECT ?,p.network,'premium_subscription','monthly-30d',p.payment_id,p.pi_uid,p.amount_stroops," +
        "p.txid,p.receiving_wallet_address,p.completed_at,?,'awaiting_entries' " +
        "FROM pi_subscription_payment_receipt_evidence p WHERE p.payment_id=? AND p.pi_uid=? AND p.txid=? " +
        "ON CONFLICT(payment_id) DO NOTHING",
      ).bind(txGroup, timestamp, record.paymentId, record.piUid, txid),
      db.prepare(
        "INSERT INTO pi_financial_entries (" +
        "entry_id,transaction_group_id,idempotency_key,pi_uid,account_code,side,amount_stroops,created_at" +
        ") SELECT ?,t.transaction_group_id,?,?, 'pi_u2a_incoming_control','debit',t.amount_stroops,? " +
        "FROM pi_financial_transactions t WHERE t.transaction_group_id=? AND t.payment_id=? AND t.txid=? " +
        "AND NOT EXISTS (SELECT 1 FROM pi_financial_entries e WHERE e.transaction_group_id=t.transaction_group_id AND e.account_code='pi_u2a_incoming_control')",
      ).bind(
        'pife:' + record.paymentId + ':debit',
        'pi-u2a:' + record.paymentId + ':debit',
        record.piUid, timestamp, txGroup, record.paymentId, txid,
      ),
      db.prepare(
        "INSERT INTO pi_financial_entries (" +
        "entry_id,transaction_group_id,idempotency_key,pi_uid,account_code,side,amount_stroops,created_at" +
        ") SELECT ?,t.transaction_group_id,?,?, 'premium_subscription_revenue','credit',t.amount_stroops,? " +
        "FROM pi_financial_transactions t WHERE t.transaction_group_id=? AND t.payment_id=? AND t.txid=? " +
        "AND NOT EXISTS (SELECT 1 FROM pi_financial_entries e WHERE e.transaction_group_id=t.transaction_group_id AND e.account_code='premium_subscription_revenue')",
      ).bind(
        'pife:' + record.paymentId + ':credit',
        'pi-u2a:' + record.paymentId + ':credit',
        record.piUid, timestamp, txGroup, record.paymentId, txid,
      ),
      db.prepare(
        "INSERT INTO pi_subscription_entitlement_grants (" +
        "grant_id,payment_id,pi_uid,plan_key,duration_seconds,grant_source,granted_at" +
        ") SELECT ?,p.payment_id,p.pi_uid,'monthly-30d',2592000,'verified_pi_u2a',? " +
        "FROM pi_subscription_payment_receipt_evidence p WHERE p.payment_id=? AND p.pi_uid=? AND p.txid=? " +
        "ON CONFLICT(payment_id) DO NOTHING",
      ).bind('grant:' + record.paymentId, grantTimestamp, record.paymentId, record.piUid, txid),
    ]);

    const readback = await db.prepare(
      "SELECT p.payment_id,p.txid,p.pi_uid,p.amount_stroops,p.receiving_wallet_address," +
      "e.metadata_sha256,t.journal_status,g.grant_id,s.status AS entitlement_status," +
      "s.starts_at AS entitlement_starts_at,s.expires_at AS entitlement_expires_at," +
      "(SELECT COUNT(*) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id) AS journal_entry_count," +
      "(SELECT COALESCE(SUM(amount_stroops),0) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id AND x.side='debit') AS debit_total," +
      "(SELECT COALESCE(SUM(amount_stroops),0) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id AND x.side='credit') AS credit_total " +
      "FROM pi_subscription_payments p " +
      "INNER JOIN pi_subscription_payment_receipt_evidence e ON e.payment_id=p.payment_id " +
      "INNER JOIN pi_financial_transactions t ON t.payment_id=p.payment_id " +
      "INNER JOIN pi_subscription_entitlement_grants g ON g.payment_id=p.payment_id " +
      "INNER JOIN pi_subscription_entitlements s ON s.pi_uid=p.pi_uid " +
      "WHERE p.payment_id=? AND p.pi_uid=? AND p.txid=? LIMIT 1",
    ).bind(record.paymentId, record.piUid, txid).first();

    if (
      !readback ||
      readback.txid !== txid ||
      readback.pi_uid !== record.piUid ||
      Number(readback.amount_stroops) !== MONTHLY_PLAN.amountStroops ||
      readback.receiving_wallet_address !== record.receivingWalletAddress ||
      readback.metadata_sha256 !== metadataHash ||
      readback.journal_status !== 'verified' ||
      Number(readback.journal_entry_count) !== 2 ||
      Number(readback.debit_total) !== MONTHLY_PLAN.amountStroops ||
      Number(readback.credit_total) !== MONTHLY_PLAN.amountStroops ||
      !readback.grant_id ||
      readback.entitlement_status !== 'active' ||
      !readback.entitlement_expires_at ||
      !Number.isFinite(Date.parse(readback.entitlement_expires_at))
    ) {
      throw new D1SubscriptionLedgerError(
        'The completed Pi receipt did not pass D1 payment, journal and entitlement read-back verification.',
        'D1_PAYMENT_READBACK_FAILED',
        503,
      );
    }

    const savedIntent = await readPaymentIntent(record.paymentId, record.piUid);
    if (!savedIntent || savedIntent.status !== 'completed' || savedIntent.txid !== txid) {
      throw new D1SubscriptionLedgerError('The completed payment intent failed its final read-back.', 'D1_INTENT_READBACK_FAILED', 503);
    }

    return {
      status: current.status === 'completed' ? 'already_recorded' : 'recorded',
      paymentId: record.paymentId,
      txid,
      entitlement: {
        planKey: MONTHLY_PLAN.planKey,
        status: readback.entitlement_status,
        startsAt: readback.entitlement_starts_at,
        expiresAt: readback.entitlement_expires_at,
      },
      journal: {
        status: readback.journal_status,
        entryCount: Number(readback.journal_entry_count),
        debitStroops: Number(readback.debit_total),
        creditStroops: Number(readback.credit_total),
      },
    };
  }

  async function getReadinessSnapshot() {
    if (!(await isReady())) {
      return {
        availability: 'unavailable',
        subscriptionLedgerReady: false,
        creatorRightsRegistryReady: false,
        paymentEvidence: { checked: false, verified: false, completedAt: null },
      };
    }
    try {
      const row = await db.prepare(
        'SELECT COUNT(*) AS completed_count,MIN(completed_at) AS first_completed_at FROM pi_subscription_payment_receipt_evidence',
      ).bind().first();
      const count = Number(row?.completed_count ?? 0);
      const completedAt = typeof row?.first_completed_at === 'string' &&
        Number.isFinite(Date.parse(row.first_completed_at))
        ? row.first_completed_at
        : null;
      return {
        availability: 'available',
        subscriptionLedgerReady: true,
        creatorRightsRegistryReady: false,
        paymentEvidence: {
          checked: true,
          verified: count > 0 && completedAt !== null,
          completedAt,
        },
      };
    } catch {
      return {
        availability: 'unavailable',
        subscriptionLedgerReady: false,
        creatorRightsRegistryReady: false,
        paymentEvidence: { checked: false, verified: false, completedAt: null },
      };
    }
  }

  async function getSubscriptionStatus(piUid, now = Date.now()) {
    const uid = requiredString(piUid, UID_RE, 'Pi UID', 160);
    const row = await db.prepare(
      "SELECT entitlement_id,pi_uid,plan_key,status,starts_at,expires_at,source_payment_id,entitlement_source,source_reference " +
      "FROM pi_subscription_entitlements WHERE pi_uid=? LIMIT 1",
    ).bind(uid).first();
    if (!row) return { status: 'not_subscribed', active: false, entitlement: null };
    const expiry = Date.parse(row.expires_at);
    const active = row.status === 'active' && Number.isFinite(expiry) && expiry > now;
    return {
      status: active ? 'active' : row.status === 'revoked' ? 'revoked' : 'expired',
      active,
      entitlement: active ? {
        plan_key: row.plan_key,
        status: row.status,
        started_at: row.starts_at,
        expires_at: row.expires_at,
        last_payment_id: row.source_payment_id,
        source: row.entitlement_source === 'service_promotion' ? 'service_promotion' : 'pi_paid',
        source_reference: row.source_reference ?? row.source_payment_id ?? null,
      } : null,
    };
  }

  return Object.freeze({
    isReady,
    getSchemaDiagnostics,
    getReadinessSnapshot,
    readPaymentIntent,
    recordApprovedIntent,
    recordCancelledIntent,
    recordCompletedPayment,
    getSubscriptionStatus,
  });
}

export { MONTHLY_PLAN as D1_MONTHLY_PLAN };
