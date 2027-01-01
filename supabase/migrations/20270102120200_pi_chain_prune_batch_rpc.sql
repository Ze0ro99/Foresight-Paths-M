-- Storage plan 2027-01-02 (option A): one bounded, allowlisted prune RPC
-- used by scripts/pi-chain-archive-prune.mjs AFTER an encrypted archive
-- manifest is verified and the #420 backup/restore gate has passed.
--
-- Hard guards enforced in SQL (not just in the script):
--   * table allowlist: pi_chain_operations / pi_chain_transactions ONLY.
--     Payment, subscription, entitlement, wallet and user tables can
--     never be named here; any other value raises.
--   * cutoff must be at least 30 days in the past (raw window retained).
--   * batch size 1..10000 rows, short statement/lock timeouts, no cascading deletes.
--   * rows whose transaction hash is referenced by a Pi payment record
--     (subscription payments, subscription payment intents, service
--     payment intents) are NEVER deleted, at any age, so receipt
--     provenance stays verifiable forever.
--   * service_role only; anon/authenticated/public get nothing.
--
-- This migration deletes nothing by itself.

create or replace function public.prune_pi_chain_archive_batch(
  p_table text,
  p_cutoff timestamptz,
  p_limit integer default 5000
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_deleted bigint := 0;
begin
  if p_table not in ('pi_chain_operations', 'pi_chain_transactions') then
    raise exception 'table % is not on the chain-archive allowlist', p_table;
  end if;
  if p_cutoff is null or p_cutoff > pg_catalog.now() - interval '30 days' then
    raise exception 'cutoff must be at least 30 days in the past';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'batch limit must be between 1 and 10000';
  end if;

  perform pg_catalog.set_config('statement_timeout', '30000', true);
  perform pg_catalog.set_config('lock_timeout', '5000', true);

  if p_table = 'pi_chain_operations' then
    with candidates as (
      select o.ctid
      from public.pi_chain_operations o
      where o.created_at < p_cutoff
        and not exists (
          select 1 from public.pi_subscription_payments p
          where p.txid is not null
            and pg_catalog.lower(p.txid) = pg_catalog.lower(o.transaction_hash)
        )
        and not exists (
          select 1 from public.pi_subscription_payment_intents i
          where i.txid is not null
            and pg_catalog.lower(i.txid) = pg_catalog.lower(o.transaction_hash)
        )
        and not exists (
          select 1 from public.pi_service_payment_intents s
          where s.txid is not null
            and pg_catalog.lower(s.txid) = pg_catalog.lower(o.transaction_hash)
        )
      order by o.created_at
      limit p_limit
      for update skip locked
    )
    delete from public.pi_chain_operations o
    using candidates c
    where o.ctid = c.ctid;
  else
    with candidates as (
      select t.ctid
      from public.pi_chain_transactions t
      where t.created_at < p_cutoff
        and not exists (
          select 1 from public.pi_subscription_payments p
          where p.txid is not null
            and pg_catalog.lower(p.txid) = pg_catalog.lower(t.hash)
        )
        and not exists (
          select 1 from public.pi_subscription_payment_intents i
          where i.txid is not null
            and pg_catalog.lower(i.txid) = pg_catalog.lower(t.hash)
        )
        and not exists (
          select 1 from public.pi_service_payment_intents s
          where s.txid is not null
            and pg_catalog.lower(s.txid) = pg_catalog.lower(t.hash)
        )
      order by t.created_at
      limit p_limit
      for update skip locked
    )
    delete from public.pi_chain_transactions t
    using candidates c
    where t.ctid = c.ctid;
  end if;
  get diagnostics v_deleted = row_count;

  return pg_catalog.jsonb_build_object(
    'table', p_table,
    'cutoff', p_cutoff,
    'deleted', v_deleted,
    'batch_limit', p_limit
  );
end;
$function$;

revoke all on function public.prune_pi_chain_archive_batch(text, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.prune_pi_chain_archive_batch(text, timestamptz, integer)
  to service_role;

comment on function public.prune_pi_chain_archive_batch(text, timestamptz, integer) is
  'Bounded allowlisted deletion of archived raw Pi chain rows older than 30 days; payment-referenced hashes are always preserved. service_role only.';
