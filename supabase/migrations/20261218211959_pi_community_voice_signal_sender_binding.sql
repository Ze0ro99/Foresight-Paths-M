-- Bind each private voice Broadcast signal to the peer UUID reserved
-- for the authenticated Pi subject in this room. This prevents one room member
-- from spoofing another participant's client-supplied fromPeerId.
create or replace function private.community_voice_signal_sender_matches(
  _room_id uuid,
  _peer_id text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.community_is_pi_identity()
    and _room_id is not null
    and _peer_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
    and exists (
      select 1
      from private.community_voice_sessions as s
      join public.community_room_members as m
        on m.room_id = s.room_id
       and m.user_id = s.pi_uid
      where s.room_id = _room_id
        and s.pi_uid = (select auth.jwt() ->> 'sub')
        and s.peer_id::text = _peer_id
        and s.expires_at > pg_catalog.now()
        and m.status = 'active'
    );
$function$;

revoke all on function private.community_voice_signal_sender_matches(uuid, text)
  from public, anon;
grant execute on function private.community_voice_signal_sender_matches(uuid, text)
  to authenticated;

drop policy if exists community_realtime_insert_broadcast_pi
  on realtime.messages;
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
        and (select private.community_voice_signal_sender_matches(
          (select private.community_realtime_room_id()),
          payload ->> 'fromPeerId'
        ))
      )
    )
  );

comment on function private.community_voice_signal_sender_matches(uuid, text) is
  'Allows a voice Broadcast signal only when fromPeerId matches the active peer UUID reserved by the authenticated trusted Pi UID in that room.';

notify pgrst, 'reload schema';
