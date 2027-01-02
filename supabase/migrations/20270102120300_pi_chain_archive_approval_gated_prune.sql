-- Phase 33 hardening: database-owned approval + exact archive snapshot staging.
-- This migration changes no existing data and deletes no rows.
--
-- The previous 3-argument prune RPC is removed. Deletion now requires:
--   1. A manually inserted approval row created by the database owner
--      after #420 encrypted-backup restore verification and daily-aggregate
--      reconciliation have both been recorded.
--   2. Exact manifest/archive/encrypted-archive hashes and identity fingerprint.
--   3. A live database identity snapshot matching the manifest before the
--      first batch is staged.
--   4. Batch deletion only from the staged identity list. Rows backfilled
--      after staging can never be selected by a later batch.
--
-- No approval row is created by this migration. service_role cannot
-- read/write the approval or staging tables. The SQL Editor / DB owner
-- must create an approval row manually after evidence is checked.

create table if not exists public.pi_chain_archive_approvals (
  approval_id uuid primary key default pg_catalog.gen_random_uuid(),
  table_name text not null
    check (table_name in ('pi_chain_operations', 'pi_chain_transactions')),
  cutoff timestamptz not null,
  manifest_sha256 text not null
    check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  archive_sha256 text not null
    check (archive_sha256 ~ '^[0-9a-f]{64}$'),
  protected_copy_sha256 text not null
    check (protected_copy_sha256 ~ '^[0-9a-f]{64}
  archive_row_count bigint not null check (archive_row_count >= 0),
  identity_aggregate_sha256 text not null
    check (identity_aggregate_sha256 ~ '^[0-9a-f]{64}$'),
  backup_restore_verified_at timestamptz not null,
  aggregates_verified_at timestamptz not null,
  backup_restore_reference text not null
    check (pg_catalog.length(pg_catalog.btrim(backup_restore_reference)) between 8 and 500),
  aggregates_verification_reference text not null
    check (pg_catalog.length(pg_catalog.btrim(aggregates_verification_reference)) between 8 and 500),
  approved_by text not null
    check (pg_catalog.length(pg_catalog.btrim(approved_by)) between 2 and 120),
  approved_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null default (pg_catalog.now() + interval '24 hours'),
  staged_at timestamptz,
  completed_at timestamptz,
  deleted_rows bigint not null default 0 check (deleted_rows >= 0)
);

create table if not exists public.pi_chain_archive_approval_items (
  approval_id uuid not null
    references public.pi_chain_archive_approvals(approval_id),
  item_identity text not null,
  created_at timestamptz not null,
  primary key (approval_id, item_identity)
);

create index if not exists pi_chain_archive_approval_items_batch_idx
  on public.pi_chain_archive_approval_items (approval_id, created_at, item_identity);

alter table public.pi_chain_archive_approvals enable row level security;
alter table public.pi_chain_archive_approval_items enable row level security;

revoke all on table public.pi_chain_archive_approvals
  from public, anon, authenticated, service_role;
revoke all on table public.pi_chain_archive_approval_items
  from public, anon, authenticated, service_role;

-- Fail closed for old callers. An old script calling the 3-argument RPC
-- now receives function-not-found rather than retaining the old deletion path.
drop function if exists public.prune_pi_chain_archive_batch(text, timestamptz, integer);

create function public.prune_pi_chain_archive_batch(
  p_table text,
  p_cutoff timestamptz,
  p_limit integer,
  p_approval_id uuid,
  p_manifest_sha256 text,
  p_archive_sha256 text,
  p_protected_copy_sha256 text,
  p_identity_aggregate_sha256 text,
  p_archive_row_count bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_approval public.pi_chain_archive_approvals%rowtype;
  v_live_count bigint := 0;
  v_live_identity_sha256 text;
  v_selected text[];
  v_selected_count integer := 0;
  v_deleted bigint := 0;
  v_remaining bigint := 0;
  v_skipped bigint := 0;
begin
  -- Explicit NULL checks are required: SQL NOT IN returns NULL for NULL input.
  if p_table is null or p_table not in ('pi_chain_operations', 'pi_chain_transactions') then
    raise exception 'table is null or is not on the chain-archive allowlist';
  end if;
  if p_cutoff is null or p_cutoff > pg_catalog.now() - interval '30 days' then
    raise exception 'cutoff must be at least 30 days in the past';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'batch limit must be between 1 and 10000';
  end if;
  if p_approval_id is null then
    raise exception 'database-owner archive approval is required';
  end if;
  if p_manifest_sha256 is null or p_manifest_sha256 !~ '^[0-9a-f]{64}$'
    or p_archive_sha256 is null or p_archive_sha256 !~ '^[0-9a-f]{64}$'
    or p_protected_copy_sha256 is null or p_protected_copy_sha256 !~ '^[0-9a-f]{64}$'
    or p_protected_copy_sha256 is distinct from p_archive_sha256
    or p_identity_aggregate_sha256 is null or p_identity_aggregate_sha256 !~ '^[0-9a-f]{64}$'
    or p_archive_row_count is null or p_archive_row_count < 0 then
    raise exception 'manifest/archive proof fields are invalid';
  end if;

  perform pg_catalog.set_config('statement_timeout', '120000', true);
  perform pg_catalog.set_config('lock_timeout', '5000', true);

  -- Serialize all batches for this approval; approval rows are not readable
  -- or writable directly by service_role.
  select *
    into v_approval
    from public.pi_chain_archive_approvals a
   where a.approval_id = p_approval_id
   for update;

  if not found then
    raise exception 'archive approval not found';
  end if;
  if v_approval.table_name is distinct from p_table
    or v_approval.cutoff is distinct from p_cutoff
    or v_approval.manifest_sha256 is distinct from p_manifest_sha256
    or v_approval.archive_sha256 is distinct from p_archive_sha256
    or v_approval.protected_copy_sha256 is distinct from p_protected_copy_sha256
    or v_approval.identity_aggregate_sha256 is distinct from p_identity_aggregate_sha256
    or v_approval.archive_row_count is distinct from p_archive_row_count then
    raise exception 'request does not match the database-owner-approved archive manifest';
  end if;
  if v_approval.backup_restore_verified_at is null
    or v_approval.aggregates_verified_at is null
    or pg_catalog.length(pg_catalog.btrim(v_approval.backup_restore_reference)) < 8
    or pg_catalog.length(pg_catalog.btrim(v_approval.aggregates_verification_reference)) < 8
    or pg_catalog.length(pg_catalog.btrim(v_approval.approved_by)) < 2
    or v_approval.backup_restore_verified_at > v_approval.approved_at
    or v_approval.aggregates_verified_at > v_approval.approved_at then
    raise exception 'backup restore and aggregate verification evidence are incomplete';
  end if;
  if v_approval.approved_at > pg_catalog.now()
    or v_approval.expires_at <= pg_catalog.now()
    or v_approval.expires_at > v_approval.approved_at + interval '24 hours' then
    raise exception 'archive approval is future-dated, expired, or exceeds the 24-hour approval window';
  end if;
  if v_approval.approved_at > pg_catalog.now()
    or v_approval.expires_at <= pg_catalog.now()
    or v_approval.expires_at > v_approval.approved_at + interval '24 hours' then
    raise exception 'archive approval is future-dated, expired, or exceeds the 24-hour approval window';
  end if;
  if v_approval.completed_at is not null then
    raise exception 'archive approval is already completed';
  end if;

  -- First call only: compare the complete live identity set with the
  -- archive manifest before staging anything. IDs are ASCII numeric
  -- strings / lowercase hashes, so C collation matches JS default sort.
  if v_approval.staged_at is null then
    if p_table = 'pi_chain_operations' then
      select
        pg_catalog.count(*),
        pg_catalog.encode(
          extensions.digest(
            pg_catalog.convert_to(
              coalesce(
                pg_catalog.string_agg(x.item_identity, E'\n' order by x.item_identity collate "C"),
                ''
              ),
              'UTF8'
            ),
            'sha256'
          ),
          'hex'
        )
        into v_live_count, v_live_identity_sha256
        from (
          select o.id::text as item_identity
            from public.pi_chain_operations o
           where o.created_at < p_cutoff
        ) x;
    else
      select
        pg_catalog.count(*),
        pg_catalog.encode(
          extensions.digest(
            pg_catalog.convert_to(
              coalesce(
                pg_catalog.string_agg(x.item_identity, E'\n' order by x.item_identity collate "C"),
                ''
              ),
              'UTF8'
            ),
            'sha256'
          ),
          'hex'
        )
        into v_live_count, v_live_identity_sha256
        from (
          select t.hash::text as item_identity
            from public.pi_chain_transactions t
           where t.created_at < p_cutoff
        ) x;
    end if;

    if v_live_count <> v_approval.archive_row_count
      or v_live_identity_sha256 is distinct from v_approval.identity_aggregate_sha256 then
      raise exception 'live raw identity snapshot does not exactly match the approved archive manifest';
    end if;

    -- Stage only identities from the verified snapshot that are not
    -- referenced by any Pi payment receipt. Later backfilled rows cannot
    -- enter this list, even if their created_at is older than the cutoff.
    if p_table = 'pi_chain_operations' then
      insert into public.pi_chain_archive_approval_items (
        approval_id, item_identity, created_at
      )
      select p_approval_id, o.id::text, o.created_at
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
         );
    else
      insert into public.pi_chain_archive_approval_items (
        approval_id, item_identity, created_at
      )
      select p_approval_id, t.hash::text, t.created_at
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
         );
    end if;

    update public.pi_chain_archive_approvals
       set staged_at = pg_catalog.now()
     where approval_id = p_approval_id;
  end if;

  select pg_catalog.array_agg(batch.item_identity)
    into v_selected
    from (
      select item_identity
        from public.pi_chain_archive_approval_items
       where approval_id = p_approval_id
       order by created_at, item_identity
       limit p_limit
       for update
    ) batch;

  v_selected_count := coalesce(pg_catalog.cardinality(v_selected), 0);

  if v_selected_count > 0 then
    if p_table = 'pi_chain_operations' then
      delete from public.pi_chain_operations o
       using pg_catalog.unnest(v_selected) as selected(item_identity)
       where o.id::text = selected.item_identity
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
         );
    else
      delete from public.pi_chain_transactions t
       using pg_catalog.unnest(v_selected) as selected(item_identity)
       where t.hash::text = selected.item_identity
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
         );
    end if;
    get diagnostics v_deleted = row_count;

    -- Remove the selected staging entries regardless of deletion outcome:
    -- a newly payment-referenced row is retained, and won't be retried.
    delete from public.pi_chain_archive_approval_items
     where approval_id = p_approval_id
       and item_identity = any(v_selected);
  end if;

  select pg_catalog.count(*)
    into v_remaining
    from public.pi_chain_archive_approval_items
   where approval_id = p_approval_id;

  v_skipped := v_selected_count - v_deleted;

  update public.pi_chain_archive_approvals
     set deleted_rows = deleted_rows + v_deleted,
         completed_at = case
           when v_remaining = 0 then coalesce(completed_at, pg_catalog.now())
           else null
         end
   where approval_id = p_approval_id;

  return pg_catalog.jsonb_build_object(
    'table', p_table,
    'cutoff', p_cutoff,
    'deleted', v_deleted,
    'skipped_or_missing', v_skipped,
    'remaining', v_remaining,
    'batch_limit', p_limit,
    'completed', v_remaining = 0
  );
end;
$function$;

revoke all on function public.prune_pi_chain_archive_batch(
  text, timestamptz, integer, uuid, text, text, text, text, bigint
) from public, anon, authenticated;

grant execute on function public.prune_pi_chain_archive_batch(
  text, timestamptz, integer, uuid, text, text, text, text, bigint
) to service_role;

comment on table public.pi_chain_archive_approvals is
  'Database-owner-only approvals for exact Pi chain archive manifests; service_role cannot create or read approvals.';
comment on table public.pi_chain_archive_approval_items is
  'Private, temporary identities staged only after an approved archive exactly matches the live raw identity snapshot.';
comment on function public.prune_pi_chain_archive_batch(
  text, timestamptz, integer, uuid, text, text, text, text, bigint
) is
  'Owner-approved bounded archive prune. Requires exact manifest hashes, verified backup/aggregate references, and deletes only staged archived identities.';


notify pgrst, 'reload schema';
)
    check (protected_copy_sha256 = archive_sha256),
  archive_row_count bigint not null check (archive_row_count >= 0),
  identity_aggregate_sha256 text not null
    check (identity_aggregate_sha256 ~ '^[0-9a-f]{64}$'),
  backup_restore_verified_at timestamptz not null,
  aggregates_verified_at timestamptz not null,
  backup_restore_reference text not null
    check (pg_catalog.length(pg_catalog.btrim(backup_restore_reference)) between 8 and 500),
  aggregates_verification_reference text not null
    check (pg_catalog.length(pg_catalog.btrim(aggregates_verification_reference)) between 8 and 500),
  approved_by text not null
    check (pg_catalog.length(pg_catalog.btrim(approved_by)) between 2 and 120),
  approved_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null default (pg_catalog.now() + interval '24 hours'),
  staged_at timestamptz,
  completed_at timestamptz,
  deleted_rows bigint not null default 0 check (deleted_rows >= 0)
);

create table if not exists public.pi_chain_archive_approval_items (
  approval_id uuid not null
    references public.pi_chain_archive_approvals(approval_id),
  item_identity text not null,
  created_at timestamptz not null,
  primary key (approval_id, item_identity)
);

create index if not exists pi_chain_archive_approval_items_batch_idx
  on public.pi_chain_archive_approval_items (approval_id, created_at, item_identity);

alter table public.pi_chain_archive_approvals enable row level security;
alter table public.pi_chain_archive_approval_items enable row level security;

revoke all on table public.pi_chain_archive_approvals
  from public, anon, authenticated, service_role;
revoke all on table public.pi_chain_archive_approval_items
  from public, anon, authenticated, service_role;

-- Fail closed for old callers. An old script calling the 3-argument RPC
-- now receives function-not-found rather than retaining the old deletion path.
drop function if exists public.prune_pi_chain_archive_batch(text, timestamptz, integer);

create function public.prune_pi_chain_archive_batch(
  p_table text,
  p_cutoff timestamptz,
  p_limit integer,
  p_approval_id uuid,
  p_manifest_sha256 text,
  p_archive_sha256 text,
  p_protected_copy_sha256 text,
  p_identity_aggregate_sha256 text,
  p_archive_row_count bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_approval public.pi_chain_archive_approvals%rowtype;
  v_live_count bigint := 0;
  v_live_identity_sha256 text;
  v_selected text[];
  v_selected_count integer := 0;
  v_deleted bigint := 0;
  v_remaining bigint := 0;
  v_skipped bigint := 0;
begin
  -- Explicit NULL checks are required: SQL NOT IN returns NULL for NULL input.
  if p_table is null or p_table not in ('pi_chain_operations', 'pi_chain_transactions') then
    raise exception 'table is null or is not on the chain-archive allowlist';
  end if;
  if p_cutoff is null or p_cutoff > pg_catalog.now() - interval '30 days' then
    raise exception 'cutoff must be at least 30 days in the past';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'batch limit must be between 1 and 10000';
  end if;
  if p_approval_id is null then
    raise exception 'database-owner archive approval is required';
  end if;
  if p_manifest_sha256 is null or p_manifest_sha256 !~ '^[0-9a-f]{64}$'
    or p_archive_sha256 is null or p_archive_sha256 !~ '^[0-9a-f]{64}$'
    or p_protected_copy_sha256 is null or p_protected_copy_sha256 !~ '^[0-9a-f]{64}$'
    or p_identity_aggregate_sha256 is null or p_identity_aggregate_sha256 !~ '^[0-9a-f]{64}$'
    or p_archive_row_count is null or p_archive_row_count < 0 then
    raise exception 'manifest/archive proof fields are invalid';
  end if;

  perform pg_catalog.set_config('statement_timeout', '120000', true);
  perform pg_catalog.set_config('lock_timeout', '5000', true);

  -- Serialize all batches for this approval; approval rows are not readable
  -- or writable directly by service_role.
  select *
    into v_approval
    from public.pi_chain_archive_approvals a
   where a.approval_id = p_approval_id
   for update;

  if not found then
    raise exception 'archive approval not found';
  end if;
  if v_approval.table_name is distinct from p_table
    or v_approval.cutoff is distinct from p_cutoff
    or v_approval.manifest_sha256 is distinct from p_manifest_sha256
    or v_approval.archive_sha256 is distinct from p_archive_sha256
    or v_approval.protected_copy_sha256 is distinct from p_protected_copy_sha256
    or v_approval.identity_aggregate_sha256 is distinct from p_identity_aggregate_sha256
    or v_approval.archive_row_count is distinct from p_archive_row_count then
    raise exception 'request does not match the database-owner-approved archive manifest';
  end if;
  if v_approval.backup_restore_verified_at is null
    or v_approval.aggregates_verified_at is null
    or pg_catalog.length(pg_catalog.btrim(v_approval.backup_restore_reference)) < 8
    or pg_catalog.length(pg_catalog.btrim(v_approval.aggregates_verification_reference)) < 8
    or pg_catalog.length(pg_catalog.btrim(v_approval.approved_by)) < 2
    or v_approval.backup_restore_verified_at > v_approval.approved_at
    or v_approval.aggregates_verified_at > v_approval.approved_at then
    raise exception 'backup restore and aggregate verification evidence are incomplete';
  end if;
  if v_approval.approved_at > pg_catalog.now()
    or v_approval.expires_at <= pg_catalog.now()
    or v_approval.expires_at > v_approval.approved_at + interval '24 hours' then
    raise exception 'archive approval is future-dated, expired, or exceeds the 24-hour approval window';
  end if;
  if v_approval.completed_at is not null then
    raise exception 'archive approval is already completed';
  end if;

  -- First call only: compare the complete live identity set with the
  -- archive manifest before staging anything. IDs are ASCII numeric
  -- strings / lowercase hashes, so C collation matches JS default sort.
  if v_approval.staged_at is null then
    if p_table = 'pi_chain_operations' then
      select
        pg_catalog.count(*),
        pg_catalog.encode(
          extensions.digest(
            pg_catalog.convert_to(
              coalesce(
                pg_catalog.string_agg(x.item_identity, E'\n' order by x.item_identity collate "C"),
                ''
              ),
              'UTF8'
            ),
            'sha256'
          ),
          'hex'
        )
        into v_live_count, v_live_identity_sha256
        from (
          select o.id::text as item_identity
            from public.pi_chain_operations o
           where o.created_at < p_cutoff
        ) x;
    else
      select
        pg_catalog.count(*),
        pg_catalog.encode(
          extensions.digest(
            pg_catalog.convert_to(
              coalesce(
                pg_catalog.string_agg(x.item_identity, E'\n' order by x.item_identity collate "C"),
                ''
              ),
              'UTF8'
            ),
            'sha256'
          ),
          'hex'
        )
        into v_live_count, v_live_identity_sha256
        from (
          select t.hash::text as item_identity
            from public.pi_chain_transactions t
           where t.created_at < p_cutoff
        ) x;
    end if;

    if v_live_count <> v_approval.archive_row_count
      or v_live_identity_sha256 is distinct from v_approval.identity_aggregate_sha256 then
      raise exception 'live raw identity snapshot does not exactly match the approved archive manifest';
    end if;

    -- Stage only identities from the verified snapshot that are not
    -- referenced by any Pi payment receipt. Later backfilled rows cannot
    -- enter this list, even if their created_at is older than the cutoff.
    if p_table = 'pi_chain_operations' then
      insert into public.pi_chain_archive_approval_items (
        approval_id, item_identity, created_at
      )
      select p_approval_id, o.id::text, o.created_at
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
         );
    else
      insert into public.pi_chain_archive_approval_items (
        approval_id, item_identity, created_at
      )
      select p_approval_id, t.hash::text, t.created_at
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
         );
    end if;

    update public.pi_chain_archive_approvals
       set staged_at = pg_catalog.now()
     where approval_id = p_approval_id;
  end if;

  select pg_catalog.array_agg(batch.item_identity)
    into v_selected
    from (
      select item_identity
        from public.pi_chain_archive_approval_items
       where approval_id = p_approval_id
       order by created_at, item_identity
       limit p_limit
       for update
    ) batch;

  v_selected_count := coalesce(pg_catalog.cardinality(v_selected), 0);

  if v_selected_count > 0 then
    if p_table = 'pi_chain_operations' then
      delete from public.pi_chain_operations o
       using pg_catalog.unnest(v_selected) as selected(item_identity)
       where o.id::text = selected.item_identity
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
         );
    else
      delete from public.pi_chain_transactions t
       using pg_catalog.unnest(v_selected) as selected(item_identity)
       where t.hash::text = selected.item_identity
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
         );
    end if;
    get diagnostics v_deleted = row_count;

    -- Remove the selected staging entries regardless of deletion outcome:
    -- a newly payment-referenced row is retained, and won't be retried.
    delete from public.pi_chain_archive_approval_items
     where approval_id = p_approval_id
       and item_identity = any(v_selected);
  end if;

  select pg_catalog.count(*)
    into v_remaining
    from public.pi_chain_archive_approval_items
   where approval_id = p_approval_id;

  v_skipped := v_selected_count - v_deleted;

  update public.pi_chain_archive_approvals
     set deleted_rows = deleted_rows + v_deleted,
         completed_at = case
           when v_remaining = 0 then coalesce(completed_at, pg_catalog.now())
           else null
         end
   where approval_id = p_approval_id;

  return pg_catalog.jsonb_build_object(
    'table', p_table,
    'cutoff', p_cutoff,
    'deleted', v_deleted,
    'skipped_or_missing', v_skipped,
    'remaining', v_remaining,
    'batch_limit', p_limit,
    'completed', v_remaining = 0
  );
end;
$function$;

revoke all on function public.prune_pi_chain_archive_batch(
  text, timestamptz, integer, uuid, text, text, text, text, bigint
) from public, anon, authenticated;

grant execute on function public.prune_pi_chain_archive_batch(
  text, timestamptz, integer, uuid, text, text, text, text, bigint
) to service_role;

comment on table public.pi_chain_archive_approvals is
  'Database-owner-only approvals for exact Pi chain archive manifests; service_role cannot create or read approvals.';
comment on table public.pi_chain_archive_approval_items is
  'Private, temporary identities staged only after an approved archive exactly matches the live raw identity snapshot.';
comment on function public.prune_pi_chain_archive_batch(
  text, timestamptz, integer, uuid, text, text, text, text, bigint
) is
  'Owner-approved bounded archive prune. Requires exact manifest hashes, verified backup/aggregate references, and deletes only staged archived identities.';


notify pgrst, 'reload schema';
