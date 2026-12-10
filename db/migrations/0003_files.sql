-- Uploaded files (documents, property photos, company logos) kept in the database itself (lib/data/files.ts): nothing
-- to set up on a new host, a database backup holds them too, and they are reached only through kunfin, after its login
-- and company check, never by an address of their own. A file is found by the path its row names (document.path,
-- property.photo_path, organization.logo_path; the same paths as in the Supabase version's private bucket, so a
-- restored backup puts each file back where its row looks). Each file is at most 5 MB (the app's limit for documents).

create table stored_file (
  path varchar(300) character set ascii collate ascii_bin not null primary key,
  content mediumblob not null,
  mime_type varchar(15) character set ascii collate ascii_bin not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  created_by varchar(36) character set ascii collate ascii_bin not null,
  created_at datetime(3) not null default current_timestamp(3)
) engine = InnoDB default charset = utf8mb4 collate = utf8mb4_unicode_ci;
