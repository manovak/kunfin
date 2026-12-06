-- Insurance is an owners' fixed cost of its own kind (premium per year, counted in the result),
-- with a policy number, what it includes and a renewal date.
alter table public.contract drop constraint contract_kind_check;
alter table public.contract add constraint contract_kind_check check (kind in ('hoa', 'tax', 'municipal_fee', 'other', 'insurance'));
alter table public.contract
  add column policy_number text check (char_length(policy_number) <= 100),
  add column coverage text check (char_length(coverage) <= 500),
  add column renewal_date date;

-- Documents: files in the private "documents" storage bucket, linked to a property and optionally to a
-- contract (an insurance policy). Members read and add; owners, or whoever uploaded a file, remove it.
create table public.document (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.property (id),
  contract_id uuid references public.contract (id), -- a policy with documents can't be removed until they are
  name text not null check (char_length(name) between 1 and 200),             -- the file name as uploaded
  path text not null unique check (char_length(path) <= 300),                 -- where it is in the bucket
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  uploaded_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index on public.document (property_id);
create index on public.document (contract_id);

alter table public.document enable row level security;
create policy "members read documents" on public.document for select to authenticated using ((select public.is_member()));
create policy "members add documents" on public.document for insert to authenticated
  with check ((select public.is_member()) and uploaded_by = (select auth.uid()));
create policy "owners or uploader remove documents" on public.document for delete to authenticated
  using ((select public.is_owner()) or ((select public.is_member()) and uploaded_by = (select auth.uid())));
revoke all on public.document from anon;

-- The bucket is private: files are only opened through short-lived signed URLs, made after a login check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);

create policy "members read document files" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (select public.is_member()));
create policy "members upload document files" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (select public.is_member()));
-- Same rule as the document rows; the file is removed before its row, so the row still names the uploader.
create policy "owners or uploader remove document files" on storage.objects for delete to authenticated
  using (
    bucket_id = 'documents'
    and (
      (select public.is_owner())
      or exists (select 1 from public.document d where d.path = storage.objects.name and d.uploaded_by = (select auth.uid()))
    )
  );
