import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { removeOldGuestNames } from "./retention.ts";

// The guest names removed 2 years after check-out, on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { a: randomUUID(), flat: randomUUID(), old: randomUUID(), recent: randomUUID() };
// A date n years and some days back from today (UTC, as the database's current_date).
const yearsAgo = (years: number, days = 0) => {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};
const stay = (id: string, check_out: string) => ({ id, property_id: ids.flat, check_in: "2020-01-01", check_out, guest_name: "Guest Example", guests: 2, source: "direct", payout_cents: 30_000 });

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values({ id: ids.a, slug: "company-a" }).execute();
  await db().insertInto("property").values({ id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split" }).execute();
  await db()
    .insertInto("booking")
    .values([stay(ids.old, yearsAgo(2, 3)), stay(ids.recent, yearsAgo(2, -3))])
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("removeOldGuestNames: a name goes 2 years after check-out, with when; a later stay keeps it; a second run does nothing", { skip }, async () => {
  assert.equal(await removeOldGuestNames(), 1);
  const rows = await db().selectFrom("booking").select(["id", "guest_name", "name_removed_at"]).execute();
  const old = rows.find((r) => r.id === ids.old);
  const recent = rows.find((r) => r.id === ids.recent);
  assert.equal(old?.guest_name, null);
  assert.ok(old?.name_removed_at instanceof Date);
  assert.equal(recent?.guest_name, "Guest Example");
  assert.equal(recent?.name_removed_at, null);
  assert.equal(await removeOldGuestNames(), 0);
});
