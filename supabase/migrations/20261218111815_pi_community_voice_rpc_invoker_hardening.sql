-- Harden public voice RPC wrappers.
-- Public PostgREST functions are SECURITY INVOKER. The narrowly scoped private
-- SECURITY DEFINER core performs writes only after validating trusted Pi claims
-- and current room membership.

create or replace function public.community_join_voice_room(
  _room_id uuid,
  _peer_id uuid,
  _session_minutes integer default 30
)
returns jsonb
language plpgsql
security invoker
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

create or replace function public.community_leave_voice_room(
  _room_id uuid,
  _peer_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  return private.community_leave_voice_room_core(_room_id, _peer_id);
end
$function$;

revoke all on function public.community_join_voice_room(uuid, uuid, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.community_leave_voice_room(uuid, uuid)
  from public, anon, authenticated, service_role;

grant execute on function private.community_join_voice_room_core(uuid, uuid, integer)
  to authenticated;
grant execute on function private.community_leave_voice_room_core(uuid, uuid)
  to authenticated;

grant execute on function public.community_join_voice_room(uuid, uuid, integer)
  to authenticated;
grant execute on function public.community_leave_voice_room(uuid, uuid)
  to authenticated;

notify pgrst, 'reload schema';
