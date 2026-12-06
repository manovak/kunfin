-- Contractors (18.11.2026): the maintenance companies (company.category 'maintenance') get trades, an address, notes,
-- contact people and an archive. Only adds: the app before this change reads none of it. Contractors are shared by all
-- your companies, like suppliers, so their contacts follow company's rules: every member reads them, owners change them.

alter table public.company
  add column trades text[] not null default '{}'
    check (trades <@ array['plumbing', 'electrical', 'heating', 'appliances', 'chimney', 'roofing', 'windows', 'carpentry',
      'painting', 'flooring', 'building', 'locksmith', 'cleaning', 'garden', 'pool', 'pest', 'handyman', 'other']),
  add column street text check (street is null or char_length(street) <= 200),
  add column postal_code text check (postal_code is null or char_length(postal_code) <= 20),
  add column city text check (city is null or char_length(city) <= 100),
  add column country text check (country is null or country ~ '^[A-Z]{2}$'),
  add column notes text check (notes is null or char_length(notes) <= 2000),
  -- Archived: it did work (the maintenance log keeps its name), so it is hidden instead of removed; restorable.
  add column archived_at timestamptz;

-- A contractor's people. phone: international (E.164: a +, the country code, the digits), shown grouped; is_main: the
-- one on its card.
create table public.company_contact (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.company (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  role text check (role is null or char_length(role) <= 200),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);
create index company_contact_company on public.company_contact (company_id);
create unique index company_contact_one_main on public.company_contact (company_id) where is_main;
alter table public.company_contact enable row level security;
create policy "members read contacts" on public.company_contact for select to authenticated using ((select public.is_member()));
create policy "owners add contacts" on public.company_contact for insert to authenticated with check ((select public.can_own_somewhere()));
create policy "owners edit contacts" on public.company_contact for update to authenticated
  using ((select public.can_own_somewhere())) with check ((select public.can_own_somewhere()));
create policy "owners remove contacts" on public.company_contact for delete to authenticated using ((select public.can_own_somewhere()));

-- A contractor's Edit saves its contacts in one step: the ones left out go, the others are updated or added, and one
-- (the first marked main, else the first) is the main contact. Runs as the caller, so the policies above apply.
-- p_contacts: [{"id": uuid or null, "name", "role", "phone", "email", "is_main": bool}], already checked by the app.
create function public.save_contractor_contacts(p_company uuid, p_contacts jsonb) returns void
  language plpgsql security invoker set search_path = ''
as $$
declare
  c jsonb;
  main_index int := coalesce((select min(i) - 1 from jsonb_array_elements(p_contacts) with ordinality as e (v, i) where (v ->> 'is_main')::boolean), 0);
  n int := 0;
begin
  delete from public.company_contact
   where company_id = p_company
     and id not in (select (v ->> 'id')::uuid from jsonb_array_elements(p_contacts) v where v ->> 'id' is not null);
  update public.company_contact set is_main = false where company_id = p_company and is_main;
  for c in select v from jsonb_array_elements(p_contacts) v loop
    if c ->> 'id' is not null then
      update public.company_contact
         set name = c ->> 'name', role = c ->> 'role', phone = c ->> 'phone', email = c ->> 'email', is_main = (n = main_index)
       where id = (c ->> 'id')::uuid and company_id = p_company;
    else
      insert into public.company_contact (company_id, name, role, phone, email, is_main)
      values (p_company, c ->> 'name', c ->> 'role', c ->> 'phone', c ->> 'email', n = main_index);
    end if;
    n := n + 1;
  end loop;
end $$;
revoke execute on function public.save_contractor_contacts(uuid, jsonb) from public, anon;
grant execute on function public.save_contractor_contacts(uuid, jsonb) to authenticated;

-- A backup's contacts are restored with their companies (the function as in 20261116120000, one line added).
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
  insert into public.company_contact select * from jsonb_populate_recordset(null::public.company_contact, coalesce(p_tables -> 'company_contact', '[]'));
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
