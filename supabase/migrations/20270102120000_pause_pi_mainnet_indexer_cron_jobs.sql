-- Storage plan 2027-01-02 (option A, approved by Ka): stop raw Pi Mainnet
-- chain ingestion into Supabase. Horizon is the source of truth and the
-- observatory now reads it directly; Supabase keeps only a bounded recent
-- window plus small daily aggregates.
--
-- SURGICAL SCOPE: this migration ONLY unschedules the two chain-ingestion
-- cron jobs named below. It deletes no rows, drops nothing, and touches no
-- payment, subscription, entitlement, or user table or job. Apply it on
-- its own (never as part of a blanket db push) after Ka's go-ahead.
--
-- Reversible: re-schedule the same job names/commands from
-- 20261207230000_pi_mainnet_chain_indexer.sql and
-- 20261213023021_pi_mainnet_snapshot_private_api_schema.sql, and set
-- PI_MAINNET_INDEXER_WRITES_ENABLED=true on the Edge function. The stored
-- paging-token watermark in pi_chain_sync_state is left untouched, so a
-- later resume continues from the watermark instead of re-ingesting
-- history from zero.

do $pause$
declare
  v_job_name text;
  v_job_id bigint;
begin
  if to_regclass('cron.job') is null then
    raise notice 'pg_cron not present; nothing to unschedule';
    return;
  end if;

  foreach v_job_name in array array[
    'pi-mainnet-chain-indexer',
    'pi-mainnet-public-24h-overview-refresh'
  ]
  loop
    select jobid into v_job_id from cron.job where jobname = v_job_name;
    if v_job_id is not null then
      perform cron.unschedule(v_job_id);
      raise notice 'unscheduled cron job % (id %)', v_job_name, v_job_id;
    else
      raise notice 'cron job % not scheduled; already paused', v_job_name;
    end if;
    v_job_id := null;
  end loop;
end;
$pause$;
