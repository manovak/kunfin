-- Light/dark preference per person; 'system' follows the device.
alter table public.member
  add column theme text not null default 'system' check (theme in ('system', 'light', 'dark'));
grant update (theme) on public.member to authenticated;
