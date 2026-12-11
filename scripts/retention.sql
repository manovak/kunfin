-- CONSTRAINTS.md, GDPR retention (measured, reviewed yearly). Read-only. MySQL 8 or MariaDB 10.6+.
-- Run it on kunfin's database: phpMyAdmin's SQL tab, or mysql <database> < scripts/retention.sql
-- Tenants whose lease ended more than 6 years ago (6 is a placeholder: see CONSTRAINTS.md). A cancelled lease never
-- ran, so it counts from the day it was cancelled.
select count(*) as tenants, min(coalesce(date(l.cancelled_at), l.end_date)) as oldest_lease_end
from tenant t
join lease l on l.id = t.lease_id
where coalesce(date(l.cancelled_at), l.end_date) < current_date - interval 6 year;
