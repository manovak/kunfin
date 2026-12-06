-- The company the app is for (23.10.2026): its name and logo, shown top left. One row at most, made by the first save
-- on Manage (so a restored backup can bring its own); until then the app shows the ORG_NAME setting.
-- logo_path: a file in the private "documents" bucket under organization/, opened only through /logo (login check,
-- then a one-minute link); the bucket's rules cover the file. Members read; owners add and edit.
create table public.organization (
  id boolean primary key default true check (id), -- true: the one row
  name text check (char_length(name) between 1 and 100),
  logo_path text check (char_length(logo_path) <= 300)
);
alter table public.organization enable row level security;

create policy "members read the organization" on public.organization
  for select to authenticated using ((select public.is_member()));
create policy "owners add the organization" on public.organization
  for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit the organization" on public.organization
  for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
-- No delete rule: clearing the name or the logo is an edit.
revoke all on public.organization from anon;
revoke delete on public.organization from authenticated;
