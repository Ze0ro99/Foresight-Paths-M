# Mainnet Pi chain retention

**Migration:** `20261219170000_mainnet_chain_retention_48h.sql`

The Mainnet indexer intentionally stores a recent operational window, not a full
historical chain archive. This migration enforces that policy without losing
application payment evidence:

- `pi_chain_operations` and `pi_chain_transactions`: 48-hour rolling window.
- `pi_chain_ledgers`: 48-hour rolling window plus the latest five ledger rows.
- `cron.job_run_details`: seven-day rolling window.
- Every transaction hash found in either `pi_subscription_payments.txid` or
  `pi_subscription_payment_intents.txid` is retained, even when older than 48 hours.
  Matching operation rows are retained as well, preserving the existing verified
  app-receipt provenance view.
- Each invocation deletes at most 50,000 operations, 50,000 transactions,
  10,000 ledger rows and 10,000 cron run-details rows. The 5-minute cron schedule
  drains the existing backlog incrementally and then becomes a no-op.

The function does not alter the subscription, intent, entitlement, wallet,
marketplace settlement, or private Pi financial tables. It does not touch
`pi_chain_sync_state`, indexer cursors, raw source provenance, or payment
ledger records.

## Post-prune maintenance

Run `ANALYZE public.pi_chain_operations;`,
`ANALYZE public.pi_chain_transactions;`,
`ANALYZE public.pi_chain_ledgers;`, and
`ANALYZE cron.job_run_details;` after the backlog has drained.

PostgreSQL `VACUUM` reclaims dead tuples for reuse but does not necessarily
shrink the database's allocated file size. `VACUUM FULL` requires a
non-transactional maintenance connection and takes an exclusive table lock;
run it only in a planned quiet window after confirming a recent backup and
the retention counts. No Worker environment flag is coupled to database
vacuuming or retention. Mainnet/Preview AI and payment gates remain independent.

## Verification queries

```sql
select pg_size_pretty(pg_database_size(current_database()));
select count(*) from public.pi_chain_operations where created_at < now() - interval '48 hours'
  and not exists (select 1 from public.pi_subscription_payments p where lower(p.txid)=lower(pi_chain_operations.transaction_hash))
  and not exists (select 1 from public.pi_subscription_payment_intents i where lower(i.txid)=lower(pi_chain_operations.transaction_hash));
select count(*) from public.pi_chain_transactions where created_at < now() - interval '48 hours'
  and not exists (select 1 from public.pi_subscription_payments p where lower(p.txid)=lower(pi_chain_transactions.hash))
  and not exists (select 1 from public.pi_subscription_payment_intents i where lower(i.txid)=lower(pi_chain_transactions.hash));
select count(*) from cron.job_run_details where start_time < now() - interval '7 days';
```
