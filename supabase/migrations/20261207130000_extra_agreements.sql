-- Extras' rental agreements, step 2 (29.11.2026, docs/property-types-extras.md §4): a rented extra's rent moves from a
-- fixed cost into a rental agreement like Housing's, on its main property and marked with it (step 1, 20261207120000).
-- The app reads a property's own agreement only since step 1, so this can be applied while it runs. Safe to dry-run in
-- begin; … rollback;.

-- 1. Each rented extra's rent becomes its agreement. Until now add_extras saved it as a fixed cost of kind Other on the
-- main property, marked with the extra (lib/extras.ts extraRent read it). For a linked rented extra, not archived and
-- with no open agreement: its first such cost (by when it was added) with amounts, all monthly, becomes an agreement
-- from its first amount's month, due on the 1st (as the cost counted, so the results stay the same), its amounts its
-- rent over time, ending with its last month when it has one, and the landlord of the main property's own agreement
-- (none: its Edit asks). The cost's documents become the agreement's (type Rental agreement), then the cost goes (its
-- amounts, reminders and providers with it), so nothing counts twice. Any other cost stays a running cost.
do $$
declare
  c record;
  v_lease uuid;
begin
  for c in
    select distinct on (k.extra_id) k.id, k.property_id, k.extra_id, k.last_month
      from public.contract k
      join public.property x on x.id = k.extra_id
     where k.kind = 'other' and x.ownership = 'rent' and x.archived_at is null and x.main_property_id = k.property_id
       and not exists (select 1 from public.home_lease h where h.extra_id = k.extra_id and h.cancelled_at is null)
       and exists (select 1 from public.contract_amount a where a.contract_id = k.id)
       and not exists (select 1 from public.contract_amount a where a.contract_id = k.id and a.frequency <> 'monthly')
     order by k.extra_id, k.created_at
  loop
    insert into public.home_lease (property_id, extra_id, landlord_name, start_date, end_date)
    select c.property_id, c.extra_id,
           (select h.landlord_name from public.home_lease h where h.property_id = c.property_id and h.extra_id is null and h.cancelled_at is null),
           min(a.valid_from),
           case when c.last_month is not null then (c.last_month + interval '1 month - 1 day')::date end
      from public.contract_amount a where a.contract_id = c.id
    returning id into v_lease;
    insert into public.home_rent (home_lease_id, valid_from, amount_cents)
    select v_lease, a.valid_from, a.amount_cents from public.contract_amount a where a.contract_id = c.id;
    update public.document set contract_id = null, category = 'home_lease' where contract_id = c.id;
    delete from public.contract where id = c.id;
  end loop;
end
$$;

-- 2. Extras added to a main property, as in 20261203120000, but a rented one gets its rental agreement from since, with
-- its rent then and the landlord of the main property's own agreement (none: the extra's Edit asks), instead of a fixed
-- cost. rent_name is no longer read. Its grants stay as they were (create or replace keeps them).
create or replace function public.add_extras(p_main uuid, p_extras jsonb) returns setof uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_main public.property;
  v_today date;
  v_extra uuid;
  v_lease uuid;
  x jsonb;
begin
  select * into v_main from public.property where id = p_main;
  if v_main.id is null or v_main.archived_at is not null or v_main.main_property_id is not null
     or v_main.type not in ('apartment', 'house', 'business') then
    raise exception 'extras are added to an apartment, house or business space that is not archived' using errcode = 'KU006';
  end if;
  v_today := (now() at time zone coalesce((select o.time_zone from public.organization o where o.id = v_main.organization_id), 'Europe/Stockholm'))::date;
  for x in select value from jsonb_array_elements(coalesce(p_extras, '[]')) loop
    insert into public.property (organization_id, type, name, ownership, street, postal_code, city, country, currency)
    values (v_main.organization_id, x ->> 'type', x ->> 'name', x ->> 'ownership', v_main.street, v_main.postal_code, v_main.city, v_main.country, v_main.currency)
    returning id into v_extra;
    delete from public.utility where property_id = v_extra;
    perform public.save_property_uses(v_extra, jsonb_build_array(jsonb_build_object('use', 'not_in_use', 'valid_from', v_today)));
    insert into public.property_link (property_id, main_property_id, valid_from) values (v_extra, v_main.id, v_today);
    if x ->> 'ownership' = 'rent' then
      insert into public.home_lease (property_id, extra_id, landlord_name, start_date)
      values (v_main.id, v_extra,
              (select h.landlord_name from public.home_lease h where h.property_id = v_main.id and h.extra_id is null and h.cancelled_at is null),
              (x ->> 'since')::date)
      returning id into v_lease;
      insert into public.home_rent (home_lease_id, valid_from, amount_cents) values (v_lease, (x ->> 'since')::date, (x ->> 'rent_cents')::integer);
    end if;
    return next v_extra;
  end loop;
end
$$;

-- 3. An extra's open agreement on p_main ends the day before p_on, or is cancelled when it starts on p_on or later (it
-- never ran). For Unlink, Sold and Stopped renting below; what was recorded until then stays on the main property.
-- security invoker: the caller's rules apply, as in those (owners of the company).
create function public.end_extra_agreement(p_main uuid, p_extra uuid, p_on date) returns void
language sql security invoker set search_path = ''
as $$
  update public.home_lease set cancelled_at = now()
   where property_id = p_main and extra_id = p_extra and cancelled_at is null and start_date >= p_on;
  update public.home_lease set end_date = p_on - 1
   where property_id = p_main and extra_id = p_extra and cancelled_at is null and (end_date is null or end_date >= p_on);
$$;
revoke execute on function public.end_extra_agreement(uuid, uuid, date) from public, anon;
grant execute on function public.end_extra_agreement(uuid, uuid, date) to authenticated;

-- Unlink as in 20261205120000 and Sold or Stopped renting as in 20261204120000, each also ending the extra's agreement.
-- Their grants stay as they were.
create or replace function public.unlink_extra(p_extra uuid, p_on date, p_use text, p_address jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_extra public.property;
  v_end date := date_trunc('month', p_on - 1)::date; -- running costs' last month: the month of the day before
begin
  select * into v_extra from public.property where id = p_extra;
  if v_extra.id is null or v_extra.main_property_id is null or v_extra.archived_at is not null then
    raise exception 'only a linked extra that is not archived is unlinked' using errcode = 'KU006';
  end if;
  perform public.check_link_date(p_extra, p_on);
  insert into public.property_link (property_id, main_property_id, valid_from) values (p_extra, null, p_on);
  -- The first use also covers the time before it: moved back to the day before rather than deleted, so earlier time
  -- keeps its use (else not_in_use would reach back over it, and a past lease there would fail KU001).
  update public.property_use set valid_from = p_on - 1
   where property_id = p_extra and valid_from >= p_on and valid_from = (select min(u.valid_from) from public.property_use u where u.property_id = p_extra);
  delete from public.property_use where property_id = p_extra and valid_from >= p_on;
  insert into public.property_use (property_id, use, valid_from) values (p_extra, p_use, p_on);
  update public.property
     set street = p_address ->> 'street', postal_code = p_address ->> 'postal_code', city = p_address ->> 'city', country = p_address ->> 'country'
   where id = p_extra;
  with ended as (
    update public.contract set last_month = v_end
     where property_id = v_extra.main_property_id and extra_id = p_extra and (last_month is null or last_month > v_end) returning id
  )
  delete from public.reminder where provider_id in (select p.id from public.provider p where p.contract_id in (select id from ended));
  perform public.end_extra_agreement(v_extra.main_property_id, p_extra, p_on);
  update public.reminder set property_id = p_extra, extra_id = null
   where property_id = v_extra.main_property_id and extra_id = p_extra and done_at is null
     and contract_id is null and maintenance_id is null and provider_id is null;
end
$$;

create or replace function public.end_extra(p_extra uuid, p_on date, p_price_cents bigint default null) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_extra public.property;
  v_end date := date_trunc('month', p_on - 1)::date; -- running costs' last month: the month of the day before
begin
  select * into v_extra from public.property where id = p_extra;
  if v_extra.id is null or v_extra.main_property_id is null or v_extra.archived_at is not null then
    raise exception 'only a linked extra that is not archived is sold' using errcode = 'KU006';
  end if;
  perform public.check_link_date(p_extra, p_on);
  update public.property
     set sold_on = p_on, sale_price_cents = case when v_extra.ownership is distinct from 'rent' then p_price_cents end, archived_at = now()
   where id = p_extra;
  if not found then
    raise exception 'not allowed' using errcode = '42501'; -- not an owner: the rules hid the row from the update
  end if;
  with ended as (
    update public.contract set last_month = v_end
     where property_id = v_extra.main_property_id and extra_id = p_extra and (last_month is null or last_month > v_end) returning id
  )
  delete from public.reminder where provider_id in (select p.id from public.provider p where p.contract_id in (select id from ended));
  perform public.end_extra_agreement(v_extra.main_property_id, p_extra, p_on);
end
$$;
