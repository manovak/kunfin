-- A property's own price and loan in currencies with large numbers (30.10.2026, increment 3): a flat costs millions of
-- kronor or tens of millions of forints, more than integer cents hold (about 21.4 million). Only widens: every value
-- stays as it is, and an app version that sends integers keeps working. Their checks (>= 0, > 0) stay.
alter table public.property
  alter column purchase_price_cents type bigint,
  alter column own_funds_cents type bigint,
  alter column loan_amount_cents type bigint,
  alter column loan_payment_cents type bigint;
