-- Keep pg_cron telemetry bounded without coupling it to Pi-chain retention.
-- Applied to Production as migration 20261228155723.
-- This job only expires old pg_cron run-detail rows, in a bounded daily batch.
-- It never touches application tables, Pi events, payments, wallets, or ledgers.

do $cron_history_job$
declare
  v_jobid bigint;
begin
  if pg_catalog.to_regclass('cron.job') is null then
    return;
  end if;

  for v_jobid in
    select jobid
    from cron.job
    where jobname = 'prune-mainnet-cron-history-small-batch'
  loop
    perform cron.unschedule(v_jobid);
  end loop;

  perform cron.schedule(
    'prune-mainnet-cron-history-small-batch',
    '29 3 * * *',
    $command$
      with candidates as (
        select d.ctid
        from cron.job_run_details d
        where d.start_time < pg_catalog.now() - interval '7 days'
        order by d.start_time
        limit 5000
        for update skip locked
      )
      delete from cron.job_run_details d
      using candidates c
      where d.ctid = c.ctid;
    $command$
  );
end
$cron_history_job$;
