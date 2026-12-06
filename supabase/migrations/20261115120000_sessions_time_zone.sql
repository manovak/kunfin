-- My account (15.11.2026): where you are signed in, and the app's time zone.

-- Your own sign-ins, newest use first, for Settings → My account: the browser's user agent (shown as "Chrome on
-- Windows"), when it started and when it was last used, and whether it is the one asking. Only the caller's own rows,
-- and only for members; the IP address is left out on purpose. Supabase keeps these in auth.sessions, which the app's
-- key can't read, hence security definer.
create function public.my_sessions()
  returns table (id uuid, user_agent text, created_at timestamptz, last_active timestamptz, current boolean)
  language sql stable security definer set search_path = ''
as $$
  select s.id,
         s.user_agent,
         s.created_at,
         greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC') as last_active,
         s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid as current
  from auth.sessions s
  where s.user_id = (select auth.uid())
    and (select public.is_member())
    and (s.not_after is null or s.not_after > now())
  order by current desc, last_active desc
$$;

-- Signs out one of your own sign-ins (Sign out beside a device): its refresh tokens go with it, so that device can't
-- renew its login; what it already holds stops working within the hour (the access token's life). Never someone else's.
create function public.end_my_session(target uuid)
  returns void
  language sql security definer set search_path = ''
as $$
  delete from auth.sessions where id = target and user_id = (select auth.uid()) and (select public.is_member())
$$;

revoke execute on function public.my_sessions(), public.end_my_session(uuid) from public, anon;
grant execute on function public.my_sessions(), public.end_my_session(uuid) to authenticated;

-- The app's time zone (Settings → General, an IANA name like Europe/Zagreb): when "today" starts for reminders, leases
-- and the calendar. Null means Europe/Stockholm, the app's first one; null, not a default, so older backups (without
-- the column) still restore.
alter table public.organization add column time_zone text check (char_length(time_zone) between 1 and 64);
