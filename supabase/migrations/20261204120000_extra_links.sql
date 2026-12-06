-- Unlink, Sold and Link one you have (27.11.2026, docs/property-types-extras-plan.md PR 6, the owner's answers there):
-- three steps on an extra's link history (property_link, 20261203120000), each one transaction. Each day is the
-- company's today at the latest (property.main_property_id follows the latest entry, so a later day would act at once)
-- (KU010) and after the extra's latest link entry (KU008). The past stays where it was: an extra's rows on its main
-- property (marked with extra_id) stay there, its own rows stay its own; only running costs end (those with no last
-- month, or one after the month before the day). A cost not started by then gets a last month before its first: it
-- counts nothing and Bills lists it under Ended, its record kept. A cost ended so loses its "Contract ends" reminder, as
-- Bills' Stop removes it (lib/reminders.ts syncContractReminder). Only adds functions: the app on main keeps working.
-- Safe to dry-run in begin; … rollback;.

-- KU010: the day is after today in the extra's company (its time zone, else Europe/Stockholm, as add_extras); KU008: it
-- is not after its latest link entry (or none). security invoker; executable by signed-in users, as the steps below run
-- as them.
create function public.check_link_date(p_extra uuid, p_on date) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_on > (now() at time zone coalesce((select o.time_zone from public.organization o join public.property p on p.organization_id = o.id where p.id = p_extra), 'Europe/Stockholm'))::date then
    raise exception 'a link change is dated today at the latest' using errcode = 'KU010';
  end if;
  if p_on is null or p_on <= (select max(l.valid_from) from public.property_link l where l.property_id = p_extra) then
    raise exception 'a link change is dated after the latest one' using errcode = 'KU008';
  end if;
end
$$;
revoke execute on function public.check_link_date(uuid, date) from public, anon;
grant execute on function public.check_link_date(uuid, date) to authenticated;

-- Unlink: from p_on the extra is a property of its own, with its use from then (p_use; its type's check, KU005, refuses
-- one it doesn't offer) and its own address (p_address: street, postal_code, city, country). Its running costs on the
-- main property (marked with it, no last month) end with the month of the day before p_on; what was recorded until
-- then stays on the main property. Only a linked extra, not archived (KU006). security invoker: owners of its company
-- only, by the rules.
create function public.unlink_extra(p_extra uuid, p_on date, p_use text, p_address jsonb) returns void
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
end
$$;
revoke execute on function public.unlink_extra(uuid, date, text, jsonb) from public, anon;
grant execute on function public.unlink_extra(uuid, date, text, jsonb) to authenticated;

-- Sold (an extra not rented, its ownership unset too, as the form shows the price; p_price_cents optional) or Stopped
-- renting (a rented one; no price kept): sold_on is p_on, the extra is archived now, and its running costs on the main
-- property end as at an unlink. Its link stays, so its history stays the main property's. Only a linked extra, not
-- archived (KU006). security invoker, as unlink_extra.
create function public.end_extra(p_extra uuid, p_on date, p_price_cents bigint default null) returns void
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
end
$$;
revoke execute on function public.end_extra(uuid, date, bigint) from public, anon;
grant execute on function public.end_extra(uuid, date, bigint) to authenticated;

-- Link one you have: a garage, parking spot or storage on its own, not archived, becomes an extra of p_main (an
-- apartment, house or business space of the same company, not archived; else KU006) from p_on. Not with a lease or a
-- rental agreement of its own (Housing) on or after p_on (KU009): a linked extra has neither. Its use is Not in use from p_on (it follows the main property), and its
-- own running costs end with the month of the day before p_on; its own past stays its own. security invoker, as
-- unlink_extra.
create function public.link_extra(p_extra uuid, p_main uuid, p_on date) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_extra public.property;
  v_main public.property;
  v_end date := date_trunc('month', p_on - 1)::date; -- running costs' last month: the month of the day before
begin
  select * into v_extra from public.property where id = p_extra;
  select * into v_main from public.property where id = p_main;
  if v_extra.id is null or v_extra.main_property_id is not null or v_extra.archived_at is not null or v_extra.type not in ('garage', 'parking', 'storage')
     or v_main.id is null or v_main.main_property_id is not null or v_main.archived_at is not null or v_main.type not in ('apartment', 'house', 'business')
     or v_extra.organization_id <> v_main.organization_id then
    raise exception 'a garage, parking spot or storage on its own is linked to an apartment, house or business space in its company' using errcode = 'KU006';
  end if;
  perform public.check_link_date(p_extra, p_on);
  if exists (select 1 from public.lease l where l.property_id = p_extra and l.cancelled_at is null and (l.end_date is null or l.end_date >= p_on))
     or exists (select 1 from public.home_lease h where h.property_id = p_extra and h.cancelled_at is null and (h.end_date is null or h.end_date >= p_on)) then
    raise exception 'a lease on or after the day it is linked' using errcode = 'KU009';
  end if;
  insert into public.property_link (property_id, main_property_id, valid_from) values (p_extra, p_main, p_on);
  -- The first use also covers the time before it: moved back to the day before rather than deleted, so earlier time
  -- keeps its use (else not_in_use would reach back over it, and a past lease there would fail KU001).
  update public.property_use set valid_from = p_on - 1
   where property_id = p_extra and valid_from >= p_on and valid_from = (select min(u.valid_from) from public.property_use u where u.property_id = p_extra);
  delete from public.property_use where property_id = p_extra and valid_from >= p_on;
  insert into public.property_use (property_id, use, valid_from) values (p_extra, 'not_in_use', p_on);
  with ended as (update public.contract set last_month = v_end where property_id = p_extra and (last_month is null or last_month > v_end) returning id)
  delete from public.reminder where provider_id in (select p.id from public.provider p where p.contract_id in (select id from ended));
end
$$;
revoke execute on function public.link_extra(uuid, uuid, date) from public, anon;
grant execute on function public.link_extra(uuid, uuid, date) to authenticated;
