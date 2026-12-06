-- Extras' rental agreements, step 1 (29.11.2026, docs/property-types-extras.md §4): a rented garage, parking spot or
-- storage gets the same rental agreement as a rented home (Housing): landlord, dates, notice, due day, deposit, rent
-- over time and the months paid. It lives on the main property, marked with extra_id (null: the property's own
-- agreement), as the extras' costs do, so its rent counts as Extras. This step only adds: the column, its check, one
-- open agreement per property and one per extra, and a landlord that may still be missing on an extra's (one added with
-- the extra, while the main property has no agreement to copy it from). No row changes, and the app reads only a
-- property's own agreement from this PR on, so the step that moves the extras' rent into agreements (the next
-- migration) can never give it two. Safe to dry-run in begin; … rollback;.

alter table public.home_lease add column extra_id uuid references public.property (id);

-- The extra must have been linked to that property at some time (KU007), as for the costs marked with one.
create trigger home_lease_extra before insert or update of extra_id, property_id on public.home_lease for each row execute function public.check_extra_id();

-- One open agreement of its own per property (as home_lease_one_open, 20261031120000) and one per extra. The new
-- indexes come before the old one goes, so there is never a moment with no rule.
create unique index home_lease_one_open_own on public.home_lease (property_id) where cancelled_at is null and extra_id is null;
create unique index home_lease_one_open_extra on public.home_lease (extra_id) where cancelled_at is null and extra_id is not null;
drop index public.home_lease_one_open;

-- A property's own agreement always names its landlord; an extra's may wait for it (its Edit asks).
alter table public.home_lease alter column landlord_name drop not null;
alter table public.home_lease add constraint home_lease_landlord_needed check (landlord_name is not null or extra_id is not null);
