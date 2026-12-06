-- Documents are at most 5 MB each (the owners' choice); the storage bucket refuses bigger files too.
alter table public.document drop constraint document_size_bytes_check;
alter table public.document add constraint document_size_bytes_check check (size_bytes between 1 and 5242880);
update storage.buckets set file_size_limit = 5242880 where id = 'documents';
