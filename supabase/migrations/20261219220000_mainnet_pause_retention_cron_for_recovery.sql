-- Recovery guard: stop the five-minute retention cron job until
-- PostgreSQL Mainnet health and remaining backlog are independently verified.
-- This migration changes only pg_cron scheduling metadata. It does not invoke
-- the retention function and does not modify application or financial rows.

do $pause_retention$
declare
  v_jobid bigint;
begin
  for v_jobid in
    select jobid
    from cron.job
    where jobname = 'prune-mainnet-operational-chain-window'
  loop
    perform cron.unschedule(v_jobid);
  end loop;
end
$pause_retention$;
