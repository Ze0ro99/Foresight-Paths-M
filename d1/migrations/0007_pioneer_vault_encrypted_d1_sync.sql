-- Additive storage for one client-encrypted PioneerVault copy per Pi UID.
-- The browser encrypts the payload; this table never stores passphrases or plaintext.
-- Deliberately separate from user_obsidian_notes and its full-text search triggers.
CREATE TABLE IF NOT EXISTS pioneer_vault_encrypted_syncs (
  pi_uid TEXT PRIMARY KEY
    CHECK(length(trim(pi_uid)) BETWEEN 3 AND 160),
  revision INTEGER NOT NULL
    CHECK(revision BETWEEN 1 AND 1000000),
  envelope_json TEXT NOT NULL
    CHECK(json_valid(envelope_json))
    CHECK(length(CAST(envelope_json AS BLOB)) BETWEEN 1 AND 1500000),
  envelope_sha256 TEXT NOT NULL
    CHECK(length(envelope_sha256)=64 AND envelope_sha256 NOT GLOB '*[^0-9a-f]*'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
