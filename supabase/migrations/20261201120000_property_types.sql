-- Property types, part 1 of 2 (24.11.2026, docs/property-types-extras-plan.md, PR 1): ten types beside the old land,
-- and a sixth use, Our own use (own_use). Applied (with the owner's OK) before PR 1's preview is tested: it only adds,
-- so the app still on main keeps working on the same database meanwhile (it can still save a Land / Plot, and calls
-- save_property_uses without p_type). No row changes here; part 2 (20261201130000_property_types_land.sql), applied
-- right before PR 1 merges, renames the land rows and drops land. A use must fit the type (KU005), as the form offers
-- (usesFor in lib/uses.ts): an apartment or a house any use but own_use, every other type (land too) a long-term
-- rental, our own use or not in use. Safe to dry-run in begin; … rollback;: the data check below runs at once, not at
-- commit.
alter table public.property drop constraint property_type_check;
alter table public.property add constraint property_type_check check (type in (
  'apartment', 'house', 'land', 'business', 'building_plot', 'agricultural_plot', 'forest', 'garage', 'parking', 'storage',
  'berth'
));

alter table public.property_use drop constraint property_use_use_check;
alter table public.property_use add constraint property_use_use_check check (use in (
  'long_term', 'short_term', 'primary_home', 'holiday_home', 'not_in_use', 'own_use'
));

-- The uses each type offers, in one place (the same lists as usesFor in lib/uses.ts): only apartment and house are
-- named, so land, while it lasts, takes the other types' list, and part 2 needs no change here. Executable by
-- signed-in users, as the check below runs as the one saving; it reads nothing.
create function public.use_fits_type(p_type text, p_use text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_use = any (case when p_type in ('apartment', 'house')
                           then array['long_term', 'short_term', 'primary_home', 'holiday_home', 'not_in_use']
                           else array['long_term', 'own_use', 'not_in_use'] end)
$$;
revoke execute on function public.use_fits_type(text, text) from public, anon;
grant execute on function public.use_fits_type(text, text) to authenticated;

-- Every use in a property's history fits its type (KU005). Checked at the end of the transaction, like
-- check_property_uses, so a type and its uses can change together (save_property_uses with p_type). The app checks
-- the same before saving.
create function public.check_use_fits_type() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare
  v_property uuid;
  v_type text;
begin
  if tg_table_name = 'property' then v_property := new.id; else v_property := new.property_id; end if;
  select p.type into v_type from public.property p where p.id = v_property;
  if not found then
    return null; -- the property itself was deleted (added by mistake)
  end if;
  if exists (select 1 from public.property_use u where u.property_id = v_property and not public.use_fits_type(v_type, u.use)) then
    raise exception 'a use the property''s type doesn''t offer' using errcode = 'KU005';
  end if;
  return null;
end
$$;
revoke execute on function public.check_use_fits_type() from public, anon, authenticated;
create constraint trigger property_type_use_check after insert or update of type on public.property
  deferrable initially deferred for each row execute function public.check_use_fits_type();
create constraint trigger property_use_type_check after insert or update on public.property_use
  deferrable initially deferred for each row execute function public.check_use_fits_type();

-- Today's data fits (a Land / Plot was only ever a long-term rental or not in use; own_use is new): checked now, so a
-- misfit stops the migration with the property named rather than at commit.
do $$
declare
  v_misfit text;
begin
  select p.id || ' (' || p.type || ', ' || u.use || ')' into v_misfit
    from public.property p join public.property_use u on u.property_id = p.id
   where not public.use_fits_type(p.type, u.use)
   limit 1;
  if v_misfit is not null then
    raise exception 'a use the property''s type doesn''t offer: %', v_misfit using errcode = 'KU005';
  end if;
end
$$;

-- save_property_uses as in 20261030120000, and p_type: the property's new type, saved in the same step, so a change of
-- both (a house that was a primary home becomes a garage of our own use) passes KU005, which neither alone would.
-- Without it (an app from before this), only the uses change, as before.
drop function public.save_property_uses(uuid, jsonb);
create function public.save_property_uses(p_property_id uuid, p_uses jsonb, p_type text default null) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_type is not null then
    update public.property set type = p_type where id = p_property_id;
  end if;
  delete from public.property_use where property_id = p_property_id;
  insert into public.property_use (property_id, use, valid_from)
  select p_property_id, u ->> 'use', (u ->> 'valid_from')::date from jsonb_array_elements(p_uses) as u;
end
$$;
revoke execute on function public.save_property_uses(uuid, jsonb, text) from public, anon;
grant execute on function public.save_property_uses(uuid, jsonb, text) to authenticated;
