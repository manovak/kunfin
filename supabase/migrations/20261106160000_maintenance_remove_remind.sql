-- Maintenance (06.11.2026). Remove hides an entry instead of deleting it (maintenance records are kept): removed_at,
-- when it was removed; it then no longer shows or counts in results, but stays here with its documents.
-- "Remind me next time": an entry's own reminder, once (not repeating), set and changed in the entry's dialog. A done
-- one keeps the link (the Done list); removing the entry removes its open ones (the app). A reminder belongs to a fixed
-- cost or a maintenance entry, not both. The reminder rules (members read, owners or the creator change) cover it.
alter table public.maintenance add column removed_at timestamptz;

alter table public.reminder
  add column maintenance_id uuid references public.maintenance (id),
  add constraint reminder_maintenance_once check (maintenance_id is null or repeat = 'none'),
  add constraint reminder_one_source check (num_nonnulls(contract_id, maintenance_id) <= 1);
create index on public.reminder (maintenance_id);
