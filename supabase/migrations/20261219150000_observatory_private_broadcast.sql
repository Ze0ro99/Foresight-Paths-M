-- Private, aggregate-only Mainnet Observatory Broadcast.
-- Requires the prior Community/Pi OIDC identity migration and a trusted issuer.
-- This migration is source-only until separately approved and deployed.

do $prerequisites$
begin
  if pg_catalog.to_regclass('realtime.messages') is null then
    raise exception 'Realtime messages table is unavailable; refusing to configure Observatory Broadcast';
  end if;
  if pg_catalog.to_regprocedure('private.community_is_pi_identity()') is null then
    raise exception 'Apply and verify the Community Pi identity/OIDC prerequisite before Observatory Broadcast';
  end if;
end
$prerequisites$;

-- Subscribers must have a verified, short-lived Pi OIDC JWT and a trusted issuer.
-- There is intentionally no client INSERT policy on realtime.messages.
drop policy if exists observatory_private_broadcast_select on realtime.messages;
create policy observatory_private_broadcast_select
  on realtime.messages for select to authenticated
  using (
    extension = 'broadcast'
    and (select realtime.topic()) = 'observatory:aggregate:mainnet'
    and (select private.community_is_pi_identity())
  );

create or replace function private.publish_observatory_dataset_change(
  _source_id text,
  _dataset text,
  _changed_count bigint,
  _source_timestamp timestamptz,
  _max_ledger_sequence bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_observed_at timestamptz := pg_catalog.clock_timestamp();
  v_payload jsonb;
begin
  if _changed_count is null or _changed_count <= 0 then return; end if;
  if not (
    (_source_id = 'mainnet:news_items' and _dataset = 'news')
    or (_source_id = 'mainnet:hazard_events' and _dataset = 'hazards')
    or (_source_id = 'mainnet:pi_chain_operations' and _dataset = 'pi-chain-operations')
  ) then
    raise exception 'Unsupported Observatory Broadcast source';
  end if;

  v_payload := case
    when _dataset = 'pi-chain-operations' then pg_catalog.jsonb_build_object(
      'dataset', _dataset, 'changed_count', _changed_count,
      'max_ledger_sequence', _max_ledger_sequence::text
    )
    else pg_catalog.jsonb_build_object('dataset', _dataset, 'changed_count', _changed_count)
  end;

  perform realtime.send(
    pg_catalog.jsonb_build_object(
      'schema_version', 1,
      'event_id', pg_catalog.gen_random_uuid()::text,
      'source_id', _source_id,
      'event_type', 'observatory.dataset.changed',
      'observed_at', v_observed_at,
      'source_timestamp', _source_timestamp,
      'ingested_at', pg_catalog.clock_timestamp(),
      'sequence', pg_catalog.txid_current()::text,
      'payload', v_payload
    ),
    'observatory.dataset.changed',
    'observatory:aggregate:mainnet',
    true
  );
end
$function$;

revoke all on function private.publish_observatory_dataset_change(text, text, bigint, timestamptz, bigint)
  from public, anon, authenticated, service_role;

create or replace function private.broadcast_observatory_news_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_changed_count bigint;
  v_source_timestamp timestamptz;
begin
  select pg_catalog.count(*)::bigint, pg_catalog.max(published_at)
    into v_changed_count, v_source_timestamp
  from new_rows;
  perform private.publish_observatory_dataset_change(
    'mainnet:news_items', 'news', v_changed_count, v_source_timestamp, null
  );
  return null;
end
$function$;

create or replace function private.broadcast_observatory_hazard_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_changed_count bigint;
  v_source_timestamp timestamptz;
begin
  select pg_catalog.count(*)::bigint, pg_catalog.max(occurred_at)
    into v_changed_count, v_source_timestamp
  from new_rows;
  perform private.publish_observatory_dataset_change(
    'mainnet:hazard_events', 'hazards', v_changed_count, v_source_timestamp, null
  );
  return null;
end;
$function$;

create or replace function private.broadcast_observatory_pi_chain_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_changed_count bigint;
  v_source_timestamp timestamptz;
  v_max_ledger_sequence bigint;
begin
  select
    pg_catalog.count(*)::bigint,
    pg_catalog.max(created_at),
    pg_catalog.max(ledger_sequence)
  into v_changed_count, v_source_timestamp, v_max_ledger_sequence
  from new_rows;
  perform private.publish_observatory_dataset_change(
    'mainnet:pi_chain_operations', 'pi-chain-operations',
    v_changed_count, v_source_timestamp, v_max_ledger_sequence
  );
  return null;
end;
$function$;

revoke all on function private.broadcast_observatory_news_changes() from public, anon, authenticated, service_role;
revoke all on function private.broadcast_observatory_hazard_changes() from public, anon, authenticated, service_role;
revoke all on function private.broadcast_observatory_pi_chain_changes() from public, anon, authenticated, service_role;

drop trigger if exists observatory_news_broadcast_insert on public.news_items;
create trigger observatory_news_broadcast_insert
  after insert on public.news_items referencing new table as new_rows
  for each statement execute function private.broadcast_observatory_news_changes();
drop trigger if exists observatory_news_broadcast_update on public.news_items;
create trigger observatory_news_broadcast_update
  after update on public.news_items referencing new table as new_rows
  for each statement execute function private.broadcast_observatory_news_changes();

drop trigger if exists observatory_hazards_broadcast_insert on public.hazard_events;
create trigger observatory_hazards_broadcast_insert
  after insert on public.hazard_events referencing new table as new_rows
  for each statement execute function private.broadcast_observatory_hazard_changes();
drop trigger if exists observatory_hazards_broadcast_update on public.hazard_events;
create trigger observatory_hazards_broadcast_update
  after update on public.hazard_events referencing new table as new_rows
  for each statement execute function private.broadcast_observatory_hazard_changes();

drop trigger if exists observatory_pi_chain_broadcast_insert on public.pi_chain_operations;
create trigger observatory_pi_chain_broadcast_insert
  after insert on public.pi_chain_operations referencing new table as new_rows
  for each statement execute function private.broadcast_observatory_pi_chain_changes();
drop trigger if exists observatory_pi_chain_broadcast_update on public.pi_chain_operations;
create trigger observatory_pi_chain_broadcast_update
  after update on public.pi_chain_operations referencing new table as new_rows
  for each statement execute function private.broadcast_observatory_pi_chain_changes();

comment on policy observatory_private_broadcast_select on realtime.messages is
  'Private Mainnet Observatory aggregate Broadcast only; requires a trusted Pi OIDC identity and exposes no source rows.';
notify pgrst, 'reload schema';
