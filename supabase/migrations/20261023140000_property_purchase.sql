-- When the property was bought and what was paid for the whole of it (23.10.2026). Both optional; reports will later
-- compare the earnings so far with the price. The row's policies cover the new columns (owners edit, members read).
alter table public.property
  add column purchase_year smallint check (purchase_year between 1000 and 2100),
  add column purchase_price_cents integer check (purchase_price_cents > 0); -- EUR
