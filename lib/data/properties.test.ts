import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess } from "./access.ts";
import { homeLeases } from "./housing.ts";
import { companyExtras, companyProperties, findProperty, isEmptyCopy, propertyIdsWithAmounts, propertyLinks, propertyUses, rentedPropertyIds, usedPropertyIds } from "./properties.ts";

// Properties, extras and homes rented from someone, read on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { viewer: randomUUID(), outsider: randomUUID(), admin: randomUUID(), a: randomUUID(), b: randomUUID() };
const p = { flat: randomUUID(), garage: randomUUID(), empty: randomUUID(), cancelled: randomUUID(), inB: randomUUID() };
const lease = { home: randomUUID() };
const as = (userId: string) => ({ userId });

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values([{ id: ids.a, slug: "company-a" }, { id: ids.b, slug: "company-b" }]).execute();
  await db()
    .insertInto("member")
    .values(["viewer", "outsider", "admin"].map((k) => ({ user_id: ids[k as keyof typeof ids], display_name: k, is_admin: k === "admin" })))
    .execute();
  await db().insertInto("membership").values({ organization_id: ids.a, user_id: ids.viewer, role: "viewer" }).execute();
  await db()
    .insertInto("property")
    .values([
      { id: p.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split" },
      { id: p.empty, organization_id: ids.a, street: "Akacija 1", city: "Split" },
      { id: p.cancelled, organization_id: ids.a, street: "Borova 2", city: "Split" },
      { id: p.inB, organization_id: ids.b, street: "Cedrova 9", city: "Split" },
    ])
    .execute();
  await db().insertInto("property").values({ id: p.garage, organization_id: ids.a, street: "Cedrova 7", city: "Split", name: "Garage", main_property_id: p.flat }).execute();
  await db().insertInto("property_link").values({ id: randomUUID(), property_id: p.garage, main_property_id: p.flat, valid_from: "2026-01-01" }).execute();
  await db()
    .insertInto("property_use")
    .values([
      { id: randomUUID(), property_id: p.flat, use: "long_term", valid_from: "2026-01-01" },
      { id: randomUUID(), property_id: p.inB, use: "long_term", valid_from: "2026-01-01" },
    ])
    .execute();
  await db()
    .insertInto("lease")
    .values([
      { id: randomUUID(), property_id: p.flat, start_date: "2026-01-01", end_date: null },
      { id: randomUUID(), property_id: p.cancelled, start_date: "2026-01-01", cancelled_at: new Date() },
      { id: randomUUID(), property_id: p.inB, start_date: "2026-01-01" },
    ])
    .execute();
  await db().insertInto("home_lease").values({ id: lease.home, property_id: p.flat, extra_id: p.garage, start_date: "2026-01-01" }).execute();
  await db()
    .insertInto("home_rent")
    .values([
      { id: randomUUID(), home_lease_id: lease.home, valid_from: "2026-06-01", amount_cents: 9000 },
      { id: randomUUID(), home_lease_id: lease.home, valid_from: "2026-01-01", amount_cents: 8000 },
    ])
    .execute();
  await db().insertInto("rent_payment").values({ id: randomUUID(), home_lease_id: lease.home, month: "2026-01-01", paid_on: "2026-01-03", created_by: ids.admin }).execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("properties: a company's main properties and extras, only for its members", { skip }, async () => {
  assert.deepEqual((await companyProperties(as(ids.viewer), ids.a)).map((r) => r.street), ["Akacija 1", "Borova 2", "Cedrova 7"]);
  assert.deepEqual((await companyExtras(as(ids.viewer), ids.a)).map((r) => r.name), ["Garage"]);
  await assert.rejects(companyProperties(as(ids.viewer), ids.b), NoAccess);
  await assert.rejects(companyProperties(as(ids.outsider), ids.a), NoAccess);
  const flat = await findProperty(as(ids.viewer), p.flat);
  assert.equal(typeof flat?.created_at, "string", "times come back as ISO text");
  assert.equal(await findProperty(as(ids.viewer), p.inB), null);
  assert.equal(await findProperty(as(ids.viewer), randomUUID()), null);
  assert.deepEqual(await propertyLinks(as(ids.viewer), p.garage), [{ main_property_id: p.flat, valid_from: "2026-01-01" }]);
  assert.deepEqual((await propertyUses(as(ids.viewer))).map((u) => u.property_id), [p.flat]);
});

test("properties: in use, with amounts and rented, only in companies you can see", { skip }, async () => {
  const used = await usedPropertyIds(as(ids.viewer));
  assert.ok(used.has(p.flat) && used.has(p.garage) && used.has(p.cancelled), "a lease, a link's main property, an extra's agreement");
  assert.ok(!used.has(p.empty) && !used.has(p.inB));
  assert.ok((await usedPropertyIds(as(ids.admin))).has(p.inB));
  assert.equal((await usedPropertyIds(as(ids.outsider))).size, 0);
  const amounts = await propertyIdsWithAmounts(as(ids.viewer));
  assert.ok(amounts.has(p.flat) && !amounts.has(p.empty));
  assert.deepEqual([...(await rentedPropertyIds(as(ids.viewer), "2026-12-07"))], [p.flat], "a cancelled lease never runs");
  assert.equal((await rentedPropertyIds(as(ids.viewer), "2025-12-31")).size, 0);
  assert.equal(await isEmptyCopy(), false);
});

test("housing: open agreements with rents by date and the months paid", { skip }, async () => {
  const [agreement] = await homeLeases(as(ids.viewer), { property: p.flat });
  assert.equal(agreement.extra_id, p.garage);
  assert.deepEqual(agreement.home_rent.map((r) => r.amount_cents), [8000, 9000]);
  assert.deepEqual(agreement.rent_payment, [{ month: "2026-01-01", paid_on: "2026-01-03" }]);
  assert.equal((await homeLeases(as(ids.viewer), { extras: [p.garage] })).length, 1);
  assert.deepEqual(await homeLeases(as(ids.viewer), { extras: [] }), []);
  assert.deepEqual(await homeLeases(as(ids.outsider)), []);
});
