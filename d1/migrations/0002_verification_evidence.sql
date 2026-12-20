-- Independent provenance records for verified hazard alerts and Pi Mainnet chain records.
-- The event and evidence statements are written together with D1 batch().

CREATE TABLE IF NOT EXISTS hazard_event_verifications (
  event_id TEXT PRIMARY KEY REFERENCES hazard_events(event_id) ON DELETE RESTRICT,
  provider TEXT NOT NULL CHECK(provider IN ('gdacs','who-disease-outbreak-news','nasa-cneos-fireballs')),
  verification_reference TEXT NOT NULL CHECK(length(trim(verification_reference)) BETWEEN 1 AND 512),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  verified_at TEXT NOT NULL,
  UNIQUE(provider, verification_reference)
);
CREATE INDEX IF NOT EXISTS hazard_verifications_provider_time_idx
  ON hazard_event_verifications(provider, verified_at DESC);
CREATE TRIGGER IF NOT EXISTS hazard_verifications_match_event_before_insert
BEFORE INSERT ON hazard_event_verifications
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM hazard_events h
    WHERE h.event_id=NEW.event_id
      AND h.source_key=NEW.provider
      AND h.verified=1
  ) THEN RAISE(ABORT,'HAZARD_VERIFICATION_EVENT_MISMATCH') END;
END;
CREATE TRIGGER IF NOT EXISTS hazard_verifications_no_update
BEFORE UPDATE ON hazard_event_verifications
BEGIN
  SELECT RAISE(ABORT,'HAZARD_VERIFICATION_APPEND_ONLY');
END;
CREATE TRIGGER IF NOT EXISTS hazard_verifications_no_delete
BEFORE DELETE ON hazard_event_verifications
BEGIN
  SELECT RAISE(ABORT,'HAZARD_VERIFICATION_APPEND_ONLY');
END;

CREATE TABLE IF NOT EXISTS pi_chain_record_verifications (
  txid TEXT PRIMARY KEY REFERENCES pi_verified_chain_records(txid) ON DELETE RESTRICT,
  provider TEXT NOT NULL CHECK(provider='pi_horizon_mainnet'),
  network TEXT NOT NULL CHECK(network='Pi Network'),
  verification_reference TEXT NOT NULL CHECK(length(trim(verification_reference)) BETWEEN 1 AND 512),
  ledger_seq INTEGER NOT NULL CHECK(ledger_seq>0),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  verified_at TEXT NOT NULL,
  UNIQUE(provider, verification_reference)
);
CREATE INDEX IF NOT EXISTS pi_chain_verifications_ledger_idx
  ON pi_chain_record_verifications(ledger_seq DESC);
CREATE TRIGGER IF NOT EXISTS pi_chain_verifications_match_record_before_insert
BEFORE INSERT ON pi_chain_record_verifications
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM pi_verified_chain_records t
    WHERE t.txid=NEW.txid
      AND t.ledger_seq=NEW.ledger_seq
      AND t.verified=1
  ) THEN RAISE(ABORT,'PI_CHAIN_VERIFICATION_RECORD_MISMATCH') END;
END;
CREATE TRIGGER IF NOT EXISTS pi_chain_verifications_no_update
BEFORE UPDATE ON pi_chain_record_verifications
BEGIN
  SELECT RAISE(ABORT,'PI_CHAIN_VERIFICATION_APPEND_ONLY');
END;
CREATE TRIGGER IF NOT EXISTS pi_chain_verifications_no_delete
BEFORE DELETE ON pi_chain_record_verifications
BEGIN
  SELECT RAISE(ABORT,'PI_CHAIN_VERIFICATION_APPEND_ONLY');
END;

CREATE VIEW IF NOT EXISTS verified_hazard_events AS
SELECT h.event_id,h.external_id,h.source_key,h.event_type,h.title,h.severity,h.status,
       h.country_code,h.latitude,h.longitude,h.source_url,h.started_at,h.ended_at,
       h.observed_at,v.provider,v.verification_reference,v.evidence_sha256,v.verified_at
FROM hazard_events h
INNER JOIN hazard_event_verifications v ON v.event_id=h.event_id
WHERE h.verified=1;

CREATE VIEW IF NOT EXISTS pi_chain_records_with_verification AS
SELECT t.txid,t.operation_id,t.ledger_seq,t.source_account,t.destination_account,
       t.amount_stroops,t.fee_stroops,t.created_at,v.provider,v.network,
       v.verification_reference,v.evidence_sha256,v.verified_at
FROM pi_verified_chain_records t
INNER JOIN pi_chain_record_verifications v ON v.txid=t.txid
WHERE t.verified=1;
