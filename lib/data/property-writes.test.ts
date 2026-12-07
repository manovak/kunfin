import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess, Refused } from "./access.ts";
import { addExtras, createProperty, deleteProperty, endExtra, linkExtra, moveProperty, saveUses, setArchived, unlinkExtra, updateProperty } from "./property-writes.ts";

// Adding and changing properties and extras, and the rules that ran in the Postgres database, on an empty
// TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { owner: randomUUID(), viewer: randomUUID(), a: randomUUID(), b: randomUUID(), archived: randomUUID() };
const owner = { userId: ids.owner };
const viewer = { userId: ids.viewer };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Stockholm" }).format(new Date());
const flat = { street: "Cedrova 7", city: "Split", type: "apartment" };
const refused = (code: string) => (error: unknown) => error instanceof Refused && error.code === code;

const newProperty = async (values = flat, use = "long_term", extras: Parameters<typeof createProperty>[5] = []) => {
  const id = randomUUID();
  await createProperty(owner, ids.a, id, values, use, extras);
  return id;
};
const extrasOf = (main: string) => db().selectFrom("property").selectAll().where("main_property_id", "=", main).orderBy("name").execute();
const propertyRow = (id: string) => db().selectFrom("property").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
// Links and uses dated back, so a link change today is after the latest one.
const backdate = async (id: string) => {
  await db().updateTable("property_link").set({ valid_from: "2026-01-01" }).where("property_id", "=", id).execute();
  await db().updateTable("property_use").set({ valid_from: "2026-01-01" }).where("property_id", "=", id).execute();
};

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db()
    .insertInto("organization")
    .values([
      { id: ids.a, slug: "company-a" },
      { id: ids.b, slug: "company-b" },
      { id: ids.archived, slug: "company-c", archived_at: new Date() },
    ])
    .execute();
  await db()
    .insertInto("member")
    .values([
      { user_id: ids.owner, display_name: "owner" },
      { user_id: ids.viewer, display_name: "viewer" },
    ])
    .execute();
  await db()
    .insertInto("membership")
    .values([
      { organization_id: ids.a, user_id: ids.owner, role: "owner" },
      { organization_id: ids.b, user_id: ids.owner, role: "owner" },
      { organization_id: ids.archived, user_id: ids.owner, role: "owner" },
      { organization_id: ids.a, user_id: ids.viewer, role: "viewer" },
    ])
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("create: owners only; starting utilities, its use from today, and its extras with a rented one's agreement", { skip }, async () => {
  await assert.rejects(createProperty(viewer, ids.a, randomUUID(), flat, "long_term", []), NoAccess);
  await assert.rejects(newProperty({ ...flat, type: "garage" }, "short_term"), refused("KU005"));
  const id = await newProperty({ ...flat, land_register: { lgh: "1101" } } as typeof flat, "primary_home", [
    { type: "garage", name: "Garage", ownership: "own", rent_cents: null, since: null },
    { type: "parking", name: "Parking 1", ownership: "rent", rent_cents: 5000, since: "2026-11-01" },
  ]);
  const utilities = await db().selectFrom("utility").select("kind").where("property_id", "=", id).orderBy("kind").execute();
  assert.deepEqual(utilities.map((u) => u.kind), ["electricity", "trash", "water"]);
  assert.deepEqual(await db().selectFrom("property_use").select(["use", "valid_from"]).where("property_id", "=", id).execute(), [{ use: "primary_home", valid_from: today }]);
  assert.deepEqual((await propertyRow(id)).land_register, { lgh: "1101" });
  const extras = await extrasOf(id);
  assert.deepEqual(extras.map((e) => e.name), ["Garage", "Parking 1"]);
  assert.equal((await db().selectFrom("utility").select("id").where("property_id", "=", extras[0].id).execute()).length, 0, "an extra's bills are its main property's");
  const agreement = await db().selectFrom("home_lease").selectAll().where("extra_id", "=", extras[1].id).executeTakeFirstOrThrow();
  assert.equal(agreement.property_id, id);
  assert.equal((await db().selectFrom("home_rent").select("amount_cents").where("home_lease_id", "=", agreement.id).executeTakeFirstOrThrow()).amount_cents, 5000);
  await assert.rejects(addExtras(owner, extras[0].id, [{ type: "storage", name: "Storage", ownership: "own", rent_cents: null, since: null }]), refused("KU006"));
});

test("change: the currency is fixed once there are amounts; a main property with extras stays a main type", { skip }, async () => {
  const id = await newProperty();
  await assert.rejects(updateProperty(viewer, id, { street: "Nope" }), NoAccess);
  await updateProperty(owner, id, { currency: "SEK" });
  await db().insertInto("lease").values({ id: randomUUID(), property_id: id, start_date: "2026-01-01" }).execute();
  await assert.rejects(updateProperty(owner, id, { currency: "EUR" }), refused("KU003"));
  await updateProperty(owner, id, { street: "Cedrova 8" });
  await addExtras(owner, id, [{ type: "storage", name: "Storage", ownership: "own", rent_cents: null, since: null }]);
  await assert.rejects(updateProperty(owner, id, { type: "garage" }), refused("KU006"));
});

test("uses: always one, fitting the type; no lease outside long-term, no booking outside short-term", { skip }, async () => {
  const id = await newProperty();
  await assert.rejects(saveUses(owner, id, []), refused("KU002"));
  await assert.rejects(saveUses(owner, id, [{ use: "own_use", valid_from: "2026-01-01" }]), refused("KU005"));
  await saveUses(owner, id, [{ use: "own_use", valid_from: "2026-01-01" }], "business"); // type and use together
  await saveUses(owner, id, [{ use: "long_term", valid_from: "2026-01-01" }], "apartment");
  await db().insertInto("lease").values({ id: randomUUID(), property_id: id, start_date: "2026-03-01", end_date: "2026-05-31" }).execute();
  await assert.rejects(saveUses(owner, id, [{ use: "long_term", valid_from: "2026-01-01" }, { use: "short_term", valid_from: "2026-05-31" }]), refused("KU001"));
  await saveUses(owner, id, [{ use: "long_term", valid_from: "2026-01-01" }, { use: "short_term", valid_from: "2026-06-01" }]);
  await db().insertInto("booking").values({ id: randomUUID(), property_id: id, check_in: "2026-07-01", check_out: "2026-07-05", guest_name: "Guest", guests: 2, source: "direct", payout_cents: 100 }).execute();
  await assert.rejects(saveUses(owner, id, [{ use: "long_term", valid_from: "2026-01-01" }, { use: "short_term", valid_from: "2026-07-05" }]), refused("KU004"));
  // The check-out day isn't a night: short-term may end on it.
  await saveUses(owner, id, [{ use: "long_term", valid_from: "2026-01-01" }, { use: "short_term", valid_from: "2026-06-01" }, { use: "not_in_use", valid_from: "2026-07-05" }]);
});

test("archive, move, delete: extras go along with their main property; one in use is not deleted", { skip }, async () => {
  const id = await newProperty(flat, "long_term", [
    { type: "garage", name: "Garage", ownership: "own", rent_cents: null, since: null },
    { type: "storage", name: "Storage", ownership: "own", rent_cents: null, since: null },
  ]);
  const [garage, storage] = await extrasOf(id);
  await setArchived(owner, storage.id, true); // on its own, before
  await setArchived(owner, id, true);
  assert.ok((await propertyRow(garage.id)).archived_at);
  await setArchived(owner, id, false);
  assert.equal((await propertyRow(garage.id)).archived_at, null);
  assert.ok((await propertyRow(storage.id)).archived_at, "one archived on its own stays archived");

  const reminder = randomUUID();
  await db().insertInto("reminder").values({ id: reminder, organization_id: ids.a, property_id: garage.id, title: "Check", due_on: today, starts_on: today, created_by: ids.owner }).execute();
  await assert.rejects(moveProperty(owner, garage.id, ids.b), refused("KU006"));
  await assert.rejects(moveProperty(owner, id, ids.archived), refused("archivedCompany"));
  await assert.rejects(moveProperty(viewer, id, ids.b), NoAccess);
  await moveProperty(owner, id, ids.b);
  assert.equal((await propertyRow(garage.id)).organization_id, ids.b);
  assert.equal((await db().selectFrom("reminder").select("organization_id").where("id", "=", reminder).executeTakeFirstOrThrow()).organization_id, ids.b);

  await assert.rejects(deleteProperty(owner, id), refused("inUse"), "a main property with extras");
  const mistake = await newProperty();
  await deleteProperty(owner, mistake);
  assert.equal(await db().selectFrom("property").select("id").where("id", "=", mistake).executeTakeFirst(), undefined);
});

test("extras: unlink, sold and link, dated after the latest change and today at the latest", { skip }, async () => {
  const id = await newProperty(flat, "long_term", [
    { type: "parking", name: "Parking 1", ownership: "rent", rent_cents: 4000, since: "2026-02-01" },
    { type: "garage", name: "Garage", ownership: "own", rent_cents: null, since: null },
  ]);
  const [garage, parking] = await extrasOf(id);
  const address = { street: "Borova 2", postal_code: null, city: "Split", country: "HR" };
  await assert.rejects(unlinkExtra(owner, parking.id, today, "long_term", address), refused("KU008"), "linked today already");
  await backdate(parking.id);
  await backdate(garage.id);
  await assert.rejects(unlinkExtra(owner, parking.id, "2999-01-01", "long_term", address), refused("KU010"));
  await assert.rejects(unlinkExtra(viewer, parking.id, today, "long_term", address), NoAccess);
  await db().insertInto("reminder").values({ id: randomUUID(), organization_id: ids.a, property_id: id, extra_id: parking.id, title: "Paint", due_on: today, starts_on: today, created_by: ids.owner }).execute();

  await unlinkExtra(owner, parking.id, today, "long_term", address);
  const unlinked = await propertyRow(parking.id);
  assert.equal(unlinked.main_property_id, null);
  assert.equal(unlinked.street, "Borova 2");
  const agreement = await db().selectFrom("home_lease").selectAll().where("extra_id", "=", parking.id).executeTakeFirstOrThrow();
  assert.ok(agreement.end_date !== null && agreement.end_date < today, "its agreement on the main property ends the day before");
  assert.ok(await db().selectFrom("reminder").select("id").where("property_id", "=", parking.id).executeTakeFirst(), "its open reminder comes along");

  await db().insertInto("lease").values({ id: randomUUID(), property_id: parking.id, start_date: today }).execute();
  await db().updateTable("property_link").set({ valid_from: "2026-06-01" }).where("property_id", "=", parking.id).where("main_property_id", "is", null).execute();
  await db().updateTable("property_use").set({ valid_from: "2026-06-01" }).where("property_id", "=", parking.id).where("use", "=", "long_term").execute();
  await assert.rejects(linkExtra(owner, parking.id, id, today), refused("KU009"));

  await endExtra(owner, garage.id, today, 1_500_000);
  const sold = await propertyRow(garage.id);
  assert.equal(sold.sold_on, today);
  assert.equal(sold.sale_price_cents, 1_500_000);
  assert.ok(sold.archived_at);
});
