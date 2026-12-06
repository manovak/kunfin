-- Property country, land register and ownership (31.10.2026, backlog improvements for 2.0.1). Only adds: today's app
-- keeps working (it sends none of these, and the defaults fit every property it knows).
-- - country: where the property is, one of the countries the currencies cover (ISO 3166 codes; Kosovo XK). Croatia for
--   every property so far and by default.
-- - land_register: a country's own land-register fields where it has no columns of its own (today: {"reference": …}
--   outside Croatia, whose cadastre keeps its four columns), so adding a country's fields needs no migration.
-- - ownership: whether the owners own it or rent it (a home or a plot we rent; rentals are always owned). Rented homes
--   so far (Housing) rent it.
-- - payment and payment_note: how an owned property was paid (cash, a loan, or another way such as an inheritance, with
--   a note). Those with loan data so far: loan; the rest: cash. A rented one has none.
alter table public.property
  add column country text not null default 'HR' check (country in (
    'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
    'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'CH', 'GB', 'AL', 'BA', 'XK', 'ME', 'MK', 'RS')),
  add column land_register jsonb not null default '{}'::jsonb check (jsonb_typeof(land_register) = 'object'),
  add column ownership text not null default 'own' check (ownership in ('own', 'rent')),
  add column payment text check (payment in ('cash', 'loan', 'other')),
  add column payment_note text check (char_length(payment_note) between 1 and 500);

update public.property set ownership = 'rent' where housing = 'rented';
update public.property
   set payment = case when loan_amount_cents is not null or loan_payment_cents is not null then 'loan' else 'cash' end
 where ownership = 'own';

-- restore_backup as in 20261031140000, with the new columns' defaults for older backups.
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
  -- An older backup lacks the newer columns on its properties: EUR (before 30.10.2026), Croatia, owned and no land
  -- register (before 31.10.2026); how one was paid stays empty, which the app reads from its loan data.
  insert into public.property select * from jsonb_populate_recordset(null::public.property,
    (select coalesce(jsonb_agg('{"currency": "EUR", "country": "HR", "land_register": {}, "ownership": "own"}'::jsonb || p), '[]')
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
  insert into public.maintenance select * from jsonb_populate_recordset(null::public.maintenance, coalesce(p_tables -> 'maintenance', '[]'));
  -- Open reminders first: a done time points at its reminder (repeat_of).
  insert into public.reminder select r.* from jsonb_populate_recordset(null::public.reminder, coalesce(p_tables -> 'reminder', '[]')) r where r.repeat_of is null;
  insert into public.reminder select r.* from jsonb_populate_recordset(null::public.reminder, coalesce(p_tables -> 'reminder', '[]')) r where r.repeat_of is not null;
  insert into public.document select * from jsonb_populate_recordset(null::public.document, coalesce(p_tables -> 'document', '[]'));
end
$$;
revoke execute on function public.restore_backup(jsonb, jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb, jsonb) to authenticated;
