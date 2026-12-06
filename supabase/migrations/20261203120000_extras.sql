-- Extras (26.11.2026, docs/property-types-extras.md §4 and §6, PR 5): a garage, parking spot or storage that belongs to
-- a main property (an apartment, house or business space). An extra is a property row with a name ("Parking 1"); its
-- link history is property_link, each entry running until the next, as property_use; property.main_property_id holds
-- the latest entry's main, kept by triggers (never written directly). The latest entry counts even when it starts
-- after today: an unlink from a later date (PR 6) must compare its date with today itself. Its costs stay on the
-- main property's rows, marked with extra_id, so no money calculation changes. Only adds: no row changes, and the app still on main keeps working on the same database
-- (it never writes the new columns, and nothing it does fires the new checks), except one embed: see section 4. Safe
-- to dry-run in begin; … rollback;.

-- 1. The new columns. name: an extra's own name (not personal data, CONSTRAINTS.md); sold_on and sale_price_cents: an
-- extra sold (PR 6). An older backup without them restores them as null (jsonb_populate_recordset).
alter table public.property
  add column name text check (char_length(name) between 1 and 100),
  add column main_property_id uuid references public.property (id),
  add column sold_on date,
  add column sale_price_cents bigint check (sale_price_cents >= 0);

-- 2. The link history, with the same rules as property_use: seen within the company, changed by its owners.
create table public.property_link (
  id uuid primary key default gen_random_uuid(),
  -- cascade: an extra deleted by mistake (nothing attached to it) takes its links along
  property_id uuid not null references public.property (id) on delete cascade,
  main_property_id uuid references public.property (id), -- null: on its own from valid_from (unlinked)
  valid_from date not null,
  created_at timestamptz not null default now(),
  unique (property_id, valid_from)
);
alter table public.property_link enable row level security;
create policy "see links" on public.property_link for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "owners add links" on public.property_link for insert to authenticated with check (public.can_own(public.property_org(property_id)));
create policy "owners edit links" on public.property_link for update to authenticated using (public.can_own(public.property_org(property_id))) with check (public.can_own(public.property_org(property_id)));
create policy "owners remove links" on public.property_link for delete to authenticated using (public.can_own(public.property_org(property_id)));
revoke all on public.property_link from anon;

-- property.main_property_id follows the latest link (by valid_from) on every change of the history. security invoker:
-- the owner changing the links, who may change the property too. A trigger fires without the caller needing EXECUTE.
create function public.property_link_main() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.property p
     set main_property_id = (select l.main_property_id from public.property_link l where l.property_id = p.id order by l.valid_from desc limit 1)
   where p.id in (old.property_id, new.property_id); -- old is null on insert, new on delete
  return null;
end
$$;
revoke execute on function public.property_link_main() from public, anon, authenticated;
create trigger property_link_main after insert or update or delete on public.property_link
  for each row execute function public.property_link_main();

-- Nor can it be written directly (an insert, an update, create_property's p_property): whatever is sent, it is the
-- latest link's main (none for a new property; its links come after it). security definer: it reads the links past
-- the rules, so it holds whoever writes; it changes nothing itself.
create function public.property_main_from_links() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.main_property_id := (select l.main_property_id from public.property_link l where l.property_id = new.id order by l.valid_from desc limit 1);
  return new;
end
$$;
revoke execute on function public.property_main_from_links() from public, anon, authenticated;
create trigger property_main_from_links before insert or update of main_property_id on public.property
  for each row execute function public.property_main_from_links();

-- 3. A link must fit (KU006): the extra a garage, parking spot or storage, its main an apartment, house or business
-- space (so never an extra itself: no extras of extras), both in one company. Checked for the link saved, and for a
-- property's current link whenever it is added or its type, company or main changes (an extra moved on its own, a
-- main property turned into a garage). At the end of the transaction, so a main property and its extras move together (property_moved below).
-- An unlink (no main) has nothing to fit. security definer: it reads both properties past the rules (a main in a
-- company the caller can't see must still be refused); it changes nothing.
create function public.check_extra_link() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new); -- a link or a property: their fields differ
begin
  if exists (
    select 1
      from public.property e
      join public.property m on m.id = case when tg_table_name = 'property_link' then (v_row ->> 'main_property_id')::uuid else e.main_property_id end
     where case when tg_table_name = 'property_link' then e.id = (v_row ->> 'property_id')::uuid
                else e.id = (v_row ->> 'id')::uuid or e.main_property_id = (v_row ->> 'id')::uuid end
       and (e.type not in ('garage', 'parking', 'storage') or m.type not in ('apartment', 'house', 'business') or e.organization_id <> m.organization_id)
  ) then
    raise exception 'an extra must be a garage, parking spot or storage of an apartment, house or business space in its company' using errcode = 'KU006';
  end if;
  return null;
end
$$;
revoke execute on function public.check_extra_link() from public, anon, authenticated;
create constraint trigger property_link_check after insert or update on public.property_link
  deferrable initially deferred for each row execute function public.check_extra_link();
create constraint trigger property_extra_check after insert or update of type, organization_id, main_property_id on public.property
  deferrable initially deferred for each row execute function public.check_extra_link();

-- 4. Costs marked with an extra (null: the property itself), on the main property's rows. The extra must have been
-- linked to that property at some time (KU007): its past costs stay where they were when it is unlinked.
-- Note: maintenance now has two foreign keys to property, so an embed of property from maintenance must name one
-- (lib/contractor-data.ts: property!property_id). That change must be live before this is applied.
alter table public.contract add column extra_id uuid references public.property (id);
alter table public.expense add column extra_id uuid references public.property (id);
alter table public.maintenance add column extra_id uuid references public.property (id);
alter table public.document add column extra_id uuid references public.property (id);
alter table public.reminder add column extra_id uuid references public.property (id);

create function public.check_extra_id() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if new.extra_id is not null and not exists (
    select 1 from public.property_link l where l.property_id = new.extra_id and l.main_property_id = new.property_id
  ) then
    raise exception 'an extra that was never linked to this property' using errcode = 'KU007';
  end if;
  return new;
end
$$;
revoke execute on function public.check_extra_id() from public, anon, authenticated;
create trigger contract_extra before insert or update of extra_id, property_id on public.contract for each row execute function public.check_extra_id();
create trigger expense_extra before insert or update of extra_id, property_id on public.expense for each row execute function public.check_extra_id();
create trigger maintenance_extra before insert or update of extra_id, property_id on public.maintenance for each row execute function public.check_extra_id();
create trigger document_extra before insert or update of extra_id, property_id on public.document for each row execute function public.check_extra_id();
create trigger reminder_extra before insert or update of extra_id, property_id on public.reminder for each row execute function public.check_extra_id();
-- A document's Edit changes what it is for too (its note and type only, until now).
grant update (extra_id) on public.document to authenticated;

-- 5. Extras follow their main property. Moving it (property_moved as in 20261129120000) moves its extras in the same
-- step; an extra moved on its own is refused at the end of the transaction (KU006 above).
create or replace function public.property_moved() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.organization where id = new.organization_id and archived_at is not null) then
    raise exception 'a property is not moved into an archived company' using errcode = '23514';
  end if;
  update public.reminder set organization_id = new.organization_id where property_id = new.id;
  update public.property set organization_id = new.organization_id where main_property_id = new.id;
  return new;
end $$;

-- Archiving a main property archives its extras with it (the same time), and restoring it restores those archived
-- with it, not one archived (or sold) on its own before. security invoker: the owner archiving it.
create function public.property_archived() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.property set archived_at = new.archived_at
   where main_property_id = new.id and archived_at is not distinct from old.archived_at;
  return null;
end
$$;
revoke execute on function public.property_archived() from public, anon, authenticated;
create trigger property_archived after update of archived_at on public.property
  for each row when (old.archived_at is distinct from new.archived_at and new.main_property_id is null)
  execute function public.property_archived();

-- 6. Extras added to a main property (p_main; the Add property wizard's "Belongs to a property", and create_property
-- below): p_extras is [{ type, name, ownership, rent_cents, since, rent_name }]. Each extra is a property in the main's
-- company, at its address, in its country and currency, not in use (it follows the main property), linked from today,
-- without starting utilities (its bills are the main property's). A rented one gets its rent as a monthly fixed cost
-- on the main property, marked with it (rent_name, already translated: "Garage rent"), from since's month. Today is the
-- company's (its time zone, else Europe/Stockholm), as the app's todayIso. The main must be a main property the caller
-- sees and not archived (KU006 refuses a main of another type, or in another company, at the end too). security
-- invoker: every rule above applies (owners of the company only). Returns the new extras' ids.
create function public.add_extras(p_main uuid, p_extras jsonb) returns setof uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_main public.property;
  v_today date;
  v_extra uuid;
  v_contract uuid;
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
      insert into public.contract (property_id, extra_id, kind, name) values (v_main.id, v_extra, 'other', x ->> 'rent_name')
      returning id into v_contract;
      insert into public.contract_amount (contract_id, valid_from, amount_cents, frequency)
      values (v_contract, date_trunc('month', (x ->> 'since')::date)::date, (x ->> 'rent_cents')::integer, 'monthly');
    end if;
    return next v_extra;
  end loop;
end
$$;
revoke execute on function public.add_extras(uuid, jsonb) from public, anon;
grant execute on function public.add_extras(uuid, jsonb) to authenticated;

-- A new property in one step (the Add property wizard): the property (p_property: its columns, as the app's insert
-- sends them, with its id and company), its use from today when not the long-term rental its trigger gives it (as
-- save_property_uses), and its extras (p_extras, as add_extras above). security invoker, as add_extras. Returns the new
-- property's id.
create function public.create_property(p_property jsonb, p_use text, p_extras jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_main public.property;
begin
  -- Only the columns sent (quote_ident: a key that is no column is an error), so the others keep their defaults.
  execute format('insert into public.property (%1$s) select %1$s from jsonb_populate_record(null::public.property, $1) returning *',
                 (select string_agg(quote_ident(k), ', ') from jsonb_object_keys(p_property) k))
     into v_main using p_property;
  if p_use is distinct from 'long_term' then
    perform public.save_property_uses(v_main.id, jsonb_build_array(jsonb_build_object('use', p_use, 'valid_from',
      (now() at time zone coalesce((select o.time_zone from public.organization o where o.id = v_main.organization_id), 'Europe/Stockholm'))::date)));
  end if;
  if jsonb_array_length(coalesce(p_extras, '[]')) > 0 then
    perform public.add_extras(v_main.id, p_extras);
  end if;
  return v_main.id;
end
$$;
revoke execute on function public.create_property(jsonb, text, jsonb) from public, anon;
grant execute on function public.create_property(jsonb, text, jsonb) to authenticated;

-- 7. restore_backup as in 20261123120000, with property_link after property_use (before the costs marked with an
-- extra). A backup from before extras has none: it restores as before. Its properties' main_property_id is set from
-- the links once they are in (property_main_from_links, property_link_main), whatever the backup says.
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
  insert into public.property_link select * from jsonb_populate_recordset(null::public.property_link, coalesce(p_tables -> 'property_link', '[]'));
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
revoke execute on function public.restore_backup(jsonb, jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb, jsonb) to authenticated;

-- 8. A repeating reminder's done copy keeps the extra it is for (the same property, so KU007 passes as before).
create or replace function public.complete_reminder(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.reminder;
begin
  select * into r from public.reminder where id = p_id and done_at is null for update;
  if not found or not public.can_edit(r.organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.property p where p.id = r.property_id and p.archived_at is not null) then
    raise exception 'reminder not found, already done or on an archived property';
  end if;
  if r.repeat = 'none' then
    update public.reminder set done_at = now(), done_by = auth.uid() where id = r.id;
  else
    insert into public.reminder (property_id, organization_id, title, due_on, starts_on, notes, done_at, done_by, repeat_of, created_by, extra_id)
    values (r.property_id, r.organization_id, r.title, r.due_on, r.due_on, r.notes, now(), auth.uid(), r.id, r.created_by, r.extra_id);
    update public.reminder set due_on = public.reminder_next(r.starts_on, r.due_on, r.repeat) where id = r.id;
  end if;
end $$;
revoke execute on function public.complete_reminder(uuid) from public, anon;
grant execute on function public.complete_reminder(uuid) to authenticated;

-- 9. One running insurance per part of a property (the owner's answer, 27.11.2026): one for the property itself and one
-- for each of its extras, in place of one per property (20261023120000). Looser than before, so the app on main keeps
-- working.
drop index public.contract_one_running_insurance;
create unique index contract_one_running_insurance on public.contract (property_id, coalesce(extra_id, property_id)) where kind = 'insurance' and last_month is null;

-- 10. Indexes on the new references: a main property's extras and links, and the rows marked with an extra.
create index on public.property (main_property_id) where main_property_id is not null;
create index on public.property_link (main_property_id);
create index on public.contract (extra_id) where extra_id is not null;
create index on public.expense (extra_id) where extra_id is not null;
create index on public.maintenance (extra_id) where extra_id is not null;
create index on public.document (extra_id) where extra_id is not null;
create index on public.reminder (extra_id) where extra_id is not null;
