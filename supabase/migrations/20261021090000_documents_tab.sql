-- Documents can also belong to a lease (signed lease, handover record), or to the property itself with a type.
-- Any document can have a one-line note. A document belongs to one thing at most: a policy, a maintenance entry or
-- a lease; with none of them it is the property's own and needs a type.
alter table public.document add column lease_id uuid references public.lease (id);
create index on public.document (lease_id);
alter table public.document
  add column category text check (category in ('purchase_contract', 'land_registry', 'energy_certificate', 'floor_plan', 'other'));
alter table public.document add column note text check (char_length(note) <= 200);

alter table public.document drop constraint document_one_link_check;
alter table public.document add constraint document_one_link_check check (num_nonnulls(contract_id, maintenance_id, lease_id) <= 1);
alter table public.document
  add constraint document_category_needed_check check ((num_nonnulls(contract_id, maintenance_id, lease_id) = 0) = (category is not null));

-- Owners, or whoever uploaded a file, change its note and (for the property's own documents) its type; nothing else
-- about a document changes (the column grants allow only these two).
create policy "owners or uploader edit documents" on public.document for update to authenticated
  using ((select public.is_owner()) or ((select public.is_member()) and uploaded_by = (select auth.uid())))
  with check ((select public.is_owner()) or ((select public.is_member()) and uploaded_by = (select auth.uid())));
revoke update on public.document from authenticated;
grant update (category, note) on public.document to authenticated;
