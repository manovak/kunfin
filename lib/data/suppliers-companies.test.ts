import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess } from "./access.ts";
import { archiveCompany, createCompany, deleteCompany, saveCompanySettings } from "./companies.ts";
import { addSupplier, contractorJobs, listContractors, listSuppliers, removeSupplier, saveContacts, updateSupplier } from "./suppliers.ts";

// Suppliers, contractors and companies on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { admin: randomUUID(), owner: randomUUID(), editor: randomUUID(), viewer: randomUUID(), outsider: randomUUID(), a: randomUUID(), b: randomUUID() };
const as = (userId: string) => ({ userId });

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values([{ id: ids.a, slug: "company-a" }, { id: ids.b, slug: "company-b" }]).execute();
  await db()
    .insertInto("member")
    .values(["admin", "owner", "editor", "viewer", "outsider"].map((k) => ({ user_id: ids[k as keyof typeof ids], display_name: k, is_admin: k === "admin" })))
    .execute();
  await db()
    .insertInto("membership")
    .values([
      { organization_id: ids.a, user_id: ids.owner, role: "owner" },
      { organization_id: ids.a, user_id: ids.editor, role: "editor" },
      { organization_id: ids.a, user_id: ids.viewer, role: "viewer" },
    ])
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("suppliers: members read; an editor adds; an owner changes and removes one no cost uses", { skip }, async () => {
  await assert.rejects(listSuppliers(as(ids.outsider)), NoAccess);
  await assert.rejects(addSupplier(as(ids.viewer), { name: "Example Water" }), NoAccess);
  const water = await addSupplier(as(ids.editor), { name: "Example Water", website: "https://water.example.com" });
  assert.deepEqual((await listSuppliers(as(ids.viewer))).map((s) => s.name), ["Example Water"]);
  await assert.rejects(updateSupplier(as(ids.editor), water.id, { name: "Renamed" }), NoAccess);
  assert.equal(await updateSupplier(as(ids.owner), water.id, { name: "Example Water Co" }), true);
  // In use by a fixed cost: it stays.
  const property = randomUUID();
  await db().insertInto("property").values({ id: property, organization_id: ids.a, street: "Cedrova 7", city: "Split" }).execute();
  await db().insertInto("contract").values({ id: randomUUID(), property_id: property, kind: "hoa", company_id: water.id }).execute();
  assert.equal(await removeSupplier(as(ids.owner), water.id), false);
  const unused = await addSupplier(as(ids.owner), { name: "Example Unused" });
  assert.equal(await removeSupplier(as(ids.owner), unused.id), true);
});

test("contractors: contacts saved as the Edit left them, one main; jobs only from companies you can see", { skip }, async () => {
  const builder = await addSupplier(as(ids.owner), { name: "Example Builders", category: "maintenance", trades: ["building", "roofing"] });
  await saveContacts(as(ids.owner), builder.id, [
    { name: "Ivo", role: null, phone: null, email: null, is_main: false },
    { name: "Eva", role: "Office", phone: null, email: "eva@example.com", is_main: true },
  ]);
  let [contractor] = await listContractors(as(ids.viewer));
  assert.deepEqual(contractor.trades, ["building", "roofing"]);
  assert.deepEqual(contractor.company_contact.map((c) => [c.name, c.is_main]), [["Ivo", false], ["Eva", true]]);
  const eva = contractor.company_contact.find((c) => c.name === "Eva")!;
  await saveContacts(as(ids.owner), builder.id, [{ id: eva.id, name: "Eva", role: "Office", phone: null, email: null, is_main: false }]);
  [contractor] = await listContractors(as(ids.viewer));
  assert.deepEqual(contractor.company_contact.map((c) => [c.name, c.is_main]), [["Eva", true]]);
  const inB = randomUUID();
  await db().insertInto("property").values({ id: inB, organization_id: ids.b, street: "Cedrova 9", city: "Split" }).execute();
  await db().insertInto("maintenance").values({ id: randomUUID(), property_id: inB, done_on: "2026-03-01", work: "Roof", paid_by: "owners", company_id: builder.id }).execute();
  assert.equal((await contractorJobs(as(ids.owner), builder.id)).length, 0, "company B's job is not shown in company A");
  assert.equal((await contractorJobs(as(ids.admin), builder.id)).length, 1);
});

test("companies: administrators make (at most 5), archive (one stays active) and remove (without properties)", { skip }, async () => {
  assert.equal((await createCompany(as(ids.owner), "Example Three", "Europe/Zagreb")).error, "notAllowed");
  assert.deepEqual(await createCompany(as(ids.admin), "Company A", "Europe/Zagreb"), {}); // its address gets a number
  const slugs = (await db().selectFrom("organization").select("slug").execute()).map((o) => o.slug);
  assert.ok(slugs.includes("company-a-2"));
  await createCompany(as(ids.admin), "Example Four", "Europe/Zagreb");
  await createCompany(as(ids.admin), "Example Five", "Europe/Zagreb");
  assert.equal((await createCompany(as(ids.admin), "Example Six", "Europe/Zagreb")).error, "full");
  assert.equal((await deleteCompany(as(ids.admin), ids.a)).error, "hasProperties");
  const empty = await db().selectFrom("organization").select("id").where("slug", "=", "company-a-2").executeTakeFirstOrThrow();
  assert.deepEqual(await deleteCompany(as(ids.admin), empty.id), { oldLogo: null });
  assert.equal((await saveCompanySettings(as(ids.editor), ids.a, { name: "Nope", time_zone: "Europe/Zagreb" })).error, "notAllowed");
  assert.equal((await saveCompanySettings(as(ids.owner), ids.a, { name: "Example Estate", time_zone: "Europe/Zagreb" })).error, undefined);
  // Archive all but one: the last active one stays.
  const all = (await db().selectFrom("organization").select("id").execute()).map((o) => o.id);
  for (const id of all.slice(1)) assert.deepEqual(await archiveCompany(as(ids.admin), id, true), {});
  assert.equal((await archiveCompany(as(ids.admin), all[0], true)).error, "lastCompany");
});
