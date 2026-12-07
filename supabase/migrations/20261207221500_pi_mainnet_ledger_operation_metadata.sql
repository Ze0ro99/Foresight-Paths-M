alter table public.pi_mainnet_operations
  alter column ledger_sequence drop not null;

alter table public.pi_mainnet_ledgers
  add column if not exists successful_transaction_count integer
    check (successful_transaction_count is null or successful_transaction_count >= 0),
  add column if not exists failed_transaction_count integer
    check (failed_transaction_count is null or failed_transaction_count >= 0);
