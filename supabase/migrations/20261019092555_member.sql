-- Members: one row per invited user who may use the app.
-- Rows are added by an owner in the Supabase dashboard (see docs/deploy.md); the app never inserts or deletes them.
create table public.member (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'co_owner')),
  display_name text not null default '' check (char_length(display_name) <= 100),
  locale text not null default 'en' check (locale in ('en', 'hr')),
  created_at timestamptz not null default now()
);
alter table public.member enable row level security;

-- Helpers for the security rules of every table. security definer so they can read member without recursion.
create function public.is_member() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.member where user_id = (select auth.uid())) $$;
create function public.is_owner() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.member where user_id = (select auth.uid()) and role = 'owner') $$;
revoke execute on function public.is_member(), public.is_owner() from public, anon;
grant execute on function public.is_member(), public.is_owner() to authenticated;

-- Members can see each other; each person can change only their own name and language, never their role.
create policy "members read members" on public.member
  for select to authenticated using ((select public.is_member()));
create policy "members update own row" on public.member
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.member from anon;
revoke insert, update, delete on public.member from authenticated;
grant update (display_name, locale) on public.member to authenticated;
