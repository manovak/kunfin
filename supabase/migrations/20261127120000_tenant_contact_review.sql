-- Former tenants' contact details (23.11.2026, Settings → Backup & Export → Personal data; CONSTRAINTS.md register):
-- 5 years after a lease ends, administrators are reminded to review its tenants' phone, email and OIB and clear them
-- (names, leases and rent stay; nothing is deleted). contact_cleared_at: when they were cleared. review_after: the day
-- they come up again after Keep 1 more year (empty: 5 years after the lease ended). Both are changed by the existing
-- tenant policies (administrators edit every company); the app offers them to administrators only. Adds only; restore
-- takes them from a backup that has them.

alter table public.tenant add column contact_cleared_at timestamptz;
alter table public.tenant add column review_after date;
