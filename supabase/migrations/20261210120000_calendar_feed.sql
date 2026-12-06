-- The calendar link (6.12.2026, Settings → Calendar): one private link per person that Google, Apple or Outlook calendar
-- subscribes to (/cal/<token>.ics), with that person's choices: which kinds of dates, and which properties.
-- token: the link's secret (32 random bytes); calendar apps can't sign in, so the feed route finds the person by it and
-- reads with the service role, only their companies' properties (the owner's OK for this exception, 5.12.2026). It is
-- kept as it is, not hashed, so the page can show the link again; only its person can read the row. Make a new link
-- replaces it; Turn off deletes the row; a removed member's link stops (the route checks), a deleted one's goes with
-- them. Not in a backup (a restored copy starts without links). The feed holds dates and titles only, no amounts.
-- skipped_property_ids: properties unticked; add_new false also leaves out properties added after choices_saved_at.
create table public.calendar_feed (
  user_id uuid primary key default auth.uid() references public.member (user_id) on delete cascade,
  token text not null unique check (length(token) >= 40),
  kinds text[] not null default array['rent', 'reminders', 'leases', 'insurance']
    check (kinds <@ array['rent', 'reminders', 'leases', 'insurance', 'stays']),
  skipped_property_ids uuid[] not null default '{}',
  add_new boolean not null default true,
  choices_saved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  last_read_at timestamptz
);
alter table public.calendar_feed enable row level security;
create policy "own calendar link: read" on public.calendar_feed for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own calendar link: make" on public.calendar_feed for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own calendar link: change" on public.calendar_feed for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own calendar link: turn off" on public.calendar_feed for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.calendar_feed from anon;
-- last_read_at is the feed route's (service role): a person changes their link and choices only.
revoke update on public.calendar_feed from authenticated;
grant update (token, kinds, skipped_property_ids, add_new, choices_saved_at) on public.calendar_feed to authenticated;
