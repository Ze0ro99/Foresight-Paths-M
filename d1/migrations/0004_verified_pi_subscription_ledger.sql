-- Append-only Pi Mainnet U2A receipts and entitlement-grant history for the isolated D1 ledger.
-- This migration adds ledger evidence; it never imports Horizon candidates or grants from chain-only rows.

-- Forward-compatible Link Sentinel tariff support.
-- Old 500-stroop intents/journals are copied unchanged; new Link Sentinel entries may use 300.
-- The monthly Premium product remains fixed at 1,000 stroops.
-- pi_payment_intents has no referencing child table before this migration creates pi_payment_intent_events.
CREATE TABLE __m004_pi_payment_intents_new (
  payment_id TEXT PRIMARY KEY CHECK(length(payment_id) BETWEEN 8 AND 160),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key)) BETWEEN 8 AND 200),
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  network TEXT NOT NULL CHECK(network='Pi Network'),
  product_key TEXT NOT NULL CHECK(product_key IN ('monthly-30d','link-inspection')),
  expected_amount_stroops INTEGER NOT NULL CHECK(expected_amount_stroops IN (300,500,1000)),
  receiving_wallet_address TEXT NOT NULL CHECK(length(receiving_wallet_address)=56 AND substr(receiving_wallet_address,1,1)='G' AND receiving_wallet_address NOT GLOB '*[^A-Z2-7]*'),
  status TEXT NOT NULL CHECK(status IN ('approved','completed','cancelled')),
  txid TEXT UNIQUE CHECK(txid IS NULL OR (length(txid) BETWEEN 32 AND 160 AND txid NOT GLOB '*[^0-9A-Fa-f]*')),
  verified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((product_key='monthly-30d' AND expected_amount_stroops=1000) OR (product_key='link-inspection' AND expected_amount_stroops IN (300,500))),
  CHECK(status<>'completed' OR (txid IS NOT NULL AND verified_at IS NOT NULL))
);
INSERT INTO __m004_pi_payment_intents_new (
  payment_id,idempotency_key,pi_uid,network,product_key,expected_amount_stroops,
  receiving_wallet_address,status,txid,verified_at,created_at,updated_at
)
SELECT
  payment_id,idempotency_key,pi_uid,network,product_key,expected_amount_stroops,
  receiving_wallet_address,status,txid,verified_at,created_at,updated_at
FROM pi_payment_intents;
DROP TABLE pi_payment_intents;
ALTER TABLE __m004_pi_payment_intents_new RENAME TO pi_payment_intents;
CREATE INDEX IF NOT EXISTS pi_payment_intents_uid_status_idx
  ON pi_payment_intents(pi_uid,status,created_at DESC);

-- Preserve all append-only journal-entry rows before rebuilding their parent table.
-- This keeps their entry IDs, idempotency keys, amounts and timestamps byte-for-byte.
CREATE TABLE __m004_pi_financial_entries_copy AS
SELECT * FROM pi_financial_entries;
DROP TABLE pi_financial_entries;

CREATE TABLE __m004_pi_financial_transactions_new (
  transaction_group_id TEXT PRIMARY KEY,
  network TEXT NOT NULL CHECK(network='Pi Network'),
  source_kind TEXT NOT NULL CHECK(source_kind IN ('premium_subscription','link_inspection')),
  source_reference TEXT NOT NULL CHECK(source_reference IN ('monthly-30d','link-inspection')),
  payment_id TEXT NOT NULL UNIQUE CHECK(length(payment_id) BETWEEN 8 AND 160),
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  amount_stroops INTEGER NOT NULL CHECK(amount_stroops>0),
  txid TEXT NOT NULL UNIQUE CHECK(length(txid) BETWEEN 32 AND 160 AND txid NOT GLOB '*[^0-9A-Fa-f]*'),
  receiving_wallet_address TEXT NOT NULL CHECK(length(receiving_wallet_address)=56 AND substr(receiving_wallet_address,1,1)='G' AND receiving_wallet_address NOT GLOB '*[^A-Z2-7]*'),
  completed_at TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  journal_status TEXT NOT NULL DEFAULT 'awaiting_entries' CHECK(journal_status IN ('awaiting_entries','verified')),
  CHECK(
    (source_kind='premium_subscription' AND source_reference='monthly-30d' AND amount_stroops=1000)
    OR
    (source_kind='link_inspection' AND source_reference='link-inspection' AND amount_stroops IN (300,500))
  )
);
INSERT INTO __m004_pi_financial_transactions_new (
  transaction_group_id,network,source_kind,source_reference,payment_id,pi_uid,
  amount_stroops,txid,receiving_wallet_address,completed_at,recorded_at,journal_status
)
SELECT
  transaction_group_id,network,source_kind,source_reference,payment_id,pi_uid,
  amount_stroops,txid,receiving_wallet_address,completed_at,recorded_at,journal_status
FROM pi_financial_transactions;
DROP TABLE pi_financial_transactions;
ALTER TABLE __m004_pi_financial_transactions_new RENAME TO pi_financial_transactions;

CREATE TABLE pi_financial_entries (
  entry_id TEXT PRIMARY KEY,
  transaction_group_id TEXT NOT NULL REFERENCES pi_financial_transactions(transaction_group_id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key)) BETWEEN 8 AND 200),
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  account_code TEXT NOT NULL CHECK(account_code IN ('pi_u2a_incoming_control','premium_subscription_revenue','link_inspection_revenue')),
  side TEXT NOT NULL CHECK(side IN ('debit','credit')),
  amount_stroops INTEGER NOT NULL CHECK(amount_stroops>0),
  utility_action_id TEXT,
  effort_score REAL CHECK(effort_score IS NULL OR (effort_score>=0 AND effort_score<=1000000)),
  settlement_batch_id TEXT REFERENCES settlement_batches(batch_id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  UNIQUE(transaction_group_id, account_code),
  UNIQUE(transaction_group_id, side)
);
INSERT INTO pi_financial_entries (
  entry_id,transaction_group_id,idempotency_key,pi_uid,account_code,side,
  amount_stroops,utility_action_id,effort_score,settlement_batch_id,created_at
)
SELECT
  entry_id,transaction_group_id,idempotency_key,pi_uid,account_code,side,
  amount_stroops,utility_action_id,effort_score,settlement_batch_id,created_at
FROM __m004_pi_financial_entries_copy;
DROP TABLE __m004_pi_financial_entries_copy;

CREATE INDEX IF NOT EXISTS pi_financial_entries_uid_created_idx
  ON pi_financial_entries(pi_uid, created_at DESC);

CREATE TRIGGER pi_financial_entries_finalize_after_insert
AFTER INSERT ON pi_financial_entries
WHEN (SELECT COUNT(*) FROM pi_financial_entries WHERE transaction_group_id=new.transaction_group_id)=2
BEGIN
  UPDATE pi_financial_transactions
  SET journal_status='verified'
  WHERE transaction_group_id=new.transaction_group_id
    AND (SELECT COUNT(*) FROM pi_financial_entries WHERE transaction_group_id=new.transaction_group_id)=2
    AND (SELECT SUM(amount_stroops) FROM pi_financial_entries WHERE transaction_group_id=new.transaction_group_id AND side='debit')
      = (SELECT SUM(amount_stroops) FROM pi_financial_entries WHERE transaction_group_id=new.transaction_group_id AND side='credit');
END;

CREATE TRIGGER pi_financial_entries_no_delete
BEFORE DELETE ON pi_financial_entries
BEGIN
  SELECT RAISE(ABORT,'PI_FINANCIAL_ENTRIES_APPEND_ONLY');
END;

CREATE TRIGGER pi_financial_entries_no_update
BEFORE UPDATE ON pi_financial_entries
BEGIN
  SELECT RAISE(ABORT,'PI_FINANCIAL_ENTRIES_APPEND_ONLY');
END;

CREATE TRIGGER pi_financial_entries_validate_before_insert
BEFORE INSERT ON pi_financial_entries
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM pi_financial_transactions t
    WHERE t.transaction_group_id=new.transaction_group_id
      AND t.pi_uid=new.pi_uid
      AND t.amount_stroops=new.amount_stroops
      AND ((t.source_kind='premium_subscription' AND new.side='debit' AND new.account_code='pi_u2a_incoming_control')
        OR (t.source_kind='premium_subscription' AND new.side='credit' AND new.account_code='premium_subscription_revenue')
        OR (t.source_kind='link_inspection' AND new.side='debit' AND new.account_code='pi_u2a_incoming_control')
        OR (t.source_kind='link_inspection' AND new.side='credit' AND new.account_code='link_inspection_revenue'))
  ) THEN RAISE(ABORT,'PI_FINANCIAL_ENTRY_MISMATCH') END;
  SELECT CASE WHEN (SELECT journal_status FROM pi_financial_transactions WHERE transaction_group_id=new.transaction_group_id)='verified'
    THEN RAISE(ABORT,'PI_FINANCIAL_TRANSACTION_ALREADY_VERIFIED') END;
END;

ALTER TABLE pi_payment_intents
  ADD COLUMN payment_metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(payment_metadata_json));
ALTER TABLE pi_payment_intents
  ADD COLUMN approved_at TEXT;
ALTER TABLE pi_payment_intents
  ADD COLUMN completed_at TEXT;

CREATE TABLE IF NOT EXISTS pi_payment_intent_events (
  event_id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES pi_payment_intents(payment_id) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK(event_type IN ('approved','completed','cancelled')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key)) BETWEEN 8 AND 200),
  txid TEXT CHECK(txid IS NULL OR (length(txid) BETWEEN 32 AND 160 AND txid NOT GLOB '*[^0-9A-Fa-f]*')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pi_payment_intent_events_payment_time_idx
  ON pi_payment_intent_events(payment_id, created_at);

CREATE TABLE IF NOT EXISTS pi_subscription_payment_receipt_evidence (
  payment_id TEXT PRIMARY KEY REFERENCES pi_subscription_payments(payment_id) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  network TEXT NOT NULL CHECK(network='Pi Network'),
  direction TEXT NOT NULL CHECK(direction='user_to_app'),
  plan_key TEXT NOT NULL CHECK(plan_key='monthly-30d'),
  amount_stroops INTEGER NOT NULL CHECK(amount_stroops=1000),
  memo TEXT NOT NULL CHECK(memo='Foresight Paths Premium — 30 days'),
  metadata_json TEXT NOT NULL CHECK(json_valid(metadata_json)),
  metadata_sha256 TEXT NOT NULL CHECK(length(metadata_sha256)=64 AND metadata_sha256 NOT GLOB '*[^0-9a-f]*'),
  sender_wallet_address TEXT NOT NULL CHECK(length(sender_wallet_address)=56 AND substr(sender_wallet_address,1,1)='G' AND sender_wallet_address NOT GLOB '*[^A-Z2-7]*'),
  receiving_wallet_address TEXT NOT NULL CHECK(length(receiving_wallet_address)=56 AND substr(receiving_wallet_address,1,1)='G' AND receiving_wallet_address NOT GLOB '*[^A-Z2-7]*'),
  txid TEXT NOT NULL UNIQUE CHECK(length(txid) BETWEEN 32 AND 160 AND txid NOT GLOB '*[^0-9A-Fa-f]*'),
  developer_approved INTEGER NOT NULL CHECK(developer_approved=1),
  developer_completed INTEGER NOT NULL CHECK(developer_completed=1),
  transaction_verified INTEGER NOT NULL CHECK(transaction_verified=1),
  transaction_object_verified INTEGER NOT NULL CHECK(transaction_object_verified=1),
  completed_at TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  CHECK(json_extract(metadata_json,'$.app')='foresight-paths-mainnet'),
  CHECK(json_extract(metadata_json,'$.planKey')='monthly-30d'),
  CHECK(CAST(json_extract(metadata_json,'$.durationDays') AS INTEGER)=30),
  CHECK(CAST(json_extract(metadata_json,'$.schemaVersion') AS INTEGER)=1),
  UNIQUE(payment_id,pi_uid)
);
CREATE INDEX IF NOT EXISTS pi_subscription_receipt_uid_time_idx
  ON pi_subscription_payment_receipt_evidence(pi_uid, completed_at DESC);

CREATE TABLE IF NOT EXISTS pi_subscription_entitlement_grants (
  grant_id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL UNIQUE REFERENCES pi_subscription_payments(payment_id) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  plan_key TEXT NOT NULL CHECK(plan_key='monthly-30d'),
  duration_seconds INTEGER NOT NULL CHECK(duration_seconds=2592000),
  grant_source TEXT NOT NULL CHECK(grant_source='verified_pi_u2a'),
  granted_at TEXT NOT NULL,
  UNIQUE(payment_id,pi_uid)
);
CREATE INDEX IF NOT EXISTS pi_subscription_entitlement_grants_uid_time_idx
  ON pi_subscription_entitlement_grants(pi_uid, granted_at DESC);

CREATE TRIGGER IF NOT EXISTS pi_payment_intent_events_no_update
BEFORE UPDATE ON pi_payment_intent_events
BEGIN
  SELECT RAISE(ABORT,'PI_PAYMENT_INTENT_EVENTS_APPEND_ONLY');
END;
CREATE TRIGGER IF NOT EXISTS pi_payment_intent_events_no_delete
BEFORE DELETE ON pi_payment_intent_events
BEGIN
  SELECT RAISE(ABORT,'PI_PAYMENT_INTENT_EVENTS_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS pi_subscription_receipt_evidence_no_update
BEFORE UPDATE ON pi_subscription_payment_receipt_evidence
BEGIN
  SELECT RAISE(ABORT,'PI_SUBSCRIPTION_RECEIPT_EVIDENCE_APPEND_ONLY');
END;
CREATE TRIGGER IF NOT EXISTS pi_subscription_receipt_evidence_no_delete
BEFORE DELETE ON pi_subscription_payment_receipt_evidence
BEGIN
  SELECT RAISE(ABORT,'PI_SUBSCRIPTION_RECEIPT_EVIDENCE_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS pi_subscription_entitlement_grants_no_update
BEFORE UPDATE ON pi_subscription_entitlement_grants
BEGIN
  SELECT RAISE(ABORT,'PI_SUBSCRIPTION_ENTITLEMENT_GRANTS_APPEND_ONLY');
END;
CREATE TRIGGER IF NOT EXISTS pi_subscription_entitlement_grants_no_delete
BEFORE DELETE ON pi_subscription_entitlement_grants
BEGIN
  SELECT RAISE(ABORT,'PI_SUBSCRIPTION_ENTITLEMENT_GRANTS_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS pi_subscription_payments_no_update
BEFORE UPDATE ON pi_subscription_payments
BEGIN
  SELECT RAISE(ABORT,'PI_SUBSCRIPTION_PAYMENTS_APPEND_ONLY');
END;
CREATE TRIGGER IF NOT EXISTS pi_subscription_payments_no_delete
BEFORE DELETE ON pi_subscription_payments
BEGIN
  SELECT RAISE(ABORT,'PI_SUBSCRIPTION_PAYMENTS_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS pi_payment_intents_identity_immutable
BEFORE UPDATE ON pi_payment_intents
WHEN OLD.payment_id IS NOT NEW.payment_id
  OR OLD.idempotency_key IS NOT NEW.idempotency_key
  OR OLD.pi_uid IS NOT NEW.pi_uid
  OR OLD.network IS NOT NEW.network
  OR OLD.product_key IS NOT NEW.product_key
  OR OLD.expected_amount_stroops IS NOT NEW.expected_amount_stroops
  OR OLD.receiving_wallet_address IS NOT NEW.receiving_wallet_address
  OR OLD.payment_metadata_json IS NOT NEW.payment_metadata_json
  OR (OLD.status='completed' AND NEW.status<>'completed')
  OR (OLD.status='cancelled' AND NEW.status<>'cancelled')
  OR (OLD.status='approved' AND NEW.status NOT IN ('approved','completed','cancelled'))
  OR (OLD.txid IS NOT NULL AND NEW.txid IS NOT OLD.txid)
  OR (OLD.approved_at IS NOT NULL AND NEW.approved_at IS NOT OLD.approved_at)
  OR (OLD.completed_at IS NOT NULL AND NEW.completed_at IS NOT OLD.completed_at)
  OR (OLD.verified_at IS NOT NULL AND NEW.verified_at IS NOT OLD.verified_at)
BEGIN
  SELECT RAISE(ABORT,'PI_PAYMENT_INTENT_IMMUTABLE_FIELDS');
END;

-- One newly inserted, officially verified U2A grant extends the current snapshot exactly once.
-- Duplicate payment retries do not insert a second grant and therefore cannot extend access twice.
CREATE TRIGGER IF NOT EXISTS pi_subscription_receipt_evidence_validate_before_insert
BEFORE INSERT ON pi_subscription_payment_receipt_evidence
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM pi_payment_intents i
    INNER JOIN pi_subscription_payments p ON p.payment_id=i.payment_id
    INNER JOIN user_wallets w ON w.pi_uid=i.pi_uid
    WHERE i.payment_id=NEW.payment_id
      AND i.pi_uid=NEW.pi_uid
      AND i.network=NEW.network
      AND i.product_key=NEW.plan_key
      AND i.expected_amount_stroops=NEW.amount_stroops
      AND i.receiving_wallet_address=NEW.receiving_wallet_address
      AND i.status='completed'
      AND i.txid=NEW.txid
      AND i.completed_at=NEW.completed_at
      AND i.verified_at=NEW.verified_at
      AND i.payment_metadata_json=NEW.metadata_json
      AND p.pi_uid=NEW.pi_uid
      AND p.network=NEW.network
      AND p.plan_key=NEW.plan_key
      AND p.amount_stroops=NEW.amount_stroops
      AND p.status='verified'
      AND p.receiving_wallet_address=NEW.receiving_wallet_address
      AND p.txid=NEW.txid
      AND p.completed_at=NEW.completed_at
      AND p.verified_at=NEW.verified_at
      AND w.wallet_address=NEW.sender_wallet_address
      AND NEW.direction='user_to_app'
      AND NEW.amount_stroops=1000
      AND NEW.memo='Foresight Paths Premium — 30 days'
      AND NEW.developer_approved=1
      AND NEW.developer_completed=1
      AND NEW.transaction_verified=1
      AND NEW.transaction_object_verified=1
  ) THEN RAISE(ABORT,'PI_SUBSCRIPTION_RECEIPT_EVIDENCE_MISMATCH') END;
END;

CREATE TRIGGER IF NOT EXISTS pi_subscription_entitlement_grants_validate_before_insert
BEFORE INSERT ON pi_subscription_entitlement_grants
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM pi_subscription_payment_receipt_evidence e
    INNER JOIN pi_financial_transactions t ON t.payment_id=e.payment_id
    WHERE e.payment_id=NEW.payment_id
      AND e.pi_uid=NEW.pi_uid
      AND e.plan_key=NEW.plan_key
      AND e.network='Pi Network'
      AND e.direction='user_to_app'
      AND e.amount_stroops=1000
      AND e.developer_approved=1
      AND e.developer_completed=1
      AND e.transaction_verified=1
      AND e.transaction_object_verified=1
      AND t.pi_uid=e.pi_uid
      AND t.txid=e.txid
      AND t.amount_stroops=e.amount_stroops
      AND t.source_kind='premium_subscription'
      AND t.source_reference='monthly-30d'
      AND t.journal_status='verified'
      AND (SELECT COUNT(*) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id)=2
      AND (SELECT COALESCE(SUM(x.amount_stroops),0) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id AND x.side='debit')=e.amount_stroops
      AND (SELECT COALESCE(SUM(x.amount_stroops),0) FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id AND x.side='credit')=e.amount_stroops
      AND EXISTS (SELECT 1 FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id AND x.account_code='pi_u2a_incoming_control' AND x.side='debit' AND x.pi_uid=e.pi_uid)
      AND EXISTS (SELECT 1 FROM pi_financial_entries x WHERE x.transaction_group_id=t.transaction_group_id AND x.account_code='premium_subscription_revenue' AND x.side='credit' AND x.pi_uid=e.pi_uid)
  ) THEN RAISE(ABORT,'PI_SUBSCRIPTION_GRANT_REQUIRES_VERIFIED_RECEIPT_AND_BALANCED_JOURNAL') END;
END;

CREATE TRIGGER IF NOT EXISTS pi_subscription_entitlement_grants_apply
AFTER INSERT ON pi_subscription_entitlement_grants
BEGIN
  INSERT INTO pi_subscription_entitlements (
    entitlement_id, pi_uid, plan_key, status, starts_at, expires_at,
    source_payment_id, compensation_seconds, created_at
  ) VALUES (
    'premium:' || NEW.pi_uid,
    NEW.pi_uid,
    'monthly-30d',
    'active',
    NEW.granted_at,
    strftime('%Y-%m-%dT%H:%M:%fZ', julianday(NEW.granted_at) + NEW.duration_seconds / 86400.0),
    NEW.payment_id,
    0,
    NEW.granted_at
  )
  ON CONFLICT(pi_uid) DO UPDATE SET
    starts_at = CASE
      WHEN pi_subscription_entitlements.status='active'
       AND julianday(pi_subscription_entitlements.expires_at) > julianday(NEW.granted_at)
      THEN pi_subscription_entitlements.starts_at
      ELSE NEW.granted_at
    END,
    expires_at = strftime(
      '%Y-%m-%dT%H:%M:%fZ',
      CASE
        WHEN pi_subscription_entitlements.status='active'
        THEN MAX(
          COALESCE(julianday(pi_subscription_entitlements.expires_at), julianday(NEW.granted_at)),
          julianday(NEW.granted_at)
        )
        ELSE julianday(NEW.granted_at)
      END + NEW.duration_seconds / 86400.0
    ),
    status='active',
    plan_key='monthly-30d',
    source_payment_id=NEW.payment_id,
    compensation_seconds=0;
END;
