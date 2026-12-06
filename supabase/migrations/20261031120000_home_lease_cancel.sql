-- Housing (31.10.2026, docs/property-uses-plan.md, increment 6): a home's rental agreement added by mistake can be
-- cancelled. It is kept, marked cancelled, and counts nothing (no rent, no deposit, no reminder); a new agreement can
-- then be added. Only adds and loosens: one open agreement per property instead of one at all. The index comes before
-- the old constraint goes, so a property never has two open agreements.
alter table public.home_lease add column cancelled_at timestamptz;

create unique index home_lease_one_open on public.home_lease (property_id) where cancelled_at is null;
alter table public.home_lease drop constraint home_lease_property_id_key;
