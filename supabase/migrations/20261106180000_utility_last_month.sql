-- Stop tracking a utility (06.11.2026): the last month it is tracked (the 1st of that month). It then no longer shows
-- in the years after that month; its bills stay and count as they did. None: tracked on. A utility without bills can
-- still be removed instead. The utility rules (members read, owners change) cover the new column.
alter table public.utility add column last_month date check (extract(day from last_month) = 1);
