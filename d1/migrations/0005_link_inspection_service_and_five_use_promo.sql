-- Link Sentinel service U2A receipts, atomic one-use credits and the seven-day
-- five-use Premium reward campaign. This migration is additive; it never imports
-- Horizon rows, changes existing receipts, or creates a payment/entitlement.
--
-- Payment records are written only after Pi Platform approval/completion read-back.
-- The reward campaign starts on the first successfully consumed, paid service use,
-- and expires exactly seven days later. It is disabled unless the server flag is true.

ALTER TABLE pi_subscription_entitlements
  ADD COLUMN entitlement_source TEXT NOT NULL DEFAULT 'pi_paid'
  CHECK(entitlement_source IN ('pi_paid','service_promotion'));
ALTER TABLE pi_subscription_entitlements
  ADD COLUMN source_reference TEXT;

-- Reinstall the paid grant trigger so a later paid purchase always identifies itself
-- as paid, even if this Pioneer previously received a service campaign reward.
DROP TRIGGER IF EXISTS pi_subscription_entitlement_grants_apply;
CREATE TRIGGER pi_subscription_entitlement_grants_apply
AFTER INSERT ON pi_subscription_entitlement_grants
BEGIN
  INSERT INTO pi_subscription_entitlements (
    entitlement_id,pi_uid,plan_key,status,starts_at,expires_at,
    source_payment_id,compensation_seconds,created_at,entitlement_source,source_reference
  ) VALUES (
    'premium:' || NEW.pi_uid,NEW.pi_uid,'monthly-30d','active',NEW.granted_at,
    strftime('%Y-%m-%dT%H:%M:%fZ',julianday(NEW.granted_at)+NEW.duration_seconds/86400.0),
    NEW.payment_id,0,NEW.granted_at,'pi_paid',NEW.payment_id
  )
  ON CONFLICT(pi_uid) DO UPDATE SET
    starts_at=CASE
      WHEN pi_subscription_entitlements.status='active'
       AND julianday(pi_subscription_entitlements.expires_at)>julianday(NEW.granted_at)
      THEN pi_subscription_entitlements.starts_at
      ELSE NEW.granted_at
    END,
    expires_at=strftime(
      '%Y-%m-%dT%H:%M:%fZ',
      CASE
        WHEN pi_subscription_entitlements.status='active'
        THEN MAX(COALESCE(julianday(pi_subscription_entitlements.expires_at),julianday(NEW.granted_at)),julianday(NEW.granted_at))
        ELSE julianday(NEW.granted_at)
      END + NEW.duration_seconds/86400.0
    ),
    status='active',
    plan_key='monthly-30d',
    source_payment_id=NEW.payment_id,
    compensation_seconds=0,
    entitlement_source='pi_paid',
    source_reference=NEW.payment_id;
END;

CREATE TABLE IF NOT EXISTS pi_service_payment_receipt_evidence (
  payment_id TEXT PRIMARY KEY REFERENCES pi_payment_intents(payment_id) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  network TEXT NOT NULL CHECK(network='Pi Network'),
  direction TEXT NOT NULL CHECK(direction='user_to_app'),
  service_key TEXT NOT NULL CHECK(service_key='link-inspection'),
  amount_stroops INTEGER NOT NULL CHECK(amount_stroops=300),
  memo TEXT NOT NULL CHECK(memo='Foresight Paths — Link inspection'),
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
  CHECK(json_extract(metadata_json,'$.productKey')='link-inspection'),
  CHECK(json_extract(metadata_json,'$.serviceKey')='link-inspection'),
  CHECK(CAST(json_extract(metadata_json,'$.schemaVersion') AS INTEGER)=1),
  UNIQUE(payment_id,pi_uid)
);
CREATE INDEX IF NOT EXISTS pi_service_receipt_uid_time_idx
  ON pi_service_payment_receipt_evidence(pi_uid,completed_at DESC);

CREATE TABLE IF NOT EXISTS pi_service_usage_credits (
  payment_id TEXT PRIMARY KEY REFERENCES pi_service_payment_receipt_evidence(payment_id) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  service_key TEXT NOT NULL CHECK(service_key='link-inspection'),
  status TEXT NOT NULL CHECK(status IN ('available','reserved','consumed')),
  reservation_request_id TEXT UNIQUE,
  reservation_target_sha256 TEXT CHECK(reservation_target_sha256 IS NULL OR (length(reservation_target_sha256)=64 AND reservation_target_sha256 NOT GLOB '*[^0-9a-f]*')),
  reservation_expires_at TEXT,
  consumed_request_id TEXT UNIQUE,
  consumed_target_sha256 TEXT CHECK(consumed_target_sha256 IS NULL OR (length(consumed_target_sha256)=64 AND consumed_target_sha256 NOT GLOB '*[^0-9a-f]*')),
  consumed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(
    (status='available' AND reservation_request_id IS NULL AND reservation_target_sha256 IS NULL AND reservation_expires_at IS NULL AND consumed_request_id IS NULL AND consumed_target_sha256 IS NULL AND consumed_at IS NULL)
    OR (status='reserved' AND reservation_request_id IS NOT NULL AND reservation_target_sha256 IS NOT NULL AND reservation_expires_at IS NOT NULL AND consumed_request_id IS NULL AND consumed_target_sha256 IS NULL AND consumed_at IS NULL)
    OR (status='consumed' AND reservation_request_id IS NULL AND reservation_target_sha256 IS NULL AND reservation_expires_at IS NULL AND consumed_request_id IS NOT NULL AND consumed_target_sha256 IS NOT NULL AND consumed_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS pi_service_credits_uid_status_idx
  ON pi_service_usage_credits(pi_uid,service_key,status,created_at);

CREATE TABLE IF NOT EXISTS pi_service_usage_events (
  event_id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES pi_service_usage_credits(payment_id) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  service_key TEXT NOT NULL CHECK(service_key='link-inspection'),
  event_type TEXT NOT NULL CHECK(event_type IN ('credit_created','reserved','reservation_released','consumed')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key)) BETWEEN 8 AND 200),
  request_id TEXT,
  target_sha256 TEXT CHECK(target_sha256 IS NULL OR (length(target_sha256)=64 AND target_sha256 NOT GLOB '*[^0-9a-f]*')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pi_service_usage_events_uid_time_idx
  ON pi_service_usage_events(pi_uid,created_at DESC);

CREATE TABLE IF NOT EXISTS pi_service_request_limits (
  subject_hash TEXT PRIMARY KEY CHECK(length(subject_hash)=64 AND subject_hash NOT GLOB '*[^0-9a-f]*'),
  window_started_at TEXT NOT NULL,
  used_count INTEGER NOT NULL CHECK(used_count>=1),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pi_service_promotion_campaigns (
  campaign_key TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK(status IN ('pending','active','ended')),
  starts_at TEXT,
  ends_at TEXT,
  required_uses INTEGER NOT NULL CHECK(required_uses=5),
  reward_days INTEGER NOT NULL CHECK(reward_days=30),
  created_at TEXT NOT NULL,
  CHECK((status='pending' AND starts_at IS NULL AND ends_at IS NULL) OR
        (status IN ('active','ended') AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND ends_at>starts_at))
);
INSERT OR IGNORE INTO pi_service_promotion_campaigns
  (campaign_key,status,starts_at,ends_at,required_uses,reward_days,created_at)
VALUES
  ('five-paid-service-uses-7d-v1','pending',NULL,NULL,5,30,strftime('%Y-%m-%dT%H:%M:%fZ','now'));

CREATE TABLE IF NOT EXISTS pi_service_promotion_events (
  event_id TEXT PRIMARY KEY,
  campaign_key TEXT NOT NULL REFERENCES pi_service_promotion_campaigns(campaign_key) ON DELETE RESTRICT,
  payment_id TEXT NOT NULL UNIQUE REFERENCES pi_service_usage_credits(payment_id) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  service_key TEXT NOT NULL CHECK(service_key='link-inspection'),
  used_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pi_service_promotion_events_uid_time_idx
  ON pi_service_promotion_events(campaign_key,pi_uid,used_at);

CREATE TABLE IF NOT EXISTS pi_service_promotion_grants (
  grant_id TEXT PRIMARY KEY,
  campaign_key TEXT NOT NULL REFERENCES pi_service_promotion_campaigns(campaign_key) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  completed_uses INTEGER NOT NULL CHECK(completed_uses>=5),
  granted_at TEXT NOT NULL,
  reward_days INTEGER NOT NULL CHECK(reward_days=30),
  UNIQUE(campaign_key,pi_uid)
);

CREATE TRIGGER IF NOT EXISTS pi_service_receipt_evidence_validate_before_insert
BEFORE INSERT ON pi_service_payment_receipt_evidence
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM pi_payment_intents i
    INNER JOIN pi_financial_transactions t ON t.payment_id=i.payment_id
    INNER JOIN user_wallets w ON w.pi_uid=i.pi_uid
    WHERE i.payment_id=NEW.payment_id
      AND i.pi_uid=NEW.pi_uid
      AND i.network=NEW.network
      AND i.product_key='link-inspection'
      AND i.expected_amount_stroops=300
      AND i.receiving_wallet_address=NEW.receiving_wallet_address
      AND i.status='completed'
      AND i.txid=NEW.txid
      AND i.completed_at=NEW.completed_at
      AND i.verified_at=NEW.verified_at
      AND i.payment_metadata_json=NEW.metadata_json
      AND t.pi_uid=NEW.pi_uid
      AND t.network=NEW.network
      AND t.source_kind='link_inspection'
      AND t.source_reference='link-inspection'
      AND t.amount_stroops=300
      AND t.txid=NEW.txid
      AND t.receiving_wallet_address=NEW.receiving_wallet_address
      AND t.journal_status='verified'
      AND (SELECT COUNT(*) FROM pi_financial_entries e WHERE e.transaction_group_id=t.transaction_group_id)=2
      AND (SELECT COALESCE(SUM(amount_stroops),0) FROM pi_financial_entries e WHERE e.transaction_group_id=t.transaction_group_id AND e.side='debit')=300
      AND (SELECT COALESCE(SUM(amount_stroops),0) FROM pi_financial_entries e WHERE e.transaction_group_id=t.transaction_group_id AND e.side='credit')=300
      AND w.wallet_address=NEW.sender_wallet_address
      AND NEW.direction='user_to_app'
      AND NEW.amount_stroops=300
      AND NEW.memo='Foresight Paths — Link inspection'
      AND NEW.developer_approved=1
      AND NEW.developer_completed=1
      AND NEW.transaction_verified=1
      AND NEW.transaction_object_verified=1
  ) THEN RAISE(ABORT,'PI_SERVICE_RECEIPT_REQUIRES_VERIFIED_U2A_AND_BALANCED_JOURNAL') END;
END;

CREATE TRIGGER IF NOT EXISTS pi_service_receipt_evidence_no_update
BEFORE UPDATE ON pi_service_payment_receipt_evidence
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_RECEIPT_EVIDENCE_APPEND_ONLY'); END;
CREATE TRIGGER IF NOT EXISTS pi_service_receipt_evidence_no_delete
BEFORE DELETE ON pi_service_payment_receipt_evidence
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_RECEIPT_EVIDENCE_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS pi_service_usage_credit_no_delete
BEFORE DELETE ON pi_service_usage_credits
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_USAGE_CREDIT_NO_DELETE'); END;

CREATE TRIGGER IF NOT EXISTS pi_service_usage_credit_identity_immutable
BEFORE UPDATE ON pi_service_usage_credits
WHEN OLD.payment_id IS NOT NEW.payment_id
  OR OLD.pi_uid IS NOT NEW.pi_uid
  OR OLD.service_key IS NOT NEW.service_key
  OR OLD.created_at IS NOT NEW.created_at
  OR OLD.status='consumed'
  OR (OLD.status='available' AND NEW.status NOT IN ('available','reserved'))
  OR (OLD.status='reserved' AND NEW.status NOT IN ('available','reserved','consumed'))
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_USAGE_CREDIT_TRANSITION_INVALID'); END;

CREATE TRIGGER IF NOT EXISTS pi_service_usage_event_no_update
BEFORE UPDATE ON pi_service_usage_events
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_USAGE_EVENTS_APPEND_ONLY'); END;
CREATE TRIGGER IF NOT EXISTS pi_service_usage_event_no_delete
BEFORE DELETE ON pi_service_usage_events
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_USAGE_EVENTS_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS pi_service_promotion_events_no_update
BEFORE UPDATE ON pi_service_promotion_events
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_PROMOTION_EVENTS_APPEND_ONLY'); END;
CREATE TRIGGER IF NOT EXISTS pi_service_promotion_events_no_delete
BEFORE DELETE ON pi_service_promotion_events
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_PROMOTION_EVENTS_APPEND_ONLY'); END;
CREATE TRIGGER IF NOT EXISTS pi_service_promotion_grants_no_update
BEFORE UPDATE ON pi_service_promotion_grants
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_PROMOTION_GRANTS_APPEND_ONLY'); END;
CREATE TRIGGER IF NOT EXISTS pi_service_promotion_grants_no_delete
BEFORE DELETE ON pi_service_promotion_grants
BEGIN SELECT RAISE(ABORT,'PI_SERVICE_PROMOTION_GRANTS_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS pi_service_promotion_grant_validate_before_insert
BEFORE INSERT ON pi_service_promotion_grants
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM pi_service_promotion_campaigns c
    WHERE c.campaign_key=NEW.campaign_key
      AND c.status='active'
      AND NEW.granted_at>=c.starts_at
      AND NEW.granted_at<c.ends_at
      AND NEW.reward_days=c.reward_days
      AND (SELECT COUNT(DISTINCT payment_id) FROM pi_service_promotion_events e
           WHERE e.campaign_key=c.campaign_key AND e.pi_uid=NEW.pi_uid
             AND e.used_at>=c.starts_at AND e.used_at<c.ends_at)>=c.required_uses
      AND NEW.completed_uses>=c.required_uses
  ) THEN RAISE(ABORT,'PI_SERVICE_PROMOTION_REQUIRES_FIVE_COMPLETED_USES_IN_WINDOW') END;
END;

CREATE TRIGGER IF NOT EXISTS pi_service_promotion_grant_apply
AFTER INSERT ON pi_service_promotion_grants
BEGIN
  INSERT INTO pi_subscription_entitlements (
    entitlement_id,pi_uid,plan_key,status,starts_at,expires_at,source_payment_id,
    compensation_seconds,created_at,entitlement_source,source_reference
  ) VALUES (
    'premium:' || NEW.pi_uid,NEW.pi_uid,'monthly-30d','active',NEW.granted_at,
    strftime('%Y-%m-%dT%H:%M:%fZ',julianday(NEW.granted_at)+NEW.reward_days),
    NULL,0,NEW.granted_at,'service_promotion',NEW.campaign_key
  )
  ON CONFLICT(pi_uid) DO UPDATE SET
    starts_at=CASE
      WHEN pi_subscription_entitlements.status='active'
       AND julianday(pi_subscription_entitlements.expires_at)>julianday(NEW.granted_at)
      THEN pi_subscription_entitlements.starts_at
      ELSE NEW.granted_at
    END,
    expires_at=strftime(
      '%Y-%m-%dT%H:%M:%fZ',
      CASE
        WHEN pi_subscription_entitlements.status='active'
        THEN MAX(COALESCE(julianday(pi_subscription_entitlements.expires_at),julianday(NEW.granted_at)),julianday(NEW.granted_at))
        ELSE julianday(NEW.granted_at)
      END + NEW.reward_days
    ),
    status='active',
    plan_key='monthly-30d',
    entitlement_source='service_promotion',
    source_reference=NEW.campaign_key;
END;
