-- Reminders: something to do on a date, for one property or for all of them (no property).
-- Insurance renewals, lease ends and rent changes are not stored here: the app works them out from their own dates.
-- A repeating reminder moves to its next date when it is done; that time is kept as a done copy (repeat_of), so the
-- Done list shows every time it was handled.
create table public.reminder (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.property (id),               -- empty: all properties
  title text not null check (char_length(title) between 1 and 200),
  due_on date not null,
  repeat text not null default 'none' check (repeat in ('none', 'monthly', 'quarterly', 'half_yearly', 'yearly')),
  -- The date the reminder was set to: next dates count from it, so one on the 31st stays on the month's last day.
  starts_on date not null,
  notes text check (char_length(notes) <= 2000),
  done_at timestamptz,
  done_by uuid references auth.users (id),
  repeat_of uuid references public.reminder (id) on delete set null, -- a done time of a repeating reminder
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  constraint reminder_done_check check ((done_at is null) = (done_by is null)),
  constraint reminder_starts_check check (starts_on <= due_on),
  constraint reminder_copy_check check (repeat_of is null or (repeat = 'none' and done_at is not null))
);
create index on public.reminder (property_id);
create index on public.reminder (due_on) where done_at is null;
create index on public.reminder (repeat_of);

-- Members read all reminders and add their own; owners change or delete any, co-owners only their own.
-- Done and Undo go through the functions below, so anyone can tick off a reminder they may not edit.
alter table public.reminder enable row level security;
create policy "members read reminders" on public.reminder for select to authenticated using ((select public.is_member()));
create policy "members add reminders" on public.reminder for insert to authenticated
  with check ((select public.is_member()) and created_by = (select auth.uid()) and done_at is null and repeat_of is null);
create policy "owners or creator edit reminders" on public.reminder for update to authenticated
  using ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid())))
  with check ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid())));
create policy "owners or creator delete reminders" on public.reminder for delete to authenticated
  using ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid())));
revoke all on public.reminder from anon;

-- The next date of a repeating reminder after p_due_on, counted from p_starts_on (null when it doesn't repeat).
-- Adding months to a date keeps the day or takes the month's last day: 31 Jan, 28 Feb, 31 Mar.
create function public.reminder_next(p_starts_on date, p_due_on date, p_repeat text) returns date
language sql immutable set search_path = ''
as $$
  select (p_starts_on + make_interval(months => s.step * (
    ((extract(year from p_due_on) - extract(year from p_starts_on)) * 12
      + extract(month from p_due_on) - extract(month from p_starts_on))::int / s.step + 1)))::date
  from (select case p_repeat when 'monthly' then 1 when 'quarterly' then 3 when 'half_yearly' then 6 when 'yearly' then 12 end as step) as s
$$;

-- Done, by any member: a one-off reminder is marked done; a repeating one keeps a done copy of this time and moves on
-- to its next date. security definer because co-owners may only edit their own reminders. Not on archived properties.
create function public.complete_reminder(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.reminder;
begin
  if not public.is_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into r from public.reminder where id = p_id and done_at is null for update;
  if not found or exists (select 1 from public.property p where p.id = r.property_id and p.archived_at is not null) then
    raise exception 'reminder not found, already done or on an archived property';
  end if;
  if r.repeat = 'none' then
    update public.reminder set done_at = now(), done_by = auth.uid() where id = r.id;
  else
    insert into public.reminder (property_id, title, due_on, starts_on, notes, done_at, done_by, repeat_of, created_by)
    values (r.property_id, r.title, r.due_on, r.due_on, r.notes, now(), auth.uid(), r.id, r.created_by);
    update public.reminder set due_on = public.reminder_next(r.starts_on, r.due_on, r.repeat) where id = r.id;
  end if;
end
$$;

-- Undo a Done, by any member: a one-off reminder is open again. A done time of a repeating reminder is removed and
-- the reminder moves back to that date, but only while it was the latest one (otherwise nothing changes).
create function public.reopen_reminder(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.reminder;
  parent public.reminder;
begin
  if not public.is_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into r from public.reminder where id = p_id and done_at is not null for update;
  if not found or exists (select 1 from public.property p where p.id = r.property_id and p.archived_at is not null) then
    raise exception 'reminder not found, not done or on an archived property';
  end if;
  if r.repeat_of is null then
    update public.reminder set done_at = null, done_by = null where id = r.id;
    return;
  end if;
  select * into parent from public.reminder where id = r.repeat_of for update;
  if parent.done_at is not null or parent.due_on is distinct from public.reminder_next(parent.starts_on, r.due_on, parent.repeat) then
    raise exception 'only the latest done time of a repeating reminder can be undone';
  end if;
  update public.reminder set due_on = r.due_on where id = parent.id;
  delete from public.reminder where id = r.id;
end
$$;

revoke execute on function public.reminder_next(date, date, text), public.complete_reminder(uuid), public.reopen_reminder(uuid) from public, anon;
grant execute on function public.reminder_next(date, date, text), public.complete_reminder(uuid), public.reopen_reminder(uuid) to authenticated;
