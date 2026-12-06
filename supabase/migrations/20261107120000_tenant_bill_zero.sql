-- A month without a bill (backlog, 7.11.2026): a utility's bill may be 0, for a month that really cost nothing, so an
-- empty month (+) only means "not added yet". Only widens the check (expand-only): every bill stays as it is, and the
-- app before this change never sends 0. Negative amounts are still refused.
alter table public.tenant_bill
  drop constraint tenant_bill_amount_cents_check,
  add constraint tenant_bill_amount_cents_check check (amount_cents >= 0);
