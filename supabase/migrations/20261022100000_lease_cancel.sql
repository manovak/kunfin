-- A future lease can be cancelled when the tenant backs out (22.10.2026). It is kept, never deleted: it shows among
-- the previous leases, marked cancelled, and no longer holds its dates, so another lease can take them.
alter table public.lease
  add column cancelled_at timestamptz,
  -- Only before it starts (in the app's time zone): a lease that has run is ended, not cancelled.
  add constraint lease_cancel_before_start_check
    check (cancelled_at is null or (cancelled_at at time zone 'Europe/Stockholm')::date < start_date);

-- One lease at a time, as before, now counting only leases that are not cancelled. Same name, same error (23P01).
alter table public.lease drop constraint lease_property_id_daterange_excl;
alter table public.lease add constraint lease_property_id_daterange_excl
  exclude using gist (property_id with =, daterange(start_date, end_date, '[]') with &&) where (cancelled_at is null);

-- create_lease gains p_previous_end: when the property's lease runs until further notice, adding the next one ends it
-- on that day in the same step (all or nothing, so the two never overlap and nothing is half saved).
-- A new parameter is a new signature, so the old function is dropped first; its grants are set again below.
drop function public.create_lease(uuid, date, integer, jsonb, date, smallint, integer);
create function public.create_lease(
  p_property_id uuid,
  p_start_date date,
  p_rent_cents integer,
  p_tenants jsonb,
  p_end_date date default null,         -- optional ones have defaults, so the generated types allow leaving them out
  p_notice_months smallint default null,
  p_deposit_cents integer default null,
  p_previous_end date default null
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_lease_id uuid;
begin
  if jsonb_array_length(p_tenants) = 0 then
    raise exception 'a lease needs at least one tenant';
  end if;
  if p_previous_end is not null then
    update public.lease set end_date = p_previous_end
    where property_id = p_property_id and end_date is null and cancelled_at is null and start_date <= p_previous_end;
    if not found then
      raise exception 'no lease until further notice to end';
    end if;
  end if;
  insert into public.lease (property_id, start_date, end_date, notice_months, deposit_cents)
  values (p_property_id, p_start_date, p_end_date, p_notice_months, p_deposit_cents)
  returning id into v_lease_id;
  insert into public.rent_period (lease_id, valid_from, amount_cents)
  values (v_lease_id, p_start_date, p_rent_cents);
  insert into public.tenant (lease_id, first_name, last_name, phone, email, oib)
  select v_lease_id, t ->> 'first_name', t ->> 'last_name', t ->> 'phone', t ->> 'email', t ->> 'oib'
  from jsonb_array_elements(p_tenants) as t;
  return v_lease_id;
end;
$$;
revoke execute on function public.create_lease from public, anon;
grant execute on function public.create_lease to authenticated;
