# Security checklist

Re-check this before big changes (a new table, a new page, a new dependency, moving hosts). Last full review: 21.10.2026 (increment 10).

## Access

- [x] **Roles per company** (16.11.2026, `20261116120000_companies_roles.sql`): every rule asks `can_view`, `can_edit` or `can_own` for the row's company (through its property: `property_org`, `lease_org` and so on; files through `file_org`), from `company_role()`, where an administrator is an owner everywhere. `member.is_admin` changes only through `set_admin()` (administrators; never the last one); members update only their own name, language, theme and currency (column grants); `membership_rules` lets only an administrator lower or remove another owner (a company may be left without one since 19.11.2026, `20261119170000`: administrators manage every company).
- [x] **Contractors' contacts** (18.11.2026, `20261120120000_contractors.sql`): `company_contact` has RLS like `company` (contractors are shared by all your companies): every member reads, owners anywhere add, change and remove; `save_contractor_contacts()` runs as the caller (security invoker), so those rules apply to it. Their name, phone and email are in the personal-data register (CONSTRAINTS.md).
- [x] **Contractors' documents come from their jobs** (18.11.2026, `20261122120000_contractor_documents_from_jobs.sql`): 20261121120000 had let a document belong to a contractor (every member read it, whatever company). That is undone: a document belongs to a property again, with the company-based rules of 20261116120000 on the row and its file. A contractor's page shows its jobs' documents, read through those rules, so someone sees only the documents of the companies they have a role in (an administrator, all).
- [x] **Every table has Row Level Security** with explicit rules, default deny. Members read; owners change; co-owners add and change only reminders and documents (their own). Leases, tenants and maintenance have no delete rule.
- [x] **Visitors who are not signed in (`anon`) have no table grants** and can run no app function. A new function is callable by everyone until revoked: end each migration that adds one with `revoke execute … from public, anon` (plus `grant … to authenticated` if the app calls it).
- [x] **Property uses** (`property_use`, 30.10.2026): members read, owners add, change and remove. `save_property_uses`, `add_first_use` and `check_property_uses` run as the caller (`security invoker`), so these rules apply; the check keeps one use per property and leases inside long-term rental (KU001, KU002). `anon` has no grant and can run none of them.
- [x] **Bookings** (`booking`, 31.10.2026): members read, owners add, change and remove (one added by mistake; a guest's cancellation is kept). The guest's name is personal data: `remove_old_guest_names()` empties it 2 years after check-out, run nightly by `pg_cron` as `postgres` (the tables' owner); it is revoked from `public`, `anon` and `authenticated`, so the app can't call it. `check_property_uses` keeps bookings inside short-term rental (KU004). `anon` has no grant.
- [x] **Housing** (`home_lease`, `home_rent`, 30.10.2026): members read, owners add and change; no one deletes an agreement (`delete` revoked from `authenticated`), and only a rent change after the first can be removed. `home_rent_first` (`security definer`, `search_path = ''`) reads the first rent's date for that rule. Unlike the functions below it doesn't check membership: it returns only a date, and only for an agreement's id, which a non-member never sees. `anon` has no grant on either table and can't run it.
- [x] **Currency per property** (30.10.2026): `amount_currency` (sets each amount's currency to its property's) and `property_currency_fixed` (KU003: no change of currency once a property has amounts) run as the caller (`security invoker`) and only as triggers; `anon`, `authenticated` and `public` can't run them directly.
- [x] **Functions that run with extra rights** (`security definer`: `is_member`, `is_owner`, `cost_first_month`, `complete_reminder`, `reopen_reminder`, `claim_first_owner`, `restore_backup`) check membership themselves and set `search_path = ''`. `claim_first_owner` does nothing once any member exists (only a new copy's first sign-in becomes owner); `restore_backup` runs only for an owner and only while the copy has no property, company or reminder, so it can never replace data.
- [x] **Every page, layout and route calls `requireMember()` or `requireOwner()`**; every server action calls a guard before touching data. `proxy.ts` sends signed-out visitors to `/login`, but is not relied on.
- [x] **Your sign-ins** (15.11.2026): `my_sessions()` and `end_my_session(id)` run with extra rights (Supabase's `auth.sessions` is out of the app key's reach) and touch only the caller's own rows, and only for members; the IP address is not read. A device signed out from My account loses its refresh token at once; its access token still works until it runs out (up to an hour).
- [x] **Sign-in links** (6.12.2026, `20261211120000_sign_in_link.sql`): an administrator makes a one-time link for someone who forgot their password (never for themselves). `/reset/<secret>` opens signed out (`proxy.ts`); only the secret's SHA-256 hash is kept, as with invites; it works once (taken before the password is set, given back if that fails) and for 24 hours, a new one replaces the person's older ones, and a removed member's does nothing. The new password is set with the service role (`app/reset`), then the person is signed in and signed out on their other devices. `sign_in_link` has RLS: administrators see, make and delete; no one updates it but the route.
- [x] **The calendar link** (6.12.2026, `20261210120000_calendar_feed.sql`; the owner's OK for this exception, 5.12.2026): calendar apps can't sign in, so `/cal/<token>.ics` is the one route besides `/login` and `/join/` that opens signed out (`proxy.ts`). The token is 32 random bytes; an unknown one, a turned-off link or a removed member gets a plain 404. The route reads with the service role (`lib/calendar-link.ts`) and limits itself to what that person may see (an administrator: every active company; otherwise their memberships), not archived properties, and the properties and kinds they picked. It gives dates and titles only: no amounts, no tenants' or guests' names (`lib/calendar-feed.ts`, tested); a reminder keeps the title its person typed. `calendar_feed` has RLS: each person reads, makes, changes and deletes only their own row; `last_read_at` is the route's only (column grants). The token is kept as it is (not hashed) so the page can show the link again; Make a new link replaces it, Turn off deletes it. Not in a backup.
- [x] **Sign out** ends this device only (`scope: "local"`); "Sign out on all other devices" uses `scope: "others"`.
- [x] **Changing the password** asks for the current one (checked with a sign-in of its own that keeps no cookies, so it works without Supabase's "require current password" switch), the new one twice, then signs out every device, this one too (`scope: "global"`). The strength meter (`lib/password.ts`) only advises; the rule stays 8 characters.
- [x] **Public sign-up is off** in Supabase (Authentication → Sign In / Providers). Email is the only sign-in method. Checked via `GET <supabase url>/auth/v1/settings`: `disable_signup: true`.
- [x] **No open redirects**: sign-in always goes to `/`; reminder pages only go back to `/` or `/properties/<id>` (`reminderBack`).

How to re-check the database rules (read-only):

```sql
select c.relname, c.relrowsecurity,
  (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as rules
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' order by 1;

select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute');  -- should return nothing
```

## Data

- [x] **Input is checked on the server** (`lib/validate.ts`) before any write; ids are checked as UUIDs; the database has its own checks too.
- [x] **No raw HTML** is rendered (`dangerouslySetInnerHTML` is not used), so text from the database cannot run as script.
- [x] **Files** live in the private bucket `documents` (PDF, JPG, PNG, at most 5 MB). They open through `/documents/<id>` (login check, then a link valid for one minute); a property's photo and the company logo the same way, through `/properties/<id>/photo` and `/logo`. The backup uses ten-minute links.
- [x] **Personal data**: tenants' names, phone, email and OIB (OIB approved by the owner). ID card scans, if uploaded, are personal data too: delete them once a lease is over and settled. The backup ZIP holds all of this: keep it private, delete old copies.
- [x] **No real tenant data** in the repo, tests or screenshots.
- [x] **Send feedback** sends nothing from kunfin's server: it opens the person's own mail app with an email to kunfin's maker (`FEEDBACK_EMAIL` in lib/feedback.ts), holding only what is typed, the page path, the version, the language, the device ("Safari · iPhone") and the sender's **first name** (the owner's choice, 14.11.2026); its window asks in red not to write tenants' details, and the person sends it themselves. Nothing of it is stored in kunfin, and no token or mail password is needed.

## Secrets

- [x] Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` reach the browser; Row Level Security decides what that key can read. The service role (secret) key, `SUPABASE_SERVICE_ROLE_KEY`, is server only (no `NEXT_PUBLIC_`) and used in four places, all through `lib/supabase/admin.ts`: a sign-in link (`app/reset`, above); the calendar link (`lib/calendar-link.ts`, above); accepting an invite (`app/join`), which makes the new person's account, member and roles from the invite; and Delete my account (`app/(settings)/settings/account/actions.ts`), which deletes only the signed-in person's own sign-in, after their password is checked and only when they aren't the last administrator or a company's only owner (`lib/account.ts`). Their member row and roles go with it; what they added keeps their id and shows as "Former member".
- [x] `.env.local` is git-ignored; `.env.example` lists every variable without values.
- [x] No browser (`"use client"`) file imports server-only code (`lib/supabase/server`, `lib/supabase/admin`, `lib/auth`, `next/headers`).

## Browser

- [x] **Content Security Policy with a nonce** (`proxy.ts`): a fresh random nonce on every request; only scripts carrying it run (Next.js adds it to its own scripts, `'strict-dynamic'` lets them load the rest), so an injected script would not run. The browser may connect to and frame only this site and the Supabase project (uploads, the document viewer, the backup). Also `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`. Styles allow inline (a style nonce would block Next's own style tags). Every page is rendered per request, which the nonce needs.
- [x] **The session cookie is HttpOnly** (`proxy.ts`, `lib/supabase/server.ts`): scripts cannot read it. Nothing in the browser needs it: data comes from the server, and uploads use one-time upload addresses.
- [x] Other headers on every response (`next.config.ts`): `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (no camera, microphone, location, payment), `Strict-Transport-Security`. `X-Powered-By` is off.
- Checked in a real browser (21.10.2026, production build): no CSP violations on the login page, every script has the nonce, the sign-in action works, `document.cookie` shows nothing. Pages behind the login use the same scripts; after a change that adds an outside service (a font, analytics, maps), add its address to the CSP or it will be blocked.

## Dependencies

- [x] `npm audit --omit=dev`: 0 vulnerabilities (21.10.2026). Run it again before adding or updating a dependency.
- Production dependencies: `next`, `react`, `react-dom`, `@supabase/ssr`, `@supabase/supabase-js`, `fflate` (builds the backup ZIP in the browser; no dependencies of its own).
