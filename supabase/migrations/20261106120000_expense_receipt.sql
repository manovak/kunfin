-- A one-off cost can have its receipt or invoice: documents can also belong to an expense. A document still belongs to
-- one thing at most, and only the property's own documents (linked to nothing) have a type. Removing a one-off cost
-- removes its documents first (the app does it, files included), so the link needs no cascade.
alter table public.document add column expense_id uuid references public.expense (id);
create index on public.document (expense_id);

alter table public.document drop constraint document_one_link_check;
alter table public.document add constraint document_one_link_check check (num_nonnulls(contract_id, maintenance_id, lease_id, expense_id) <= 1);
alter table public.document drop constraint document_category_needed_check;
alter table public.document
  add constraint document_category_needed_check check ((num_nonnulls(contract_id, maintenance_id, lease_id, expense_id) = 0) = (category is not null));
