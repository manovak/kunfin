import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { companiesUsedBy, costsOf, maintenanceOf, maintenanceReminders, tenantBillOf, utilitiesOf } from "./costs.ts";

// A property's costs, utilities, tenant bills and maintenance log, read on an empty TEST_DATABASE_URL (skipped without
// it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { viewer: randomUUID(), outsider: randomUUID(), a: randomUUID(), flat: randomUUID(), other: randomUUID() };
const rows = { water: randomUUID(), builder: randomUUID(), hoa: randomUUID(), utility: randomUUID(), bill: randomUUID(), job: randomUUID(), removed: randomUUID() };
const viewer = { userId: ids.viewer };
const outsider = { userId: ids.outsider };

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values({ id: ids.a, slug: "company-a" }).execute();
  await db()
    .insertInto("member")
    .values([
      { user_id: ids.viewer, display_name: "viewer" },
      { user_id: ids.outsider, display_name: "outsider" },
    ])
    .execute();
  await db().insertInto("membership").values({ organization_id: ids.a, user_id: ids.viewer, role: "viewer" }).execute();
  await db()
    .insertInto("property")
    .values([
      { id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split" },
      { id: ids.other, organization_id: ids.a, street: "Cedrova 9", city: "Split" },
    ])
    .execute();
  await db()
    .insertInto("company")
    .values([
      { id: rows.water, name: "Example Water" },
      { id: rows.builder, name: "Example Builders", category: "maintenance" },
    ])
    .execute();
  await db().insertInto("contract").values({ id: rows.hoa, property_id: ids.flat, kind: "hoa" }).execute();
  await db()
    .insertInto("contract_amount")
    .values([
      { id: randomUUID(), contract_id: rows.hoa, valid_from: "2026-06-01", amount_cents: 6000, frequency: "monthly" },
      { id: randomUUID(), contract_id: rows.hoa, valid_from: "2026-01-01", amount_cents: 5000, frequency: "monthly" },
    ])
    .execute();
  await db().insertInto("provider").values({ id: randomUUID(), contract_id: rows.hoa, company_id: rows.water, valid_from: "2026-01-01" }).execute();
  await db()
    .insertInto("expense")
    .values([
      { id: randomUUID(), property_id: ids.flat, spent_on: "2026-02-01", description: "Paint", amount_cents: 100 },
      { id: randomUUID(), property_id: ids.flat, spent_on: "2026-05-01", description: "Lock", amount_cents: 200, company_id: rows.water },
    ])
    .execute();
  await db().insertInto("utility").values({ id: rows.utility, property_id: ids.flat, kind: "water" }).execute();
  await db()
    .insertInto("tenant_bill")
    .values([
      { id: randomUUID(), utility_id: rows.utility, month: "2026-03-01", amount_cents: 30 },
      { id: rows.bill, utility_id: rows.utility, month: "2026-02-01", amount_cents: 20 },
    ])
    .execute();
  await db()
    .insertInto("maintenance")
    .values([
      { id: rows.job, property_id: ids.flat, done_on: "2026-04-01", work: "Boiler", paid_by: "owners", company_id: rows.builder },
      { id: rows.removed, property_id: ids.flat, done_on: "2026-05-01", work: "Typo", paid_by: "owners", removed_at: new Date() },
    ])
    .execute();
  await db()
    .insertInto("reminder")
    .values({ id: randomUUID(), organization_id: ids.a, property_id: ids.flat, maintenance_id: rows.job, title: "Boiler service", due_on: "2027-04-01", starts_on: "2027-03-01", created_by: ids.viewer })
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("costs: fixed costs with amounts by month and who they are paid to; one-off costs newest first", { skip }, async () => {
  const { contracts, expenses } = await costsOf(viewer, ids.flat);
  assert.equal(contracts.length, 1);
  assert.deepEqual(contracts[0].contract_amount.map((a) => a.amount_cents), [5000, 6000]);
  assert.deepEqual(contracts[0].provider.map((p) => p.company), [{ name: "Example Water" }]);
  assert.equal(contracts[0].company, null);
  assert.deepEqual(expenses.map((e) => [e.description, e.company?.name ?? null]), [["Lock", "Example Water"], ["Paint", null]]);
  assert.deepEqual((await costsOf(viewer, ids.flat, randomUUID())).contracts, []);
  assert.deepEqual(await costsOf(outsider, ids.flat), { contracts: [], expenses: [] });
});

test("utilities and bills: by month; a bill only through its own property", { skip }, async () => {
  const [water] = await utilitiesOf(viewer, ids.flat);
  assert.deepEqual(water.tenant_bill.map((b) => b.month), ["2026-02-01", "2026-03-01"]);
  assert.equal((await tenantBillOf(viewer, ids.flat, rows.bill))?.utility.kind, "water");
  assert.equal(await tenantBillOf(viewer, ids.other, rows.bill), null);
  assert.equal(await tenantBillOf(outsider, ids.flat, rows.bill), null);
  assert.deepEqual(await utilitiesOf(outsider, ids.flat), []);
});

test("maintenance: removed entries left out, its reminders, and the companies a property uses", { skip }, async () => {
  const log = await maintenanceOf(viewer, ids.flat);
  assert.deepEqual(log.map((e) => [e.work, e.company?.name ?? null]), [["Boiler", "Example Builders"]]);
  assert.deepEqual(await maintenanceOf(viewer, ids.flat, rows.removed), []);
  assert.deepEqual(await maintenanceReminders(viewer, ids.flat), [{ maintenance_id: rows.job, due_on: "2027-04-01" }]);
  assert.deepEqual([...(await companiesUsedBy(viewer, ids.flat))].sort(), [rows.water, rows.builder].sort());
  assert.equal((await companiesUsedBy(outsider, ids.flat)).size, 0);
});
