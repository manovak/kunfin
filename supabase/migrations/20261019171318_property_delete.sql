-- A property added by mistake can be deleted, but only while nothing is attached to it: the foreign keys from
-- leases, fixed costs and one-off costs refuse the delete otherwise (such a property is archived instead).
-- Leases and tenants are therefore never deleted this way.
grant delete on public.property to authenticated;
create policy "owners delete unused properties" on public.property for delete to authenticated using ((select public.is_owner()));
