-- A supplier added from a country's list (19.11.2026, Settings → Suppliers → Directory) keeps the list entry it came
-- from, "HR:hep-elektra" (country, then the entry's key in lib/supplier-catalog), so the list shows it as yours. Each
-- entry is added once; your own suppliers have none. Only adds: the app before this change does not read it.
alter table public.company add column catalog_key text unique
  check (catalog_key is null or catalog_key ~ '^[A-Z]{2}:[a-z0-9-]{1,80}$');
