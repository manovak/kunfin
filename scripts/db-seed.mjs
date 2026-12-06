// npm run db:seed: made-up data for trying kunfin on a local database (DATABASE_URL): one company, Example Estate,
// with a rented apartment, its lease and tenant, a fixed cost, an expense and a reminder. Only on an empty database:
// it refuses when a company exists. Never real people, addresses or numbers (CONSTRAINTS.md G3).
// Sign in as its administrator, Ana Horvat: ana@example.com, password example-password (a local database only).
import { randomUUID } from "node:crypto";
import { createLogin } from "../lib/data/auth.ts";
import { db } from "../lib/db/client.ts";
import { migrate } from "../lib/db/migrate.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (.env.local)");
await migrate(url);
const kysely = db(url);
try {
  const existing = await kysely.selectFrom("organization").select("id").limit(1).executeTakeFirst();
  if (existing) throw new Error("This database already has a company: the seed only fills an empty one.");

  const company = randomUUID();
  const person = await createLogin({ email: "ana@example.com", name: "Ana Horvat", password: "example-password" });
  const flat = randomUUID();
  const lease = randomUUID();
  const hoa = randomUUID();
  await kysely.transaction().execute(async (tx) => {
    await tx.insertInto("organization").values({ id: company, name: "Example Estate", slug: "example-estate", time_zone: "Europe/Stockholm" }).execute();
    await tx.insertInto("member").values({ user_id: person, display_name: "Ana Horvat", is_admin: true, last_company_id: company }).execute();
    await tx.insertInto("membership").values({ organization_id: company, user_id: person, role: "owner" }).execute();
    await tx
      .insertInto("property")
      .values({ id: flat, organization_id: company, street: "Cedrova 7", postal_code: "21000", city: "Split", type: "apartment", living_area: 54.5, rooms: 2 })
      .execute();
    await tx.insertInto("property_use").values({ id: randomUUID(), property_id: flat, use: "long_term", valid_from: "2025-01-01" }).execute();
    await tx
      .insertInto("lease")
      .values({ id: lease, property_id: flat, start_date: "2025-02-01", due_day: 5, deposit_cents: 130000, deposit_paid_on: "2025-01-20", notice_months: 2 })
      .execute();
    await tx.insertInto("tenant").values({ id: randomUUID(), lease_id: lease, first_name: "Marko", last_name: "Marić" }).execute();
    await tx.insertInto("rent_period").values({ id: randomUUID(), lease_id: lease, valid_from: "2025-02-01", amount_cents: 65000 }).execute();
    await tx.insertInto("contract").values({ id: hoa, property_id: flat, kind: "hoa", start_date: "2025-01-01" }).execute();
    await tx.insertInto("contract_amount").values({ id: randomUUID(), contract_id: hoa, valid_from: "2025-01-01", amount_cents: 4500, frequency: "monthly" }).execute();
    await tx.insertInto("expense").values({ id: randomUUID(), property_id: flat, spent_on: "2026-03-12", description: "New bathroom tap", amount_cents: 8900 }).execute();
    await tx
      .insertInto("reminder")
      .values({
        id: randomUUID(),
        organization_id: company,
        property_id: flat,
        title: "Test the smoke alarm",
        due_on: "2027-01-15",
        starts_on: "2027-01-01",
        repeat: "yearly",
        created_by: person,
      })
      .execute();
  });
  console.log("Seeded Example Estate: 1 apartment, 1 lease, 1 tenant, 1 fixed cost, 1 expense, 1 reminder. Sign in: ana@example.com / example-password");
} finally {
  await kysely.destroy();
}
