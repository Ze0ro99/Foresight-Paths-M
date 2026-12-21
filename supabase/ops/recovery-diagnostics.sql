-- Read-only Supabase Mainnet recovery diagnostics.
-- No rows, indexes, policies, cron jobs, or database settings are changed.

\echo '=== PostgreSQL connection and database size ==='
SELECT
  now() AS database_time_utc,
  current_database() AS database_name,
  version() AS postgres_version,
  pg_is_in_recovery() AS in_recovery,
  current_setting('transaction_read_only') AS transaction_read_only,
  pg_size_pretty(pg_database_size(current_database())) AS database_size;

\echo '=== WAL directory size ==='
SELECT pg_size_pretty(COALESCE(sum(size), 0)::bigint) AS wal_directory_size
FROM pg_ls_waldir();

\echo '=== Replication slot retention ==='
SELECT
  slot_name,
  slot_type,
  active,
  restart_lsn,
  confirmed_flush_lsn,
  CASE
    WHEN restart_lsn IS NULL THEN NULL
    ELSE pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)::bigint)
  END AS retained_wal_estimate
FROM pg_replication_slots
ORDER BY slot_name;

\echo '=== Largest application tables and dead tuple estimates ==='
SELECT
  schemaname,
  relname AS table_name,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
  n_live_tup AS estimated_live_rows,
  n_dead_tup AS estimated_dead_rows,
  last_autovacuum,
  last_autoanalyze
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 30;

\echo '=== Mainnet subscription and financial table estimates ==='
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  COALESCE(s.n_live_tup, c.reltuples::bigint, 0) AS estimated_rows,
  pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
WHERE c.relkind IN ('r', 'p')
  AND (n.nspname, c.relname) IN (
    ('public', 'pi_subscription_payments'),
    ('public', 'pi_subscription_entitlements'),
    ('public', 'pi_subscription_payment_intents'),
    ('public', 'pi_chain_operations'),
    ('public', 'pi_chain_transactions'),
    ('public', 'pi_chain_ledgers'),
    ('public', 'user_wallets'),
    ('private', 'pi_financial_transactions'),
    ('private', 'pi_financial_entries'),
    ('private', 'pi_financial_accounts'),
    ('public', 'user_obsidian_vaults')
  )
ORDER BY n.nspname, c.relname;

\echo '=== Retention cron job state (read only) ==='
SELECT jobid, jobname, schedule, active, command
FROM cron.job
WHERE jobname ILIKE '%retention%'
   OR command ILIKE '%prune_operational_chain_window%'
ORDER BY jobname, jobid;

\echo '=== Supabase Auth and Storage catalogue counts ==='
SELECT
  COALESCE((SELECT n_live_tup FROM pg_stat_user_tables WHERE relid = 'auth.users'::regclass), 0) AS estimated_auth_user_count,
  (SELECT count(*) FROM storage.buckets) AS storage_bucket_count,
  COALESCE((SELECT n_live_tup FROM pg_stat_user_tables WHERE relid = 'storage.objects'::regclass), 0) AS estimated_storage_object_count;

\echo '=== Storage bucket policies ==='
SELECT schemaname, tablename, policyname, roles, cmd
FROM pg_policies
WHERE schemaname = 'storage'
ORDER BY tablename, policyname;

\echo '=== Public/private RLS coverage ==='
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced,
  count(p.policyname) AS policy_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_policies p
  ON p.schemaname = n.nspname
 AND p.tablename = c.relname
WHERE c.relkind IN ('r', 'p')
  AND n.nspname IN ('public', 'private')
GROUP BY n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity
ORDER BY n.nspname, c.relname;
