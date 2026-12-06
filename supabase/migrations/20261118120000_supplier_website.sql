-- A supplier's website (18.11.2026, Settings → Suppliers): optional, shown as a link beside its name. Only an http(s)
-- address, so a link can never run anything (no javascript: or data:). Adds only.
alter table public.company add column website text
  check (website is null or (char_length(website) <= 200 and website ~ '^https?://[^[:space:]]+$'));
