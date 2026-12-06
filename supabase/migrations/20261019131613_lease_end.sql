-- Ending a lease: why part of the deposit was kept back, and never more returned than was paid.
alter table public.lease
  add column deposit_return_note text check (char_length(deposit_return_note) <= 500),
  add constraint lease_deposit_returned_check check (deposit_returned_cents <= coalesce(deposit_cents, 0));

-- Only rent changes that have not started can be removed, and never a lease's first rent
-- (that one starts with the lease, which may itself be in the future).
alter policy "owners remove future rent changes" on public.rent_period
  using (
    (select public.is_owner())
    and valid_from > current_date
    and valid_from > (select l.start_date from public.lease l where l.id = lease_id)
  );
