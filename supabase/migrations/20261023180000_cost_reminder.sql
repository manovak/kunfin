-- A fixed cost's own reminder (23.10.2026): set in the cost's dialog on Bills, it repeats like the cost (each month,
-- every 3 months, each year) and is changed or turned off there; removing the cost removes it. One per cost.
-- A repeating reminder is never marked done itself: Done keeps a copy of that time without the link
-- (complete_reminder) and moves the reminder on, so the Done list keeps those copies after the cost goes.
-- The reminder rules (members read, owners or the creator change) cover the new column.
alter table public.reminder
  add column contract_id uuid unique references public.contract (id) on delete cascade,
  add constraint reminder_cost_repeats check (contract_id is null or repeat <> 'none');
