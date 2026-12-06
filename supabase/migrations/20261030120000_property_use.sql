-- Property uses (30.10.2026, docs/property-uses-plan.md, increment 1): how each property is used, kept as a history
-- of "used as X from date Y", like the rent schedule. Each entry runs until the next one; the first one also covers
-- the time before its date. A change of use adds an entry: nothing else is deleted or changed.
create table public.property_use (
  id uuid primary key default gen_random_uuid(),
  -- cascade: a property deleted by mistake (nothing attached to it) takes its uses along
  property_id uuid not null references public.property (id) on delete cascade,
  use text not null check (use in ('long_term', 'short_term', 'primary_home', 'holiday_home', 'not_in_use')),
  valid_from date not null,
  created_at timestamptz not null default now(),
  unique (property_id, valid_from)
);
alter table public.property_use enable row level security;

create policy "members read uses" on public.property_use for select to authenticated using ((select public.is_member()));
create policy "owners add uses" on public.property_use for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit uses" on public.property_use for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
-- Any entry can go (one added by mistake), as long as one stays: checked by check_property_uses below.
create policy "owners remove uses" on public.property_use for delete to authenticated using ((select public.is_owner()));
revoke all on public.property_use from anon;

-- Every property so far is a long-term rental: from its first lease's start, or from the day it was added. As the
-- first entry also covers the time before it, no result changes.
insert into public.property_use (property_id, use, valid_from)
select p.id,
       'long_term',
       coalesce(
         (select min(l.start_date) from public.lease l where l.property_id = p.id and l.cancelled_at is null),
         (p.created_at at time zone 'Europe/Stockholm')::date
       )
  from public.property p;

-- A new property starts as a long-term rental from the day it is added; the property form then saves the use picked
-- (and an app version that doesn't know uses keeps working). security invoker: the owner adding it, so the rules
-- above still apply. A trigger fires without the caller needing EXECUTE.
create function public.add_first_use() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.property_use (property_id, use, valid_from)
  values (new.id, 'long_term', (new.created_at at time zone 'Europe/Stockholm')::date);
  return null;
end
$$;
revoke execute on function public.add_first_use() from public, anon, authenticated;
create trigger property_first_use after insert on public.property
  for each row execute function public.add_first_use();

-- A property keeps at least one use (KU002), and leases only fall in its long-term rental: none may overlap a period
-- of another use, the first one reaching back without limit (KU001). Checked at the end of the transaction, so a whole
-- history can be replaced in one step (save_property_uses). The app explains both before saving.
create function public.check_property_uses() returns trigger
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
  return null;
end
$$;
revoke execute on function public.check_property_uses() from public, anon, authenticated;
create constraint trigger property_use_check after insert or update or delete on public.property_use
  deferrable initially deferred for each row execute function public.check_property_uses();
create constraint trigger lease_use_check after insert or update on public.lease
  deferrable initially deferred for each row execute function public.check_property_uses();

-- Saves a property's whole use history at once (the property form): the entries given replace the saved ones.
-- security invoker: the rules above apply (owners only); check_property_uses runs once it is done.
create function public.save_property_uses(p_property_id uuid, p_uses jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.property_use where property_id = p_property_id;
  insert into public.property_use (property_id, use, valid_from)
  select p_property_id, u ->> 'use', (u ->> 'valid_from')::date from jsonb_array_elements(p_uses) as u;
end
$$;
revoke execute on function public.save_property_uses(uuid, jsonb) from public, anon;
grant execute on function public.save_property_uses(uuid, jsonb) to authenticated;

-- restore_backup with property_use. Each new property gets its starting utilities and its first use from its
-- triggers; the backup brings its own. A backup from before 30.10.2026 has no uses: its properties keep the long-term
-- rental their trigger gave them (from the day they were added, which covers the time before too).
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
  insert into public.property select * from jsonb_populate_recordset(null::public.property, coalesce(p_tables -> 'property', '[]'));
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
