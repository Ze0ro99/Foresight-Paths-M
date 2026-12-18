-- Small-group peer-to-peer voice sessions for Pi Community.
-- Audio media travels directly between browsers over WebRTC. Supabase Realtime
-- carries transient signaling only (offer/answer/ICE); no media is stored,
-- relayed, recorded, or uploaded to the database.
--
-- Mainnet rollout remains disabled until the Pi OIDC bridge and Community schema
-- are deliberately enabled. No SFU, TURN relay or paid media provider is used.

create table if not exists private.community_voice_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null
    references public.community_rooms(id) on delete cascade,
  pi_uid text not null
    check (pg_catalog.length(pg_catalog.btrim(pi_uid)) between 3 and 256),
  peer_id uuid not null,
  created_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  constraint community_voice_sessions_expiry_check
    check (expires_at > created_at and expires_at <= created_at + interval '30 minutes'),
  constraint community_voice_sessions_one_device_per_user
    unique (room_id, pi_uid),
  constraint community_voice_sessions_peer_unique
    unique (room_id, peer_id)
);

create index if not exists community_voice_sessions_room_expiry_idx
  on private.community_voice_sessions (room_id, expires_at);

alter table private.community_voice_sessions enable row level security;
revoke all on table private.community_voice_sessions
  from public, anon, authenticated, service_role;

drop policy if exists community_voice_sessions_deny_api_roles
  on private.community_voice_sessions;
create policy community_voice_sessions_deny_api_roles
  on private.community_voice_sessions
  for all to anon, authenticated, service_role
  using (false)
  with check (false);

create or replace function private.community_can_voice_room(_room_id uuid)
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
      join public.community_room_members as m
        on m.room_id = r.id
      join private.community_voice_sessions as s
        on s.room_id = r.id
       and s.pi_uid = m.user_id
      where r.id = _room_id
        and r.status = 'open'
        and m.user_id = (select auth.jwt() ->> 'sub')
        and m.status = 'active'
        and s.expires_at > pg_catalog.now()
    );
$function$;

revoke all on function private.community_can_voice_room(uuid)
  from public, anon;
grant execute on function private.community_can_voice_room(uuid)
  to authenticated;

create or replace function private.community_realtime_room_id()
returns uuid
language sql
stable
security invoker
set search_path = ''
as $function$
  select case
    when (select realtime.topic()) ~
      '^community:(room|voice):[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
    then pg_catalog.split_part((select realtime.topic()), ':', 3)::uuid
    else null::uuid
  end;
$function$;

create or replace function private.community_join_voice_room_core(
  _room_id uuid,
  _peer_id uuid,
  _session_minutes integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid text;
  v_existing_id uuid;
  v_expires_at timestamptz;
  v_participant_count integer;
begin
  v_uid := (select auth.jwt() ->> 'sub');

  if not private.community_is_pi_identity()
     or v_uid is null
     or pg_catalog.length(pg_catalog.btrim(v_uid)) not between 3 and 256 then
    raise exception 'verified Pi identity required' using errcode = '42501';
  end if;

  if _room_id is null
     or _peer_id is null
     or _session_minutes is null
     or _session_minutes < 5
     or _session_minutes > 30 then
    raise exception 'invalid voice session request' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(_room_id::text, 0)
  );

  delete from private.community_voice_sessions
  where room_id = _room_id
    and expires_at <= pg_catalog.now();

  if not exists (
    select 1
    from public.community_rooms as r
    join public.community_room_members as m on m.room_id = r.id
    where r.id = _room_id
      and r.status = 'open'
      and m.user_id = v_uid
      and m.status = 'active'
  ) then
    raise exception 'active membership in an open room is required'
      using errcode = '42501';
  end if;

  select s.id
    into v_existing_id
  from private.community_voice_sessions as s
  where s.room_id = _room_id
    and s.pi_uid = v_uid
    and s.expires_at > pg_catalog.now()
  for update;

  v_expires_at := pg_catalog.now() + pg_catalog.make_interval(mins => _session_minutes);

  if v_existing_id is not null then
    update private.community_voice_sessions
      set peer_id = _peer_id,
          expires_at = v_expires_at
    where id = v_existing_id;
  else
    select pg_catalog.count(*)::integer
      into v_participant_count
    from private.community_voice_sessions as s
    where s.room_id = _room_id
      and s.expires_at > pg_catalog.now();

    if v_participant_count >= 4 then
      raise exception 'voice room is full (maximum four participants)'
        using errcode = 'P0001';
    end if;

    insert into private.community_voice_sessions (
      room_id, pi_uid, peer_id, expires_at
    ) values (
      _room_id, v_uid, _peer_id, v_expires_at
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'joined', true,
    'roomId', _room_id,
    'peerId', _peer_id,
    'expiresAt', v_expires_at,
    'maxParticipants', 4,
    'maxSessionMinutes', _session_minutes,
    'transport', 'webrtc-p2p',
    'mediaRecording', false,
    'mediaRelay', false
  );
end
$function$;

revoke all on function private.community_join_voice_room_core(uuid, uuid, integer)
  from public, anon, authenticated, service_role;

create or replace function private.community_leave_voice_room_core(
  _room_id uuid,
  _peer_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid text;
  v_deleted integer;
begin
  v_uid := (select auth.jwt() ->> 'sub');

  if not private.community_is_pi_identity()
     or v_uid is null
     or pg_catalog.length(pg_catalog.btrim(v_uid)) not between 3 and 256 then
    raise exception 'verified Pi identity required' using errcode = '42501';
  end if;

  if _room_id is null or _peer_id is null then
    raise exception 'invalid voice leave request' using errcode = '22023';
  end if;

  delete from private.community_voice_sessions
  where room_id = _room_id
    and pi_uid = v_uid
    and peer_id = _peer_id;

  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end
$function$;

revoke all on function private.community_leave_voice_room_core(uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function public.community_join_voice_room(
  _room_id uuid,
  _peer_id uuid,
  _session_minutes integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return private.community_join_voice_room_core(
    _room_id,
    _peer_id,
    coalesce(_session_minutes, 30)
  );
end
$function$;

revoke all on function public.community_join_voice_room(uuid, uuid, integer)
  from public, anon;
grant execute on function public.community_join_voice_room(uuid, uuid, integer)
  to authenticated;

create or replace function public.community_leave_voice_room(
  _room_id uuid,
  _peer_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return private.community_leave_voice_room_core(_room_id, _peer_id);
end
$function$;

revoke all on function public.community_leave_voice_room(uuid, uuid)
  from public, anon;
grant execute on function public.community_leave_voice_room(uuid, uuid)
  to authenticated;

comment on table private.community_voice_sessions is
  'Short-lived voice-room admission reservations keyed by verified Pi UID. Stores session metadata only; never audio.';
comment on function public.community_join_voice_room(uuid, uuid, integer) is
  'Admits an active Community member to a direct WebRTC voice room. Maximum four participants and 30 minutes per admission.';
comment on function public.community_leave_voice_room(uuid, uuid) is
  'Releases a participant voice-room admission for the verified Pi UID.';

do $voice_realtime$
begin
  if pg_catalog.to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists community_realtime_read_broadcast_pi on realtime.messages';
    execute 'drop policy if exists community_realtime_insert_broadcast_pi on realtime.messages';

    execute $policy$
      create policy community_realtime_read_broadcast_pi
        on realtime.messages for select to authenticated
        using (
          extension = 'broadcast'
          and topic = (select realtime.topic())
          and (
            (
              (select realtime.topic()) ~ '^community:room:'
              and (select private.community_can_read_room(
                (select private.community_realtime_room_id())
              ))
            )
            or
            (
              (select realtime.topic()) ~ '^community:voice:'
              and (select private.community_can_voice_room(
                (select private.community_realtime_room_id())
              ))
            )
          )
        )
    $policy$;

    execute $policy$
      create policy community_realtime_insert_broadcast_pi
        on realtime.messages for insert to authenticated
        with check (
          topic = (select realtime.topic())
          and (
            (
              (select realtime.topic()) ~ '^community:room:'
              and extension in ('broadcast', 'persistence')
              and (select private.community_can_post(
                (select private.community_realtime_room_id())
              ))
            )
            or
            (
              (select realtime.topic()) ~ '^community:voice:'
              and extension = 'broadcast'
              and (select private.community_can_voice_room(
                (select private.community_realtime_room_id())
              ))
            )
          )
        )
    $policy$;
  end if;
end
$voice_realtime$;

notify pgrst, 'reload schema';
