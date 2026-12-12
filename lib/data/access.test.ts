import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { NoAccess, companiesFor, companyOf, requireCompany, requireRow, requireSomewhere, type Actor, type CompanyTable } from "./access.ts";

// The one door, on TEST_DATABASE_URL (skipped without it): two companies with a row in every table, and people with
// each role. Someone in company A must reach nothing of company B, whatever id they send.
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url; // lib/data uses the pool for DATABASE_URL

const person = () => ({ userId: randomUUID() });
const admin = person();
const ownerA = person();
const editorA = person();
const viewerA = person();
const outsider = person(); // a member without a role in either company
const removed = person(); // was an owner of A, then removed
const stranger = person(); // not a member at all

type Rows = Record<CompanyTable, string>;
const companyA = {} as Rows;
const companyB = {} as Rows;

// One row in every table that belongs to a company, linked as the app links them.
async function fillCompany(rows: Rows, slug: string) {
  const id = () => randomUUID();
  Object.assign(rows, {
    organization: id(), property: id(), reminder: id(), lease: id(), booking: id(), contract: id(), expense: id(), utility: id(),
    maintenance: id(), document: id(), property_use: id(), property_link: id(), home_lease: id(), tenant: id(), rent_period: id(),
    contract_amount: id(), tenant_bill: id(), home_rent: id(), home_lease_contact: id(), rent_payment: id(), provider: id(),
  } satisfies Rows);
  const property = rows.property;
  const q = db();
  await q.insertInto("organization").values({ id: rows.organization, name: slug, slug }).execute();
  await q.insertInto("property").values({ id: property, organization_id: rows.organization, street: "Cedrova 7", city: "Split" }).execute();
  await q.insertInto("reminder").values({ id: rows.reminder, organization_id: rows.organization, property_id: property, title: "Check", due_on: "2027-01-01", starts_on: "2027-01-01", created_by: ownerA.userId }).execute();
  await q.insertInto("lease").values({ id: rows.lease, property_id: property, start_date: "2025-01-01" }).execute();
  await q.insertInto("booking").values({ id: rows.booking, property_id: property, check_in: "2026-07-01", check_out: "2026-07-05", guest_name: "Guest", guests: 2, source: "direct", payout_cents: 40000 }).execute();
  await q.insertInto("contract").values({ id: rows.contract, property_id: property, kind: "hoa" }).execute();
  await q.insertInto("expense").values({ id: rows.expense, property_id: property, spent_on: "2026-03-01", description: "Tap", amount_cents: 1000 }).execute();
  await q.insertInto("utility").values({ id: rows.utility, property_id: property, kind: "water" }).execute();
  await q.insertInto("maintenance").values({ id: rows.maintenance, property_id: property, done_on: "2026-03-01", work: "Boiler", paid_by: "owners" }).execute();
  await q.insertInto("document").values({ id: rows.document, property_id: property, category: "floor_plan", name: "Plan.pdf", path: `${property}/${rows.document}.pdf`, size_bytes: 10, mime_type: "application/pdf", uploaded_by: ownerA.userId }).execute();
  await q.insertInto("property_use").values({ id: rows.property_use, property_id: property, use: "long_term", valid_from: "2025-01-01" }).execute();
  await q.insertInto("property_link").values({ id: rows.property_link, property_id: property, valid_from: "2025-01-01" }).execute();
  await q.insertInto("home_lease").values({ id: rows.home_lease, property_id: property, landlord_name: "Example Landlord", start_date: "2025-01-01" }).execute();
  await q.insertInto("tenant").values({ id: rows.tenant, lease_id: rows.lease, first_name: "Marko", last_name: "Marić" }).execute();
  await q.insertInto("rent_period").values({ id: rows.rent_period, lease_id: rows.lease, valid_from: "2025-01-01", amount_cents: 65000 }).execute();
  await q.insertInto("contract_amount").values({ id: rows.contract_amount, contract_id: rows.contract, valid_from: "2025-01-01", amount_cents: 4500, frequency: "monthly" }).execute();
  await q.insertInto("tenant_bill").values({ id: rows.tenant_bill, utility_id: rows.utility, month: "2026-01-01", amount_cents: 2000 }).execute();
  await q.insertInto("home_rent").values({ id: rows.home_rent, home_lease_id: rows.home_lease, valid_from: "2025-01-01", amount_cents: 70000 }).execute();
  await q.insertInto("home_lease_contact").values({ id: rows.home_lease_contact, home_lease_id: rows.home_lease, name: "Customer service" }).execute();
  await q.insertInto("rent_payment").values({ id: rows.rent_payment, lease_id: rows.lease, month: "2026-01-01", paid_on: "2026-01-03", created_by: ownerA.userId }).execute();
  await q.insertInto("provider").values({ id: rows.provider, utility_id: rows.utility, valid_from: "2025-01-01" }).execute();
}

before(async () => {
  if (!url) return;
  await migrate(url);
  const suffix = randomUUID().slice(0, 8);
  await fillCompany(companyA, `company-a-${suffix}`);
  await fillCompany(companyB, `company-b-${suffix}`);
  const q = db();
  const member = (who: Actor, extra: { is_admin?: boolean; removed_at?: Date } = {}) =>
    q.insertInto("member").values({ user_id: who.userId, display_name: "Example", ...extra }).execute();
  await member(admin, { is_admin: true });
  await member(ownerA);
  await member(editorA);
  await member(viewerA);
  await member(outsider);
  await member(removed, { removed_at: new Date() });
  for (const [who, role] of [[ownerA, "owner"], [editorA, "editor"], [viewerA, "viewer"], [removed, "owner"]] as const) {
    await q.insertInto("membership").values({ organization_id: companyA.organization, user_id: who.userId, role }).execute();
  }
});

after(async () => {
  if (url) await db().destroy();
});

const tables = () => Object.keys(companyA) as CompanyTable[];

test("companyOf: every table finds its row's company; an unknown id has none", { skip }, async () => {
  for (const table of tables()) {
    assert.equal(await companyOf(table, companyA[table]), companyA.organization, table);
    assert.equal(await companyOf(table, companyB[table]), companyB.organization, table);
    assert.equal(await companyOf(table, randomUUID()), null, table);
  }
});

test("requireRow: another company's ids are refused in every table, as an id that doesn't exist is", { skip }, async () => {
  for (const table of tables()) {
    // A query without the door would hand the row over: that is what the check is for.
    const plain = await db().selectFrom(table as "lease").select("id").where("id", "=", companyB[table]).executeTakeFirst();
    assert.ok(plain, `${table}: the row is there for a plain query`);
    await assert.rejects(requireRow(ownerA, table, companyB[table], "view"), NoAccess, table);
    await assert.rejects(requireRow(ownerA, table, randomUUID(), "view"), NoAccess, table);
    assert.equal(await requireRow(ownerA, table, companyA[table], "own"), companyA.organization, table);
  }
});

test("roles in a company: a viewer reads, an editor edits, an owner owns", { skip }, async () => {
  const lease = companyA.lease;
  assert.equal(await requireRow(viewerA, "lease", lease, "view"), companyA.organization);
  await assert.rejects(requireRow(viewerA, "lease", lease, "edit"), NoAccess);
  assert.equal(await requireRow(editorA, "lease", lease, "edit"), companyA.organization);
  await assert.rejects(requireRow(editorA, "lease", lease, "own"), NoAccess);
  assert.equal(await requireCompany(ownerA, companyA.organization, "own"), "owner");
});

test("an administrator is an owner in every company", { skip }, async () => {
  for (const table of tables()) {
    assert.equal(await requireRow(admin, table, companyB[table], "own"), companyB.organization, table);
  }
  const companies = await companiesFor(admin);
  assert.ok(companies.includes(companyA.organization) && companies.includes(companyB.organization));
});

test("someone removed, without a role, or not a member reaches nothing", { skip }, async () => {
  for (const who of [removed, outsider, stranger]) {
    await assert.rejects(requireRow(who, "property", companyA.property, "view"), NoAccess);
    await assert.rejects(requireCompany(who, companyA.organization, "view"), NoAccess);
    assert.deepEqual(await companiesFor(who), []);
    await assert.rejects(requireSomewhere(who, "view"), NoAccess);
  }
});

test("companiesFor and requireSomewhere follow the role (suppliers are shared by all companies)", { skip }, async () => {
  assert.deepEqual(await companiesFor(viewerA), [companyA.organization]);
  assert.deepEqual(await companiesFor(viewerA, "edit"), []);
  assert.deepEqual(await companiesFor(editorA, "edit"), [companyA.organization]);
  assert.deepEqual(await companiesFor(editorA, "own"), []);
  await requireSomewhere(viewerA, "view");
  await assert.rejects(requireSomewhere(viewerA, "edit"), NoAccess);
  await requireSomewhere(editorA, "edit");
  await assert.rejects(requireSomewhere(editorA, "own"), NoAccess);
  await requireSomewhere(ownerA, "own");
});
