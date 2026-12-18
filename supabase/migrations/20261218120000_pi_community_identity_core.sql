-- Foresight Community Pi identity bridge.
-- The OIDC subject is the verified Pi UID (text), not auth.uid() (UUID).
-- This migration is additive to Mainnet and safely upgrades the empty Dev-only
-- community schema created by the earlier prototype migrations.
--
-- Do not apply to Mainnet until the issuer is registered as a Supabase
-- Third-Party Auth Custom OIDC provider and Dev RLS/Realtime tests pass.

create schema if not exists private;

create table if not exists private.community_trusted_issuers (
  issuer text primary key,
  enabled boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  constraint community_trusted_issuers_https_check check (
    issuer ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$'
  )
);

alter table private.community_trusted_issuers enable row level security;
revoke all on table private.community_trusted_issuers
  from public, anon, authenticated, service_role;

insert into private.community_trusted_issuers (issuer, enabled)
values ('https://foresight-paths-mainnet.vercel.app', true)
on conflict (issuer) do update
set enabled = excluded.enabled;

create table if not exists public.community_rooms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 100),
  description text not null default ''
    check (pg_catalog.char_length(description) <= 500),
  visibility text not null default 'public'
    check (visibility in ('public', 'private')),
  status text not null default 'open'
    check (status in ('open', 'locked', 'archived')),
  created_by text not null,
  created_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.community_room_members (
  room_id uuid not null references public.community_rooms(id) on delete cascade,
  user_id text not null,
  role text not null default 'member'
    check (role in ('owner', 'moderator', 'member')),
  status text not null default 'active'
    check (status in ('invited', 'active', 'muted', 'banned')),
  joined_at timestamptz not null default pg_catalog.now(),
  primary key (room_id, user_id)
);

create table if not exists public.community_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.community_rooms(id) on delete cascade,
  author_id text not null,
  original_body text not null
    check (pg_catalog.char_length(pg_catalog.btrim(original_body)) between 1 and 8000),
  original_locale text not null default 'und'
    check (original_locale = 'und' or original_locale ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  translation_consent boolean not null default false,
  moderation_status text not null default 'visible'
    check (moderation_status in ('visible', 'hidden', 'removed')),
  created_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.community_messages(id) on delete cascade,
  reporter_id text not null,
  reason text not null
    check (reason in ('spam', 'harassment', 'hate', 'sexual_content', 'violence', 'fraud', 'other')),
  details text not null default ''
    check (pg_catalog.char_length(details) <= 1000),
  status text not null default 'open'
    check (status in ('open', 'in_review', 'resolved', 'dismissed')),
  created_at timestamptz not null default pg_catalog.now(),
  unique (message_id, reporter_id)
);

create table if not exists public.community_moderation_events (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.community_messages(id) on delete restrict,
  room_id uuid not null references public.community_rooms(id) on delete restrict,
  actor_id text not null,
  action text not null check (action in ('hide', 'restore', 'remove')),
  reason text not null default ''
    check (pg_catalog.char_length(reason) <= 500),
  created_at timestamptz not null default pg_catalog.now()
);

-- The previous Dev prototype used UUID references to auth.users. Pi UIDs are
-- stable opaque text subjects, so remove those FK dependencies and convert the
-- five actor/owner columns without changing the room/message UUID relationships.
-- Drop every prototype policy and the policy-backed helpers before changing
-- the identity-column types. This avoids PostgreSQL dependency errors while
-- keeping the whole migration transactional.
do $drop_community_policies$
declare
  v_policy record;
begin
  for v_policy in
    select schemaname, tablename, policyname
    from pg_catalog.pg_policies
    where (
      schemaname = 'public'
      and tablename in (
        'community_rooms',
        'community_room_members',
        'community_messages',
        'community_reports',
        'community_moderation_events'
      )
    ) or (
      schemaname = 'realtime'
      and tablename = 'messages'
      and policyname like 'community_%'
    )
  loop
    execute pg_catalog.format(
      'drop policy if exists %I on %I.%I',
      v_policy.policyname,
      v_policy.schemaname,
      v_policy.tablename
    );
  end loop;
end
$drop_community_policies$;

drop function if exists public.community_is_room_member(uuid);
drop function if exists public.community_can_read_room(uuid);
drop function if exists public.community_can_post(uuid);
drop function if exists public.community_is_moderator();
drop function if exists public.community_moderate_message(uuid, text, text);
drop function if exists private.community_is_room_member(uuid);
drop function if exists private.community_can_read_room(uuid);
drop function if exists private.community_can_post(uuid);
drop function if exists private.community_is_moderator();
drop function if exists private.community_moderate_message_core(uuid, text, text);

alter table public.community_rooms
  drop constraint if exists community_rooms_created_by_fkey;
alter table public.community_room_members
  drop constraint if exists community_room_members_user_id_fkey;
alter table public.community_messages
  drop constraint if exists community_messages_author_id_fkey;
alter table public.community_reports
  drop constraint if exists community_reports_reporter_id_fkey;
alter table public.community_moderation_events
  drop constraint if exists community_moderation_events_actor_id_fkey;

alter table public.community_rooms
  alter column created_by type text using created_by::text;
alter table public.community_room_members
  alter column user_id type text using user_id::text;
alter table public.community_messages
  alter column author_id type text using author_id::text;
alter table public.community_reports
  alter column reporter_id type text using reporter_id::text;
alter table public.community_moderation_events
  alter column actor_id type text using actor_id::text;

create index if not exists community_rooms_directory_idx
  on public.community_rooms (visibility, status, created_at desc);
create index if not exists community_room_members_user_idx
  on public.community_room_members (user_id, status);
create index if not exists community_messages_room_created_idx
  on public.community_messages (room_id, created_at desc);
create index if not exists community_reports_queue_idx
  on public.community_reports (status, created_at asc);
create index if not exists community_moderation_events_message_idx
  on public.community_moderation_events (message_id, created_at desc);

-- Remove prototype policies before replacing the UUID/auth.uid() contract.
drop policy if exists community_rooms_read on public.community_rooms;
drop policy if exists community_rooms_moderator_insert on public.community_rooms;
drop policy if exists community_rooms_moderator_update on public.community_rooms;
drop policy if exists community_members_read on public.community_room_members;
drop policy if exists community_members_join_public_room on public.community_room_members;
drop policy if exists community_members_moderator_invite on public.community_room_members;
drop policy if exists community_members_insert on public.community_room_members;
drop policy if exists community_members_moderator_update on public.community_room_members;
drop policy if exists community_members_leave on public.community_room_members;
drop policy if exists community_messages_read on public.community_messages;
drop policy if exists community_messages_create on public.community_messages;
drop policy if exists community_reports_read on public.community_reports;
drop policy if exists community_reports_create on public.community_reports;
drop policy if exists community_reports_moderator_update on public.community_reports;
drop policy if exists community_moderation_events_read on public.community_moderation_events;

do $drop_realtime$
begin
  if pg_catalog.to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists community_realtime_read_broadcast on realtime.messages';
    execute 'drop policy if exists community_realtime_insert_broadcast_and_persistence on realtime.messages';
    execute 'drop policy if exists community_realtime_read_broadcast_pi on realtime.messages';
    execute 'drop policy if exists community_realtime_insert_broadcast_pi on realtime.messages';
  end if;
end
$drop_realtime$;

drop function if exists public.community_is_room_member(uuid);
drop function if exists public.community_can_read_room(uuid);
drop function if exists public.community_can_post(uuid);
drop function if exists public.community_is_moderator();
drop function if exists public.community_moderate_message(uuid, text, text);
drop function if exists private.community_is_room_member(uuid);
drop function if exists private.community_can_read_room(uuid);
drop function if exists private.community_can_post(uuid);
drop function if exists private.community_is_moderator();
drop function if exists private.community_moderate_message_core(uuid, text, text);

create or replace function private.community_is_pi_identity()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(
    (select auth.jwt() ->> 'role') = 'authenticated'
    and pg_catalog.length(pg_catalog.btrim((select auth.jwt() ->> 'sub'))) between 3 and 256
    and exists (
      select 1
      from private.community_trusted_issuers as trusted
      where trusted.issuer = (select auth.jwt() ->> 'iss')
        and trusted.enabled = true
    ),
    false
  );
$function$;

create or replace function private.community_is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.community_is_pi_identity()
    and coalesce(
      ((select auth.jwt()) -> 'app_metadata' ->> 'community_role') in ('moderator', 'admin'),
      false
    );
$function$;

create or replace function private.community_is_room_member(_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.community_is_pi_identity()
    and exists (
      select 1
      from public.community_room_members as m
      where m.room_id = _room_id
        and m.user_id = (select auth.jwt() ->> 'sub')
        and m.status in ('active', 'muted')
    );
$function$;

create or replace function private.community_can_read_room(_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.community_is_pi_identity()
    and exists (
      select 1
      from public.community_rooms as r
      where r.id = _room_id
        and r.status <> 'archived'
        and not exists (
          select 1
          from public.community_room_members as blocked
          where blocked.room_id = r.id
            and blocked.user_id = (select auth.jwt() ->> 'sub')
            and blocked.status = 'banned'
        )
        and (
          (r.visibility = 'public' and r.status in ('open', 'locked'))
          or private.community_is_room_member(r.id)
        )
    );
$function$;

create or replace function private.community_can_post(_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.community_is_pi_identity()
    and exists (
      select 1
      from public.community_rooms as r
      where r.id = _room_id
        and r.status = 'open'
        and (
          private.community_is_moderator()
          or exists (
            select 1
            from public.community_room_members as m
            where m.room_id = r.id
              and m.user_id = (select auth.jwt() ->> 'sub')
              and m.status = 'active'
          )
        )
    );
$function$;

create or replace function private.community_moderate_message_core(
  _message_id uuid,
  _action text,
  _reason text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_room_id uuid;
  v_actor_id text;
  v_status text;
begin
  v_actor_id := (select auth.jwt() ->> 'sub');
  if not private.community_is_pi_identity()
     or v_actor_id is null
     or not private.community_is_moderator() then
    raise exception 'moderator access required' using errcode = '42501';
  end if;

  if _action is null or _action not in ('hide', 'restore', 'remove') then
    raise exception 'unsupported moderation action' using errcode = '22023';
  end if;

  select m.room_id
    into v_room_id
  from public.community_messages as m
  where m.id = _message_id
  for update;

  if v_room_id is null then
    raise exception 'message not found' using errcode = 'P0002';
  end if;

  v_status := case _action
    when 'hide' then 'hidden'
    when 'restore' then 'visible'
    else 'removed'
  end;

  update public.community_messages
    set moderation_status = v_status
    where id = _message_id;

  insert into public.community_moderation_events (
    message_id, room_id, actor_id, action, reason
  ) values (
    _message_id, v_room_id, v_actor_id, _action, pg_catalog.left(coalesce(_reason, ''), 500)
  );
end;
$function$;

create or replace function public.community_is_moderator()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select private.community_is_moderator();
$function$;

create or replace function public.community_moderate_message(
  _message_id uuid,
  _action text,
  _reason text default ''
)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  perform private.community_moderate_message_core(_message_id, _action, _reason);
end;
$function$;

create or replace function private.community_realtime_room_id()
returns uuid
language sql
stable
security invoker
set search_path = ''
as $function$
  select case
    when (select realtime.topic()) ~
      '^community:room:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
    then substring(
      (select realtime.topic())
      from '^community:room:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$'
    )::uuid
    else null::uuid
  end;
$function$;

create or replace function private.community_reject_moderation_event_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  raise exception 'COMMUNITY_MODERATION_AUDIT_APPEND_ONLY';
end;
$function$;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

revoke all on table private.community_trusted_issuers
  from public, anon, authenticated, service_role;

revoke all on function private.community_is_pi_identity() from public, anon;
revoke all on function private.community_is_moderator() from public, anon;
revoke all on function private.community_is_room_member(uuid) from public, anon;
revoke all on function private.community_can_read_room(uuid) from public, anon;
revoke all on function private.community_can_post(uuid) from public, anon;
revoke all on function private.community_moderate_message_core(uuid, text, text) from public, anon;
revoke all on function private.community_realtime_room_id() from public, anon;
revoke all on function private.community_reject_moderation_event_mutation() from public, anon;

grant execute on function private.community_is_pi_identity() to authenticated;
grant execute on function private.community_is_moderator() to authenticated;
grant execute on function private.community_is_room_member(uuid) to authenticated;
grant execute on function private.community_can_read_room(uuid) to authenticated;
grant execute on function private.community_can_post(uuid) to authenticated;
grant execute on function private.community_moderate_message_core(uuid, text, text) to authenticated;
grant execute on function private.community_realtime_room_id() to authenticated;

revoke all on table
  public.community_rooms,
  public.community_room_members,
  public.community_messages,
  public.community_reports,
  public.community_moderation_events
from public, anon, authenticated;

grant select on public.community_rooms to authenticated;
grant insert (slug, title, description, visibility, status, created_by)
  on public.community_rooms to authenticated;
grant update (title, description, visibility, status)
  on public.community_rooms to authenticated;

grant select, delete on public.community_room_members to authenticated;
grant insert (room_id, user_id, role, status)
  on public.community_room_members to authenticated;
grant update (role, status)
  on public.community_room_members to authenticated;

grant select on public.community_messages to authenticated;
grant insert (room_id, author_id, original_body, original_locale, translation_consent)
  on public.community_messages to authenticated;

grant select on public.community_reports to authenticated;
grant insert (message_id, reporter_id, reason, details)
  on public.community_reports to authenticated;
grant update (status) on public.community_reports to authenticated;

grant select on public.community_moderation_events to authenticated;
grant execute on function public.community_is_moderator() to authenticated;
grant execute on function public.community_moderate_message(uuid, text, text) to authenticated;

alter table public.community_rooms enable row level security;
alter table public.community_room_members enable row level security;
alter table public.community_messages enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_moderation_events enable row level security;

drop policy if exists community_rooms_read_pi on public.community_rooms;
create policy community_rooms_read_pi
  on public.community_rooms for select to authenticated
  using (
    (select private.community_can_read_room(id))
    or (select private.community_is_moderator())
  );

drop policy if exists community_rooms_moderator_insert_pi on public.community_rooms;
create policy community_rooms_moderator_insert_pi
  on public.community_rooms for insert to authenticated
  with check (
    (select private.community_is_moderator())
    and created_by = (select auth.jwt() ->> 'sub')
  );

drop policy if exists community_rooms_moderator_update_pi on public.community_rooms;
create policy community_rooms_moderator_update_pi
  on public.community_rooms for update to authenticated
  using ((select private.community_is_moderator()))
  with check ((select private.community_is_moderator()));

drop policy if exists community_rooms_pi_issuer_guard on public.community_rooms;
create policy community_rooms_pi_issuer_guard
  on public.community_rooms as restrictive for all to authenticated
  using ((select private.community_is_pi_identity()))
  with check ((select private.community_is_pi_identity()));

drop policy if exists community_members_read_pi on public.community_room_members;
create policy community_members_read_pi
  on public.community_room_members for select to authenticated
  using (
    user_id = (select auth.jwt() ->> 'sub')
    or (select private.community_is_moderator())
  );

drop policy if exists community_members_insert_pi on public.community_room_members;
create policy community_members_insert_pi
  on public.community_room_members for insert to authenticated
  with check (
    (
      user_id = (select auth.jwt() ->> 'sub')
      and role = 'member'
      and status = 'active'
      and exists (
        select 1 from public.community_rooms as r
        where r.id = room_id
          and r.visibility = 'public'
          and r.status = 'open'
      )
    )
    or (select private.community_is_moderator())
  );

drop policy if exists community_members_moderator_update_pi on public.community_room_members;
create policy community_members_moderator_update_pi
  on public.community_room_members for update to authenticated
  using ((select private.community_is_moderator()))
  with check ((select private.community_is_moderator()));

drop policy if exists community_members_leave_pi on public.community_room_members;
create policy community_members_leave_pi
  on public.community_room_members for delete to authenticated
  using (
    (
      user_id = (select auth.jwt() ->> 'sub')
      and role = 'member'
      and status <> 'banned'
    )
    or (select private.community_is_moderator())
  );

drop policy if exists community_members_pi_issuer_guard on public.community_room_members;
create policy community_members_pi_issuer_guard
  on public.community_room_members as restrictive for all to authenticated
  using ((select private.community_is_pi_identity()))
  with check ((select private.community_is_pi_identity()));

drop policy if exists community_messages_read_pi on public.community_messages;
create policy community_messages_read_pi
  on public.community_messages for select to authenticated
  using (
    (moderation_status = 'visible' and (select private.community_can_read_room(room_id)))
    or (select private.community_is_moderator())
  );

drop policy if exists community_messages_create_pi on public.community_messages;
create policy community_messages_create_pi
  on public.community_messages for insert to authenticated
  with check (
    author_id = (select auth.jwt() ->> 'sub')
    and (select private.community_can_post(room_id))
  );

drop policy if exists community_messages_pi_issuer_guard on public.community_messages;
create policy community_messages_pi_issuer_guard
  on public.community_messages as restrictive for all to authenticated
  using ((select private.community_is_pi_identity()))
  with check ((select private.community_is_pi_identity()));

drop policy if exists community_reports_read_pi on public.community_reports;
create policy community_reports_read_pi
  on public.community_reports for select to authenticated
  using (
    reporter_id = (select auth.jwt() ->> 'sub')
    or (select private.community_is_moderator())
  );

drop policy if exists community_reports_create_pi on public.community_reports;
create policy community_reports_create_pi
  on public.community_reports for insert to authenticated
  with check (
    reporter_id = (select auth.jwt() ->> 'sub')
    and exists (
      select 1 from public.community_messages as m
      where m.id = message_id
        and (select private.community_can_read_room(m.room_id))
    )
  );

drop policy if exists community_reports_moderator_update_pi on public.community_reports;
create policy community_reports_moderator_update_pi
  on public.community_reports for update to authenticated
  using ((select private.community_is_moderator()))
  with check ((select private.community_is_moderator()));

drop policy if exists community_reports_pi_issuer_guard on public.community_reports;
create policy community_reports_pi_issuer_guard
  on public.community_reports as restrictive for all to authenticated
  using ((select private.community_is_pi_identity()))
  with check ((select private.community_is_pi_identity()));

drop policy if exists community_moderation_events_read_pi on public.community_moderation_events;
create policy community_moderation_events_read_pi
  on public.community_moderation_events for select to authenticated
  using ((select private.community_is_moderator()));

drop policy if exists community_moderation_events_pi_issuer_guard on public.community_moderation_events;
create policy community_moderation_events_pi_issuer_guard
  on public.community_moderation_events as restrictive for all to authenticated
  using ((select private.community_is_pi_identity()))
  with check ((select private.community_is_pi_identity()));

drop trigger if exists community_moderation_events_append_only on public.community_moderation_events;
create trigger community_moderation_events_append_only
before update or delete on public.community_moderation_events
for each row execute function private.community_reject_moderation_event_mutation();

comment on table public.community_messages is
  'Append-only original messages. Translation variants live separately and require explicit message-level consent.';
comment on table public.community_reports is
  'Private user reports. Report details are visible only to the reporter and trusted moderators.';
comment on table private.community_trusted_issuers is
  'Issuer allowlist for the Pi Community JWT bridge. Only database administrators may change it.';
comment on function private.community_is_pi_identity() is
  'Validates the authenticated role, opaque Pi UID subject, and explicitly trusted OIDC issuer.';
comment on function public.community_moderate_message(uuid, text, text) is
  'Trusted moderator action with an immutable audit event; requires server-signed app_metadata.community_role.';

do $realtime$
begin
  if pg_catalog.to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists community_realtime_read_broadcast on realtime.messages';
    execute 'drop policy if exists community_realtime_insert_broadcast_and_persistence on realtime.messages';
    execute 'drop policy if exists community_realtime_read_broadcast_pi on realtime.messages';
    execute 'drop policy if exists community_realtime_insert_broadcast_pi on realtime.messages';

    execute $policy$
      create policy community_realtime_read_broadcast_pi
        on realtime.messages for select to authenticated
        using (
          extension = 'broadcast'
          and topic = (select realtime.topic())
          and (select private.community_can_read_room(
            (select private.community_realtime_room_id())
          ))
        )
    $policy$;

    execute $policy$
      create policy community_realtime_insert_broadcast_pi
        on realtime.messages for insert to authenticated
        with check (
          extension in ('broadcast', 'persistence')
          and topic = (select realtime.topic())
          and (select private.community_can_post(
            (select private.community_realtime_room_id())
          ))
        )
    $policy$;
  end if;
end
$realtime$;

notify pgrst, 'reload schema';
