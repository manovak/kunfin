-- When the deposit was paid (23.10.2026): recorded with "Deposit paid" on the lease, then corrected only in Edit lease.
alter table public.lease
  add column deposit_paid_on date,
  add constraint lease_deposit_paid_check check (deposit_paid_on is null or deposit_cents is not null);

-- update_lease gains p_deposit_paid_on, so Edit lease can correct the date (empty clears it). A new parameter is a
-- new signature, so the old function is dropped first; its grants are set again below. Otherwise as before.
drop function public.update_lease(uuid, date, integer, jsonb, date, smallint, integer);
create function public.update_lease(
  p_lease_id uuid,
  p_start_date date,
  p_rent_cents integer,
  p_tenants jsonb,
  p_end_date date default null,
  p_notice_months smallint default null,
  p_deposit_cents integer default null,
  p_deposit_paid_on date default null
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_old_start date;
begin
  if jsonb_array_length(p_tenants) = 0 then
    raise exception 'a lease needs at least one tenant';
  end if;
  select start_date into v_old_start from public.lease where id = p_lease_id;
  update public.lease
  set start_date = p_start_date, end_date = p_end_date, notice_months = p_notice_months, deposit_cents = p_deposit_cents,
      deposit_paid_on = p_deposit_paid_on
  where id = p_lease_id;
  if not found then
    raise exception 'lease not found or not allowed' using errcode = '42501';
  end if;
  -- shortcut: corrects the first rent only (it moves with the start date); later changes have their own form
  update public.rent_period set valid_from = p_start_date, amount_cents = p_rent_cents
  where lease_id = p_lease_id and valid_from = v_old_start;
  if not found then
    raise exception 'first rent of the lease not found';
  end if;
  update public.tenant as t
  set removed_at = now()
  from jsonb_to_recordset(p_tenants) as x (id uuid, removed boolean)
  where x.removed and t.id = x.id and t.lease_id = p_lease_id and t.removed_at is null;
  update public.tenant as t
  set first_name = x.first_name, last_name = x.last_name, phone = x.phone, email = x.email, oib = x.oib
  from jsonb_to_recordset(p_tenants) as x (id uuid, first_name text, last_name text, phone text, email text, oib text, removed boolean)
  where x.id is not null and not coalesce(x.removed, false) and t.id = x.id and t.lease_id = p_lease_id;
  insert into public.tenant (lease_id, first_name, last_name, phone, email, oib)
  select p_lease_id, x.first_name, x.last_name, x.phone, x.email, x.oib
  from jsonb_to_recordset(p_tenants) as x (id uuid, first_name text, last_name text, phone text, email text, oib text)
  where x.id is null;
  if not exists (select 1 from public.tenant where lease_id = p_lease_id and removed_at is null) then
    raise exception 'a lease needs at least one tenant';
  end if;
end;
$$;
revoke execute on function public.update_lease from public, anon;
grant execute on function public.update_lease to authenticated;
