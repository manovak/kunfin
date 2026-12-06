-- A currency per property (30.10.2026, docs/property-uses-plan.md, increment 3): every amount of a property is in its
-- currency. Existing properties are in EUR, as all their amounts already are. Only adds and widens: an app version
-- that sends no currency keeps working (it gets the property's, which is EUR for every property it can create).
alter table public.property
  add column currency text not null default 'EUR'
  check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF'));

-- Each amount's currency: the same list (it was EUR only).
alter table public.lease drop constraint lease_currency_check,
  add constraint lease_currency_check check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF'));
alter table public.rent_period drop constraint rent_period_currency_check,
  add constraint rent_period_currency_check check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF'));
alter table public.contract_amount drop constraint contract_amount_currency_check,
  add constraint contract_amount_currency_check check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF'));
alter table public.expense drop constraint expense_currency_check,
  add constraint expense_currency_check check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF'));
alter table public.tenant_bill drop constraint tenant_bill_currency_check,
  add constraint tenant_bill_currency_check check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF'));
alter table public.maintenance drop constraint maintenance_currency_check,
  add constraint maintenance_currency_check check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF'));

-- Every amount takes its property's currency, whatever was sent, so the two can never differ. security invoker: the
-- caller's rules apply (members read every property). A trigger fires without the caller needing EXECUTE.
create function public.amount_currency() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_table_name in ('lease', 'expense', 'maintenance') then
    new.currency := (select p.currency from public.property p where p.id = new.property_id);
  elsif tg_table_name = 'rent_period' then
    new.currency := (select p.currency from public.lease l join public.property p on p.id = l.property_id where l.id = new.lease_id);
  elsif tg_table_name = 'contract_amount' then
    new.currency := (select p.currency from public.contract c join public.property p on p.id = c.property_id where c.id = new.contract_id);
  elsif tg_table_name = 'tenant_bill' then
    new.currency := (select p.currency from public.utility u join public.property p on p.id = u.property_id where u.id = new.utility_id);
  end if;
  return new;
end
$$;
revoke execute on function public.amount_currency() from public, anon, authenticated;
create trigger lease_currency before insert or update on public.lease for each row execute function public.amount_currency();
create trigger rent_period_currency before insert or update on public.rent_period for each row execute function public.amount_currency();
create trigger contract_amount_currency before insert or update on public.contract_amount for each row execute function public.amount_currency();
create trigger expense_currency before insert or update on public.expense for each row execute function public.amount_currency();
create trigger tenant_bill_currency before insert or update on public.tenant_bill for each row execute function public.amount_currency();
create trigger maintenance_currency before insert or update on public.maintenance for each row execute function public.amount_currency();

-- A property's currency is fixed once it has amounts elsewhere: a lease, a fixed cost or insurance, a one-off cost, a
-- tenant bill or a maintenance cost (KU003). Its own price and loan are in the same form as the currency and are
-- corrected together with it. Utilities without bills don't count (every property starts with some).
create function public.property_currency_fixed() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if new.currency <> old.currency and (
       exists (select 1 from public.lease where property_id = old.id)
    or exists (select 1 from public.contract where property_id = old.id)
    or exists (select 1 from public.expense where property_id = old.id)
    or exists (select 1 from public.utility u join public.tenant_bill b on b.utility_id = u.id where u.property_id = old.id)
    or exists (select 1 from public.maintenance where property_id = old.id and cost_cents is not null)
  ) then
    raise exception 'the currency of a property with amounts is fixed' using errcode = 'KU003';
  end if;
  return new;
end
$$;
revoke execute on function public.property_currency_fixed() from public, anon, authenticated;
create trigger property_currency_fixed before update of currency on public.property
  for each row execute function public.property_currency_fixed();

-- restore_backup as in 20261030120000, with each property's currency (EUR when an older backup has none; without
-- it the not-null rule would refuse the restore).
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
