-- Invite links (16.11.2026, Settings → Members): an owner invites someone to their companies with a role each, an
-- administrator also as administrator. The link works once, for 7 days; only a hash of its secret is kept, so a lost
-- link is replaced by a new one. Accepting runs on the server with the service key (app/join). Adds only.
create table public.invitation (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  name text not null default '' check (char_length(name) <= 100),
  is_admin boolean not null default false,
  roles jsonb not null default '[]' check (jsonb_typeof(roles) = 'array'),
  token_hash text not null unique check (char_length(token_hash) = 64),
  invited_by uuid references public.member (user_id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  cancelled_at timestamptz
);
alter table public.invitation enable row level security;
revoke all on public.invitation from anon;
revoke insert, update, delete on public.invitation from authenticated;

-- An invite's companies, for the rules below.
create function public.invitation_orgs(p_roles jsonb) returns uuid[]
  language sql immutable set search_path = ''
  as $$ select coalesce(array_agg((r ->> 'organization_id')::uuid), '{}') from jsonb_array_elements(p_roles) r $$;

-- Administrators see every invite; an owner those to their companies.
create policy "see invites" on public.invitation for select to authenticated
  using ((select public.is_admin()) or exists (select 1 from unnest(public.invitation_orgs(roles)) o where public.can_own(o)));

-- Invite: roles only in companies you own (any, for an administrator); administrator only by an administrator. An
-- earlier open invite to the same email is cancelled. Used, cancelled or expired invites go 30 days later.
create function public.create_invitation(p_email text, p_name text, p_admin boolean, p_roles jsonb, p_token_hash text)
  returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  r jsonb;
  new_id uuid;
begin
  if not public.can_own_somewhere() or (p_admin and not public.is_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not p_admin and jsonb_array_length(p_roles) = 0 then
    raise exception 'an invite needs a company or the administrator role' using errcode = '23514';
  end if;
  for r in select * from jsonb_array_elements(p_roles) loop
    if not public.can_own((r ->> 'organization_id')::uuid) or r ->> 'role' not in ('owner', 'editor', 'viewer') then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end loop;
  delete from public.invitation where coalesce(accepted_at, cancelled_at, expires_at) < now() - interval '30 days';
  update public.invitation set cancelled_at = now() where email = lower(trim(p_email)) and accepted_at is null and cancelled_at is null;
  insert into public.invitation (email, name, is_admin, roles, token_hash, invited_by)
    values (lower(trim(p_email)), trim(p_name), p_admin, case when p_admin then '[]'::jsonb else p_roles end, p_token_hash, auth.uid())
    returning id into new_id;
  return new_id;
end $$;

-- Cancel, or a new link (a new secret, 7 more days): whoever may see the invite.
create function public.cancel_invitation(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.invitation i where i.id = p_id and i.accepted_at is null
                 and (public.is_admin() or exists (select 1 from unnest(public.invitation_orgs(i.roles)) o where public.can_own(o)))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.invitation set cancelled_at = now() where id = p_id;
end $$;

create function public.renew_invitation(p_id uuid, p_token_hash text) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.invitation i where i.id = p_id and i.accepted_at is null and i.cancelled_at is null
                 and (public.is_admin() or exists (select 1 from unnest(public.invitation_orgs(i.roles)) o where public.can_own(o)))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.invitation set token_hash = p_token_hash, expires_at = now() + interval '7 days' where id = p_id;
end $$;

revoke execute on function public.invitation_orgs(jsonb), public.create_invitation(text, text, boolean, jsonb, text),
  public.cancel_invitation(uuid), public.renew_invitation(uuid, text) from public, anon;
grant execute on function public.invitation_orgs(jsonb), public.create_invitation(text, text, boolean, jsonb, text),
  public.cancel_invitation(uuid), public.renew_invitation(uuid, text) to authenticated;
