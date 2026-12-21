CREATE TABLE IF NOT EXISTS pi_horizon_indexer_state (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  last_paging_token TEXT CHECK(
    last_paging_token IS NULL OR (
      length(last_paging_token) BETWEEN 1 AND 32
      AND last_paging_token NOT GLOB '*[^0-9]*'
    )
  ),
  last_ledger_sequence INTEGER NOT NULL DEFAULT 0 CHECK(last_ledger_sequence >= 0),
  last_attempted_at TEXT,
  last_successful_at TEXT,
  last_status TEXT NOT NULL DEFAULT 'idle' CHECK(last_status IN ('idle','healthy','partial','error')),
  last_records_scanned INTEGER NOT NULL DEFAULT 0 CHECK(last_records_scanned >= 0),
  last_records_verified INTEGER NOT NULL DEFAULT 0 CHECK(last_records_verified >= 0),
  last_error_code TEXT CHECK(last_error_code IS NULL OR length(last_error_code) <= 80),
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO pi_horizon_indexer_state (
  id,
  last_paging_token,
  last_ledger_sequence,
  last_status,
  updated_at
) VALUES (
  1,
  NULL,
  0,
  'idle',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
