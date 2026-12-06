-- Who made a backup, and when (22.11.2026, Settings → Backup & Export): the page's "Last backup", and the Dashboard's
-- reminder 30 days after it. A row is added once the browser has saved the ZIP. Administrators only, like the backup
-- itself; not in a backup (a restored copy starts without one). Adds only.

create table public.backup_log (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index backup_log_created_at on public.backup_log (created_at desc);

alter table public.backup_log enable row level security;
create policy "administrators see backups" on public.backup_log for select to authenticated
  using ((select public.is_admin()));
create policy "administrators record backups" on public.backup_log for insert to authenticated
  with check ((select public.is_admin()) and created_by = (select auth.uid()));
revoke all on public.backup_log from anon;
