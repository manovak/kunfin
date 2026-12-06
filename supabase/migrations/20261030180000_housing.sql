-- Housing (30.10.2026, docs/property-uses-plan.md, increment 6): how a home (or a property not in use) is held. A home
-- rented from someone has its rental agreement (home_lease, one per property) and its rent over time (home_rent, like
-- the rent schedule): the rent counts as the owners' cost on its due day each month, and the part of a deposit that
-- doesn't come back counts on the day it is settled. Never deleted, like leases. Only adds and widens: today's app
-- keeps working.
alter table public.property add column housing text check (housing in ('rented', 'loan', 'paid_off'));

create table public.home_lease (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null unique references public.property (id),
  landlord_name text not null check (char_length(landlord_name) between 1 and 200), -- who the owners rent from
  start_date date not null,
  end_date date,                                                                    -- empty = until further notice
  notice_months smallint check (notice_months between 0 and 24),
  due_day smallint check (due_day between 1 and 31),                                -- empty = the 1st
  deposit_cents integer check (deposit_cents >= 0),
  deposit_paid_on date,
  deposit_returned_cents integer check (deposit_returned_cents >= 0),
  deposit_returned_on date,
  currency text not null default 'EUR' check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (deposit_paid_on is null or deposit_cents is not null),
  check ((deposit_returned_cents is null) = (deposit_returned_on is null)),
  check (deposit_returned_cents is null or (deposit_cents is not null and deposit_returned_cents <= deposit_cents))
);

create table public.home_rent (
  id uuid primary key default gen_random_uuid(),
  home_lease_id uuid not null references public.home_lease (id),
  valid_from date not null,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'EUR' check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  created_at timestamptz not null default now(),
  unique (home_lease_id, valid_from)
);
create index on public.home_rent (home_lease_id);

alter table public.home_lease enable row level security;
alter table public.home_rent enable row level security;

-- The first rent of an agreement, which stays (the agreement starts with it), like a cost's first amount.
create function public.home_rent_first(p_home_lease_id uuid) returns date
language sql stable security definer set search_path = ''
as $$ select min(valid_from) from public.home_rent where home_lease_id = p_home_lease_id $$;
revoke execute on function public.home_rent_first from public, anon;
grant execute on function public.home_rent_first to authenticated;

create policy "members read home leases" on public.home_lease for select to authenticated using ((select public.is_member()));
create policy "owners add home leases" on public.home_lease for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit home leases" on public.home_lease for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "members read home rent" on public.home_rent for select to authenticated using ((select public.is_member()));
create policy "owners add home rent" on public.home_rent for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit home rent" on public.home_rent for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
-- A rent change added by mistake can go; the first rent stays.
create policy "owners remove home rent changes" on public.home_rent for delete to authenticated
  using ((select public.is_owner()) and valid_from > public.home_rent_first(home_lease_id));
revoke all on public.home_lease, public.home_rent from anon;
revoke delete on public.home_lease from authenticated;

-- Their amounts are in the property's currency, as every amount is (20261030140000), and they fix it.
create or replace function public.amount_currency() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_table_name in ('lease', 'expense', 'maintenance', 'home_lease') then
    new.currency := (select p.currency from public.property p where p.id = new.property_id);
  elsif tg_table_name = 'rent_period' then
    new.currency := (select p.currency from public.lease l join public.property p on p.id = l.property_id where l.id = new.lease_id);
  elsif tg_table_name = 'contract_amount' then
    new.currency := (select p.currency from public.contract c join public.property p on p.id = c.property_id where c.id = new.contract_id);
  elsif tg_table_name = 'tenant_bill' then
    new.currency := (select p.currency from public.utility u join public.property p on p.id = u.property_id where u.id = new.utility_id);
  elsif tg_table_name = 'home_rent' then
    new.currency := (select p.currency from public.home_lease h join public.property p on p.id = h.property_id where h.id = new.home_lease_id);
  end if;
  return new;
end
$$;
revoke execute on function public.amount_currency() from public, anon, authenticated;
create trigger home_lease_currency before insert or update on public.home_lease for each row execute function public.amount_currency();
create trigger home_rent_currency before insert or update on public.home_rent for each row execute function public.amount_currency();

create or replace function public.property_currency_fixed() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if new.currency <> old.currency and (
       exists (select 1 from public.lease where property_id = old.id)
    or exists (select 1 from public.contract where property_id = old.id)
    or exists (select 1 from public.expense where property_id = old.id)
    or exists (select 1 from public.utility u join public.tenant_bill b on b.utility_id = u.id where u.property_id = old.id)
    or exists (select 1 from public.maintenance where property_id = old.id and cost_cents is not null)
    or exists (select 1 from public.home_lease where property_id = old.id)
  ) then
    raise exception 'the currency of a property with amounts is fixed' using errcode = 'KU003';
  end if;
  return new;
end
$$;
revoke execute on function public.property_currency_fixed() from public, anon, authenticated;

-- A home's own documents can be its rental agreement or its loan.
alter table public.document drop constraint document_category_check,
  add constraint document_category_check
  check (category in ('purchase_contract', 'land_registry', 'energy_certificate', 'floor_plan', 'other', 'home_lease', 'loan'));

-- restore_backup as in 20261030140000, with the home leases and their rent.
create or replace function public.restore_backup(p_tables jsonb, p_profile jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner() then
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
  insert into public.organization select * from jsonb_populate_recordset(null::public.organization, coalesce(p_tables -> 'organization', '[]'))
    on conflict (id) do update set name = excluded.name, logo_path = excluded.logo_path;
  insert into public.company select * from jsonb_populate_recordset(null::public.company, coalesce(p_tables -> 'company', '[]'));
  -- A backup from before 30.10.2026 has no currency on its properties: they were all in EUR.
  insert into public.property select * from jsonb_populate_recordset(null::public.property,
    (select coalesce(jsonb_agg('{"currency": "EUR"}'::jsonb || p), '[]') from jsonb_array_elements(coalesce(p_tables -> 'property', '[]')) p));
  delete from public.utility where property_id in (select id from public.property);
  if jsonb_array_length(coalesce(p_tables -> 'property_use', '[]')) > 0 then
    delete from public.property_use where property_id in (select id from public.property);
    insert into public.property_use select * from jsonb_populate_recordset(null::public.property_use, p_tables -> 'property_use');
  end if;
  insert into public.home_lease select * from jsonb_populate_recordset(null::public.home_lease, coalesce(p_tables -> 'home_lease', '[]'));
  insert into public.home_rent select * from jsonb_populate_recordset(null::public.home_rent, coalesce(p_tables -> 'home_rent', '[]'));
  insert into public.lease select * from jsonb_populate_recordset(null::public.lease, coalesce(p_tables -> 'lease', '[]'));
  insert into public.tenant select * from jsonb_populate_recordset(null::public.tenant, coalesce(p_tables -> 'tenant', '[]'));
  insert into public.rent_period select * from jsonb_populate_recordset(null::public.rent_period, coalesce(p_tables -> 'rent_period', '[]'));
  insert into public.contract select * from jsonb_populate_recordset(null::public.contract, coalesce(p_tables -> 'contract', '[]'));
  insert into public.contract_amount select * from jsonb_populate_recordset(null::public.contract_amount, coalesce(p_tables -> 'contract_amount', '[]'));
  insert into public.expense select * from jsonb_populate_recordset(null::public.expense, coalesce(p_tables -> 'expense', '[]'));
  insert into public.utility select * from jsonb_populate_recordset(null::public.utility, coalesce(p_tables -> 'utility', '[]'));
  insert into public.tenant_bill select * from jsonb_populate_recordset(null::public.tenant_bill, coalesce(p_tables -> 'tenant_bill', '[]'));
  insert into public.maintenance select * from jsonb_populate_recordset(null::public.maintenance, coalesce(p_tables -> 'maintenance', '[]'));
  -- Open reminders first: a done time points at its reminder (repeat_of).
  insert into public.reminder select r.* from jsonb_populate_recordset(null::public.reminder, coalesce(p_tables -> 'reminder', '[]')) r where r.repeat_of is null;
  insert into public.reminder select r.* from jsonb_populate_recordset(null::public.reminder, coalesce(p_tables -> 'reminder', '[]')) r where r.repeat_of is not null;
  insert into public.document select * from jsonb_populate_recordset(null::public.document, coalesce(p_tables -> 'document', '[]'));
end
$$;
revoke execute on function public.restore_backup(jsonb, jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb, jsonb) to authenticated;
