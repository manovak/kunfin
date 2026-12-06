-- The Dashboard in one currency (backlog, 12.11.2026): it adds up properties in different currencies in the one its
-- viewer picks ("Show amounts in"), instead of counting every amount as euros.

-- What one euro is in a currency, as known on a day: the latest published rate when the Dashboard was first opened that
-- day. The app fetches and stores them (lib/exchange-rates.ts): the European Central Bank's reference rates via
-- Frankfurter; ALL, MKD and RSD, which the ECB doesn't publish, from currency-api. EUR is 1 and BAM is fixed to the
-- euro by law (1.95583), so neither is stored. Not in a backup: fetched again.
create table public.exchange_rate (
  currency text not null check (currency in ('ALL', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF')),
  day date not null,
  per_eur numeric(14, 6) not null check (per_eur > 0),
  source text not null check (source in ('ecb', 'currency-api')),
  created_at timestamptz not null default now(),
  primary key (currency, day)
);

alter table public.exchange_rate enable row level security;
create policy "members read rates" on public.exchange_rate for select to authenticated using ((select public.is_member()));
-- The first member to open the Dashboard on a day stores that day's rates: only for today (a day either side, for the
-- time zone). A stored rate never changes: there is no update or delete policy.
create policy "members add today's rates" on public.exchange_rate for insert to authenticated
  with check ((select public.is_member()) and day between current_date - 1 and current_date + 1);
revoke all on public.exchange_rate from anon;

-- Each currency's latest stored rate: today's, or the last one known when a day's fetch failed. With the reader's own
-- rights (security_invoker), so the table's policies apply.
create view public.latest_rate with (security_invoker = true) as
  select distinct on (currency) currency, day, per_eur
    from public.exchange_rate
   order by currency, day desc;
revoke all on public.latest_rate from anon;

-- The currency a member's Dashboard shows amounts in: their own choice, like their language and theme (the same list
-- as property.currency).
alter table public.member
  add column display_currency text not null default 'EUR'
    check (display_currency in ('EUR', 'ALL', 'BAM', 'GBP', 'CZK', 'DKK', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'CHF'));
grant update (display_currency) on public.member to authenticated;
