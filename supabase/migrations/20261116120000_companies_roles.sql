-- Companies and roles (16.11.2026, docs/roadmap.md). The app can hold up to 5 companies (organization rows; the
-- suppliers you pay stay in public.company, shared by all). A person is an administrator (every company, everything)
-- or has a role per company: owner (everything in it, settings and people included), editor (works in it: leases,
-- bills, costs, maintenance, reminders, documents) or viewer (sees it, changes nothing). Every row belongs to a company
-- through its property; a reminder for "all properties" through its own organization_id.

-- 1. Companies: a uuid each (the single row was keyed true), the oldest first. A new copy gets its first one here.
alter table public.organization drop constraint organization_pkey;
alter table public.organization drop column id;
alter table public.organization add column id uuid not null default gen_random_uuid() primary key;
alter table public.organization add column created_at timestamptz not null default now();
insert into public.organization (name) select null where not exists (select 1 from public.organization);

create function public.first_organization() returns uuid
  language sql stable security definer set search_path = ''
  as $$ select id from public.organization order by created_at, id limit 1 $$;

-- At most 5 companies.
create function public.organization_limit() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.organization) >= 5 then
    raise exception 'kunfin holds at most 5 companies' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger organization_limit before insert on public.organization for each row execute function public.organization_limit();

-- 2. People: administrators, people removed (kept for their names on history, without access), and roles per company.
-- Owners become administrators and co-owners editors of the first company; an administrator changes that later.
alter table public.member add column is_admin boolean not null default false;
alter table public.member add column removed_at timestamptz;
create table public.membership (
  organization_id uuid not null references public.organization (id) on delete cascade,
  user_id uuid not null references public.member (user_id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  primary key (organization_id, user_id)
);
create index membership_user on public.membership (user_id);
alter table public.membership enable row level security;
update public.member set is_admin = true where role = 'owner';
insert into public.membership (organization_id, user_id, role)
  select public.first_organization(), user_id, 'editor' from public.member where role <> 'owner';

-- 3. Every property in a company (the first one for those there are); a new one without a company goes to the first.
alter table public.property add column organization_id uuid references public.organization (id);
update public.property set organization_id = public.first_organization();
alter table public.property alter column organization_id set not null;
create index property_organization on public.property (organization_id);
create function public.property_default_organization() returns trigger language plpgsql set search_path = '' as $$
begin
  new.organization_id := coalesce(new.organization_id, public.first_organization());
  return new;
end $$;
create trigger property_default_organization before insert on public.property
  for each row execute function public.property_default_organization();

-- A reminder's company: its property's, else its own (a reminder for all properties), else the first company.
alter table public.reminder add column organization_id uuid references public.organization (id);
update public.reminder r set organization_id = coalesce((select p.organization_id from public.property p where p.id = r.property_id), public.first_organization());
alter table public.reminder alter column organization_id set not null;
create index reminder_organization on public.reminder (organization_id);

-- 4. Who may do what. company_role: the caller's role in a company ('owner' for an administrator), null without access.
create or replace function public.is_member() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.member where user_id = (select auth.uid()) and removed_at is null) $$;
create function public.is_admin() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.member where user_id = (select auth.uid()) and removed_at is null and is_admin) $$;
create function public.company_role(p_org uuid) returns text
  language sql stable security definer set search_path = ''
  as $$
    select case when m.is_admin then 'owner' else ms.role end
    from public.member m
    left join public.membership ms on ms.user_id = m.user_id and ms.organization_id = p_org
    where m.user_id = (select auth.uid()) and m.removed_at is null
  $$;
create function public.can_view(p_org uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$ select public.company_role(p_org) is not null $$;
create function public.can_edit(p_org uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$ select coalesce(public.company_role(p_org) in ('owner', 'editor'), false) $$;
create function public.can_own(p_org uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$ select coalesce(public.company_role(p_org) = 'owner', false) $$;
-- Suppliers are shared: an editor anywhere adds one (from a bill's list), an owner anywhere renames or removes one.
create function public.can_edit_somewhere() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select public.is_admin() or (public.is_member() and exists (
    select 1 from public.membership where user_id = (select auth.uid()) and role in ('owner', 'editor'))) $$;
create function public.can_own_somewhere() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select public.is_admin() or (public.is_member() and exists (
    select 1 from public.membership where user_id = (select auth.uid()) and role = 'owner')) $$;

-- Which company a row belongs to, through its property (these read past the rules, so a rule can ask).
create function public.property_org(p_id uuid) returns uuid language sql stable security definer set search_path = ''
  as $$ select organization_id from public.property where id = p_id $$;
create function public.lease_org(p_id uuid) returns uuid language sql stable security definer set search_path = ''
  as $$ select p.organization_id from public.lease l join public.property p on p.id = l.property_id where l.id = p_id $$;
create function public.contract_org(p_id uuid) returns uuid language sql stable security definer set search_path = ''
  as $$ select p.organization_id from public.contract c join public.property p on p.id = c.property_id where c.id = p_id $$;
create function public.utility_org(p_id uuid) returns uuid language sql stable security definer set search_path = ''
  as $$ select p.organization_id from public.utility u join public.property p on p.id = u.property_id where u.id = p_id $$;
create function public.home_lease_org(p_id uuid) returns uuid language sql stable security definer set search_path = ''
  as $$ select p.organization_id from public.home_lease h join public.property p on p.id = h.property_id where h.id = p_id $$;
-- A stored file's company: "<property id>/…" and "property-photos/<property id>/…"; null for a company logo.
create function public.file_org(p_name text) returns uuid language sql stable security definer set search_path = ''
  as $$
    select public.property_org(case when part ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then part::uuid end)
    from (select case when p_name like 'property-photos/%' then split_part(p_name, '/', 2) else split_part(p_name, '/', 1) end as part) x
  $$;

-- A reminder's company follows its property (set on every save, so the two never disagree).
create function public.reminder_organization() returns trigger language plpgsql set search_path = '' as $$
begin
  new.organization_id := coalesce(public.property_org(new.property_id), new.organization_id, public.first_organization());
  return new;
end $$;
create trigger reminder_organization before insert or update of property_id, organization_id on public.reminder
  for each row execute function public.reminder_organization();

-- Roles: owners give roles in their companies (owner included); lowering or removing another owner is for
-- administrators; a company never loses its last owner.
create function public.membership_rules() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if old.user_id <> (select auth.uid()) and not public.is_admin() then
      raise exception 'only an administrator can change another owner' using errcode = '42501';
    end if;
    if not exists (select 1 from public.membership m where m.organization_id = old.organization_id and m.role = 'owner' and m.user_id <> old.user_id) then
      raise exception 'a company keeps at least one owner' using errcode = '23514';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger membership_rules before update or delete on public.membership
  for each row execute function public.membership_rules();

-- An administrator makes someone an administrator or takes it back; kunfin keeps at least one.
create function public.set_admin(p_user uuid, p_admin boolean) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not p_admin and not exists (select 1 from public.member where is_admin and removed_at is null and user_id <> p_user) then
    raise exception 'kunfin keeps at least one administrator' using errcode = '23514';
  end if;
  update public.member set is_admin = p_admin where user_id = p_user and removed_at is null;
end $$;

-- 5. The rules, table by table: see within your companies; editors change the work, owners the property itself,
-- its uses and the company; the old "owners change, members read" rules go.
drop policy "members read bookings" on public.booking;
drop policy "owners add bookings" on public.booking;
drop policy "owners edit bookings" on public.booking;
drop policy "owners remove bookings" on public.booking;
create policy "see bookings" on public.booking for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add bookings" on public.booking for insert to authenticated with check (public.can_edit(public.property_org(property_id)));
create policy "editors edit bookings" on public.booking for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));
create policy "editors remove bookings" on public.booking for delete to authenticated using (public.can_edit(public.property_org(property_id)));

drop policy "members read companies" on public.company;
drop policy "owners add companies" on public.company;
drop policy "owners edit companies" on public.company;
drop policy "owners remove companies" on public.company;
create policy "members read suppliers" on public.company for select to authenticated using ((select public.is_member()));
create policy "editors add suppliers" on public.company for insert to authenticated with check ((select public.can_edit_somewhere()));
create policy "owners edit suppliers" on public.company for update to authenticated using ((select public.can_own_somewhere())) with check ((select public.can_own_somewhere()));
create policy "owners remove suppliers" on public.company for delete to authenticated using ((select public.can_own_somewhere()));

drop policy "members read fixed costs" on public.contract;
drop policy "owners add fixed costs" on public.contract;
drop policy "owners edit fixed costs" on public.contract;
drop policy "owners remove fixed costs" on public.contract;
create policy "see fixed costs" on public.contract for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add fixed costs" on public.contract for insert to authenticated with check (public.can_edit(public.property_org(property_id)));
create policy "editors edit fixed costs" on public.contract for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));
create policy "editors remove fixed costs" on public.contract for delete to authenticated using (public.can_edit(public.property_org(property_id)));

drop policy "members read cost amounts" on public.contract_amount;
drop policy "owners add cost amounts" on public.contract_amount;
drop policy "owners edit cost amounts" on public.contract_amount;
drop policy "owners remove cost changes" on public.contract_amount;
create policy "see cost amounts" on public.contract_amount for select to authenticated using (public.can_view(public.contract_org(contract_id)));
create policy "editors add cost amounts" on public.contract_amount for insert to authenticated with check (public.can_edit(public.contract_org(contract_id)));
create policy "editors edit cost amounts" on public.contract_amount for update to authenticated using (public.can_edit(public.contract_org(contract_id))) with check (public.can_edit(public.contract_org(contract_id)));
create policy "editors remove cost changes" on public.contract_amount for delete to authenticated
  using (public.can_edit(public.contract_org(contract_id)) and valid_from > public.cost_first_month(contract_id));

drop policy "members add documents" on public.document;
drop policy "members read documents" on public.document;
drop policy "owners or uploader edit documents" on public.document;
drop policy "owners or uploader remove documents" on public.document;
create policy "see documents" on public.document for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add documents" on public.document for insert to authenticated
  with check (public.can_edit(public.property_org(property_id)) and uploaded_by = (select auth.uid()));
create policy "editors edit documents" on public.document for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));
create policy "editors remove documents" on public.document for delete to authenticated using (public.can_edit(public.property_org(property_id)));

drop policy "members read one-off costs" on public.expense;
drop policy "owners add one-off costs" on public.expense;
drop policy "owners edit one-off costs" on public.expense;
drop policy "owners remove one-off costs" on public.expense;
create policy "see one-off costs" on public.expense for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add one-off costs" on public.expense for insert to authenticated with check (public.can_edit(public.property_org(property_id)));
create policy "editors edit one-off costs" on public.expense for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));
create policy "editors remove one-off costs" on public.expense for delete to authenticated using (public.can_edit(public.property_org(property_id)));

drop policy "members read home leases" on public.home_lease;
drop policy "owners add home leases" on public.home_lease;
drop policy "owners edit home leases" on public.home_lease;
create policy "see home leases" on public.home_lease for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add home leases" on public.home_lease for insert to authenticated with check (public.can_edit(public.property_org(property_id)));
create policy "editors edit home leases" on public.home_lease for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));

drop policy "members read home rent" on public.home_rent;
drop policy "owners add home rent" on public.home_rent;
drop policy "owners edit home rent" on public.home_rent;
drop policy "owners remove home rent changes" on public.home_rent;
create policy "see home rent" on public.home_rent for select to authenticated using (public.can_view(public.home_lease_org(home_lease_id)));
create policy "editors add home rent" on public.home_rent for insert to authenticated with check (public.can_edit(public.home_lease_org(home_lease_id)));
create policy "editors edit home rent" on public.home_rent for update to authenticated using (public.can_edit(public.home_lease_org(home_lease_id))) with check (public.can_edit(public.home_lease_org(home_lease_id)));
create policy "editors remove home rent changes" on public.home_rent for delete to authenticated
  using (public.can_edit(public.home_lease_org(home_lease_id)) and valid_from > public.home_rent_first(home_lease_id));

drop policy "members read leases" on public.lease;
drop policy "owners add leases" on public.lease;
drop policy "owners edit leases" on public.lease;
create policy "see leases" on public.lease for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add leases" on public.lease for insert to authenticated with check (public.can_edit(public.property_org(property_id)));
create policy "editors edit leases" on public.lease for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));

drop policy "members read maintenance" on public.maintenance;
drop policy "owners add maintenance" on public.maintenance;
drop policy "owners edit maintenance" on public.maintenance;
create policy "see maintenance" on public.maintenance for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add maintenance" on public.maintenance for insert to authenticated with check (public.can_edit(public.property_org(property_id)));
create policy "editors edit maintenance" on public.maintenance for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));

drop policy "members read the organization" on public.organization;
drop policy "owners add the organization" on public.organization;
drop policy "owners edit the organization" on public.organization;
create policy "see your companies" on public.organization for select to authenticated using (public.can_view(id));
create policy "administrators add companies" on public.organization for insert to authenticated with check ((select public.is_admin()));
create policy "owners edit their company" on public.organization for update to authenticated using (public.can_own(id)) with check (public.can_own(id));

drop policy "members read properties" on public.property;
drop policy "owners add properties" on public.property;
drop policy "owners delete unused properties" on public.property;
drop policy "owners edit properties" on public.property;
create policy "see properties" on public.property for select to authenticated using (public.can_view(organization_id));
create policy "owners add properties" on public.property for insert to authenticated with check (public.can_own(organization_id));
create policy "owners edit properties" on public.property for update to authenticated using (public.can_own(organization_id)) with check (public.can_own(organization_id));
create policy "owners delete unused properties" on public.property for delete to authenticated using (public.can_own(organization_id));

drop policy "members read uses" on public.property_use;
drop policy "owners add uses" on public.property_use;
drop policy "owners edit uses" on public.property_use;
drop policy "owners remove uses" on public.property_use;
create policy "see uses" on public.property_use for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "owners add uses" on public.property_use for insert to authenticated with check (public.can_own(public.property_org(property_id)));
create policy "owners edit uses" on public.property_use for update to authenticated using (public.can_own(public.property_org(property_id))) with check (public.can_own(public.property_org(property_id)));
create policy "owners remove uses" on public.property_use for delete to authenticated using (public.can_own(public.property_org(property_id)));

drop policy "members read providers" on public.provider;
drop policy "owners add providers" on public.provider;
drop policy "owners edit providers" on public.provider;
drop policy "owners remove providers" on public.provider;
create policy "see providers" on public.provider for select to authenticated using (public.can_view(coalesce(public.utility_org(utility_id), public.contract_org(contract_id))));
create policy "editors add providers" on public.provider for insert to authenticated with check (public.can_edit(coalesce(public.utility_org(utility_id), public.contract_org(contract_id))));
create policy "editors edit providers" on public.provider for update to authenticated
  using (public.can_edit(coalesce(public.utility_org(utility_id), public.contract_org(contract_id))))
  with check (public.can_edit(coalesce(public.utility_org(utility_id), public.contract_org(contract_id))));
create policy "editors remove providers" on public.provider for delete to authenticated using (public.can_edit(coalesce(public.utility_org(utility_id), public.contract_org(contract_id))));

drop policy "members add reminders" on public.reminder;
drop policy "members read reminders" on public.reminder;
drop policy "owners or creator delete reminders" on public.reminder;
drop policy "owners or creator edit reminders" on public.reminder;
create policy "see reminders" on public.reminder for select to authenticated using (public.can_view(organization_id));
create policy "editors add reminders" on public.reminder for insert to authenticated
  with check (public.can_edit(organization_id) and created_by = (select auth.uid()) and done_at is null and repeat_of is null);
create policy "editors edit reminders" on public.reminder for update to authenticated using (public.can_edit(organization_id)) with check (public.can_edit(organization_id));
create policy "editors delete reminders" on public.reminder for delete to authenticated using (public.can_edit(organization_id));

drop policy "members read rent" on public.rent_period;
drop policy "owners add rent" on public.rent_period;
drop policy "owners edit rent" on public.rent_period;
drop policy "owners remove future rent changes" on public.rent_period;
create policy "see rent" on public.rent_period for select to authenticated using (public.can_view(public.lease_org(lease_id)));
create policy "editors add rent" on public.rent_period for insert to authenticated with check (public.can_edit(public.lease_org(lease_id)));
create policy "editors edit rent" on public.rent_period for update to authenticated using (public.can_edit(public.lease_org(lease_id))) with check (public.can_edit(public.lease_org(lease_id)));
create policy "editors remove future rent changes" on public.rent_period for delete to authenticated
  using (public.can_edit(public.lease_org(lease_id)) and valid_from > current_date
         and valid_from > (select l.start_date from public.lease l where l.id = rent_period.lease_id));

drop policy "members read tenants" on public.tenant;
drop policy "owners add tenants" on public.tenant;
drop policy "owners edit tenants" on public.tenant;
create policy "see tenants" on public.tenant for select to authenticated using (public.can_view(public.lease_org(lease_id)));
create policy "editors add tenants" on public.tenant for insert to authenticated with check (public.can_edit(public.lease_org(lease_id)));
create policy "editors edit tenants" on public.tenant for update to authenticated using (public.can_edit(public.lease_org(lease_id))) with check (public.can_edit(public.lease_org(lease_id)));

drop policy "members read tenant bills" on public.tenant_bill;
drop policy "owners add tenant bills" on public.tenant_bill;
drop policy "owners edit tenant bills" on public.tenant_bill;
drop policy "owners remove tenant bills" on public.tenant_bill;
create policy "see tenant bills" on public.tenant_bill for select to authenticated using (public.can_view(public.utility_org(utility_id)));
create policy "editors add tenant bills" on public.tenant_bill for insert to authenticated with check (public.can_edit(public.utility_org(utility_id)));
create policy "editors edit tenant bills" on public.tenant_bill for update to authenticated using (public.can_edit(public.utility_org(utility_id))) with check (public.can_edit(public.utility_org(utility_id)));
create policy "editors remove tenant bills" on public.tenant_bill for delete to authenticated using (public.can_edit(public.utility_org(utility_id)));

drop policy "members read utilities" on public.utility;
drop policy "owners add utilities" on public.utility;
drop policy "owners edit utilities" on public.utility;
drop policy "owners remove utilities" on public.utility;
create policy "see utilities" on public.utility for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add utilities" on public.utility for insert to authenticated with check (public.can_edit(public.property_org(property_id)));
create policy "editors edit utilities" on public.utility for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));
create policy "editors remove utilities" on public.utility for delete to authenticated using (public.can_edit(public.property_org(property_id)));

-- Roles: you see your own; owners see and change their companies' (membership_rules guards owners).
create policy "see roles" on public.membership for select to authenticated
  using (user_id = (select auth.uid()) or public.can_own(organization_id));
create policy "owners give roles" on public.membership for insert to authenticated with check (public.can_own(organization_id));
create policy "owners change roles" on public.membership for update to authenticated using (public.can_own(organization_id)) with check (public.can_own(organization_id));
create policy "owners remove roles" on public.membership for delete to authenticated using (public.can_own(organization_id));
revoke all on public.membership from anon;

-- Files: a property's documents and photo follow its company (editors add and remove documents, owners the photo);
-- a company logo is read by any member and changed by an owner.
drop policy "members read document files" on storage.objects;
drop policy "members upload document files" on storage.objects;
drop policy "owners or uploader remove document files" on storage.objects;
create policy "see document files" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (case when name like 'organization/%' then (select public.is_member()) else public.can_view(public.file_org(name)) end));
create policy "upload document files" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (case
    when name like 'organization/%' then (select public.can_own_somewhere())
    when name like 'property-photos/%' then public.can_own(public.file_org(name))
    else public.can_edit(public.file_org(name)) end));
create policy "remove document files" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (case
    when name like 'organization/%' then (select public.can_own_somewhere())
    when name like 'property-photos/%' then public.can_own(public.file_org(name))
    else public.can_edit(public.file_org(name)) end));

-- 6. The functions that checked roles themselves.
create or replace function public.claim_first_owner() returns boolean
  language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;
  lock table public.member in exclusive mode;
  if exists (select 1 from public.member) then
    return false;
  end if;
  insert into public.member (user_id, is_admin) values (auth.uid(), true);
  return true;
end $$;

create or replace function public.complete_reminder(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.reminder;
begin
  select * into r from public.reminder where id = p_id and done_at is null for update;
  if not found or not public.can_edit(r.organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.property p where p.id = r.property_id and p.archived_at is not null) then
    raise exception 'reminder not found, already done or on an archived property';
  end if;
  if r.repeat = 'none' then
    update public.reminder set done_at = now(), done_by = auth.uid() where id = r.id;
  else
    insert into public.reminder (property_id, organization_id, title, due_on, starts_on, notes, done_at, done_by, repeat_of, created_by)
    values (r.property_id, r.organization_id, r.title, r.due_on, r.due_on, r.notes, now(), auth.uid(), r.id, r.created_by);
    update public.reminder set due_on = public.reminder_next(r.starts_on, r.due_on, r.repeat) where id = r.id;
  end if;
end $$;

create or replace function public.reopen_reminder(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.reminder;
  parent public.reminder;
begin
  select * into r from public.reminder where id = p_id and done_at is not null for update;
  if not found or not public.can_edit(r.organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.property p where p.id = r.property_id and p.archived_at is not null) then
    raise exception 'reminder not found, not done or on an archived property';
  end if;
  if r.repeat_of is null then
    update public.reminder set done_at = null, done_by = null where id = r.id;
    return;
  end if;
  select * into parent from public.reminder where id = r.repeat_of for update;
  if parent.done_at is not null or parent.due_on is distinct from public.reminder_next(parent.starts_on, r.due_on, parent.repeat) then
    raise exception 'only the latest done time of a repeating reminder can be undone';
  end if;
  update public.reminder set due_on = r.due_on where id = parent.id;
  delete from public.reminder where id = r.id;
end $$;

-- Restore: as before, for an administrator of a new, empty copy. The backup's companies replace the copy's empty one
-- (an older backup's single company, keyed true, gets a new id); a property or reminder without a company goes to the
-- first (the triggers above).
create or replace function public.restore_backup(p_tables jsonb, p_profile jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.property) or exists (select 1 from public.company) or exists (select 1 from public.reminder) then
    raise exception 'this copy already has data';
  end if;
  update public.member
     set display_name = coalesce(p_profile ->> 'display_name', display_name),
         locale = coalesce(p_profile ->> 'locale', locale),
         theme = coalesce(p_profile ->> 'theme', theme)
   where user_id = auth.uid();
  if jsonb_array_length(coalesce(p_tables -> 'organization', '[]')) > 0 then
    delete from public.organization;
    insert into public.organization (id, name, logo_path, time_zone)
      select case when o ->> 'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (o ->> 'id')::uuid else gen_random_uuid() end,
             o ->> 'name', o ->> 'logo_path', o ->> 'time_zone'
      from jsonb_array_elements(p_tables -> 'organization') o
      limit 5;
  end if;
  insert into public.company select * from jsonb_populate_recordset(null::public.company, coalesce(p_tables -> 'company', '[]'));
  -- An older backup lacks the newer columns on its properties: EUR (before 30.10.2026); Croatia, no land register,
  -- rented when its Housing was Rented, else owned, and paid by loan when it has loan data, else cash (before
  -- 31.10.2026, as 20261031160000 set them for the properties then); its company (before 16.11.2026) comes from the trigger.
  insert into public.property select * from jsonb_populate_recordset(null::public.property,
    (select coalesce(jsonb_agg(jsonb_build_object(
         'currency', 'EUR', 'country', 'HR', 'land_register', '{}'::jsonb,
         'ownership', case when p ->> 'housing' = 'rented' then 'rent' else 'own' end,
         'payment', case when p ->> 'housing' = 'rented' then null
                         when p ->> 'loan_amount_cents' is not null or p ->> 'loan_payment_cents' is not null then 'loan'
                         else 'cash' end) || p), '[]')
       from jsonb_array_elements(coalesce(p_tables -> 'property', '[]')) p));
  delete from public.utility where property_id in (select id from public.property);
  if jsonb_array_length(coalesce(p_tables -> 'property_use', '[]')) > 0 then
    delete from public.property_use where property_id in (select id from public.property);
    insert into public.property_use select * from jsonb_populate_recordset(null::public.property_use, p_tables -> 'property_use');
  end if;
  insert into public.home_lease select * from jsonb_populate_recordset(null::public.home_lease, coalesce(p_tables -> 'home_lease', '[]'));
  insert into public.home_rent select * from jsonb_populate_recordset(null::public.home_rent, coalesce(p_tables -> 'home_rent', '[]'));
  insert into public.booking select * from jsonb_populate_recordset(null::public.booking, coalesce(p_tables -> 'booking', '[]'));
  insert into public.lease select * from jsonb_populate_recordset(null::public.lease, coalesce(p_tables -> 'lease', '[]'));
  insert into public.tenant select * from jsonb_populate_recordset(null::public.tenant, coalesce(p_tables -> 'tenant', '[]'));
  insert into public.rent_period select * from jsonb_populate_recordset(null::public.rent_period, coalesce(p_tables -> 'rent_period', '[]'));
  insert into public.contract select * from jsonb_populate_recordset(null::public.contract, coalesce(p_tables -> 'contract', '[]'));
  insert into public.contract_amount select * from jsonb_populate_recordset(null::public.contract_amount, coalesce(p_tables -> 'contract_amount', '[]'));
  insert into public.expense select * from jsonb_populate_recordset(null::public.expense, coalesce(p_tables -> 'expense', '[]'));
  insert into public.utility select * from jsonb_populate_recordset(null::public.utility, coalesce(p_tables -> 'utility', '[]'));
  insert into public.tenant_bill select * from jsonb_populate_recordset(null::public.tenant_bill, coalesce(p_tables -> 'tenant_bill', '[]'));
  if p_tables ? 'provider' then
    insert into public.provider select * from jsonb_populate_recordset(null::public.provider, p_tables -> 'provider');
  else
    perform public.first_providers(p_tables);
  end if;
  update public.contract set company_id = null where kind <> 'insurance' and company_id is not null;
  insert into public.maintenance select * from jsonb_populate_recordset(null::public.maintenance, coalesce(p_tables -> 'maintenance', '[]'));
  -- Open reminders first: a done time points at its reminder (repeat_of).
  insert into public.reminder select r.* from jsonb_populate_recordset(null::public.reminder, coalesce(p_tables -> 'reminder', '[]')) r where r.repeat_of is null;
  insert into public.reminder select r.* from jsonb_populate_recordset(null::public.reminder, coalesce(p_tables -> 'reminder', '[]')) r where r.repeat_of is not null;
  insert into public.document select * from jsonb_populate_recordset(null::public.document, coalesce(p_tables -> 'document', '[]'));
end $$;

-- 7. The old owner check and the app-wide role are gone; everything above asks per company.
drop function public.is_owner();
alter table public.member drop column role;

revoke execute on function public.first_organization(), public.is_admin(), public.company_role(uuid), public.can_view(uuid),
  public.can_edit(uuid), public.can_own(uuid), public.can_edit_somewhere(), public.can_own_somewhere(), public.property_org(uuid),
  public.lease_org(uuid), public.contract_org(uuid), public.utility_org(uuid), public.home_lease_org(uuid), public.file_org(text),
  public.set_admin(uuid, boolean), public.organization_limit(), public.property_default_organization(), public.reminder_organization(),
  public.membership_rules() from public, anon;
grant execute on function public.first_organization(), public.is_admin(), public.company_role(uuid), public.can_view(uuid),
  public.can_edit(uuid), public.can_own(uuid), public.can_edit_somewhere(), public.can_own_somewhere(), public.property_org(uuid),
  public.lease_org(uuid), public.contract_org(uuid), public.utility_org(uuid), public.home_lease_org(uuid), public.file_org(text),
  public.set_admin(uuid, boolean) to authenticated;
