-- Cadastre details as four fields. Rename keeps existing values (they become the parcel number).
alter table public.property rename column cadastral_parcel to cadastral_parcel_number;
alter table public.property
  add column cadastral_office text check (char_length(cadastral_office) <= 200),             -- Područni ured za katastar
  add column cadastral_branch text check (char_length(cadastral_branch) <= 200),             -- Odjel / Ispostava
  add column cadastral_municipality text check (char_length(cadastral_municipality) <= 200); -- Katastarska općina
