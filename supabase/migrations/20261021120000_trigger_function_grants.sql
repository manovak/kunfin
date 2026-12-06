-- Security review: functions are callable by PUBLIC (and so by anon) unless revoked. This trigger function only
-- runs as a trigger (Postgres refuses a direct call), but the default here is deny. A trigger fires without the
-- caller needing EXECUTE, so adding a property still creates its starting utilities.
revoke execute on function public.add_starting_utilities() from public, anon, authenticated;
