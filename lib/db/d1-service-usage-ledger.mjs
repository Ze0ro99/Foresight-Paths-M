import { createHash } from 'node:crypto';

const SERVICE = Object.freeze({
  serviceKey: 'link-inspection',
  productKey: 'link-inspection',
  network: 'Pi Network',
  direction: 'user_to_app',
  amountStroops: 300,
  memo: 'Foresight Paths — Link inspection',
  metadata: Object.freeze({
    app: 'foresight-paths-mainnet',
    productKey: 'link-inspection',
    serviceKey: 'link-inspection',
    schemaVersion: 1,
  }),
});
const CAMPAIGN_KEY = 'five-paid-service-uses-7d-v1';
const CAMPAIGN_WINDOW_SECONDS = 7 * 24 * 60 * 60;
const CAMPAIGN_REWARD_DAYS = 30;
const DEFAULT_RESERVATION_SECONDS = 45;
const WALLET_RE = /^G[A-Z2-7]{55}$/;
const UID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{2,159}$/;
const PAYMENT_ID_RE = /^[A-Za-z0-9_-]{8,160}$/;
const REQUEST_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH_RE = /^[a-f0-9]{64}$/;

export class D1ServiceUsageLedgerError extends Error {
  constructor(message, code = 'D1_SERVICE_LEDGER_ERROR', status = 503) {
    super(message);
    this.name = 'D1ServiceUsageLedgerError';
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

function requiredString(value, pattern, field, max = 256) {
  if (typeof value !== 'string') {
    throw new D1ServiceUsageLedgerError('A valid ' + field + ' is required.', 'INVALID_' + field.toUpperCase(), 400);
  }
  const normalized = value.trim();
  if (normalized.length > max || !pattern.test(normalized)) {
    throw new D1ServiceUsageLedgerError('A valid ' + field + ' is required.', 'INVALID_' + field.toUpperCase(), 400);
  }
  return normalized;
}

function canonicalTimestamp(value, field) {
  const date = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : null;
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new D1ServiceUsageLedgerError('A valid ' + field + ' timestamp is required.', 'INVALID_TIMESTAMP', 400);
  }
  return date.toISOString();
}

function normalizeMetadata(value) {
  if (!isRecord(value)) {
    throw new D1ServiceUsageLedgerError('Official Pi service payment metadata is required.', 'INVALID_PAYMENT_METADATA', 422);
  }
  const normalized = {
    app: value.app,
    productKey: value.productKey,
    serviceKey: value.serviceKey,
    schemaVersion: Number(value.schemaVersion),
  };
  if (
    normalized.app !== SERVICE.metadata.app ||
    normalized.productKey !== SERVICE.productKey ||
    normalized.serviceKey !== SERVICE.serviceKey ||
    normalized.schemaVersion !== 1
  ) {
    throw new D1ServiceUsageLedgerError('Pi payment metadata does not match the Link Sentinel service.', 'PAYMENT_METADATA_MISMATCH', 422);
  }
  return normalized;
}

function normalizePayment(input, { completed = false } = {}) {
  if (!isRecord(input)) throw new D1ServiceUsageLedgerError('A server-verified Link Sentinel payment is required.', 'INVALID_PAYMENT', 400);
  const paymentId = requiredString(input.paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
  const piUid = requiredString(input.piUid, UID_RE, 'Pi UID', 160);
  const senderWalletAddress = requiredString(input.senderWalletAddress, WALLET_RE, 'sender wallet address', 56);
  const receivingWalletAddress = requiredString(input.receivingWalletAddress, WALLET_RE, 'app receiving wallet address', 56);
  const metadata = normalizeMetadata(input.metadata);
  const network = input.network;
  const direction = input.direction;
  const amountStroops = Number(input.amountStroops);
  if (
    network !== SERVICE.network ||
    direction !== SERVICE.direction ||
    amountStroops !== SERVICE.amountStroops ||
    input.serviceKey !== SERVICE.serviceKey ||
    input.memo !== SERVICE.memo
  ) {
    throw new D1ServiceUsageLedgerError('Only the exact Pi Mainnet U2A Link Sentinel product is accepted.', 'SERVICE_PLAN_MISMATCH', 422);
  }
  if (input.developerApproved !== true || input.cancelled === true) {
    throw new D1ServiceUsageLedgerError('A Pi-approved, non-cancelled service payment is required.', 'PI_PLATFORM_APPROVAL_REQUIRED', 422);
  }
  const txid = completed
    ? requiredString(input.txid, /^[A-Fa-f0-9]{32,160}$/, 'transaction ID', 160)
    : null;
  if (completed && (
    input.developerCompleted !== true ||
    input.transactionVerified !== true ||
    input.transactionObjectVerified !== true
  )) {
    throw new D1ServiceUsageLedgerError('The Pi Platform and transaction-object completion read-backs are required.', 'PI_TRANSACTION_NOT_VERIFIED', 409);
  }
  return {
    paymentId, piUid, senderWalletAddress, receivingWalletAddress,
    metadata, metadataJson: stableJson(metadata),
    network, direction, serviceKey: SERVICE.serviceKey, amountStroops, memo: SERVICE.memo, txid,
    idempotencyKey: 'pi-u2a-link-inspection:' + paymentId,
  };
}

function rowToIntent(row) {
  if (!row) return null;
  let metadata = null;
  try { metadata = JSON.parse(row.payment_metadata_json); } catch { metadata = null; }
  return {
    paymentId: row.payment_id,
    ownerPiUid: row.pi_uid,
    serviceKey: row.product_key,
    network: row.network,
    amountStroops: Number(row.expected_amount_stroops),
    receivingWalletAddress: row.receiving_wallet_address,
    senderWalletAddress: row.sender_wallet_address ?? null,
    metadata,
    status: row.status,
    txid: row.txid ?? null,
    completedAt: row.completed_at ?? null,
    verifiedAt: row.verified_at ?? null,
    consumedAt: row.consumed_at ?? null,
    consumedRequestId: row.consumed_request_id ?? null,
    consumedTargetSha256: row.consumed_target_sha256 ?? null,
  };
}

function assertMatches(saved, record) {
  if (
    !saved ||
    saved.paymentId !== record.paymentId ||
    saved.ownerPiUid !== record.piUid ||
    saved.serviceKey !== record.serviceKey && saved.serviceKey !== SERVICE.serviceKey ||
    saved.network !== record.network ||
    saved.amountStroops !== record.amountStroops ||
    saved.receivingWalletAddress !== record.receivingWalletAddress ||
    stableJson(normalizeMetadata(saved.metadata ?? {})) !== record.metadataJson
  ) {
    throw new D1ServiceUsageLedgerError('The saved Link Sentinel intent does not match the official Pi payment.', 'SERVICE_INTENT_MISMATCH', 409);
  }
  if (saved.status === 'cancelled') {
    throw new D1ServiceUsageLedgerError('The Link Sentinel payment intent was cancelled.', 'SERVICE_INTENT_CANCELLED', 409);
  }
}

function walletUpsert(db, record, timestamp) {
  return db.prepare(
    'INSERT INTO user_wallets (pi_uid,wallet_address,network,updated_at) VALUES (?,?,?,?) ' +
    'ON CONFLICT(pi_uid) DO UPDATE SET wallet_address=COALESCE(user_wallets.wallet_address,excluded.wallet_address),updated_at=excluded.updated_at ' +
    'WHERE user_wallets.wallet_address IS NULL OR user_wallets.wallet_address=excluded.wallet_address',
  ).bind(record.piUid, record.senderWalletAddress, record.network, timestamp);
}

export function createD1ServiceUsageLedger(db, { promotionEnabled = false } = {}) {
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function') {
    throw new TypeError('A Cloudflare D1 binding with prepare() and batch() is required.');
  }

  async function readPaymentIntent(paymentId, piUid) {
    const id = requiredString(paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
    const uid = requiredString(piUid, UID_RE, 'Pi UID', 160);
    const row = await db.prepare(
      'SELECT i.payment_id,i.pi_uid,i.network,i.product_key,i.expected_amount_stroops,i.receiving_wallet_address,i.status,i.txid,' +
      'i.payment_metadata_json,i.completed_at,i.verified_at,w.wallet_address AS sender_wallet_address,' +
      'c.status AS credit_status,c.consumed_at,c.consumed_request_id,c.consumed_target_sha256 ' +
      'FROM pi_payment_intents i LEFT JOIN user_wallets w ON w.pi_uid=i.pi_uid ' +
      'LEFT JOIN pi_service_usage_credits c ON c.payment_id=i.payment_id ' +
      'WHERE i.payment_id=? AND i.pi_uid=? AND i.product_key=? LIMIT 1',
    ).bind(id, uid, SERVICE.productKey).first();
    return rowToIntent(row);
  }

  async function getSchemaDiagnostics() {
    const requiredTables = [
      'user_wallets',
      'pi_payment_intents',
      'pi_payment_intent_events',
      'pi_financial_transactions',
      'pi_financial_entries',
      'pi_service_payment_receipt_evidence',
      'pi_service_usage_credits',
      'pi_service_usage_events',
      'pi_service_request_limits',
      'pi_service_promotion_campaigns',
      'pi_service_promotion_events',
      'pi_service_promotion_grants',
      'pi_subscription_entitlements',
    ];
    const requiredTriggers = [
      'pi_payment_intents_identity_immutable',
      'pi_financial_entries_validate_before_insert',
      'pi_financial_entries_finalize_after_insert',
      'pi_service_receipt_evidence_validate_before_insert',
      'pi_service_receipt_evidence_no_update',
      'pi_service_receipt_evidence_no_delete',
      'pi_service_usage_credit_no_delete',
      'pi_service_usage_credit_identity_immutable',
      'pi_service_usage_event_no_update',
      'pi_service_usage_event_no_delete',
      'pi_service_promotion_grant_validate_before_insert',
      'pi_service_promotion_grant_apply',
      'pi_service_promotion_events_no_update',
      'pi_service_promotion_events_no_delete',
      'pi_service_promotion_grants_no_update',
      'pi_service_promotion_grants_no_delete',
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
      const columns = await db.prepare('PRAGMA table_info(pi_subscription_entitlements)').all();
      const columnNames = new Set((columns?.results ?? []).map((row) => row.name));
      if (!columnNames.has('entitlement_source') || !columnNames.has('source_reference')) {
        return { available: true, missingTables: requiredTables.filter((name) => !tableNames.has(name)), missingTriggers: requiredTriggers.filter((name) => !triggerNames.has(name)), missingColumns: ['entitlement_source','source_reference'] };
      }
      return {
        available: true,
        missingTables: requiredTables.filter((name) => !tableNames.has(name)),
        missingTriggers: requiredTriggers.filter((name) => !triggerNames.has(name)),
        missingColumns: [],
      };
    } catch (error) {
      return {
        available: false,
        missingTables: requiredTables,
        missingTriggers: requiredTriggers,
        missingColumns: ['entitlement_source','source_reference'],
        error: error instanceof Error ? error.message : 'D1_SERVICE_SCHEMA_QUERY_FAILED',
      };
    }
  }

  async function isReady() {
    const state = await getSchemaDiagnostics();
    return state.available &&
      state.missingTables.length === 0 &&
      state.missingTriggers.length === 0 &&
      state.missingColumns.length === 0;
  }

  async function recordApprovedIntent(input, now = new Date()) {
    const record = normalizePayment(input);
    const timestamp = canonicalTimestamp(now, 'approval');
    const existing = await readPaymentIntent(record.paymentId, record.piUid);
    const existingWallet = await db.prepare('SELECT wallet_address FROM user_wallets WHERE pi_uid=? LIMIT 1')
      .bind(record.piUid).first();
    if (existingWallet?.wallet_address && existingWallet.wallet_address !== record.senderWalletAddress) {
      throw new D1ServiceUsageLedgerError('The sender wallet does not match the registered Pi identity.', 'WALLET_IDENTITY_MISMATCH', 409);
    }
    if (existing) {
      assertMatches(existing, record);
      if (existing.status === 'cancelled') throw new D1ServiceUsageLedgerError('The service intent was cancelled.', 'SERVICE_INTENT_CANCELLED', 409);
      return { status: existing.status, paymentId: record.paymentId, idempotent: true };
    }

    await db.batch([
      walletUpsert(db, record, timestamp),
      db.prepare(
        "INSERT INTO pi_payment_intents (payment_id,idempotency_key,pi_uid,network,product_key,expected_amount_stroops," +
        "receiving_wallet_address,status,created_at,updated_at,payment_metadata_json,approved_at) " +
        "SELECT ?,?,?,?,?,?,?,'approved',?,?,?,? FROM user_wallets w WHERE w.pi_uid=? AND w.wallet_address=? " +
        "ON CONFLICT(payment_id) DO NOTHING",
      ).bind(
        record.paymentId, record.idempotencyKey, record.piUid, record.network,
        record.serviceKey, record.amountStroops, record.receivingWalletAddress,
        timestamp, timestamp, record.metadataJson, timestamp,
        record.piUid, record.senderWalletAddress,
      ),
      db.prepare(
        "INSERT INTO pi_payment_intent_events (event_id,payment_id,pi_uid,event_type,idempotency_key,txid,created_at) " +
        "SELECT ?,payment_id,pi_uid,'approved',?,NULL,? FROM pi_payment_intents " +
        "WHERE payment_id=? AND pi_uid=? AND status IN ('approved','completed') " +
        "ON CONFLICT(idempotency_key) DO NOTHING",
      ).bind('event:' + record.paymentId + ':approved', 'pi-service-payment-event:' + record.paymentId + ':approved', timestamp, record.paymentId, record.piUid),
    ]);

    const saved = await readPaymentIntent(record.paymentId, record.piUid);
    assertMatches(saved, record);
    if (!saved || !['approved','completed'].includes(saved.status) || saved.senderWalletAddress !== record.senderWalletAddress) {
      throw new D1ServiceUsageLedgerError('The approved service intent failed its read-back.', 'SERVICE_INTENT_READBACK_FAILED', 503);
    }
    return { status: saved.status, paymentId: record.paymentId, idempotent: false };
  }

  async function recordCancelledIntent({ paymentId, piUid }, now = new Date()) {
    const id = requiredString(paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
    const uid = requiredString(piUid, UID_RE, 'Pi UID', 160);
    const timestamp = canonicalTimestamp(now, 'cancellation');
    const current = await readPaymentIntent(id, uid);
    if (!current) return { status: 'not_found', paymentId: id };
    if (current.status === 'completed') throw new D1ServiceUsageLedgerError('A completed service payment cannot be cancelled.', 'PAYMENT_ALREADY_COMPLETED', 409);
    if (current.status === 'cancelled') return { status: 'cancelled', paymentId: id, idempotent: true };

    await db.batch([
      db.prepare("UPDATE pi_payment_intents SET status='cancelled',updated_at=? WHERE payment_id=? AND pi_uid=? AND status='approved'")
        .bind(timestamp, id, uid),
      db.prepare(
        "INSERT INTO pi_payment_intent_events (event_id,payment_id,pi_uid,event_type,idempotency_key,txid,created_at) " +
        "SELECT ?,payment_id,pi_uid,'cancelled',?,NULL,? FROM pi_payment_intents " +
        "WHERE payment_id=? AND pi_uid=? AND status='cancelled' ON CONFLICT(idempotency_key) DO NOTHING",
      ).bind('event:' + id + ':cancelled', 'pi-service-payment-event:' + id + ':cancelled', timestamp, id, uid),
    ]);
    const saved = await readPaymentIntent(id, uid);
    return { status: saved?.status ?? 'not_found', paymentId: id, idempotent: saved?.status === 'cancelled' };
  }

  async function recordCompletedPayment(input) {
    const record = normalizePayment(input, { completed: true });
    const completedAt = canonicalTimestamp(input.completedAt ?? new Date(), 'completion');
    const verifiedAt = canonicalTimestamp(input.verifiedAt ?? new Date(), 'verification');
    const txid = record.txid;
    const metadataHash = createHash('sha256').update(record.metadataJson).digest('hex');
    const current = await readPaymentIntent(record.paymentId, record.piUid);
    assertMatches(current, record);
    if (!current || !['approved','completed'].includes(current.status)) {
      throw new D1ServiceUsageLedgerError('A server-approved service intent is required before completion.', 'SERVICE_INTENT_NOT_APPROVED', 409);
    }
    if (current.status === 'completed' && current.txid !== txid) {
      throw new D1ServiceUsageLedgerError('The completed service payment is already bound to a different transaction ID.', 'SERVICE_TXID_MISMATCH', 409);
    }

    if (current.status !== 'completed') {
      const txGroup = 'pi-service:' + record.paymentId;
      await db.batch([
        db.prepare(
          "UPDATE pi_payment_intents SET status='completed',txid=?,verified_at=?,completed_at=?,updated_at=? " +
          "WHERE payment_id=? AND pi_uid=? AND status='approved' AND product_key='link-inspection' AND expected_amount_stroops=300",
        ).bind(txid,verifiedAt,completedAt,completedAt,record.paymentId,record.piUid),
        db.prepare(
          "INSERT INTO pi_payment_intent_events (event_id,payment_id,pi_uid,event_type,idempotency_key,txid,created_at) " +
          "SELECT ?,payment_id,pi_uid,'completed',?,?,? FROM pi_payment_intents " +
          "WHERE payment_id=? AND pi_uid=? AND status='completed' AND txid=? ON CONFLICT(idempotency_key) DO NOTHING",
        ).bind('event:'+record.paymentId+':completed','pi-service-payment-event:'+record.paymentId+':completed',txid,completedAt,record.paymentId,record.piUid,txid),
        // The financial journal is written before receipt evidence because the
        // evidence trigger independently requires a verified, balanced journal.
        db.prepare(
          "INSERT INTO pi_financial_transactions (transaction_group_id,network,source_kind,source_reference,payment_id,pi_uid,amount_stroops,txid,receiving_wallet_address,completed_at,recorded_at,journal_status) " +
          "SELECT ?,i.network,'link_inspection','link-inspection',i.payment_id,i.pi_uid,i.expected_amount_stroops,i.txid,i.receiving_wallet_address,i.completed_at,?,'awaiting_entries' " +
          "FROM pi_payment_intents i INNER JOIN user_wallets w ON w.pi_uid=i.pi_uid " +
          "WHERE i.payment_id=? AND i.pi_uid=? AND i.product_key='link-inspection' AND i.status='completed' AND i.txid=? " +
          "AND i.expected_amount_stroops=300 AND w.wallet_address=? ON CONFLICT(payment_id) DO NOTHING",
        ).bind(txGroup,completedAt,record.paymentId,record.piUid,txid,record.senderWalletAddress),
        db.prepare(
          "INSERT INTO pi_financial_entries (entry_id,transaction_group_id,idempotency_key,pi_uid,account_code,side,amount_stroops,created_at) " +
          "SELECT ?,t.transaction_group_id,?,t.pi_uid,'pi_u2a_incoming_control','debit',t.amount_stroops,? " +
          "FROM pi_financial_transactions t WHERE t.transaction_group_id=? AND t.payment_id=? AND t.txid=? " +
          "AND NOT EXISTS (SELECT 1 FROM pi_financial_entries e WHERE e.transaction_group_id=t.transaction_group_id AND e.account_code='pi_u2a_incoming_control')",
        ).bind('pife:'+record.paymentId+':debit','pi-u2a:'+record.paymentId+':debit',completedAt,txGroup,record.paymentId,txid),
        db.prepare(
          "INSERT INTO pi_financial_entries (entry_id,transaction_group_id,idempotency_key,pi_uid,account_code,side,amount_stroops,created_at) " +
          "SELECT ?,t.transaction_group_id,?,t.pi_uid,'link_inspection_revenue','credit',t.amount_stroops,? " +
          "FROM pi_financial_transactions t WHERE t.transaction_group_id=? AND t.payment_id=? AND t.txid=? " +
          "AND NOT EXISTS (SELECT 1 FROM pi_financial_entries e WHERE e.transaction_group_id=t.transaction_group_id AND e.account_code='link_inspection_revenue')",
        ).bind('pife:'+record.paymentId+':credit','pi-u2a:'+record.paymentId+':credit',completedAt,txGroup,record.paymentId,txid),
        db.prepare(
          "INSERT INTO pi_service_payment_receipt_evidence (payment_id,pi_uid,network,direction,service_key,amount_stroops,memo,metadata_json,metadata_sha256,sender_wallet_address,receiving_wallet_address,txid,developer_approved,developer_completed,transaction_verified,transaction_object_verified,completed_at,verified_at) " +
          "SELECT i.payment_id,i.pi_uid,i.network,'user_to_app','link-inspection',i.expected_amount_stroops,?,i.payment_metadata_json,?,?,i.receiving_wallet_address,i.txid,1,1,1,1,i.completed_at,i.verified_at " +
          "FROM pi_payment_intents i INNER JOIN user_wallets w ON w.pi_uid=i.pi_uid " +
          "WHERE i.payment_id=? AND i.pi_uid=? AND i.product_key='link-inspection' AND i.status='completed' AND i.txid=? " +
          "AND i.receiving_wallet_address=? AND w.wallet_address=? AND i.payment_metadata_json=? ON CONFLICT(payment_id) DO NOTHING",
        ).bind(record.memo,metadataHash,record.senderWalletAddress,record.paymentId,record.piUid,txid,record.receivingWalletAddress,record.senderWalletAddress,record.metadataJson),
        db.prepare(
          "INSERT INTO pi_service_usage_credits (payment_id,pi_uid,service_key,status,created_at,updated_at) " +
          "SELECT e.payment_id,e.pi_uid,e.service_key,'available',?,? FROM pi_service_payment_receipt_evidence e " +
          "WHERE e.payment_id=? AND e.pi_uid=? AND e.txid=? ON CONFLICT(payment_id) DO NOTHING",
        ).bind(completedAt,completedAt,record.paymentId,record.piUid,txid),
        db.prepare(
          "INSERT INTO pi_service_usage_events (event_id,payment_id,pi_uid,service_key,event_type,idempotency_key,created_at) " +
          "SELECT ?,c.payment_id,c.pi_uid,c.service_key,'credit_created',?,? FROM pi_service_usage_credits c " +
          "WHERE c.payment_id=? AND c.pi_uid=? ON CONFLICT(idempotency_key) DO NOTHING",
        ).bind('service-credit:'+record.paymentId,'pi-service-credit-created:'+record.paymentId,completedAt,record.paymentId,record.piUid),
      ]);
    }

    const readback = await db.prepare(
      "SELECT e.payment_id,e.pi_uid,e.txid,e.amount_stroops,e.receiving_wallet_address,e.metadata_sha256," +
      "t.journal_status,c.status AS credit_status," +
      "(SELECT COUNT(*) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id) AS entry_count," +
      "(SELECT COALESCE(SUM(amount_stroops),0) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id AND x.side='debit') AS debit_total," +
      "(SELECT COALESCE(SUM(amount_stroops),0) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id AND x.side='credit') AS credit_total " +
      "FROM pi_service_payment_receipt_evidence e " +
      "INNER JOIN pi_financial_transactions t ON t.payment_id=e.payment_id " +
      "INNER JOIN pi_service_usage_credits c ON c.payment_id=e.payment_id " +
      "WHERE e.payment_id=? AND e.pi_uid=? AND e.txid=? LIMIT 1",
    ).bind(record.paymentId,record.piUid,txid).first();
    if (
      !readback || readback.txid !== txid || readback.pi_uid !== record.piUid ||
      Number(readback.amount_stroops) !== SERVICE.amountStroops ||
      readback.receiving_wallet_address !== record.receivingWalletAddress ||
      readback.metadata_sha256 !== metadataHash ||
      readback.journal_status !== 'verified' || !['available','reserved','consumed'].includes(readback.credit_status) ||
      Number(readback.entry_count) !== 2 ||
      Number(readback.debit_total) !== SERVICE.amountStroops ||
      Number(readback.credit_total) !== SERVICE.amountStroops
    ) {
      throw new D1ServiceUsageLedgerError('The completed Link Sentinel payment failed receipt, balanced-journal or credit read-back.', 'SERVICE_PAYMENT_READBACK_FAILED', 503);
    }
    return {
      status: current.status === 'completed' ? 'already_recorded' : 'recorded',
      paymentId: record.paymentId,
      txid,
      creditAvailable: readback.credit_status === 'available',
      journal: { status: readback.journal_status, entryCount: 2, debitStroops: 300, creditStroops: 300 },
    };
  }

  async function listAvailableCredits({ piUid, now = new Date() }) {
    const uid = requiredString(piUid, UID_RE, 'Pi UID', 160);
    const timestamp = canonicalTimestamp(now, 'credit lookup');
    const rows = await db.prepare(
      "SELECT payment_id,created_at,status,reservation_expires_at FROM pi_service_usage_credits " +
      "WHERE pi_uid=? AND service_key='link-inspection' AND (status='available' OR (status='reserved' AND reservation_expires_at<=?)) " +
      "ORDER BY created_at ASC LIMIT 5",
    ).bind(uid,timestamp).all();
    return (rows?.results ?? []).flatMap((row) => typeof row.payment_id === 'string' && typeof row.created_at === 'string'
      ? [{ paymentId: row.payment_id, completedAt: row.created_at }]
      : []);
  }

  async function reserveUsageCredit({ piUid, paymentId, requestId, targetHash, now = new Date(), reservationSeconds = DEFAULT_RESERVATION_SECONDS }) {
    const uid = requiredString(piUid, UID_RE, 'Pi UID', 160);
    const id = requiredString(paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
    const req = requiredString(requestId, REQUEST_ID_RE, 'request identifier', 36);
    const hash = requiredString(targetHash, HASH_RE, 'target hash', 64);
    const nowIso = canonicalTimestamp(now, 'reservation');
    const ttl = Math.max(5, Math.min(120, Number(reservationSeconds) || DEFAULT_RESERVATION_SECONDS));
    const expiresIso = new Date(Date.parse(nowIso) + ttl * 1000).toISOString();
    const current = await db.prepare(
      'SELECT status,reservation_request_id,reservation_target_sha256,reservation_expires_at,consumed_request_id,consumed_target_sha256 ' +
      'FROM pi_service_usage_credits WHERE payment_id=? AND pi_uid=? LIMIT 1',
    ).bind(id,uid).first();
    if (!current) return { ok:false,status:'not_available' };
    if (current.status === 'consumed') {
      const same = current.consumed_request_id === req && current.consumed_target_sha256 === hash;
      return { ok:same,status:same?'already_consumed':'already_used',idempotent:same };
    }
    if (
      current.status === 'reserved' &&
      typeof current.reservation_expires_at === 'string' &&
      Date.parse(current.reservation_expires_at) > Date.parse(nowIso)
    ) {
      const same = current.reservation_request_id === req && current.reservation_target_sha256 === hash;
      return { ok:same,status:same?'reserved':'in_progress',idempotent:same,
        retryAfterSeconds:Math.max(1,Math.ceil((Date.parse(current.reservation_expires_at)-Date.parse(nowIso))/1000)) };
    }
    const result = await db.prepare(
      "UPDATE pi_service_usage_credits SET status='reserved',reservation_request_id=?,reservation_target_sha256=?," +
      "reservation_expires_at=?,updated_at=? WHERE payment_id=? AND pi_uid=? AND status<>'consumed' " +
      "AND (status='available' OR reservation_expires_at IS NULL OR reservation_expires_at<=?)",
    ).bind(req,hash,expiresIso,nowIso,id,uid,nowIso).run();
    const changes = Number(result?.meta?.changes ?? result?.changes ?? 0);
    if (changes !== 1) {
      return { ok:false,status:'in_progress',retryAfterSeconds:5 };
    }
    await db.prepare(
      "INSERT INTO pi_service_usage_events (event_id,payment_id,pi_uid,service_key,event_type,idempotency_key,request_id,target_sha256,created_at) " +
      "VALUES (?,?,?,'link-inspection','reserved',?,?,?,?) ON CONFLICT(idempotency_key) DO NOTHING",
    ).bind('service-reserve:' + id + ':' + req,id,uid,'pi-service-reserved:' + id + ':' + req,req,hash,nowIso).run();
    return { ok:true,status:'reserved',idempotent:false,retryAfterSeconds:ttl };
  }

  async function releaseUsageReservation({ piUid, paymentId, requestId, targetHash, now = new Date() }) {
    const uid = requiredString(piUid, UID_RE, 'Pi UID', 160);
    const id = requiredString(paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
    const req = requiredString(requestId, REQUEST_ID_RE, 'request identifier', 36);
    const hash = requiredString(targetHash, HASH_RE, 'target hash', 64);
    const timestamp = canonicalTimestamp(now, 'release');
    const result = await db.prepare(
      "UPDATE pi_service_usage_credits SET status='available',reservation_request_id=NULL,reservation_target_sha256=NULL," +
      "reservation_expires_at=NULL,updated_at=? WHERE payment_id=? AND pi_uid=? AND status='reserved' " +
      "AND reservation_request_id=? AND reservation_target_sha256=?",
    ).bind(timestamp,id,uid,req,hash).run();
    const changes = Number(result?.meta?.changes ?? result?.changes ?? 0);
    if (changes === 1) {
      await db.prepare(
        "INSERT INTO pi_service_usage_events (event_id,payment_id,pi_uid,service_key,event_type,idempotency_key,request_id,target_sha256,created_at) " +
        "VALUES (?,?,?,'link-inspection','reservation_released',?,?,?,?) ON CONFLICT(idempotency_key) DO NOTHING",
      ).bind('service-release:' + id + ':' + req,id,uid,'pi-service-released:' + id + ':' + req,req,hash,timestamp).run();
    }
    return { ok:true,released:changes===1 };
  }

  async function recordPromotionConsumption({ piUid, now, activateIfPending = true }) {
    if (!promotionEnabled) return { status:'disabled',completedUses:0,requiredUses:5,granted:false };
    const uid=requiredString(piUid,UID_RE,'Pi UID',160);
    const timestamp=canonicalTimestamp(now,'promotion usage');
    let campaign=await db.prepare(
      'SELECT status,starts_at,ends_at,required_uses,reward_days FROM pi_service_promotion_campaigns WHERE campaign_key=? LIMIT 1',
    ).bind(CAMPAIGN_KEY).first();
    if(!campaign)throw new D1ServiceUsageLedgerError('The five-use promotion campaign schema is unavailable.','PROMOTION_SCHEMA_UNAVAILABLE',503);

    if(campaign.status==='pending'&&activateIfPending){
      const end=new Date(Date.parse(timestamp)+CAMPAIGN_WINDOW_SECONDS*1000).toISOString();
      await db.prepare(
        "UPDATE pi_service_promotion_campaigns SET status='active',starts_at=?,ends_at=? WHERE campaign_key=? AND status='pending'",
      ).bind(timestamp,end,CAMPAIGN_KEY).run();
      campaign=await db.prepare(
        'SELECT status,starts_at,ends_at,required_uses,reward_days FROM pi_service_promotion_campaigns WHERE campaign_key=? LIMIT 1',
      ).bind(CAMPAIGN_KEY).first();
    }
    if(!campaign||campaign.status==='pending'){
      return {status:'not_started',completedUses:0,requiredUses:5,granted:false};
    }

    if(campaign.status==='active'){
      // Rebuild the append-only promotion event set from consumed service credits.
      // This lets a later status read reconcile a transient write failure without
      // counting a payment twice or extending the seven-day window.
      // Rebuild the complete, append-only event set for the campaign rather than
      // only the user whose request triggered reconciliation. The worker may be
      // the first to run after expiry; all eligible users must be settled before
      // the campaign is marked ended.
      await db.prepare(
        "INSERT INTO pi_service_promotion_events (event_id,campaign_key,payment_id,pi_uid,service_key,used_at) " +
        "SELECT 'promo-event:'||c.payment_id,?,c.payment_id,c.pi_uid,c.service_key,c.consumed_at " +
        "FROM pi_service_usage_credits c WHERE c.status='consumed' " +
        "AND c.consumed_at>=? AND c.consumed_at<? ON CONFLICT(payment_id) DO NOTHING",
      ).bind(CAMPAIGN_KEY,campaign.starts_at,campaign.ends_at).run();

      // Settle every Pioneer who reached the threshold inside the seven-day
      // window. A global sweep is idempotent because (campaign_key,pi_uid) is
      // unique; grants use each user's fifth-use timestamp, not the sweep time.
      await db.prepare(
        "INSERT INTO pi_service_promotion_grants (grant_id,campaign_key,pi_uid,completed_uses,granted_at,reward_days) " +
        "SELECT lower(hex(randomblob(16))),c.campaign_key,e.pi_uid,COUNT(DISTINCT e.payment_id),MAX(e.used_at),c.reward_days " +
        "FROM pi_service_promotion_campaigns c INNER JOIN pi_service_promotion_events e " +
        "ON e.campaign_key=c.campaign_key " +
        "WHERE c.campaign_key=? AND c.status='active' AND e.used_at>=c.starts_at AND e.used_at<c.ends_at " +
        "GROUP BY c.campaign_key,e.pi_uid,c.required_uses,c.reward_days " +
        "HAVING COUNT(DISTINCT e.payment_id)>=c.required_uses " +
        "ON CONFLICT(campaign_key,pi_uid) DO NOTHING",
      ).bind(CAMPAIGN_KEY).run();
    }

    const eventCount=await db.prepare(
      'SELECT COUNT(DISTINCT payment_id) AS uses FROM pi_service_promotion_events WHERE campaign_key=? AND pi_uid=?',
    ).bind(CAMPAIGN_KEY,uid).first();
    const grant=await db.prepare(
      'SELECT grant_id,granted_at,reward_days FROM pi_service_promotion_grants WHERE campaign_key=? AND pi_uid=? LIMIT 1',
    ).bind(CAMPAIGN_KEY,uid).first();
    const ended=campaign.status==='ended'||Date.parse(timestamp)>=Date.parse(campaign.ends_at);
    if(ended&&campaign.status==='active'){
      await db.prepare("UPDATE pi_service_promotion_campaigns SET status='ended' WHERE campaign_key=? AND status='active' AND ends_at<=?")
        .bind(CAMPAIGN_KEY,timestamp).run();
    }
    return {
      status:ended?'ended':campaign.status==='active'?'active':'not_started',
      completedUses:Number(eventCount?.uses??0),
      requiredUses:Number(campaign.required_uses??5),
      rewardDays:Number(campaign.reward_days??CAMPAIGN_REWARD_DAYS),
      granted:Boolean(grant),
      grant:grant?{grantId:grant.grant_id,grantedAt:grant.granted_at,rewardDays:Number(grant.reward_days),expiresAt:new Date(Date.parse(grant.granted_at)+Number(grant.reward_days)*86400000).toISOString()}:null,
    };
  }

  async function consumeUsageCredit({ piUid, paymentId, requestId, targetHash, now = new Date() }) {
    const uid = requiredString(piUid, UID_RE, 'Pi UID', 160);
    const id = requiredString(paymentId, PAYMENT_ID_RE, 'payment identifier', 160);
    const req = requiredString(requestId, REQUEST_ID_RE, 'request identifier', 36);
    const hash = requiredString(targetHash, HASH_RE, 'target hash', 64);
    const timestamp = canonicalTimestamp(now, 'consumption');
    const current = await db.prepare(
      'SELECT status,reservation_request_id,reservation_target_sha256,reservation_expires_at,consumed_request_id,consumed_target_sha256 ' +
      'FROM pi_service_usage_credits WHERE payment_id=? AND pi_uid=? LIMIT 1',
    ).bind(id,uid).first();
    if (!current) return { ok:false,status:'not_available',idempotent:false };
    if (current.status === 'consumed') {
      const same=current.consumed_request_id===req&&current.consumed_target_sha256===hash;
      return { ok:same,status:same?'already_consumed':'already_used',idempotent:same };
    }
    if (
      current.status !== 'reserved' ||
      current.reservation_request_id !== req ||
      current.reservation_target_sha256 !== hash ||
      typeof current.reservation_expires_at !== 'string' ||
      Date.parse(current.reservation_expires_at) <= Date.parse(timestamp)
    ) return { ok:false,status:'reservation_expired_or_mismatched',idempotent:false };

    const result = await db.prepare(
      "UPDATE pi_service_usage_credits SET status='consumed',consumed_request_id=?,consumed_target_sha256=?,consumed_at=?," +
      "reservation_request_id=NULL,reservation_target_sha256=NULL,reservation_expires_at=NULL,updated_at=? " +
      "WHERE payment_id=? AND pi_uid=? AND status='reserved' AND reservation_request_id=? AND reservation_target_sha256=? AND reservation_expires_at>?",
    ).bind(req,hash,timestamp,timestamp,id,uid,req,hash,timestamp).run();
    const changes=Number(result?.meta?.changes??result?.changes??0);
    if(changes!==1){
      const refreshed=await db.prepare('SELECT status,consumed_request_id,consumed_target_sha256 FROM pi_service_usage_credits WHERE payment_id=? AND pi_uid=? LIMIT 1').bind(id,uid).first();
      const same=refreshed?.status==='consumed'&&refreshed.consumed_request_id===req&&refreshed.consumed_target_sha256===hash;
      return {ok:same,status:same?'already_consumed':'reservation_expired_or_mismatched',idempotent:same};
    }
    await db.prepare(
      "INSERT INTO pi_service_usage_events (event_id,payment_id,pi_uid,service_key,event_type,idempotency_key,request_id,target_sha256,created_at) " +
      "VALUES (?,?,?,'link-inspection','consumed',?,?,?,?) ON CONFLICT(idempotency_key) DO NOTHING",
    ).bind('service-consumed:'+id+':'+req,id,uid,'pi-service-consumed:'+id+':'+req,req,hash,timestamp).run();
    let promotion = { status:'disabled', completedUses:0, requiredUses:5, granted:false };
    try { promotion = await recordPromotionConsumption({piUid:uid,now:timestamp,activateIfPending:true}); }
    catch { promotion = { status:'reconciliation_pending', completedUses:0, requiredUses:5, granted:false }; }
    return {ok:true,status:'consumed',idempotent:false,promotion};
  }

  async function consumeInspectionSlot({ subjectHash, limit = 5, windowSeconds = 60, now = new Date() }) {
    const hash=requiredString(subjectHash,HASH_RE,'subject hash',64);
    const timestamp=canonicalTimestamp(now,'rate limit');
    const boundedLimit=Math.max(1,Math.min(100,Math.floor(Number(limit)||5)));
    const boundedWindow=Math.max(1,Math.min(3600,Math.floor(Number(windowSeconds)||60)));
    const row=await db.prepare(
      "INSERT INTO pi_service_request_limits (subject_hash,window_started_at,used_count,updated_at) VALUES (?,?,1,?) " +
      "ON CONFLICT(subject_hash) DO UPDATE SET " +
      "used_count=CASE WHEN julianday(excluded.window_started_at)>=julianday(pi_service_request_limits.window_started_at)+(?/86400.0) THEN 1 ELSE pi_service_request_limits.used_count+1 END," +
      "window_started_at=CASE WHEN julianday(excluded.window_started_at)>=julianday(pi_service_request_limits.window_started_at)+(?/86400.0) THEN excluded.window_started_at ELSE pi_service_request_limits.window_started_at END," +
      "updated_at=excluded.updated_at RETURNING used_count,window_started_at",
    ).bind(hash,timestamp,timestamp,boundedWindow,boundedWindow).first();
    const count=Number(row?.used_count??boundedLimit+1);
    const started=typeof row?.window_started_at==='string'?Date.parse(row.window_started_at):Date.parse(timestamp);
    const retryAfterSeconds=Math.max(1,Math.min(boundedWindow,Math.ceil((started+boundedWindow*1000-Date.parse(timestamp))/1000)));
    return {allowed:count<=boundedLimit,retryAfterSeconds};
  }

  async function getPromotionStatus({ piUid, now = new Date() }) {
    const uid=requiredString(piUid,UID_RE,'Pi UID',160);
    const timestamp=canonicalTimestamp(now,'promotion status');
    if(promotionEnabled){
      try{await recordPromotionConsumption({piUid:uid,now:timestamp,activateIfPending:false});}
      catch{/* status reads stay available; a later retry can reconcile the append-only event set */}
    }
    const campaign=await db.prepare(
      'SELECT campaign_key,status,starts_at,ends_at,required_uses,reward_days FROM pi_service_promotion_campaigns WHERE campaign_key=? LIMIT 1',
    ).bind(CAMPAIGN_KEY).first();
    if(!campaign)return {status:'unavailable',enabled:false,completedUses:0,requiredUses:5,rewardDays:30};
    const progress=await db.prepare(
      'SELECT COUNT(DISTINCT payment_id) AS uses FROM pi_service_promotion_events WHERE campaign_key=? AND pi_uid=?',
    ).bind(CAMPAIGN_KEY,uid).first();
    const grant=await db.prepare(
      'SELECT grant_id,granted_at,reward_days FROM pi_service_promotion_grants WHERE campaign_key=? AND pi_uid=? LIMIT 1',
    ).bind(CAMPAIGN_KEY,uid).first();
    const expired=campaign.status==='active'&&typeof campaign.ends_at==='string'&&Date.parse(timestamp)>=Date.parse(campaign.ends_at);
    return {
      status:campaign.status==='pending'?'not_started':expired||campaign.status==='ended'?'ended':promotionEnabled?'active':'disabled',
      enabled:promotionEnabled&&campaign.status!=='ended'&&!expired,
      startsAt:campaign.starts_at??null,
      endsAt:campaign.ends_at??null,
      completedUses:Number(progress?.uses??0),
      requiredUses:Number(campaign.required_uses??5),
      rewardDays:Number(campaign.reward_days??CAMPAIGN_REWARD_DAYS),
      granted:Boolean(grant),
      grant:grant?{grantId:grant.grant_id,grantedAt:grant.granted_at,rewardDays:Number(grant.reward_days),expiresAt:new Date(Date.parse(grant.granted_at)+Number(grant.reward_days)*86400000).toISOString()}:null,
    };
  }

  return Object.freeze({
    isReady,
    getSchemaDiagnostics,
    readPaymentIntent,
    recordApprovedIntent,
    recordCancelledIntent,
    recordCompletedPayment,
    listAvailableCredits,
    reserveUsageCredit,
    consumeUsageCredit,
    releaseUsageReservation,
    consumeInspectionSlot,
    getPromotionStatus,
  });
}

export { SERVICE as D1_LINK_INSPECTION_SERVICE, CAMPAIGN_KEY as D1_SERVICE_PROMOTION_CAMPAIGN_KEY };
