select cron.schedule(
  'prune-pi-mainnet-chain-index',
  '*/5 * * * *',
  $job$
  DO $prune$
  BEGIN
    DELETE FROM public.pi_mainnet_transactions WHERE created_at < now() - interval '2 hours';
    DELETE FROM public.pi_mainnet_operations WHERE created_at < now() - interval '2 hours';
    DELETE FROM public.pi_mainnet_ledgers WHERE closed_at < now() - interval '2 hours';
    DELETE FROM public.pi_mainnet_analysis_snapshots WHERE created_at < now() - interval '7 days';
  END
  $prune$;
  $job$
);
