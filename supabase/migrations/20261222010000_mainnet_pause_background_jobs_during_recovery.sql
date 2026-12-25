-- Temporarily stop project-owned recurring refresh/indexing while Mainnet
-- PostgreSQL is recovering from repeated WAL disk-full failures.
--
-- This changes only pg_cron scheduling metadata. It does not delete rows,
-- alter tables, truncate history, vacuum, or change Pi payment/entitlement data.
-- Apply only after PostgreSQL accepts SQL connections again.
--
-- Resume selected schedules later through a separately reviewed migration
-- after disk headroom, database size, cron.job_run_details and sync state
-- have been checked.

do $pause_background_jobs$
declare
  v_jobid bigint;
begin
  if to_regclass('cron.job') is null then
    raise notice 'pg_cron job catalog is unavailable; no schedules changed.';
    return;
  end if;

  for v_jobid in
    select jobid
    from cron.job
    where jobname = any (array[
      'pi-mainnet-chain-indexer',
      'pi-mainnet-public-24h-overview-refresh',
      'foresight-mainnet-news-refresh',
      'foresight-mainnet-cisa-kev-refresh',
      'foresight-mainnet-hazard-refresh',
      'prune-mainnet-operational-chain-window',
      'prune-pi-user-analysis-history'
    ])
  loop
    perform cron.unschedule(v_jobid);
  end loop;
end
$pause_background_jobs$;
