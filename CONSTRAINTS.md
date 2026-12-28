# Constraints

Last reviewed: 21.10.2026.

Three areas: **GDPR for tenants' personal data**, **accessibility**, and **one design system for the UI**. Access rules and roles are deliberately not covered here (see `docs/security.md`).

Read this before writing code. Run **`npm run check`** before handing work back or pushing. It runs the type check, lint, tests and every check below in about a minute. Everything here **blocks**: when a check fails, the code is fixed, not this file.

## GDPR: tenants' personal data

### Personal-data register

Every field that holds, or may hold, data about a person. A new one is added here **first**, with the owner's approval, before its migration: collect only what is needed, and no national ID numbers without the owner's approval (OIB is approved). `npm run check:constraints` compares this table with `supabase/migrations/` both ways. Any `tenant` column, and any column named like a person (`name`, `phone`, `email`, `oib`, `address`, `street`, `birth`, `iban` …) in any table, must have a row.

| Field | Holds | Personal data? | Why it is kept |
|---|---|---|---|
| `tenant.first_name` | Tenant's first name | Yes | Identifies the tenant on the lease |
| `tenant.last_name` | Tenant's last name | Yes | Same |
| `tenant.phone` | Phone (optional) | Yes | Contact during the lease |
| `tenant.email` | Email (optional) | Yes | Contact during the lease |
| `tenant.oib` | OIB (optional) | Yes, national ID | Owner-approved; must pass the check digit |
| `tenant.contact_cleared_at` | When a former tenant's phone, email and OIB were cleared (Settings → Backup & Export → Former tenants) | No (a date) | Shows "Contact details cleared" instead of empty fields, and the tenant is not offered for review again (owner-approved, 23.11.2026) |
| `tenant.review_after` | The day a former tenant's contact details come up for review again, after Keep 1 more year | No (a date) | Empty: 3 years after their lease ended; kept only while still needed, such as an open dispute (owner-approved, 23.11.2026) |
| `member.display_name` | An app user's name | Yes (members, not tenants) | Shown in the app |
| `auth_user.name` | The same name, on the login (Better Auth needs one) | Yes (members, not tenants) | Kept equal to `member.display_name` (owner-approved, 6.12.2026) |
| `auth_user.email` | The email someone signs in with | Yes (members, not tenants) | Their sign-in; changed in My account (owner-approved, 6.12.2026) |
| `auth_user.email_verified` | Whether that email was confirmed | No (yes or no) | Better Auth's own; kunfin sends no email yet, so a login is made confirmed |
| `auth_session.user_agent` | The browser and device of a sign-in | Yes, a little (which devices someone uses) | Shown under Where you're signed in, so a person can sign out a device they don't know (owner-approved, 6.12.2026); gone with the session |
| `auth_session.ip_address` | Better Auth's place for an IP address | No: always empty (a check refuses anything else) | kunfin keeps no IP addresses (owner's decision, 6.12.2026) |
| `auth_account.password` | A hash of the password (scrypt), never the password | Yes (members, not tenants) | Checks the password at sign-in (owner-approved, 6.12.2026) |
| `auth_user.two_factor_off_by` | The administrator who last turned someone's two-step sign-in off (with `two_factor_off_at`) | Yes, a little (who acted for whom) | Shown in that person's My account until they turn it on again, so a turn-off nobody asked for is seen (owner-approved, 28.12.2026) |
| `auth_two_factor.secret` | A login's authenticator-app key, encrypted with the sign-in secret | No (a key, not about the person) | Checks the 6-digit code at sign-in (two-step sign-in, owner-approved 28.12.2026); goes when it is turned off |
| `auth_two_factor.backup_codes` | That login's 10 backup codes, encrypted the same way, each removed once used | No (keys) | Signs in when the phone is lost; goes when it is turned off |
| `app_setting.name` | The name of an app setting (auth_secret) | No | The secret that signs sign-in cookies, made on the first start |
| `invitation.email` | The email someone is invited with | Yes | Their sign-in; kept until the invite is used, cancelled or runs out, removed 30 days later (owner-approved, 16.11.2026) |
| `invitation.name` | The name an invite suggests | Yes | Prefilled when they join; removed with the invite |
| `home_lease.landlord_name` | Who the owners rent their home from | Yes, when the landlord is a person | Names the home's rental agreement on Housing (owner-approved with the property-uses design, 30.10.2026) |
| `home_lease_contact.name` | A rented home's landlord contact: a person or a desk ("Customer service") | Yes, when it is a person | Who to reach about the home, on Housing (owner-approved, 12.12.2026) |
| `home_lease_contact.phone` | Their phone (optional, international form) | Yes | Same; tap to call |
| `home_lease_contact.email` | Their email (optional) | Yes | Same; tap to write |
| `booking.guest_name` | The main guest of a short-term booking, as typed (for example "Anna L.") | Yes | Recognises the booking; removed for real 2 years after check-out by a nightly job, the booking stays (owner-approved, 31.10.2026) |
| `booking.name_removed_at` | When the guest's name was removed | No (a date) | Shows "Guest (name removed)" instead of an empty name |
| `property.street` | The property's street | Not on its own; with a lease it is where the tenant lives | The property's address |
| `property.photo_path` | The property's one photo (a stored file, G4) | Can be: a photo can show people or number plates | Shown at the top of the property's page; use an outside view without people (owner-approved, 21.10.2026) |
| `property.name` | An extra's own name ("Parking 1", "Garage") | No | Tells a main property's extras apart (the extras design, owner-approved 24.11.2026) |
| `company.name` | A company's name | No (a business) | Who costs are paid to |
| `company.street` | A contractor's street (with its postal code and town) | Not on its own; for a one-person business it can be where they live | Where the contractor is, on its card and page (owner-approved with Contractors, 18.11.2026) |
| `company_contact.name` | A contractor's contact person | Yes | Who to call there (owner-approved with Contractors, 18.11.2026) |
| `company_contact.phone` | Their phone (optional, international form) | Yes | Same; tap to call |
| `company_contact.email` | Their email (optional) | Yes | Same; tap to write |
| `organization.name` | The owners' own company name | No (a business) | Shown top left in the app; edited in Settings → General (owner-approved, 23.10.2026) |
| `contract.name` | A fixed cost's own name | No | Labels a cost |
| `utility.name` | A utility's own name | No | Labels a utility |
| `document.name` | An uploaded file's name | Can be: file names often contain names | Shown in document lists; rename such files before uploading |

Files are personal data too when they hold it: signed leases, handover records, ID card scans. They live only in the database's `stored_file` table, and open only after the login and company check (`lib/data/files.ts`, G4, G5). Free-text fields (notes, reminder titles, the deposit note) can hold it as well, so keep them to what the property needs.

### Enforced

| ID | Rule | Why | Checked by | Runs at |
|---|---|---|---|---|
| G1 | The register above matches the database, both ways | Data minimisation: no field appears without a decision, and the register never lists what no longer exists | `npm run check:constraints` | `npm run check` |
| G2 | App code never logs (`console.*` in `app/`, `components/`, `lib/`, `proxy.ts`) | Server logs (the host's) are outside the app's access rules and keep what they see | `npm run lint:constraints` (ESLint `no-console`) | `npm run check` |
| G3 | No real personal data in the repo: no number that passes the OIB check digit (except the fakes below), no email address except placeholders, no phone number in international format | Git history is permanent and copied to every clone | `npm run check:constraints` (prints the location, never the value) | `npm run check` |
| G4 | A stored file's content (`stored_file`) is read only in `lib/data/files.ts`, whose every read checks the login and the company | Files open only through the app's access check; there is no address that reaches a file around it | `npm run check:constraints` | `npm run check` |
| G5 | Every route that sends a file (`fileResponse`) first answers 401 to someone not signed in, and `fileResponse` sends `Cache-Control: private, no-store` | A copied file address opens nothing for anyone else, and no shared cache keeps a copy | `npm run check:constraints` | `npm run check` |

**G6, where the data lives** (decided, not checked by a tool: it is the choice of host). When your tenants are in the EU, run kunfin and its database at a host in the EU. Every page with tenant data is rendered on the server and every file is in the database, so both are processed where the host is.

Fake OIBs allowed in tests: `12345678903`.
Fake phone numbers allowed: the UK's fiction range `+44 7700 900000` to `+44 7700 900999` (Ofcom keeps it for films and TV, never given to anyone), for the demo and tests (owner-approved, 11.12.2026).
Placeholder addresses allowed: `support@kunfin.app`, kunfin's own public support address, Send feedback's recipient (`FEEDBACK_EMAIL` in lib/feedback.ts; not a person's data, agreed 5.12.2026); also any address at `example.com`, `example.org`, `example.net`, `.invalid` or `.test`.

### Measured, not yet enforced

| Metric | Today | Direction | How to measure |
|---|---|---|---|
| Tenants whose lease ended more than 6 years ago | 0 (21.10.2026) | Reviewed yearly; those no longer needed are erased or anonymised | Run `scripts/retention.sql` on the database (read-only; for example in phpMyAdmin's SQL tab, or `mysql <database> < scripts/retention.sql`) |

**6 years is a placeholder, not legal advice.** Confirm with your accountant how long rental records must be kept for tax, then put that number here and in `scripts/retention.sql`. ID card scans should be removed once a lease is over and the deposit is settled.

## Accessibility

Target: **WCAG 2.2 level AA**, the standard the EU's EN 301 549 (v4.1.1, 2.9.2026) points to.

### Enforced

| ID | Rule | Why | Checked by | Runs at |
|---|---|---|---|---|
| A1 | The jsx-a11y plugin's strict rules on all JSX (`app/`, `components/`). A rule is turned off for one line only, with its reason after `--` | Catches missing labels, mouse-only handlers and misused roles before they ship | `npm run lint:constraints` (eslint.constraints.mjs) | `npm run check` |

### Not met on purpose (the owner's choice, 5.12.2026)

| What | WCAG | Why it stays |
|---|---|---|
| Fields' and the search pill's edges are 1.4:1 against the card (3:1 asked) | 1.4.11 | The owner prefers the light look; every field has a visible label above it |
| The menu's Rented / Home / Empty dots differ by colour only (each passes 3:1 since 5.12.2026: the Empty dot is `--empty`) | 1.4.1 | The owner prefers today's dots; screen readers hear the status, and each property's page says it in words |

## Design system

One design, the agreed "Ledger" style (redesign option B, 21.10.2026). It comes from three places: the colour tokens in `app/globals.css` (each with a light and a dark value), the shared classes in `lib/ui.ts`, and the shared components in `components/`.

### Enforced

| ID | Rule | Why | Checked by | Runs at |
|---|---|---|---|---|
| D1 | Colours only from the tokens: no hex, `rgb()`, `hsl()` or `oklch()` values and no Tailwind palette classes (`bg-red-500`, `text-white`) in app code | One place to change a colour, and dark mode always has a value | `npm run lint:constraints` (ESLint `no-restricted-syntax`) | `npm run check` |
| D2 | Every text/background token pair has a contrast of at least **4.5:1**, in light and dark | WCAG 2.1 AA for normal text | `npm test` (`lib/contrast.test.ts`) | `npm run check` |
| D3 | No inline `style` props | They bypass the tokens | `npm run lint:constraints` (ESLint `react/forbid-dom-props`) | `npm run check` |
| D4 | One font: IBM Plex Sans, loaded once in `app/layout.tsx` | A second font is a second design | `npm run lint:constraints` (ESLint `no-restricted-imports`) | `npm run check` |
| D5 | Arbitrary values in class names (`rounded-[28px]`) do not grow past the count below | Each one is a size the tokens don't know; holding the count stops new ones, and existing ones become tokens when touched | `npm run check:constraints` | `npm run check` |

### Measured, not yet enforced

| Metric | Today | Direction |
|---|---|---|
| Arbitrary Tailwind values (`h-[75vh]`, `max-w-[calc(…)]` …; variants like `has-[:checked]:` don't count) | 3 | Must not grow; lower this number whenever one is replaced by a token |

## Exceptions

None. An exception needs a rule, a path, a reason, an owner and an expiry date at most 90 days out.

| ID | Rule | Path | Reason | Owner | Expires |
|---|---|---|---|---|---|

## Rules for this file

- It is never weakened to make a change pass. Tightening (a lower count, a shorter link) can happen in any change; loosening needs the owner's OK, in its own pull request.
- Every number says why.
- Lint for these rules lives in `eslint.constraints.mjs`, which loads `eslint.config.mjs` unchanged and adds them (a config-protection hook guards `eslint.config.mjs`).
