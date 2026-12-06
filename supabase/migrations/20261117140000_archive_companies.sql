-- Archive or remove a company (17.11.2026, Settings → Companies → Edit; administrators). One with properties is
-- archived: it leaves the rail and no longer counts towards the 5, nothing is deleted, and it can be restored while
-- fewer than 5 are active. One without properties can be removed, its company-wide reminders and roles with it. kunfin
-- always keeps one active company. Adds only.

alter table public.organization add column archived_at timestamptz;

-- At most 5 active companies: on adding one, and on restoring one.
create or replace function public.organization_limit() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.archived_at is null and (select count(*) from public.organization o where o.archived_at is null and o.id <> new.id) >= 5 then
    raise exception 'kunfin holds at most 5 companies' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger organization_limit on public.organization;
create trigger organization_limit before insert or update of archived_at on public.organization
  for each row execute function public.organization_limit();

-- Archiving and restoring are for administrators (an owner may edit the rest of their company), and one company stays active.
create function public.organization_rules() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.archived_at is distinct from old.archived_at then
    if not public.is_admin() then
      raise exception 'only an administrator archives or restores a company' using errcode = '42501';
    end if;
    if new.archived_at is not null and not exists (select 1 from public.organization o where o.archived_at is null and o.id <> new.id) then
      raise exception 'kunfin keeps at least one active company' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger organization_rules before update of archived_at on public.organization
  for each row execute function public.organization_rules();

-- Remove a company that has no properties (archived ones count): its company-wide reminders go, its open invites to it
-- are cancelled, its roles go with it (membership cascades). Administrators only; one active company stays.
create function public.remove_company(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.property where organization_id = p_id) then
    raise exception 'a company with properties is archived, not removed' using errcode = '23503';
  end if;
  if not exists (select 1 from public.organization where archived_at is null and id <> p_id) then
    raise exception 'kunfin keeps at least one active company' using errcode = '23514';
  end if;
  delete from public.reminder where organization_id = p_id;
  update public.invitation set cancelled_at = now()
    where accepted_at is null and cancelled_at is null and p_id = any (public.invitation_orgs(roles));
  delete from public.organization where id = p_id;
end $$;
revoke execute on function public.remove_company(uuid) from public, anon;
grant execute on function public.remove_company(uuid) to authenticated;
