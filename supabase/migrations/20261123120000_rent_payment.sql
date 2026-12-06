-- Rent paid, a month at a time (19.11.2026, docs/ui.md "Rent months"): a rented home's rent (Housing), and later a
-- tenant's (Lease & rent). A month is its 1st; a payment is all or nothing, with the day it was paid. Ticking Done on the
-- Dashboard or a month on Housing adds one; Remove payment takes it away again (a wrong tap). Adds only.

create table public.rent_payment (
  id uuid primary key default gen_random_uuid(),
  home_lease_id uuid references public.home_lease (id),
  lease_id uuid references public.lease (id),
  month date not null check (extract(day from month) = 1),
  paid_on date not null,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  -- One agreement: a rented home's or a tenant's lease; and one payment per month of it.
  constraint rent_payment_one_agreement check ((home_lease_id is null) <> (lease_id is null)),
  constraint rent_payment_home_month unique (home_lease_id, month),
  constraint rent_payment_lease_month unique (lease_id, month)
);
create index rent_payment_lease on public.rent_payment (lease_id);

-- Its company: the rented home's, or the leased property's.
create function public.rent_payment_org(p_home_lease uuid, p_lease uuid) returns uuid language sql stable security definer set search_path = ''
  as $$ select coalesce(public.home_lease_org(p_home_lease), public.lease_org(p_lease)) $$;
revoke execute on function public.rent_payment_org(uuid, uuid) from public, anon;
grant execute on function public.rent_payment_org(uuid, uuid) to authenticated;

-- Everyone in the company sees them; owners and editors (administrators: every company) add, correct and remove them.
alter table public.rent_payment enable row level security;
create policy "see rent payments" on public.rent_payment for select to authenticated
  using (public.can_view(public.rent_payment_org(home_lease_id, lease_id)));
create policy "editors add rent payments" on public.rent_payment for insert to authenticated
  with check (public.can_edit(public.rent_payment_org(home_lease_id, lease_id)) and created_by = (select auth.uid()));
create policy "editors edit rent payments" on public.rent_payment for update to authenticated
  using (public.can_edit(public.rent_payment_org(home_lease_id, lease_id)))
  with check (public.can_edit(public.rent_payment_org(home_lease_id, lease_id)));
create policy "editors remove rent payments" on public.rent_payment for delete to authenticated
  using (public.can_edit(public.rent_payment_org(home_lease_id, lease_id)));
revoke all on public.rent_payment from anon;

-- A backup now holds rent payments: restore puts them back after the agreements and leases they belong to.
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
  insert into public.rent_payment select * from jsonb_populate_recordset(null::public.rent_payment, coalesce(p_tables -> 'rent_payment', '[]'));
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
