-- Contractor documents (18.11.2026): an offer or a warranty belongs to a contractor (company, category 'maintenance'),
-- not to a property. A document now belongs to exactly one of the two. Contractors are shared by all your companies,
-- so their documents follow company's rules: every member reads them, owners add and remove them. Their files live
-- under contractor/<company id>/. The app before this change only makes property documents, which keep their rules.

alter table public.document
  alter column property_id drop not null,
  add column company_id uuid references public.company (id) on delete cascade,
  add constraint document_one_owner check ((property_id is null) <> (company_id is null));
create index document_company on public.document (company_id) where company_id is not null;

drop policy "see documents" on public.document;
drop policy "editors add documents" on public.document;
drop policy "editors edit documents" on public.document;
drop policy "editors remove documents" on public.document;
create policy "see documents" on public.document for select to authenticated
  using (case when company_id is not null then (select public.is_member()) else public.can_view(public.property_org(property_id)) end);
create policy "editors add documents" on public.document for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and
    case when company_id is not null then (select public.can_own_somewhere()) else public.can_edit(public.property_org(property_id)) end);
create policy "editors edit documents" on public.document for update to authenticated
  using (case when company_id is not null then (select public.can_own_somewhere()) else public.can_edit(public.property_org(property_id)) end)
  with check (case when company_id is not null then (select public.can_own_somewhere()) else public.can_edit(public.property_org(property_id)) end);
create policy "editors remove documents" on public.document for delete to authenticated
  using (case when company_id is not null then (select public.can_own_somewhere()) else public.can_edit(public.property_org(property_id)) end);

-- Files: as in 20261116120000, with a branch for contractor/… (members read, owners add and remove).
drop policy "see document files" on storage.objects;
drop policy "upload document files" on storage.objects;
drop policy "remove document files" on storage.objects;
create policy "see document files" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (case
    when name like 'organization/%' or name like 'contractor/%' then (select public.is_member())
    else public.can_view(public.file_org(name)) end));
create policy "upload document files" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (case
    when name like 'organization/%' or name like 'contractor/%' then (select public.can_own_somewhere())
    when name like 'property-photos/%' then public.can_own(public.file_org(name))
    else public.can_edit(public.file_org(name)) end));
create policy "remove document files" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (case
    when name like 'organization/%' or name like 'contractor/%' then (select public.can_own_somewhere())
    when name like 'property-photos/%' then public.can_own(public.file_org(name))
    else public.can_edit(public.file_org(name)) end));
