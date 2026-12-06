-- Delete my account (Settings → My account): a person deletes their own sign-in. Their member row and roles go with it
-- (member.user_id → auth.users on delete cascade, membership → member on delete cascade). The rows that record who did
-- something keep that id, which then matches no member, and the app shows "Former member" in its place. Their links to
-- auth.users would refuse the delete, so they go; the columns and their data stay as they are.
do $$
declare
  fk record;
begin
  for fk in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
      and (
        (c.conrelid = 'public.document'::regclass and a.attname = 'uploaded_by')
        or (c.conrelid = 'public.reminder'::regclass and a.attname in ('created_by', 'done_by'))
        or (c.conrelid = 'public.rent_payment'::regclass and a.attname = 'created_by')
        or (c.conrelid = 'public.backup_log'::regclass and a.attname = 'created_by')
      )
  loop
    execute format('alter table %s drop constraint %I', fk.tbl, fk.conname);
  end loop;
end $$;
