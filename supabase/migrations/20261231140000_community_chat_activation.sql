-- Community chat activation hardening.
-- Prerequisite: 20261218102831_pi_community_identity_core.sql (and the two
-- RLS performance follow-ups) must be applied first, and the Pi OIDC issuer
-- must be registered as a Supabase Third-Party Auth Custom OIDC provider.
-- This migration is idempotent and additive. It does NOT enable chat by
-- itself: without the OIDC provider registration and the server signing
-- key, no Pi identity can reach these tables (fail-closed).
--
-- Adds, server-side (never trusting the client):
--   * author display name taken from the signed JWT claim, not the request
--   * 2,000-character chat limit and control/bidi character rejection
--   * per-author rate limits (3 per 5s, 10 per minute; reports 20/hour)
--   * no self-reporting, forced initial moderation/report state
--   * author self-delete (soft remove + body blanking) via RPC
--   * one default public room so chat works immediately after activation

alter table public.community_messages
  add column if not exists author_username text
    check (author_username is null or pg_catalog.char_length(author_username) between 1 and 64);
alter table public.community_messages
  add column if not exists deleted_by_author boolean not null default false;

-- Allow a blanked body only for removed messages (self-delete / moderation).
alter table public.community_messages
  drop constraint if exists community_messages_original_body_check;
alter table public.community_messages
  add constraint community_messages_original_body_check check (
    (moderation_status = 'removed' and original_body = '')
    or pg_catalog.char_length(pg_catalog.btrim(original_body)) between 1 and 8000
  );

create index if not exists community_messages_author_created_idx
  on public.community_messages (author_id, created_at desc);
create index if not exists community_reports_reporter_created_idx
  on public.community_reports (reporter_id, created_at desc);

create or replace function private.community_message_insert_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_recent_minute integer;
  v_recent_burst integer;
begin
  if not private.community_is_pi_identity()
     or new.author_id is distinct from (select auth.jwt() ->> 'sub') then
    raise exception 'verified Pi identity required' using errcode = '42501';
  end if;

  -- Server-owned fields: the client cannot forge a display name, backdate
  -- a message, or insert it pre-hidden/pre-removed.
  new.author_username := nullif(
    pg_catalog.left(
      pg_catalog.btrim(coalesce((select auth.jwt() -> 'user_metadata' ->> 'username'), '')),
      64
    ),
    ''
  );
  new.moderation_status := 'visible';
  new.deleted_by_author := false;
  new.created_at := pg_catalog.now();
  new.original_body := pg_catalog.btrim(new.original_body);

  if pg_catalog.char_length(new.original_body) > 2000 then
    raise exception 'community_message_too_long' using errcode = '22023';
  end if;
  if new.original_body ~ E'[\\u0001-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\uFEFF]' then
    raise exception 'community_message_unsafe_characters' using errcode = '22023';
  end if;

  -- Serialize per author so concurrent inserts cannot race the counters.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('community_message:' || new.author_id)
  );
  select
    pg_catalog.count(*) filter (where created_at > pg_catalog.now() - interval '60 seconds'),
    pg_catalog.count(*) filter (where created_at > pg_catalog.now() - interval '5 seconds')
  into v_recent_minute, v_recent_burst
  from public.community_messages
  where author_id = new.author_id;
  if v_recent_burst >= 3 or v_recent_minute >= 10 then
    raise exception 'community_rate_limited' using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

drop trigger if exists community_messages_insert_guard on public.community_messages;
create trigger community_messages_insert_guard
  before insert on public.community_messages
  for each row execute function private.community_message_insert_guard();

create or replace function private.community_report_insert_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_message_author text;
  v_recent_reports integer;
begin
  if not private.community_is_pi_identity()
     or new.reporter_id is distinct from (select auth.jwt() ->> 'sub') then
    raise exception 'verified Pi identity required' using errcode = '42501';
  end if;

  select m.author_id into v_message_author
  from public.community_messages as m
  where m.id = new.message_id;
  if v_message_author is null then
    raise exception 'message not found' using errcode = 'P0002';
  end if;
  if v_message_author = new.reporter_id then
    raise exception 'community_cannot_report_own_message' using errcode = '22023';
  end if;

  new.status := 'open';
  new.created_at := pg_catalog.now();
  new.details := pg_catalog.left(coalesce(new.details, ''), 1000);

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('community_report:' || new.reporter_id)
  );
  select pg_catalog.count(*) into v_recent_reports
  from public.community_reports
  where reporter_id = new.reporter_id
    and created_at > pg_catalog.now() - interval '1 hour';
  if v_recent_reports >= 20 then
    raise exception 'community_rate_limited' using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

drop trigger if exists community_reports_insert_guard on public.community_reports;
create trigger community_reports_insert_guard
  before insert on public.community_reports
  for each row execute function private.community_report_insert_guard();

-- Author self-delete: soft-remove and blank the body. Reports and the
-- moderation audit trail keep referencing the row; nothing is hard-deleted.
create or replace function private.community_delete_own_message_core(_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor_id text;
  v_updated integer;
begin
  v_actor_id := (select auth.jwt() ->> 'sub');
  if not private.community_is_pi_identity() or v_actor_id is null then
    raise exception 'verified Pi identity required' using errcode = '42501';
  end if;

  update public.community_messages
    set moderation_status = 'removed',
        original_body = '',
        deleted_by_author = true
    where id = _message_id
      and author_id = v_actor_id
      and moderation_status = 'visible';
  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'message not found or not deletable by author'
      using errcode = 'P0002';
  end if;
end;
$function$;

create or replace function public.community_delete_own_message(_message_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  perform private.community_delete_own_message_core(_message_id);
end;
$function$;

revoke all on function private.community_message_insert_guard() from public, anon;
revoke all on function private.community_report_insert_guard() from public, anon;
revoke all on function private.community_delete_own_message_core(uuid) from public, anon;
revoke all on function public.community_delete_own_message(uuid) from public, anon;
grant execute on function private.community_delete_own_message_core(uuid) to authenticated;
grant execute on function public.community_delete_own_message(uuid) to authenticated;

-- One default public room so members can chat as soon as the OIDC bridge is
-- registered; moderators can rename/lock/archive it or add more rooms.
insert into public.community_rooms (slug, title, description, visibility, status, created_by)
values (
  'general',
  'General · العامة',
  'Pi-authenticated community discussion. Be respectful and source-aware.',
  'public',
  'open',
  'foresight-system'
)
on conflict (slug) do nothing;
