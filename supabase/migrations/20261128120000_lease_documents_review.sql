-- Former tenants' lease documents (23.11.2026, Settings → Backup & Export → Personal data): 11 years after the end of
-- the year a lease ended (as long as bookkeeping records are kept), administrators are reminded to review its documents
-- and remove what is no longer needed; the lease, its rent and its tenants' names stay. documents_review_after: the day
-- they come up again after Keep 1 more year (empty: 11 years after the end of the year it ended). Changed through the
-- existing lease policies (administrators edit every company). Adds only; restore takes it from a backup that has it.

alter table public.lease add column documents_review_after date;
