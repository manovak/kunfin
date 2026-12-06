-- CONSTRAINTS.md, GDPR retention (measured, reviewed yearly). Read-only.
-- npx supabase db query --linked -f scripts/retention.sql
-- Tenants whose lease ended more than 6 years ago (6 is a placeholder: see CONSTRAINTS.md). A cancelled lease never
-- ran, so it counts from the day it was cancelled.
select count(*) as tenants, min(coalesce(l.cancelled_at::date, l.end_date)) as oldest_lease_end
from public.tenant t
join public.lease l on l.id = t.lease_id
where coalesce(l.cancelled_at::date, l.end_date) < current_date - interval '6 years';
