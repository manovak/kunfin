-- Moving a property to another company (Settings → Properties → Move). Who may is the property's own update policy:
-- an owner of the company it is in (using) and of the one it goes to (with check); an administrator owns every one.
-- Here: never into an archived company, and its reminders follow it, so they show in the company it is in now.
-- Everything else (leases, bills, documents, bookings …) belongs to the property and follows it already.
create function public.property_moved() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.organization where id = new.organization_id and archived_at is not null) then
    raise exception 'a property is not moved into an archived company' using errcode = '23514';
  end if;
  update public.reminder set organization_id = new.organization_id where property_id = new.id;
  return new;
end $$;
revoke execute on function public.property_moved() from public, anon;
create trigger property_moved before update of organization_id on public.property
  for each row when (old.organization_id is distinct from new.organization_id)
  execute function public.property_moved();
