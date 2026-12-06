-- Cleanup after provider history (20261107140000, expand-only then): who a utility or a fixed cost is paid to lives
-- only in public.provider now. utility.company_id / customer_number and contract.customer_number go; a fixed cost's
-- contract.company_id is cleared (the column stays: it is an insurance policy's insurer).

-- Stop if any company or customer number is still only in the old columns (every one was copied to a first provider).
do $$
begin
  if exists (select 1 from public.utility u
              where (u.company_id is not null or u.customer_number is not null)
                and not exists (select 1 from public.provider p where p.utility_id = u.id))
     or exists (select 1 from public.contract c
                 where c.kind <> 'insurance' and (c.company_id is not null or c.customer_number is not null)
                   and not exists (select 1 from public.provider p where p.contract_id = c.id)) then
    raise exception 'a company or customer number is not in public.provider yet';
  end if;
end
$$;

-- A backup made before provider history has no providers: they are made from its utilities' and fixed costs'
-- companies as before, now read from the backup itself (the columns are gone), starting at the first bill (a utility)
-- or first amount (a fixed cost), else the month it was added. Only for restore_backup.
drop function public.first_providers();
create function public.first_providers(p_tables jsonb) returns void
language sql security definer set search_path = ''
as $$
  insert into public.provider (utility_id, valid_from, company_id, customer_number)
  select u.id,
         coalesce((select min(b.month) from public.tenant_bill b where b.utility_id = u.id), date_trunc('month', u.created_at)::date),
         u.company_id, u.customer_number
    from jsonb_to_recordset(coalesce(p_tables -> 'utility', '[]')) as u(id uuid, company_id uuid, customer_number text, created_at timestamptz)
   where (u.company_id is not null or u.customer_number is not null)
     and not exists (select 1 from public.provider p where p.utility_id = u.id);
  insert into public.provider (contract_id, valid_from, company_id, customer_number)
  select c.id,
         coalesce((select min(a.valid_from) from public.contract_amount a where a.contract_id = c.id), date_trunc('month', c.created_at)::date),
         c.company_id, c.customer_number
    from jsonb_to_recordset(coalesce(p_tables -> 'contract', '[]')) as c(id uuid, kind text, company_id uuid, customer_number text, created_at timestamptz)
   where c.kind <> 'insurance'
     and (c.company_id is not null or c.customer_number is not null)
     and not exists (select 1 from public.provider p where p.contract_id = c.id);
$$;
revoke execute on function public.first_providers(jsonb) from public, anon, authenticated;

-- restore_backup: providers from a backup made before provider history come from its own rows (first_providers), and
-- a fixed cost keeps no company of its own. Otherwise as in 20261107140000.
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
  -- An older backup lacks the newer columns on its properties: EUR (before 30.10.2026); Croatia, no land register,
  -- rented when its Housing was Rented, else owned, and paid by loan when it has loan data, else cash (before
  -- 31.10.2026, as 20261031160000 set them for the properties then).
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
end
$$;
revoke execute on function public.restore_backup(jsonb, jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb, jsonb) to authenticated;

-- The old columns: a fixed cost's company cleared, the rest dropped.
update public.contract set company_id = null where kind <> 'insurance' and company_id is not null;
alter table public.utility drop column company_id, drop column customer_number;
alter table public.contract drop column customer_number;
