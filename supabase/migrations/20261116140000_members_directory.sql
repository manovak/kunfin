-- Settings → Members (16.11.2026): who you may manage, with their sign-in email and last activity, and removing
-- someone from kunfin. Adds functions only.

-- Administrators see everyone; an owner sees the people in their companies and the administrators (and themselves).
-- The email and the last activity live in Supabase's auth tables, out of the app key's reach, hence security definer.
create function public.member_directory()
  returns table (user_id uuid, display_name text, email text, is_admin boolean, last_active timestamptz)
  language sql stable security definer set search_path = ''
as $$
  select m.user_id, m.display_name, u.email::text, m.is_admin,
         greatest(u.last_sign_in_at,
                  (select max(greatest(s.updated_at, s.refreshed_at at time zone 'UTC')) from auth.sessions s where s.user_id = m.user_id))
  from public.member m
  join auth.users u on u.id = m.user_id
  where m.removed_at is null
    and (select public.can_own_somewhere())
    and (public.is_admin() or m.is_admin or m.user_id = (select auth.uid())
         or exists (select 1 from public.membership ms where ms.user_id = m.user_id and public.can_own(ms.organization_id)))
  order by m.is_admin desc, m.display_name
$$;

-- Remove from kunfin (administrators): their roles go, they are signed out everywhere, and they keep their name on
-- history (member.removed_at). Never yourself, never the last administrator; a company's last owner stays until another
-- is chosen (membership_rules).
create function public.remove_member(p_user uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'you cannot remove yourself' using errcode = '42501';
  end if;
  if exists (select 1 from public.member where user_id = p_user and is_admin)
     and not exists (select 1 from public.member where is_admin and removed_at is null and user_id <> p_user) then
    raise exception 'kunfin keeps at least one administrator' using errcode = '23514';
  end if;
  delete from public.membership where user_id = p_user;
  update public.member set removed_at = now(), is_admin = false where user_id = p_user;
  delete from auth.sessions where user_id = p_user;
end $$;

revoke execute on function public.member_directory(), public.remove_member(uuid) from public, anon;
grant execute on function public.member_directory(), public.remove_member(uuid) to authenticated;
