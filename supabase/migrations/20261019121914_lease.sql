-- Leases, their tenants and the rent schedule. Leases and tenants are never deleted.
create extension if not exists btree_gist with schema extensions;  -- for the "no overlapping leases" rule

create table public.lease (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.property (id),
  start_date date not null,
  end_date date,                                          -- empty = until further notice
  notice_months smallint check (notice_months between 0 and 24),
  deposit_cents integer check (deposit_cents >= 0),
  deposit_returned_cents integer check (deposit_returned_cents >= 0),
  deposit_returned_on date,
  currency text not null default 'EUR' check (currency = 'EUR'),
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  exclude using gist (property_id with =, daterange(start_date, end_date, '[]') with &&)  -- one lease at a time
);

create table public.tenant (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null references public.lease (id),
  first_name text not null check (char_length(first_name) between 1 and 100),
  last_name text not null check (char_length(last_name) between 1 and 100),
  phone text check (char_length(phone) <= 40),
  email text check (char_length(email) <= 200),
  oib text check (oib ~ '^[0-9]{11}$'),                   -- stored with the owner's explicit approval
  created_at timestamptz not null default now()
);
create index on public.tenant (lease_id);

-- Rent changes are new rows from a date; history is never overwritten.
create table public.rent_period (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null references public.lease (id),
  valid_from date not null,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'EUR' check (currency = 'EUR'),
  created_at timestamptz not null default now(),
  unique (lease_id, valid_from)
);

alter table public.lease enable row level security;
alter table public.tenant enable row level security;
alter table public.rent_period enable row level security;

create policy "members read leases" on public.lease for select to authenticated using ((select public.is_member()));
create policy "owners add leases" on public.lease for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit leases" on public.lease for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

create policy "members read tenants" on public.tenant for select to authenticated using ((select public.is_member()));
create policy "owners add tenants" on public.tenant for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit tenants" on public.tenant for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

create policy "members read rent" on public.rent_period for select to authenticated using ((select public.is_member()));
create policy "owners add rent" on public.rent_period for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit rent" on public.rent_period for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owners remove future rent changes" on public.rent_period for delete to authenticated
  using ((select public.is_owner()) and valid_from > current_date);

revoke all on public.lease, public.tenant, public.rent_period from anon;
revoke delete on public.lease, public.tenant from authenticated;

-- Saves a lease, its first rent and its tenants together: all or nothing.
-- security invoker: runs with the caller's rights, so the rules above still apply.
create function public.create_lease(
  p_property_id uuid,
  p_start_date date,
  p_rent_cents integer,
  p_tenants jsonb,
  p_end_date date default null,         -- optional ones have defaults, so the generated types allow leaving them out
  p_notice_months smallint default null,
  p_deposit_cents integer default null
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_lease_id uuid;
begin
  if jsonb_array_length(p_tenants) = 0 then
    raise exception 'a lease needs at least one tenant';
  end if;
  insert into public.lease (property_id, start_date, end_date, notice_months, deposit_cents)
  values (p_property_id, p_start_date, p_end_date, p_notice_months, p_deposit_cents)
  returning id into v_lease_id;
  insert into public.rent_period (lease_id, valid_from, amount_cents)
  values (v_lease_id, p_start_date, p_rent_cents);
  insert into public.tenant (lease_id, first_name, last_name, phone, email, oib)
  select v_lease_id, t ->> 'first_name', t ->> 'last_name', t ->> 'phone', t ->> 'email', t ->> 'oib'
  from jsonb_array_elements(p_tenants) as t;
  return v_lease_id;
end;
$$;
revoke execute on function public.create_lease from public, anon;
grant execute on function public.create_lease to authenticated;
