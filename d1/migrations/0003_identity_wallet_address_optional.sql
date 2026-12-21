-- Rebuild the identity index without requiring a linked Pi wallet address.
-- Abort if any dependent personal/payment records exist; copy every identity row before the swap.

CREATE TEMP TABLE d1_wallet_rebuild_guard (
  ok INTEGER NOT NULL CHECK(ok=1)
);
INSERT INTO d1_wallet_rebuild_guard(ok)
SELECT CASE WHEN
  (SELECT COUNT(*) FROM pi_financial_transactions)=0
  AND (SELECT COUNT(*) FROM pi_subscription_payments)=0
  AND (SELECT COUNT(*) FROM pi_subscription_entitlements)=0
  AND (SELECT COUNT(*) FROM pi_payment_intents)=0
  AND (SELECT COUNT(*) FROM pi_financial_entries)=0
  AND (SELECT COUNT(*) FROM user_agents)=0
  AND (SELECT COUNT(*) FROM user_obsidian_notes)=0
  AND (SELECT COUNT(*) FROM agent_execution_receipts)=0
THEN 1 ELSE 0 END;
DROP TABLE d1_wallet_rebuild_guard;

CREATE TABLE user_wallets_v2 (
  pi_uid TEXT PRIMARY KEY CHECK(length(trim(pi_uid)) BETWEEN 3 AND 160),
  wallet_address TEXT UNIQUE CHECK(wallet_address IS NULL OR (length(wallet_address)=56 AND substr(wallet_address,1,1)='G' AND wallet_address NOT GLOB '*[^A-Z2-7]*')),
  network TEXT NOT NULL DEFAULT 'Pi Network' CHECK(network='Pi Network'),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO user_wallets_v2 (pi_uid,wallet_address,network,updated_at)
SELECT pi_uid,wallet_address,network,updated_at
FROM user_wallets;

DROP TABLE user_wallets;
ALTER TABLE user_wallets_v2 RENAME TO user_wallets;

CREATE UNIQUE INDEX IF NOT EXISTS pi_entitlements_one_per_uid
  ON pi_subscription_entitlements(pi_uid);
