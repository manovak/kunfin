-- Heating (district heating) as a utility kind of its own, beside electricity, water, trash, internet and gas.
alter table public.utility drop constraint utility_kind_check;
alter table public.utility add constraint utility_kind_check
  check (kind in ('electricity', 'water', 'trash', 'internet', 'gas', 'heating', 'other'));
