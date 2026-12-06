-- Companies come in two groups: who bills the owners (HOA manager, utilities, insurers) and who does maintenance work.
alter table public.company add column category text not null default 'bills' check (category in ('bills', 'maintenance'));

-- The maintenance log: repairs and services. Never deleted; a mistake is fixed by editing the entry.
-- Paid by the owners it counts in the result; paid by the tenant it is only recorded.
create table public.maintenance (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.property (id),
  done_on date not null,
  work text not null check (char_length(work) between 1 and 200),   -- what was done
  company_id uuid references public.company (id),                    -- who did it (optional)
  cost_cents integer check (cost_cents > 0),                         -- optional: not every job has a bill
  paid_by text not null check (paid_by in ('owners', 'tenant')),
  notes text check (char_length(notes) <= 2000),
  currency text not null default 'EUR' check (currency = 'EUR'),
  created_at timestamptz not null default now()
);
create index on public.maintenance (property_id);
create index on public.maintenance (company_id);

alter table public.maintenance enable row level security;
create policy "members read maintenance" on public.maintenance for select to authenticated using ((select public.is_member()));
create policy "owners add maintenance" on public.maintenance for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit maintenance" on public.maintenance for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
revoke all on public.maintenance from anon;
revoke delete on public.maintenance from authenticated; -- no delete rule on purpose: maintenance records are kept

-- A document can also belong to a maintenance entry (an invoice, photos), but to one thing at most.
alter table public.document add column maintenance_id uuid references public.maintenance (id);
create index on public.document (maintenance_id);
alter table public.document add constraint document_one_link_check check (contract_id is null or maintenance_id is null);
