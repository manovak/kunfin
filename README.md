# kunfin

A small web app for a few owners who rent out a handful of properties together. It keeps everything about each property in one place:
- leases and tenants;
- rent and deposits;
- fixed costs and insurance;
- the tenants' utility bills;
- maintenance;
- reminders and documents;
- what each property earns.

It's available in English and Croatian, and it works on a phone.

> **Provided as is.**
> - kunfin is free software, provided "as is", without warranty of any kind. You use it at your own risk.
> - You are responsible for your own backups and for handling your tenants' personal data lawfully (GDPR).
>
> See [Important notice](#important-notice) and [LICENSE](LICENSE).

## What it does

- **Properties:** details, a photo and documents.
- **Leases:**
  - tenants and co-tenants;
  - rent changes over time;
  - the deposit paid and returned;
  - a future lease while one is running;
  - closing or cancelling a lease.
- **Costs:** fixed costs (HOA fee, tax and so on), one-off costs, and insurance with renewal dates.
- **Tenant bills:** utilities per month, for your own statistics.
- **Maintenance log:** what was done, when, and who paid.
- **Dashboard:** what needs attention, a calendar and reminders.
- **Results:** per property and year, with each month's result.
- **Backup:** download all data and files as one ZIP, and restore it into a new, empty copy.
- **Invite-only:** there is no public sign-up. Owners and co-owners have different rights.

## How it works

Each group of owners runs its own copy, with its own Supabase project for the database, the logins and the files. Nothing is shared between copies.

- **Code:** Next.js 16 (App Router), TypeScript and Tailwind CSS.
- **Supabase:** Postgres with Row Level Security, Auth, and Storage (a private bucket).
- **Hosting:** Vercel, or any server that runs Node.js 24.

## Install and run your own copy

You need:
- Node.js 24;
- a free [Supabase](https://supabase.com) account;
- to put it online, a host such as Vercel.

Some comfort with a terminal helps.

1. **Get the code and install it:**

   ```bash
   git clone <repository-url> kunfin   # or unzip the download
   cd kunfin
   npm ci
   ```

2. **Create a Supabase project.** Choose an EU region if your tenants are in the EU. Then, in the Supabase dashboard:
   - **Authentication → Sign In / Providers:** turn **off** "Allow new users to sign up", keep Email on, and set the minimum password length to 8.
   - **Authentication → URL Configuration:** set the Site URL to the address the app will run at (`http://localhost:3000` while you try it out).

3. **Create the tables, access rules and file storage:**

   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```

4. **Fill in the settings:** copy `.env.example` to `.env.local` and fill in your project's URL and publishable key (Supabase → Connect → App Frameworks → Next.js), and your organization name. Never commit `.env.local`.

5. **Start it:**

   ```bash
   npm run dev
   ```

   Then open http://localhost:3000.

6. **Create your login:** Supabase → Authentication → Users → Add user. Enter your email and a password, and tick Auto Confirm User. Sign in: the first person on an empty copy becomes its owner.

7. **Give others access:** see "Giving someone access" in [docs/deploy.md](docs/deploy.md).

**To run it for real:** run `npm run build`, then `npm start` (port 3000) behind HTTPS. Or deploy to Vercel with the same environment variables. [docs/deploy.md](docs/deploy.md) has the details, including other hosts.

**Useful commands:**

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run check` | Type check, lint, tests and the project's own checks ([CONSTRAINTS.md](CONSTRAINTS.md)) |

## Important notice

- **As is, no warranty.** kunfin is a hobby project, shared for free.
  - It is provided "as is", without warranty of any kind, express or implied.
  - The authors are not liable for any damage or loss of data arising from its use. You use it at your own risk.
  - The full terms are in [LICENSE](LICENSE).
- **Backups are your responsibility.**
  - Supabase's free plan keeps no backup you can download.
  - Use **Settings → Data → Download backup** (on a computer) regularly, and keep the ZIP files somewhere safe.
  - A ZIP keeps the personal data it was made with, including guest names the app has since removed (2 years after check-out). Delete old ZIPs you no longer need.
  - Check now and then that you can restore one.
- **GDPR is your responsibility.** If you store tenants' personal data (names, contact details, OIB, signed contracts), you are the data controller. It's up to you to:
  - have a lawful basis;
  - collect only what you need;
  - keep it secure;
  - delete it when it's no longer needed;
  - answer your tenants' requests;
  - choose where it is hosted.

  The app is built to help: an EU region, private file storage, minimal fields, and no logging of personal data. But using it doesn't make you compliant.
- **Security.**
  - The site can be reached from the internet, and every page requires a login.
  - Keep public sign-up off, and use strong passwords.
  - Keep your keys out of the code.

## More

- [wiki/](wiki/): how to use the app, as short how-tos per topic in English (`wiki/en`) and Croatian (`wiki/hr`). In the app it is **Help & feedback**, at the bottom of the menu.
- [docs/deploy.md](docs/deploy.md): deployment, giving access, backups and restoring.
- [docs/roadmap.md](docs/roadmap.md): the data model, the decisions made, and the plan.
- [docs/security.md](docs/security.md): who may see and change what.
- [docs/ui.md](docs/ui.md) and [CONSTRAINTS.md](CONSTRAINTS.md): the UI standard and the project's rules.

## License

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 Mario Novak.
