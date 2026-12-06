-- A company no longer needs an owner (19.11.2026): administrators manage every company (company_role gives them
-- 'owner'), so the last owner can be lowered or removed, e.g. one picked by mistake. Lowering or removing another
-- owner stays for administrators; kunfin still keeps at least one administrator (set_admin, remove_member).
create or replace function public.membership_rules() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if old.user_id <> (select auth.uid()) and not public.is_admin() then
      raise exception 'only an administrator can change another owner' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
