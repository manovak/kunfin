-- A contractor's documents come from its jobs (18.11.2026): an offer or a warranty is added to the maintenance entry
-- it belongs to, so it follows that property's company and your role there. This undoes 20261121120000: a document
-- belongs to a property again, with the rules it had before (20261116120000). None were added to a contractor; if one
-- were, "set not null" below stops this migration instead of losing it.

drop policy "see documents" on public.document;
drop policy "editors add documents" on public.document;
drop policy "editors edit documents" on public.document;
drop policy "editors remove documents" on public.document;

alter table public.document drop constraint document_one_owner;
drop index public.document_company;
alter table public.document drop column company_id;
alter table public.document alter column property_id set not null;

create policy "see documents" on public.document for select to authenticated using (public.can_view(public.property_org(property_id)));
create policy "editors add documents" on public.document for insert to authenticated
  with check (public.can_edit(public.property_org(property_id)) and uploaded_by = (select auth.uid()));
create policy "editors edit documents" on public.document for update to authenticated using (public.can_edit(public.property_org(property_id))) with check (public.can_edit(public.property_org(property_id)));
create policy "editors remove documents" on public.document for delete to authenticated using (public.can_edit(public.property_org(property_id)));

-- Files: as in 20261116120000 (no contractor/… branch).
drop policy "see document files" on storage.objects;
drop policy "upload document files" on storage.objects;
drop policy "remove document files" on storage.objects;
create policy "see document files" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (case when name like 'organization/%' then (select public.is_member()) else public.can_view(public.file_org(name)) end));
create policy "upload document files" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (case
    when name like 'organization/%' then (select public.can_own_somewhere())
    when name like 'property-photos/%' then public.can_own(public.file_org(name))
    else public.can_edit(public.file_org(name)) end));
create policy "remove document files" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (case
    when name like 'organization/%' then (select public.can_own_somewhere())
    when name like 'property-photos/%' then public.can_own(public.file_org(name))
    else public.can_edit(public.file_org(name)) end));
