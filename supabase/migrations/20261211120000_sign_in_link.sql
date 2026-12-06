-- A sign-in link (6.12.2026, Settings → Members → a person's Edit): an administrator makes a one-time link for someone
-- who forgot their password and sends it themselves (WhatsApp, SMS: kunfin sends no email). The person opens
-- /reset/<secret>, chooses a new password and is signed in; their other devices are signed out. It works once, for 24
-- hours; a new one replaces that person's older ones. Only the secret's hash is kept, as with invites. Administrators
-- see, make and replace them (never for themselves: they have Change password); using one, signed out, goes through the
-- service role (app/reset). Gone with the person; not in a backup.
create table public.sign_in_link (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.member (user_id) on delete cascade,
  token_hash text not null unique,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  used_at timestamptz
);
create index sign_in_link_user on public.sign_in_link (user_id);
alter table public.sign_in_link enable row level security;
create policy "administrators see sign-in links" on public.sign_in_link for select to authenticated
  using ((select public.is_admin()));
create policy "administrators make sign-in links" on public.sign_in_link for insert to authenticated
  with check ((select public.is_admin()) and created_by = (select auth.uid()) and user_id <> (select auth.uid()));
create policy "administrators replace sign-in links" on public.sign_in_link for delete to authenticated
  using ((select public.is_admin()));
revoke all on public.sign_in_link from anon;
revoke update on public.sign_in_link from authenticated;
