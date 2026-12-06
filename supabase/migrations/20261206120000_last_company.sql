-- The company each person used last (28.11.2026): signing in, or opening the app's address without a company, opens
-- that company's Dashboard instead of the first one alphabetically, on every device. Kept like their language and
-- theme: their own row, their own update. A company that is deleted clears it; one archived or no longer theirs is
-- skipped by the app (proxy.ts), which then opens the first of theirs alphabetically.
alter table public.member add column last_company_id uuid references public.organization (id) on delete set null;
grant update (last_company_id) on public.member to authenticated;
