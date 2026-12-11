import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { pointPeopleAt } from "../restore.ts";
import { NoAccess, Refused } from "./access.ts";
import { backupRows, countRows, recordBackup, restoreRows } from "./backup.ts";

// A backup made and restored into a new, empty copy, on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { admin: randomUUID(), owner: randomUUID(), a: randomUUID(), flat: randomUUID(), garage: randomUUID(), water: randomUUID(), reminder: randomUUID() };
const admin = { userId: ids.admin };

const members = async (...rows: { user_id: string; display_name: string; is_admin?: boolean }[]) => db().insertInto("member").values(rows).execute();

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await members({ user_id: ids.admin, display_name: "Ana", is_admin: true }, { user_id: ids.owner, display_name: "Ivo" });
  await db().insertInto("organization").values({ id: ids.a, slug: "example-estate", name: "Example Estate", time_zone: "Europe/Zagreb" }).execute();
  await db().insertInto("membership").values({ organization_id: ids.a, user_id: ids.owner, role: "owner" }).execute();
  await db().insertInto("company").values({ id: ids.water, name: "Example Water", trades: JSON.stringify(["plumbing"]) }).execute();
  await db()
    .insertInto("property")
    .values({ id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split", land_register: JSON.stringify({ lgh: "1101" }), archived_at: new Date("2026-03-01T08:30:00.123Z") })
    .execute();
  await db().insertInto("property").values({ id: ids.garage, organization_id: ids.a, street: "Cedrova 7", city: "Split", type: "garage", name: "Garage", main_property_id: ids.flat }).execute();
  await db()
    .insertInto("property_use")
    .values([
      { id: randomUUID(), property_id: ids.flat, use: "long_term", valid_from: "2025-01-01" },
      { id: randomUUID(), property_id: ids.garage, use: "not_in_use", valid_from: "2025-01-01" },
    ])
    .execute();
  await db().insertInto("property_link").values({ id: randomUUID(), property_id: ids.garage, main_property_id: ids.flat, valid_from: "2025-01-01" }).execute();
  await db()
    .insertInto("reminder")
    .values({ id: ids.reminder, organization_id: ids.a, property_id: ids.flat, title: "Boiler", due_on: "2027-01-31", starts_on: "2026-12-31", repeat: "monthly", created_by: ids.owner })
    .execute();
  await db()
    .insertInto("reminder")
    .values({ id: randomUUID(), organization_id: ids.a, property_id: ids.flat, title: "Boiler", due_on: "2026-12-31", starts_on: "2026-12-31", done_at: new Date(), done_by: ids.owner, repeat_of: ids.reminder, created_by: ids.owner })
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("backup and restore: everything comes back as it was, credited to the administrator restoring it", { skip }, async () => {
  await assert.rejects(backupRows({ userId: ids.owner }), NoAccess, "administrators only");
  const tables = await backupRows(admin);
  assert.equal(tables.property?.length, 2);
  assert.ok(!("open_own_key" in (tables.home_lease?.[0] ?? {})) && !("running_insurance_key" in (tables.contract?.[0] ?? {})), "no generated columns");
  const before = await countRows(admin, { properties: "property", reminders: "reminder", companies: "organization" });
  await recordBackup(admin);
  await assert.rejects(restoreRows(admin, tables, {}), (e: unknown) => e instanceof Refused && e.code === "notEmpty");

  // A new copy: its administrator (another login) and the empty company the wizard or Settings may have made. The
  // backup is as data.json carries it (JSON text), an unknown column (from an older version) left in.
  await emptyTestDatabase(url as string);
  await migrate(url as string);
  const fresh = { userId: randomUUID() };
  await members({ user_id: fresh.userId, display_name: "New", is_admin: true });
  await db().insertInto("auth_user").values({ id: fresh.userId, name: "New", email: "new@example.com", email_verified: true }).execute();
  await db().insertInto("organization").values({ id: randomUUID(), slug: "empty-company" }).execute();
  const carried = JSON.parse(JSON.stringify(tables));
  carried.property[0].no_such_column = "old";
  await restoreRows(fresh, pointPeopleAt(carried, fresh.userId), { display_name: "Ana", locale: "hr", display_currency: "SEK" });

  assert.deepEqual(await countRows(fresh, { properties: "property", reminders: "reminder", companies: "organization" }), before);
  const flat = await db().selectFrom("property").selectAll().where("id", "=", ids.flat).executeTakeFirstOrThrow();
  assert.deepEqual(flat.land_register, { lgh: "1101" });
  assert.equal(flat.archived_at?.toISOString(), "2026-03-01T08:30:00.123Z");
  assert.equal((await db().selectFrom("property").select("main_property_id").where("id", "=", ids.garage).executeTakeFirstOrThrow()).main_property_id, ids.flat);
  assert.deepEqual((await db().selectFrom("company").select("trades").executeTakeFirstOrThrow()).trades, ["plumbing"]);
  const reminders = await db().selectFrom("reminder").select(["created_by", "done_by"]).execute();
  assert.ok(reminders.every((r) => r.created_by === fresh.userId && (r.done_by === null || r.done_by === fresh.userId)));
  assert.deepEqual((await db().selectFrom("organization").select("slug").execute()).map((o) => o.slug), ["example-estate"], "the empty company gave way");
  const me = await db().selectFrom("member").select(["display_name", "locale", "display_currency", "is_admin"]).where("user_id", "=", fresh.userId).executeTakeFirstOrThrow();
  assert.deepEqual(me, { display_name: "Ana", locale: "hr", display_currency: "SEK", is_admin: true });
  assert.equal((await db().selectFrom("auth_user").select("name").where("id", "=", fresh.userId).executeTakeFirstOrThrow()).name, "Ana");
});
