-- The Dashboard's "Get started with kunfin" card (5.12.2026): when this person hid it. Its steps tick themselves from
-- what exists (a property, a lease or agreement, a fixed cost, a second member, a backup), so this is all it keeps.
-- Like their language and last company: their own row ("members update own row"), their own update.
alter table public.member add column getting_started_hidden_at timestamptz;
grant update (getting_started_hidden_at) on public.member to authenticated;
