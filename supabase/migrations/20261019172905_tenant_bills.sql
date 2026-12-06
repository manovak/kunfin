-- Utilities a property has (paid by the tenant) and their bills, kept for statistics only. Members read; owners change.
create table public.utility (
  id uuid primary key default gen_random_uuid(),
  -- cascade: a property deleted by mistake takes its (empty) utilities along; one with bills is still refused below
  property_id uuid not null references public.property (id) on delete cascade,
  kind text not null check (kind in ('electricity', 'water', 'trash', 'internet', 'gas', 'other')),
  name text check (char_length(name) between 1 and 100),              -- own name; required for "other"
  company_id uuid references public.company (id),
  customer_number text check (char_length(customer_number) <= 100), -- differs per property (meter or account)
  created_at timestamptz not null default now(),
  check (kind <> 'other' or name is not null)
);
create index on public.utility (property_id);
create index on public.utility (company_id);

-- No cascade: a utility (and so a property) with bills cannot be removed.
create table public.tenant_bill (
  id uuid primary key default gen_random_uuid(),
  utility_id uuid not null references public.utility (id),
  month date not null check (extract(day from month) = 1),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'EUR' check (currency = 'EUR'),
  created_at timestamptz not null default now()
);
create index on public.tenant_bill (utility_id);

alter table public.utility enable row level security;
alter table public.tenant_bill enable row level security;

create policy "members read utilities" on public.utility for select to authenticated using ((select public.is_member()));
create policy "owners add utilities" on public.utility for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit utilities" on public.utility for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owners remove utilities" on public.utility for delete to authenticated using ((select public.is_owner()));

create policy "members read tenant bills" on public.tenant_bill for select to authenticated using ((select public.is_member()));
create policy "owners add tenant bills" on public.tenant_bill for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit tenant bills" on public.tenant_bill for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owners remove tenant bills" on public.tenant_bill for delete to authenticated using ((select public.is_owner()));

revoke all on public.utility, public.tenant_bill from anon;

-- Every property starts with electricity, water and trash: the ones that exist now, and each new one.
insert into public.utility (property_id, kind)
select p.id, k.kind from public.property as p cross join (values ('electricity'), ('water'), ('trash')) as k (kind);

-- security invoker: runs as the owner adding the property, so the utility rules above still apply.
create function public.add_starting_utilities() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.utility (property_id, kind) values (new.id, 'electricity'), (new.id, 'water'), (new.id, 'trash');
  return new;
end;
$$;
create trigger property_starting_utilities after insert on public.property
  for each row execute function public.add_starting_utilities();
