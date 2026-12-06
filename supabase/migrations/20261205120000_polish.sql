-- Polish (27.11.2026, PR 7 of the property types plan; its decisions in docs/roadmap.md). Safe to dry-run in
-- begin; … rollback;.

-- 1. property.land_kind goes: since PR 1 (20261201130000) the type says what kind of land a plot is, and nothing reads
-- or writes it. An older backup still has the key: restore_backup reads properties with jsonb_populate_recordset, which
-- skips keys without a column, and the app maps its old `land` type by it before that (upgradeBackupTypes, lib/restore.ts).
alter table public.property drop column land_kind;

-- 2. Unlink as in 20261204120000_extra_links.sql, and the extra also takes along its open reminders on the main property
-- (not done, marked with it, none of a cost, a job or a contract period's own: those stay with their row there). They
-- become its own: property_id the extra, extra_id null. Its done reminders stay on the main property, as its past.
-- Its documents follow in the app, one by one (3. below). Its grants stay as they were (create or replace keeps them).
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
  update public.reminder set property_id = p_extra, extra_id = null
   where property_id = v_extra.main_property_id and extra_id = p_extra and done_at is null
     and contract_id is null and maintenance_id is null and provider_id is null;
end
$$;

-- 3. After Unlink, the extra's documents on its last main property follow it (the owner's answer, 28.11.2026): those
-- marked with it and tied to nothing (no cost, job, lease, one-off cost or utility: those stay with their row). A file
-- lives under its property's folder ("<property id>/…"), whose company the storage rules follow (file_org,
-- 20261116120000), so the app first copies the file to the extra's folder, then this moves the record to it
-- (property_id the extra, extra_id null, the new path), then removes the old file. Storage can't be copied in SQL, so
-- it is not one transaction: the app stops at the first that fails and leaves it and the rest on the main property.
-- security definer, as signed-in users may not change a document's property or path (column grants), with the checks
-- here: an owner of the extra's company, which the document is still in; the extra on its own now, not archived; the
-- document on its last main property, marked with it, tied to nothing; the new path its folder with the same file
-- name, and that file there.
create function public.move_extra_document(p_document uuid, p_path text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_doc public.document;
  v_extra public.property;
begin
  select * into v_doc from public.document where id = p_document for update;
  select * into v_extra from public.property where id = v_doc.extra_id;
  if v_doc.id is null or v_extra.id is null or not public.can_own(v_extra.organization_id)
     or public.property_org(v_doc.property_id) is distinct from v_extra.organization_id
     or v_extra.main_property_id is not null or v_extra.archived_at is not null
     or num_nonnulls(v_doc.contract_id, v_doc.maintenance_id, v_doc.lease_id, v_doc.expense_id, v_doc.utility_id) > 0
     or v_doc.property_id is distinct from (select l.main_property_id from public.property_link l
                                            where l.property_id = v_extra.id and l.main_property_id is not null
                                            order by l.valid_from desc limit 1)
     or position('/' in v_doc.path) = 0
     or p_path is distinct from v_extra.id::text || substr(v_doc.path, position('/' in v_doc.path))
     or not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = p_path) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.document set property_id = v_extra.id, extra_id = null, path = p_path where id = v_doc.id;
end
$$;
revoke execute on function public.move_extra_document(uuid, text) from public, anon;
grant execute on function public.move_extra_document(uuid, text) to authenticated;

-- 4. Undo of a repeating reminder's done time, as in 20261116120000, refused when the reminder it came from is now in
-- another company (an unlinked extra's reminder moved there, its done copies kept on the main property's).
create or replace function public.reopen_reminder(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.reminder;
  parent public.reminder;
begin
  select * into r from public.reminder where id = p_id and done_at is not null for update;
  if not found or not public.can_edit(r.organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.property p where p.id = r.property_id and p.archived_at is not null) then
    raise exception 'reminder not found, not done or on an archived property';
  end if;
  if r.repeat_of is null then
    update public.reminder set done_at = null, done_by = null where id = r.id;
    return;
  end if;
  select * into parent from public.reminder where id = r.repeat_of for update;
  if parent.organization_id is distinct from r.organization_id then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if parent.done_at is not null or parent.due_on is distinct from public.reminder_next(parent.starts_on, r.due_on, parent.repeat) then
    raise exception 'only the latest done time of a repeating reminder can be undone';
  end if;
  update public.reminder set due_on = r.due_on where id = parent.id;
  delete from public.reminder where id = r.id;
end $$;
