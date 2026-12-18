-- Make the absence of direct API-role access explicit to RLS auditors.
-- The service_role reads receipts only through the SECURITY DEFINER owner-scoped RPC.
alter table private.pi_financial_accounts enable row level security;
alter table private.pi_financial_transactions enable row level security;
alter table private.pi_financial_entries enable row level security;

revoke all on table
  private.pi_financial_accounts,
  private.pi_financial_transactions,
  private.pi_financial_entries
from public, anon, authenticated, service_role;

drop policy if exists pi_financial_accounts_deny_api_roles on private.pi_financial_accounts;
create policy pi_financial_accounts_deny_api_roles
on private.pi_financial_accounts
for all
to anon, authenticated, service_role
using (false)
with check (false);

drop policy if exists pi_financial_transactions_deny_api_roles on private.pi_financial_transactions;
create policy pi_financial_transactions_deny_api_roles
on private.pi_financial_transactions
for all
to anon, authenticated, service_role
using (false)
with check (false);

drop policy if exists pi_financial_entries_deny_api_roles on private.pi_financial_entries;
create policy pi_financial_entries_deny_api_roles
on private.pi_financial_entries
for all
to anon, authenticated, service_role
using (false)
with check (false);
