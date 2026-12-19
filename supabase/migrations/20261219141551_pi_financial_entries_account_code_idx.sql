-- Cover the account_code foreign key with a leading-column B-tree index.
-- The existing unique index starts with transaction_id and does not cover
-- account_code-only lookups or parent-key checks efficiently.
-- This is a performance-only change: no journal rows, grants, RLS policies,
-- payment state, or wallet configuration are modified.

create index if not exists pi_financial_entries_account_code_idx
  on private.pi_financial_entries using btree (account_code);
