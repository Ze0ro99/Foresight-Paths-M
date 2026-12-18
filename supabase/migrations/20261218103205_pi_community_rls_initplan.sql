-- Community Pi UID RLS policy performance follow-up.
-- Cache auth.jwt() lookups once per statement instead of re-evaluating per row.
-- Also makes the trusted issuer table's no-client-access intent explicit.

drop policy if exists community_rooms_moderator_insert_pi on public.community_rooms;
create policy community_rooms_moderator_insert_pi
  on public.community_rooms for insert to authenticated
  with check (
    (select private.community_is_moderator())
    and created_by = (select auth.jwt() ->> 'sub')
  );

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
        select 1
        from public.community_rooms as r
        where r.id = room_id
          and r.visibility = 'public'
          and r.status = 'open'
      )
    )
    or (select private.community_is_moderator())
  );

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

drop policy if exists community_messages_create_pi on public.community_messages;
create policy community_messages_create_pi
  on public.community_messages for insert to authenticated
  with check (
    author_id = (select auth.jwt() ->> 'sub')
    and (select private.community_can_post(room_id))
  );

drop policy if exists community_reports_create_pi on public.community_reports;
create policy community_reports_create_pi
  on public.community_reports for insert to authenticated
  with check (
    reporter_id = (select auth.jwt() ->> 'sub')
    and exists (
      select 1
      from public.community_messages as m
      where m.id = message_id
        and (select private.community_can_read_room(m.room_id))
    )
  );

drop policy if exists community_reports_read_pi on public.community_reports;
create policy community_reports_read_pi
  on public.community_reports for select to authenticated
  using (
    reporter_id = (select auth.jwt() ->> 'sub')
    or (select private.community_is_moderator())
  );

alter table private.community_trusted_issuers enable row level security;
revoke all on table private.community_trusted_issuers
  from public, anon, authenticated, service_role;

drop policy if exists community_trusted_issuers_deny_api_roles
  on private.community_trusted_issuers;
create policy community_trusted_issuers_deny_api_roles
  on private.community_trusted_issuers
  for all
  to anon, authenticated, service_role
  using (false)
  with check (false);
