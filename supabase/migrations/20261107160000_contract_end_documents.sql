-- Contract end and documents for utilities and fixed costs (backlog, 7.11.2026), after the provider history
-- (20261107140000). A provider period may have its contract's end and the notice it needs, in days. The latest
-- provider's contract reminds that many days before its end, with a one-time reminder of its own: the app keeps it to
-- that one, moves it when the date changes, and removes it when the date is cleared, a new provider starts or the
-- utility or cost stops. A utility now has documents of its own, like a fixed cost (contract_id), a lease or a one-off
-- cost. Only adds: the app before this change keeps working.
alter table public.provider
  add column contract_ends_on date,
  add column notice_days smallint check (notice_days between 0 and 365),
  add constraint provider_notice_needs_end check (notice_days is null or contract_ends_on is not null);

-- A provider period's contract reminder: once (not repeating), one per period, gone with its period. A reminder belongs
-- to a fixed cost, a maintenance entry or a provider period, at most one of them. The reminder rules cover the column.
alter table public.reminder
  add column provider_id uuid unique references public.provider (id) on delete cascade,
  add constraint reminder_provider_once check (provider_id is null or repeat = 'none');
alter table public.reminder drop constraint reminder_one_source;
alter table public.reminder add constraint reminder_one_source check (num_nonnulls(contract_id, maintenance_id, provider_id) <= 1);

-- A utility's documents (its contract, a price list): no category, like every document that belongs to an item. The
-- app removes them with a utility added by mistake. The document rules cover the column.
alter table public.document add column utility_id uuid references public.utility (id);
create index on public.document (utility_id);
alter table public.document drop constraint document_one_link_check;
alter table public.document add constraint document_one_link_check check (num_nonnulls(contract_id, maintenance_id, lease_id, expense_id, utility_id) <= 1);
alter table public.document drop constraint document_category_needed_check;
alter table public.document
  add constraint document_category_needed_check check ((num_nonnulls(contract_id, maintenance_id, lease_id, expense_id, utility_id) = 0) = (category is not null));
