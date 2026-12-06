-- Provider history (backlog, 7.11.2026): who a utility or a fixed cost is paid to, over time, so changing the company
-- no longer rewrites the past. A new provider starts on the 1st of a month; the first one also covers the time before
-- it (like the use history). Each period has its company (optional) and customer number; the meter number stays on the
-- utility, and bills and amounts stay on the utility or cost.
-- Expand-only: utility.company_id / customer_number and a fixed cost's contract.company_id / customer_number stay, as
-- the app before this change still reads them, until a later cleanup; insurance keeps its company on the policy.
create table public.provider (
  id uuid primary key default gen_random_uuid(),
  utility_id uuid references public.utility (id) on delete cascade,
  contract_id uuid references public.contract (id) on delete cascade,
  valid_from date not null check (extract(day from valid_from) = 1),
  company_id uuid references public.company (id), -- no cascade: a company in use can't be removed
  customer_number text check (char_length(customer_number) <= 100),
  created_at timestamptz not null default now(),
  constraint provider_one_owner check (num_nonnulls(utility_id, contract_id) = 1),
  unique (utility_id, valid_from),
  unique (contract_id, valid_from)
);
create index on public.provider (company_id);

alter table public.provider enable row level security;
create policy "members read providers" on public.provider for select to authenticated using ((select public.is_member()));
create policy "owners add providers" on public.provider for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit providers" on public.provider for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owners remove providers" on public.provider for delete to authenticated using ((select public.is_owner()));
revoke all on public.provider from anon;

-- Each utility and fixed cost with a company or customer number (and no provider yet) gets its first period from them,
-- starting at its first bill (a utility) or first amount (a fixed cost), else the month it was added. Run here once,
-- and by restore_backup for a backup made before this table; not callable from the app.
create function public.first_providers() returns void
language sql security definer set search_path = ''
as $$
  insert into public.provider (utility_id, valid_from, company_id, customer_number)
  select u.id,
         coalesce((select min(b.month) from public.tenant_bill b where b.utility_id = u.id), date_trunc('month', u.created_at)::date),
         u.company_id, u.customer_number
    from public.utility u
   where (u.company_id is not null or u.customer_number is not null)
     and not exists (select 1 from public.provider p where p.utility_id = u.id);
  insert into public.provider (contract_id, valid_from, company_id, customer_number)
  select c.id,
         coalesce((select min(a.valid_from) from public.contract_amount a where a.contract_id = c.id), date_trunc('month', c.created_at)::date),
         c.company_id, c.customer_number
    from public.contract c
   where c.kind <> 'insurance'
     and (c.company_id is not null or c.customer_number is not null)
     and not exists (select 1 from public.provider p where p.contract_id = c.id);
$$;
revoke execute on function public.first_providers() from public, anon, authenticated;

select public.first_providers();

-- restore_backup: the providers come back too; a backup made before this table has none, so they are made from its
-- utilities' and fixed costs' companies, as above. Otherwise as in 20261031170000.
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
    perform public.first_providers();
  end if;
  insert into public.maintenance select * from jsonb_populate_recordset(null::public.maintenance, coalesce(p_tables -> 'maintenance', '[]'));
  -- Open reminders first: a done time points at its reminder (repeat_of).
  insert into public.reminder select r.* from jsonb_populate_recordset(null::public.reminder, coalesce(p_tables -> 'reminder', '[]')) r where r.repeat_of is null;
  insert into public.reminder select r.* from jsonb_populate_recordset(null::public.reminder, coalesce(p_tables -> 'reminder', '[]')) r where r.repeat_of is not null;
  insert into public.document select * from jsonb_populate_recordset(null::public.document, coalesce(p_tables -> 'document', '[]'));
end
$$;
revoke execute on function public.restore_backup(jsonb, jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb, jsonb) to authenticated;
