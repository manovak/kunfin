-- Accessibility per person (Settings → My account): motion 'system' follows the device, 'less' turns kunfin's small
-- animations off; shortcuts false turns off single-key shortcuts ("/" opens Search; WCAG 2.2, 2.1.4).
alter table public.member
  add column motion text not null default 'system' check (motion in ('system', 'less')),
  add column shortcuts boolean not null default true;
grant update (motion, shortcuts) on public.member to authenticated;
