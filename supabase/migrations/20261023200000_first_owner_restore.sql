-- Running your own copy of the app, and restoring a backup into it (23.10.2026).

-- A new copy's first sign-in: while there are no members at all, the signed-in person becomes the owner and sees an
-- empty Dashboard. Public sign-up is off, so only an account made in the Supabase dashboard gets this far. Once there
-- is a member, it does nothing: access is given as before (docs/deploy.md). The lock stops two first sign-ins at once.
create function public.claim_first_owner() returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;
  lock table public.member in exclusive mode;
  if exists (select 1 from public.member) then
    return false;
  end if;
  insert into public.member (user_id, role) values (auth.uid(), 'owner');
  return true;
end
$$;
revoke execute on function public.claim_first_owner() from public, anon;
grant execute on function public.claim_first_owner() to authenticated;

-- Settings → Backup → Restore: every row of a backup in one step, so a failed restore leaves the copy as empty as
-- before. Owners only, and only while the copy has no properties, companies or reminders, so it never overwrites real
-- data. The app has already pointed every person in the backup at the owner restoring it (logins are not in a backup;
-- co-owners are added again afterwards) and left the members out; p_profile is that owner's name, language and look
-- from the backup. security definer: it writes rows the normal rules let no one write directly (done reminders, leases
-- outside create_lease). Columns are matched by name, so the backup must come from this version of the app or newer.
create function public.restore_backup(p_tables jsonb, p_profile jsonb) returns void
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
  -- Each new property got its starting utilities from its trigger; the backup brings its own.
  delete from public.utility;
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
