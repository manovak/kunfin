-- Properties: one row per rentable place (no units). Never deleted; archived_at set = archived.
create table public.property (
  id uuid primary key default gen_random_uuid(),
  street text not null check (char_length(street) between 1 and 200),       -- street + house number
  postal_code text check (char_length(postal_code) <= 20),
  city text not null check (char_length(city) between 1 and 100),
  type text not null default 'apartment' check (type in ('apartment', 'house', 'land')),
  floor text check (char_length(floor) <= 20),                               -- free text, e.g. "2/4"
  living_area numeric(7,2) check (living_area > 0),                          -- m²
  rooms numeric(3,1) check (rooms > 0),                                      -- allows 1.5
  year_built smallint check (year_built between 1000 and 2100),
  cadastral_parcel text check (char_length(cadastral_parcel) <= 200),        -- k.č. / k.o.
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.property enable row level security;

create policy "members read properties" on public.property
  for select to authenticated using ((select public.is_member()));
create policy "owners add properties" on public.property
  for insert to authenticated with check ((select public.is_owner()));
create policy "owners edit properties" on public.property
  for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
-- No delete rule on purpose: properties are archived, never deleted.
revoke all on public.property from anon;
revoke delete on public.property from authenticated;
