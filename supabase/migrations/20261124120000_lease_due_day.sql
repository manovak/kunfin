-- The day of the month a tenant's rent is due (19.11.2026; Lease & rent, set in the lease's Edit; empty: the 1st), for
-- Rent received and Needs attention's "Rent from …". As a rented home's (home_lease.due_day): 31 is a short month's last
-- day. Adds only; restore takes it from a backup that has it (an older one leaves it empty).
alter table public.lease add column due_day smallint check (due_day between 1 and 31);
