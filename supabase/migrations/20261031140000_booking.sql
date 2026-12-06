-- Bookings (31.10.2026, docs/property-uses-plan.md, increment 7): a short-term rental's stays. The payout is income on
-- the check-in date and the tourist tax a cost on it. Stays may not overlap, but a check-in on the day of the previous
-- check-out is fine. A cancelled booking keeps what was still paid out and frees its nights. The guest's name is
-- removed for real two years after check-out (nightly, pg_cron); the booking stays. Only adds: today's app keeps working.
create table public.booking (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.property (id),
  check_in date not null,
  check_out date not null,
  guest_name text check (char_length(guest_name) between 1 and 200),                -- empty once removed
  guests smallint not null check (guests between 1 and 99),
  source text not null check (source in ('airbnb', 'booking', 'direct')),
  payout_cents integer not null check (payout_cents >= 0),
  tourist_tax_cents integer check (tourist_tax_cents >= 0),
  currency text not null default 'EUR' check (currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  cancelled_at timestamptz,
  name_removed_at timestamptz,
  created_at timestamptz not null default now(),
  check (check_out > check_in),
  check (guest_name is not null or name_removed_at is not null),
  exclude using gist (property_id with =, daterange(check_in, check_out, '[)') with &&) where (cancelled_at is null)
);
create index on public.booking (property_id);

alter table public.booking enable row level security;
create policy "members read bookings" on public.booking for select to authenticated using ((select public.is_member()));
create policy "owners add bookings" on public.booking for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit bookings" on public.booking for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
-- A booking added by mistake can go (a guest's cancellation is kept instead, with what was still paid out).
create policy "owners remove bookings" on public.booking for delete to authenticated using ((select public.is_owner()));
revoke all on public.booking from anon;

-- Its amounts are in the property's currency, as every amount is (20261030140000), and they fix it.
create or replace function public.amount_currency() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_table_name in ('lease', 'expense', 'maintenance', 'home_lease', 'booking') then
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
create trigger booking_currency before insert or update on public.booking for each row execute function public.amount_currency();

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
    or exists (select 1 from public.booking where property_id = old.id)
  ) then
    raise exception 'the currency of a property with amounts is fixed' using errcode = 'KU003';
  end if;
  return new;
end
$$;
revoke execute on function public.property_currency_fixed() from public, anon, authenticated;

-- check_property_uses as in 20261030120000, and bookings only fall in its short-term rental (KU004), like leases in
-- its long-term rental. A cancelled one doesn't count.
create or replace function public.check_property_uses() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare
  v_property uuid;
begin
  if tg_op = 'DELETE' then v_property := old.property_id; else v_property := new.property_id; end if;
  if not exists (select 1 from public.property where id = v_property) then
    return null; -- the property itself was deleted (added by mistake)
  end if;
  if not exists (select 1 from public.property_use where property_id = v_property) then
    raise exception 'a property needs a use' using errcode = 'KU002';
  end if;
  if exists (
    select 1
      from public.lease l
      join (
        select u.use,
               case when row_number() over w = 1 then null else u.valid_from end as from_day,
               lead(u.valid_from) over w as next_from
          from public.property_use u
         where u.property_id = v_property
        window w as (order by u.valid_from)
      ) p on p.use <> 'long_term' and daterange(p.from_day, p.next_from, '[)') && daterange(l.start_date, l.end_date, '[]')
     where l.property_id = v_property and l.cancelled_at is null
  ) then
    raise exception 'a lease falls outside the long-term rental' using errcode = 'KU001';
  end if;
  if exists (
    select 1
      from public.booking b
      join (
        select u.use,
               case when row_number() over w = 1 then null else u.valid_from end as from_day,
               lead(u.valid_from) over w as next_from
          from public.property_use u
         where u.property_id = v_property
        window w as (order by u.valid_from)
      ) p on p.use <> 'short_term' and daterange(p.from_day, p.next_from, '[)') && daterange(b.check_in, b.check_out, '[)')
     where b.property_id = v_property and b.cancelled_at is null
  ) then
    raise exception 'a booking falls outside the short-term rental' using errcode = 'KU004';
  end if;
  return null;
end
$$;
revoke execute on function public.check_property_uses() from public, anon, authenticated;
create constraint trigger booking_use_check after insert or update on public.booking
  deferrable initially deferred for each row execute function public.check_property_uses();

-- Two years after check-out a guest's name is removed for real; the booking stays. Running it again changes nothing.
-- Returns how many names it removed. Run nightly by pg_cron as postgres (the tables' owner, so no access rule stops it).
create function public.remove_old_guest_names() returns integer
language sql security invoker set search_path = ''
as $$
  with removed as (
    update public.booking set guest_name = null, name_removed_at = now()
     where guest_name is not null and check_out < current_date - interval '2 years'
    returning 1
  )
  select count(*)::integer from removed
$$;
revoke execute on function public.remove_old_guest_names() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('remove-old-guest-names', '17 3 * * *', 'select public.remove_old_guest_names()');

-- restore_backup as in 20261030180000, with the bookings (after the uses, which they must fall in). A booking restored
-- with a name older than two years loses it the next night.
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
