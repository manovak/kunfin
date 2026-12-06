-- Companies the owners pay (HOA manager, city, utility companies), picked from a list instead of typed each time.
create table public.company (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  customer_number text check (char_length(customer_number) <= 100),
  created_at timestamptz not null default now()
);

alter table public.company enable row level security;
create policy "members read companies" on public.company for select to authenticated using ((select public.is_member()));
create policy "owners add companies" on public.company for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit companies" on public.company for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
-- A company still used by a cost cannot be removed: the foreign keys below refuse it.
create policy "owners remove companies" on public.company for delete to authenticated using ((select public.is_owner()));
revoke all on public.company from anon;

-- "Paid to" on fixed and one-off costs is now a company (optional).
alter table public.contract add column company_id uuid references public.company (id);
alter table public.expense add column company_id uuid references public.company (id);
create index on public.contract (company_id);
create index on public.expense (company_id);

-- Existing "Paid to" texts become companies (one per name + customer number), so nothing typed so far is lost.
insert into public.company (name, customer_number)
select distinct coalesce(provider, '?'), customer_number
from public.contract
where provider is not null or customer_number is not null;

update public.contract as c
set company_id = co.id
from public.company as co
where (c.provider is not null or c.customer_number is not null)
  and co.name = coalesce(c.provider, '?')
  and co.customer_number is not distinct from c.customer_number;

alter table public.contract drop column provider, drop column customer_number;
