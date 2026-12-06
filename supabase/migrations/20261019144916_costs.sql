-- Owners' costs: fixed costs with an amount history, and one-off costs. Members read; owners change.
-- Removing is allowed for entries added by mistake (these are not tenants, leases or maintenance records).
create table public.contract (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.property (id),
  kind text not null check (kind in ('hoa', 'tax', 'municipal_fee', 'other')),
  name text check (char_length(name) between 1 and 100),   -- own name; required for "other"
  provider text check (char_length(provider) <= 200),
  customer_number text check (char_length(customer_number) <= 100),
  last_month date check (extract(day from last_month) = 1), -- the last month it is paid for; empty = ongoing
  created_at timestamptz not null default now(),
  check (kind <> 'other' or name is not null)
);
create index on public.contract (property_id);

-- A new amount starts on the 1st of a month; history is never overwritten.
create table public.contract_amount (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contract (id) on delete cascade,
  valid_from date not null check (extract(day from valid_from) = 1),
  amount_cents integer not null check (amount_cents > 0),
  frequency text not null check (frequency in ('monthly', 'quarterly', 'yearly')),
  currency text not null default 'EUR' check (currency = 'EUR'),
  created_at timestamptz not null default now(),
  unique (contract_id, valid_from)
);

create table public.expense (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.property (id),
  spent_on date not null,
  description text not null check (char_length(description) between 1 and 200),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'EUR' check (currency = 'EUR'),
  created_at timestamptz not null default now()
);
create index on public.expense (property_id);

alter table public.contract enable row level security;
alter table public.contract_amount enable row level security;
alter table public.expense enable row level security;

create policy "members read fixed costs" on public.contract for select to authenticated using ((select public.is_member()));
create policy "owners add fixed costs" on public.contract for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit fixed costs" on public.contract for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owners remove fixed costs" on public.contract for delete to authenticated using ((select public.is_owner()));

create policy "members read cost amounts" on public.contract_amount for select to authenticated using ((select public.is_member()));
create policy "owners add cost amounts" on public.contract_amount for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit cost amounts" on public.contract_amount for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
-- The month a fixed cost starts (its first amount), for the policy below. security definer: a policy on
-- contract_amount cannot query contract_amount itself (Postgres stops that as infinite recursion).
create function public.cost_first_month(p_contract_id uuid) returns date
language sql stable security definer set search_path = ''
as $$ select min(valid_from) from public.contract_amount where contract_id = p_contract_id $$;
revoke execute on function public.cost_first_month from public, anon;
grant execute on function public.cost_first_month to authenticated;

-- Like rent: only a change that has not started, never the first amount (removing the whole cost removes all).
create policy "owners remove future cost changes" on public.contract_amount for delete to authenticated
  using ((select public.is_owner()) and valid_from > current_date and valid_from > public.cost_first_month(contract_id));

create policy "members read one-off costs" on public.expense for select to authenticated using ((select public.is_member()));
create policy "owners add one-off costs" on public.expense for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit one-off costs" on public.expense for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owners remove one-off costs" on public.expense for delete to authenticated using ((select public.is_owner()));

revoke all on public.contract, public.contract_amount, public.expense from anon;
