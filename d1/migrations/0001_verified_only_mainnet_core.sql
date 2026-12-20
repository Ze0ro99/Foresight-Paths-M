-- Verified-only Mainnet D1 core schema.
-- Creates normalized stores and integrity controls only; imports no application data.
-- Financial records are receipt accounting, not spendable balances or wallet signing.

CREATE TABLE IF NOT EXISTS agent_execution_receipts (
  receipt_id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL UNIQUE,
  agent_id TEXT NOT NULL REFERENCES user_agents(agent_id) ON DELETE RESTRICT,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  input_sha256 TEXT NOT NULL CHECK(length(input_sha256)=64 AND input_sha256 NOT GLOB '*[^0-9a-f]*'),
  output_sha256 TEXT NOT NULL CHECK(length(output_sha256)=64 AND output_sha256 NOT GLOB '*[^0-9a-f]*'),
  proof_sha256 TEXT NOT NULL CHECK(length(proof_sha256)=64 AND proof_sha256 NOT GLOB '*[^0-9a-f]*'),
  status TEXT NOT NULL CHECK(status='verified'),
  executed_at TEXT NOT NULL,
  UNIQUE(receipt_id,pi_uid)
);

CREATE TABLE IF NOT EXISTS cisa_kev_items (
  cve_id TEXT PRIMARY KEY CHECK(cve_id GLOB 'CVE-[0-9][0-9][0-9][0-9]-[0-9]*'),
  vendor_project TEXT NOT NULL CHECK(length(trim(vendor_project)) BETWEEN 1 AND 256),
  product TEXT NOT NULL CHECK(length(trim(product)) BETWEEN 1 AND 256),
  vulnerability_name TEXT NOT NULL CHECK(length(trim(vulnerability_name)) BETWEEN 1 AND 512),
  date_added TEXT NOT NULL,
  short_description TEXT NOT NULL CHECK(length(trim(short_description)) BETWEEN 1 AND 4000),
  required_action TEXT NOT NULL CHECK(length(trim(required_action)) BETWEEN 1 AND 2000),
  due_date TEXT,
  known_ransomware_campaign_use INTEGER NOT NULL CHECK(known_ransomware_campaign_use IN (0,1)),
  cwes TEXT,
  catalog_version TEXT,
  catalog_date_released TEXT,
  source_url TEXT NOT NULL CHECK(source_url LIKE 'https://%'),
  observed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entitlement_adjustments (
  adjustment_id TEXT PRIMARY KEY,
  entitlement_id TEXT NOT NULL REFERENCES pi_subscription_entitlements(entitlement_id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key)) BETWEEN 8 AND 200),
  delta_seconds INTEGER NOT NULL CHECK(delta_seconds BETWEEN 1 AND 31536000),
  reason TEXT NOT NULL CHECK(reason IN ('outage_compensation','referral_reward','manual_correction')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hazard_events (
  event_id TEXT PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE CHECK(length(trim(external_id)) BETWEEN 1 AND 200),
  source_key TEXT NOT NULL REFERENCES source_registry(source_key) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK(length(trim(event_type)) BETWEEN 1 AND 80),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 512),
  severity TEXT NOT NULL CHECK(severity IN ('unknown','low','moderate','high','critical')),
  status TEXT NOT NULL CHECK(status IN ('active','ongoing','closed','cancelled','unknown')),
  country_code TEXT CHECK(country_code IS NULL OR length(country_code)<=3),
  latitude REAL CHECK(latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude REAL CHECK(longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  source_url TEXT NOT NULL CHECK(source_url LIKE 'https://%' AND length(source_url)<=2048),
  started_at TEXT,
  ended_at TEXT,
  observed_at TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 1 CHECK(verified=1)
);

CREATE TABLE IF NOT EXISTS news_items (
  item_id TEXT PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE CHECK(length(trim(external_id)) BETWEEN 1 AND 200),
  url TEXT NOT NULL UNIQUE CHECK(url LIKE 'https://%' AND length(url)<=2048),
  source_key TEXT NOT NULL REFERENCES source_registry(source_key) ON DELETE RESTRICT,
  category TEXT NOT NULL CHECK(length(trim(category)) BETWEEN 1 AND 80),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 512),
  summary TEXT CHECK(summary IS NULL OR length(summary)<=4000),
  language_code TEXT CHECK(language_code IS NULL OR length(language_code)<=12),
  source_country TEXT CHECK(source_country IS NULL OR length(source_country)<=3),
  published_at TEXT NOT NULL,
  observed_at TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS obsidian_vault_fts USING fts5(note_id UNINDEXED, pi_uid UNINDEXED, title, body_text, tokenize='unicode61');

CREATE TABLE IF NOT EXISTS pi_financial_entries (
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

CREATE TABLE IF NOT EXISTS pi_payment_intents (
  payment_id TEXT PRIMARY KEY CHECK(length(payment_id) BETWEEN 8 AND 160),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key)) BETWEEN 8 AND 200),
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  network TEXT NOT NULL CHECK(network='Pi Network'),
  product_key TEXT NOT NULL CHECK(product_key IN ('monthly-30d','link-inspection')),
  expected_amount_stroops INTEGER NOT NULL CHECK(expected_amount_stroops IN (500,1000)),
  receiving_wallet_address TEXT NOT NULL CHECK(length(receiving_wallet_address)=56 AND substr(receiving_wallet_address,1,1)='G' AND receiving_wallet_address NOT GLOB '*[^A-Z2-7]*'),
  status TEXT NOT NULL CHECK(status IN ('approved','completed','cancelled')),
  txid TEXT UNIQUE CHECK(txid IS NULL OR (length(txid) BETWEEN 32 AND 160 AND txid NOT GLOB '*[^0-9A-Fa-f]*')),
  verified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((product_key='monthly-30d' AND expected_amount_stroops=1000) OR (product_key='link-inspection' AND expected_amount_stroops=500)),
  CHECK(status<>'completed' OR (txid IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS pi_payment_intents_uid_status_idx
  ON pi_payment_intents(pi_uid,status,created_at DESC);

CREATE TABLE IF NOT EXISTS pi_financial_transactions (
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
  CHECK((source_kind='premium_subscription' AND source_reference='monthly-30d' AND amount_stroops=1000) OR (source_kind='link_inspection' AND source_reference='link-inspection' AND amount_stroops=500))
);

CREATE TABLE IF NOT EXISTS pi_subscription_entitlements (
  entitlement_id TEXT PRIMARY KEY,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  plan_key TEXT NOT NULL CHECK(plan_key='monthly-30d'),
  status TEXT NOT NULL CHECK(status IN ('active','expired','revoked')),
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL CHECK(expires_at>starts_at),
  source_payment_id TEXT UNIQUE REFERENCES pi_subscription_payments(payment_id) ON DELETE RESTRICT,
  compensation_seconds INTEGER NOT NULL DEFAULT 0 CHECK(compensation_seconds>=0),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pi_subscription_payments (
  payment_id TEXT PRIMARY KEY CHECK(length(payment_id) BETWEEN 8 AND 160),
  txid TEXT NOT NULL UNIQUE CHECK(length(txid) BETWEEN 32 AND 160 AND txid NOT GLOB '*[^0-9A-Fa-f]*'),
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  network TEXT NOT NULL CHECK(network='Pi Network'),
  plan_key TEXT NOT NULL CHECK(plan_key IN ('monthly-30d','link-inspection')),
  amount_stroops INTEGER NOT NULL CHECK(amount_stroops IN (500,1000)),
  status TEXT NOT NULL CHECK(status='verified'),
  receiving_wallet_address TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  CHECK((plan_key='monthly-30d' AND amount_stroops=1000) OR (plan_key='link-inspection' AND amount_stroops=500))
);

CREATE TABLE IF NOT EXISTS pi_verified_chain_records (
  txid TEXT PRIMARY KEY CHECK(length(txid) BETWEEN 32 AND 160 AND txid NOT GLOB '*[^0-9A-Fa-f]*'),
  operation_id TEXT NOT NULL UNIQUE CHECK(length(trim(operation_id)) BETWEEN 1 AND 160),
  ledger_seq INTEGER NOT NULL CHECK(ledger_seq>0),
  source_account TEXT NOT NULL CHECK(length(trim(source_account)) BETWEEN 1 AND 128),
  destination_account TEXT NOT NULL CHECK(length(trim(destination_account)) BETWEEN 1 AND 128),
  amount_stroops INTEGER NOT NULL CHECK(amount_stroops>=0),
  fee_stroops INTEGER NOT NULL CHECK(fee_stroops>=0),
  verified INTEGER NOT NULL DEFAULT 1 CHECK(verified=1),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  migration_id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL CHECK(length(checksum_sha256)=64 AND checksum_sha256 NOT GLOB '*[^0-9a-f]*')
);

CREATE TABLE IF NOT EXISTS settlement_batches (
  batch_id TEXT PRIMARY KEY,
  total_volume_stroops INTEGER NOT NULL CHECK(total_volume_stroops>=0),
  collected_fees_stroops INTEGER NOT NULL CHECK(collected_fees_stroops>=0),
  live_network_fee_stroops INTEGER NOT NULL CHECK(live_network_fee_stroops>=0),
  operation_count INTEGER NOT NULL CHECK(operation_count>=0),
  blockchain_txid TEXT UNIQUE CHECK(blockchain_txid IS NULL OR (length(blockchain_txid) BETWEEN 32 AND 160 AND blockchain_txid NOT GLOB '*[^0-9A-Fa-f]*')),
  status TEXT NOT NULL CHECK(status IN ('draft','submitted','confirmed','failed')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_registry (
  source_key TEXT PRIMARY KEY CHECK(length(trim(source_key)) BETWEEN 1 AND 100),
  source_url TEXT NOT NULL CHECK(source_url LIKE 'https://%'),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  refresh_interval_seconds INTEGER NOT NULL DEFAULT 900 CHECK(refresh_interval_seconds BETWEEN 60 AND 86400),
  last_success_at TEXT,
  last_error_at TEXT,
  last_error_code TEXT CHECK(last_error_code IS NULL OR length(last_error_code)<=80),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_agents (
  agent_id TEXT PRIMARY KEY,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  agent_key TEXT NOT NULL CHECK(length(trim(agent_key)) BETWEEN 1 AND 100),
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 160),
  template_key TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  configuration_json TEXT NOT NULL CHECK(json_valid(configuration_json)),
  status TEXT NOT NULL CHECK(status IN ('draft','active','disabled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(pi_uid,agent_key)
);

CREATE TABLE IF NOT EXISTS user_obsidian_notes (
  note_rowid INTEGER PRIMARY KEY AUTOINCREMENT,
  note_id TEXT NOT NULL UNIQUE,
  pi_uid TEXT NOT NULL REFERENCES user_wallets(pi_uid) ON DELETE RESTRICT,
  vault_path TEXT NOT NULL CHECK(length(trim(vault_path)) BETWEEN 1 AND 512),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 512),
  body_text TEXT NOT NULL CHECK(length(CAST(body_text AS BLOB))<=1000000),
  content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64 AND content_sha256 NOT GLOB '*[^0-9a-f]*'),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  updated_at TEXT NOT NULL,
  UNIQUE(pi_uid,vault_path)
);

CREATE TABLE IF NOT EXISTS user_wallets (
  pi_uid TEXT PRIMARY KEY CHECK(length(trim(pi_uid)) BETWEEN 3 AND 160),
  wallet_address TEXT NOT NULL UNIQUE CHECK(length(wallet_address)=56 AND substr(wallet_address,1,1)='G' AND wallet_address NOT GLOB '*[^A-Z2-7]*'),
  network TEXT NOT NULL DEFAULT 'Pi Network' CHECK(network='Pi Network'),
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS cisa_kev_date_added_idx ON cisa_kev_items(date_added DESC);

CREATE INDEX IF NOT EXISTS hazard_events_observed_idx ON hazard_events(observed_at DESC);

CREATE INDEX IF NOT EXISTS hazard_events_type_severity_idx ON hazard_events(event_type, severity, observed_at DESC);

CREATE INDEX IF NOT EXISTS news_items_category_observed_idx ON news_items(category, observed_at DESC);

CREATE INDEX IF NOT EXISTS news_items_observed_at_idx ON news_items(observed_at DESC);

CREATE INDEX IF NOT EXISTS pi_chain_destination_created_idx ON pi_verified_chain_records(destination_account, created_at DESC);

CREATE INDEX IF NOT EXISTS pi_chain_ledger_seq_idx ON pi_verified_chain_records(ledger_seq DESC);

CREATE INDEX IF NOT EXISTS pi_entitlements_uid_status_expiry_idx ON pi_subscription_entitlements(pi_uid,status,expires_at DESC);

CREATE INDEX IF NOT EXISTS pi_financial_entries_uid_created_idx ON pi_financial_entries(pi_uid, created_at DESC);

CREATE TRIGGER IF NOT EXISTS pi_financial_entries_finalize_after_insert AFTER INSERT ON pi_financial_entries
WHEN (SELECT COUNT(*) FROM pi_financial_entries WHERE transaction_group_id=new.transaction_group_id)=2
BEGIN
  UPDATE pi_financial_transactions
  SET journal_status='verified'
  WHERE transaction_group_id=new.transaction_group_id
    AND (SELECT COUNT(*) FROM pi_financial_entries WHERE transaction_group_id=new.transaction_group_id)=2
    AND (SELECT SUM(amount_stroops) FROM pi_financial_entries WHERE transaction_group_id=new.transaction_group_id AND side='debit')
      = (SELECT SUM(amount_stroops) FROM pi_financial_entries WHERE transaction_group_id=new.transaction_group_id AND side='credit');
END;

CREATE TRIGGER IF NOT EXISTS pi_financial_entries_no_delete BEFORE DELETE ON pi_financial_entries BEGIN
  SELECT RAISE(ABORT,'PI_FINANCIAL_ENTRIES_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS pi_financial_entries_no_update BEFORE UPDATE ON pi_financial_entries BEGIN
  SELECT RAISE(ABORT,'PI_FINANCIAL_ENTRIES_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS pi_financial_entries_validate_before_insert BEFORE INSERT ON pi_financial_entries BEGIN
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

CREATE TRIGGER IF NOT EXISTS user_obsidian_notes_fts_delete AFTER DELETE ON user_obsidian_notes BEGIN
  DELETE FROM obsidian_vault_fts WHERE rowid=old.note_rowid;
END;

CREATE TRIGGER IF NOT EXISTS user_obsidian_notes_fts_insert AFTER INSERT ON user_obsidian_notes BEGIN
  INSERT INTO obsidian_vault_fts(rowid,note_id,pi_uid,title,body_text) VALUES(new.note_rowid,new.note_id,new.pi_uid,new.title,new.body_text);
END;

CREATE TRIGGER IF NOT EXISTS user_obsidian_notes_fts_update AFTER UPDATE ON user_obsidian_notes BEGIN
  DELETE FROM obsidian_vault_fts WHERE rowid=old.note_rowid;
  INSERT INTO obsidian_vault_fts(rowid,note_id,pi_uid,title,body_text) VALUES(new.note_rowid,new.note_id,new.pi_uid,new.title,new.body_text);
END;
