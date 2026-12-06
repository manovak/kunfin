-- Several of your suppliers may stand for one list entry (19.11.2026): a supplier's Edit links it to the list ("From
-- the list"), e.g. two tax offices to Porezna uprava, so a catalog key is no longer unique. Its format check stays.
-- The app before this change looks a supplier up by its key before adding one, so it never relied on this.
alter table public.company drop constraint company_catalog_key_key;
