-- Corrects a lease, its first rent and its tenants together: all or nothing.
-- Tenants with an id are updated, tenants without one are added; none are removed (tenants are never deleted).
-- security invoker: runs with the caller's rights, so only owners can change anything.
create function public.update_lease(
  p_lease_id uuid,
  p_start_date date,
  p_rent_cents integer,
  p_tenants jsonb,
  p_end_date date default null,
  p_notice_months smallint default null,
  p_deposit_cents integer default null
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
  set start_date = p_start_date, end_date = p_end_date, notice_months = p_notice_months, deposit_cents = p_deposit_cents
  where id = p_lease_id;
  if not found then
    raise exception 'lease not found or not allowed' using errcode = '42501';
  end if;
  -- shortcut: corrects the first rent only (it moves with the start date); revisit when rent changes exist (4b)
  update public.rent_period set valid_from = p_start_date, amount_cents = p_rent_cents
  where lease_id = p_lease_id and valid_from = v_old_start;
  if not found then
    raise exception 'first rent of the lease not found';
  end if;
  update public.tenant as t
  set first_name = x.first_name, last_name = x.last_name, phone = x.phone, email = x.email, oib = x.oib
  from jsonb_to_recordset(p_tenants) as x (id uuid, first_name text, last_name text, phone text, email text, oib text)
  where x.id is not null and t.id = x.id and t.lease_id = p_lease_id;
  insert into public.tenant (lease_id, first_name, last_name, phone, email, oib)
  select p_lease_id, x.first_name, x.last_name, x.phone, x.email, x.oib
  from jsonb_to_recordset(p_tenants) as x (id uuid, first_name text, last_name text, phone text, email text, oib text)
  where x.id is null;
end;
$$;
revoke execute on function public.update_lease from public, anon;
grant execute on function public.update_lease to authenticated;
