-- What kunfin stores (22.11.2026, Settings → Backup & Export → Storage): the size of its own tables (indexes included),
-- and the size and number of files in the documents bucket (documents, property photos, logos). Read from the database
-- itself, so it is right on any host, cloud or self-hosted; no limit is shown, as each host has its own. Administrators
-- only. Adds only.

create function public.storage_usage() returns table (data_bytes bigint, file_bytes bigint, files bigint)
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select (select coalesce(sum(pg_catalog.pg_total_relation_size(c.oid)), 0)::bigint
              from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r'),
           (select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint from storage.objects o where o.bucket_id = 'documents'),
           (select count(*) from storage.objects o where o.bucket_id = 'documents');
end;
$$;
revoke execute on function public.storage_usage() from public, anon;
grant execute on function public.storage_usage() to authenticated;
