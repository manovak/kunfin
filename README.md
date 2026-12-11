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
- **Invite-only:** there is no public sign-up. Each person gets a role (administrator, owner, editor or viewer).

## How it works

Each group of owners runs its own copy of kunfin, with its own database. Nothing is shared between copies.

- **Code:** Next.js 16 (App Router), TypeScript and Tailwind CSS.
- **Database:** MySQL 8 or MariaDB 10.6+. It holds everything: the data, the logins, and the documents and photos.
- **Hosting:** any host or server that runs Node.js 24 apps.

## Install your own copy

You need two things, and many web hosts include both:
- a place that runs **Node.js 24** apps;
- an empty **MySQL 8 or MariaDB 10.6+** database.

You don't need a terminal: everything is done in your host's control panel and then in your browser.

1. **Make a database.** In your host's control panel, create an empty database and a user for it. Write down the database name, the user and the password.

2. **Add kunfin as a Node.js app.** Connect this GitHub repository (or upload the code) and choose Node.js 24. If the host asks:
   - build command: `npm run build`
   - start command: `npm start`

3. **Set two environment variables** for the app (in the same place as its other settings):

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | `mysql://USER:PASSWORD@HOST:3306/DATABASE`, with your database's values. When the database is on the same server as the app (most hosts), `HOST` is `127.0.0.1`. |
   | `SETUP_CODE` | A code of at least 12 characters that you make up, for example `river-lamp-42-orange`. Keep it: you type it in step 5. |

   If the password has characters such as `@`, `:`, `/` or `#`, write them encoded: `@` as `%40`, `:` as `%3A`, `/` as `%2F`, `#` as `%23`.

4. **Start (or restart) the app.** On its first start kunfin creates its own tables in the database.

5. **Open the app's address and follow the setup.** It checks the database, asks for your setup code, makes your account (you become the administrator), and then either restores a kunfin backup or makes your first company. When it's done, the setup page is gone for good.

6. **Invite the others** in **Settings → Members**.

Use HTTPS: most hosts turn it on for you. Sign-in only works over HTTPS (or on `localhost`).

### If something goes wrong

The setup page tells you what's missing and how to fix it. After any change to the environment variables, restart the app.

| What you see | What to do |
| --- | --- |
| **Connect a database** | `DATABASE_URL` isn't set. Add it (step 3) and restart. |
| **kunfin can't reach its database** | The page shows what kunfin tried. Correct `DATABASE_URL` and restart. A wrong password, a password that needs encoding, or the wrong host are the usual causes. |
| **Choose a setup code first** | `SETUP_CODE` isn't set, or is shorter than 12 characters. |
| **That isn't the setup code** | Look up `SETUP_CODE` in the app's environment variables. After 5 wrong tries, wait 15 minutes. |

### Updating

Make a backup first (**Settings → Backup & Export**). Then deploy the new version as you deployed the first one (with a connected repository, a new deploy of `main`). kunfin updates its database by itself when it starts.

### On your own computer

To try kunfin or work on its code, you need Node.js 24 and Docker:

```bash
git clone <repository-url> kunfin
cd kunfin
npm ci
docker compose up -d        # a MariaDB with the values in .env.example
cp .env.example .env.local  # never commit .env.local
npm run dev
```

Then open http://localhost:3000 and follow the setup (the code is the `SETUP_CODE` in `.env.local`).

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server (port 3000, or `PORT`) |
| `npm run check` | Type check, lint, tests and the project's own checks ([CONSTRAINTS.md](CONSTRAINTS.md)) |

## Important notice

- **As is, no warranty.** kunfin is a hobby project, shared for free.
  - It is provided "as is", without warranty of any kind, express or implied.
  - The authors are not liable for any damage or loss of data arising from its use. You use it at your own risk.
  - The full terms are in [LICENSE](LICENSE).
- **Backups are your responsibility.**
  - Use **Settings → Backup & Export** (on a computer) regularly, and keep the ZIP files somewhere safe. kunfin reminds you every 6 months.
  - Your host may back up the database too, but check what it keeps and for how long.
  - A ZIP keeps the personal data it was made with, including guest names the app has since removed (2 years after check-out). Delete old ZIPs you no longer need.
  - Check now and then that you can restore one.
- **GDPR is your responsibility.** If you store tenants' personal data (names, contact details, OIB, signed contracts), you are the data controller. It's up to you to:
  - have a lawful basis;
  - collect only what you need;
  - keep it secure;
  - delete it when it's no longer needed;
  - answer your tenants' requests;
  - choose where it is hosted.

  The app is built to help: everything stays in your own database, files open only for people signed in, the fields are minimal, and personal data is not logged. But using it doesn't make you compliant.
- **Security.**
  - The site can be reached from the internet, and every page requires a login.
  - There is no public sign-up: people join only by invitation.
  - Use strong passwords, and keep `DATABASE_URL` and `SETUP_CODE` out of the code.

## More

- [wiki/](wiki/): how to use the app, as short how-tos per topic in English (`wiki/en`) and Croatian (`wiki/hr`). In the app it is **Help & feedback**, at the bottom of the menu.
- [docs/security.md](docs/security.md): who may see and change what.
- [docs/ui.md](docs/ui.md) and [CONSTRAINTS.md](CONSTRAINTS.md): the UI standard and the project's rules.

## License

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 Kunfin contributors.
