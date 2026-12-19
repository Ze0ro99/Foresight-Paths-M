# Mainnet Pi chain retention

**Migrations**
- `20261219170000_mainnet_chain_retention_48h.sql` introduced the rolling 48-hour operational retention policy and originally scheduled a five-minute cron job.
- `20261219172000_mainnet_retention_low_temp_batches.sql` replaces the original function with lower-memory batches and removes the large candidate sorts.
- `20261219220000_mainnet_pause_retention_cron_for_recovery.sql` removes the named cron job so it cannot resume automatically during database recovery.

The retention policy preserves every transaction hash referenced by either
`pi_subscription_payments.txid` or
`pi_subscription_payment_intents.txid`, plus matching operation rows. It does
not mutate subscription, intent, entitlement, wallet, marketplace settlement,
private Pi financial, or payment-ledger records.

## Active function limits

The current low-temp function deletes at most the following per invocation:

- 20,000 rows from `pi_chain_operations`.
- 20,000 rows from `pi_chain_transactions`.
- 2,500 rows from `pi_chain_ledgers`, while retaining the latest five ledgers.
- 5,000 rows from `cron.job_run_details`, retaining seven days of run history.

The original 50,000 / 50,000 / 10,000 / 10,000 limits in the first migration
are historical; they are not the limits in the replacement function. The
replacement preloads the small protected payment-hash set once and deliberately
does not order large candidate sets.

## Recovery gate

A Supabase project status of `ACTIVE_HEALTHY` is not sufficient evidence that
PostgreSQL is accepting connections. The observed `57P03` response
(`the database system is not accepting connections`) is a hard stop.

When PostgreSQL becomes reachable again:

1. Do not run the retention function or any bulk delete during the first
   recovery connection.
2. Apply the recovery migration that unschedules
   `prune-mainnet-operational-chain-window`. The migration only changes
   `pg_cron` scheduling metadata; it does not execute retention or delete data.
3. Confirm the named job is absent:

   ```sql
   select jobid, jobname, schedule, active
   from cron.job
   where jobname = 'prune-mainnet-operational-chain-window';
   ```

   Expected result: zero rows. If the migration has not yet been applied,
   unschedule the named job through a controlled database maintenance session
   before invoking the retention function.
4. Confirm that the low-temp function migration
   `20261219172000` is present in the applied migration history. Do not allow
   the original ordered 50k-batch implementation to run against the backlog.
5. Verify database connectivity and recovery state with a read-only check:

   ```sql
   select current_timestamp, pg_is_in_recovery(),
          pg_size_pretty(pg_database_size(current_database()));
   ```

6. Confirm a recent restorable backup and review available disk/WAL headroom
   before manually invoking the bounded function once. Inspect its returned
   deletion counts and database health before any subsequent invocation.
7. Keep the cron job unscheduled while recovery is being observed. Re-enable
   automated retention only through a separate reviewed change after the
   database has demonstrated stable operation and the backlog is understood.

Do not run `VACUUM FULL` as an emergency recovery action. It requires an
exclusive table lock and can require additional disk space. Run `ANALYZE`
only after the backlog has drained and the database is stable.

## Safety invariants

- Never delete or rewrite Pi subscription payments, payment intents, wallet
  balances, entitlements, or private financial entries to reclaim space.
- Never infer a successful database recovery from a dashboard status alone;
  require successful SQL connectivity and a clean recovery-state check.
- Do not re-enable the five-minute cron schedule merely because a single
  connection succeeds.
