-- Several companies, step 1 (17.11.2026): each company gets a short web name (slug) for its address, /c/<slug>, made
-- from its name: "Example Estate" → example-estate, "Adriatic Homes d.o.o." → adriatic-homes-d-o-o. It is made once,
-- when the company is added or first gets a name, and then stays, so links keep working after a rename; a second
-- company with the same name gets -2, -3. Adds only.

-- A name as a web name: lower case, Croatian and other common letters plain, anything else a dash; "company" if empty.
create function public.company_slug(p_name text) returns text
  language sql immutable set search_path = ''
  as $$ select coalesce(nullif(trim(both '-' from left(regexp_replace(
         translate(lower(coalesce(p_name, '')), 'čćžšđäöüåéèáíóú', 'cczsdaouaeeaiou'), '[^a-z0-9]+', '-', 'g'), 50)), ''), 'company') $$;

alter table public.organization add column slug text unique
  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60);

-- Fills the slug when it is missing (a new company, a restored backup from before slugs) or when a company without a
-- name gets one; it sees every company (definer), so two never share one.
create function public.organization_slug() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  base text;
  n int := 1;
begin
  if new.slug is null or (tg_op = 'UPDATE' and old.name is null and new.name is not null) then
    base := public.company_slug(new.name);
    new.slug := base;
    while exists (select 1 from public.organization o where o.slug = new.slug and o.id <> new.id) loop
      n := n + 1;
      new.slug := base || '-' || n;
    end loop;
  end if;
  return new;
end $$;
revoke execute on function public.organization_slug() from public, anon, authenticated;
create trigger organization_slug before insert or update on public.organization
  for each row execute function public.organization_slug();

-- The companies there are now (one, without a saved name: "company" until it gets one).
update public.organization set slug = null;
alter table public.organization alter column slug set not null;
