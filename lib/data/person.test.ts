import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess } from "./access.ts";
import { storageUsage, storedAmong, storeUpload } from "./files.ts";
import { clearTenantContacts, personRows, removeLeaseDocuments, reviewLater, tenantNames } from "./person.ts";
import { latestRates, storeRates } from "./rates.ts";

// Backup & Export's own reads and changes (administrators): people's data, former tenants' review, storage; and the
// exchange rates any member stores. On an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { admin: randomUUID(), owner: randomUUID(), outsider: randomUUID(), a: randomUUID(), flat: randomUUID(), lease: randomUUID(), tenant: randomUUID() };
const admin = { userId: ids.admin };
const owner = { userId: ids.owner };
const PDF = new TextEncoder().encode("%PDF-1.4 example");

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values({ id: ids.a, slug: "company-a" }).execute();
  await db()
    .insertInto("member")
    .values([
      { user_id: ids.admin, display_name: "admin", is_admin: true },
      { user_id: ids.owner, display_name: "owner" },
      { user_id: ids.outsider, display_name: "outsider" },
    ])
    .execute();
  await db().insertInto("membership").values({ organization_id: ids.a, user_id: ids.owner, role: "owner" }).execute();
  await db().insertInto("property").values({ id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split" }).execute();
  await db().insertInto("lease").values({ id: ids.lease, property_id: ids.flat, start_date: "2024-01-01", end_date: "2024-12-31" }).execute();
  await db().insertInto("rent_period").values({ id: randomUUID(), lease_id: ids.lease, valid_from: "2024-01-01", amount_cents: 60_000 }).execute();
  await db()
    .insertInto("tenant")
    .values({ id: ids.tenant, lease_id: ids.lease, first_name: "Ana", last_name: "Example", email: "ana@example.com", phone: "+44 7700 900100", oib: "12345678903" })
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("people's data: administrators only; a person's rows with their lease and rent", { skip }, async () => {
  await assert.rejects(tenantNames(owner), NoAccess);
  assert.deepEqual((await tenantNames(admin)).map((t) => t.first_name), ["Ana"]);
  const rows = await personRows(admin, [ids.tenant]);
  assert.equal(rows?.tenants[0].lease?.property.street, "Cedrova 7");
  assert.deepEqual(rows?.tenants[0].lease?.rent_period, [{ valid_from: "2024-01-01", amount_cents: 60_000 }]);
  assert.equal(await personRows(admin, [randomUUID()]), null);
});

test("review: contact details cleared once, a lease's documents removed with their files, or kept a year longer", { skip }, async () => {
  await assert.rejects(clearTenantContacts(owner, ids.tenant), NoAccess, "administrators only");
  const path = `${ids.flat}/${randomUUID()}.pdf`;
  await storeUpload(owner, path, PDF);
  const doc = randomUUID();
  await db().insertInto("document").values({ id: doc, property_id: ids.flat, lease_id: ids.lease, path, name: "Lease.pdf", size_bytes: PDF.length, mime_type: "application/pdf", uploaded_by: ids.owner }).execute();
  assert.deepEqual([...(await storedAmong(owner, [path, `${ids.flat}/${randomUUID()}.pdf`]))], [path]);

  await clearTenantContacts(admin, ids.tenant);
  const cleared = await db().selectFrom("tenant").select(["phone", "email", "oib", "contact_cleared_at"]).where("id", "=", ids.tenant).executeTakeFirstOrThrow();
  assert.deepEqual([cleared.phone, cleared.email, cleared.oib], [null, null, null]);
  assert.ok(cleared.contact_cleared_at);
  await removeLeaseDocuments(admin, ids.lease, [doc]);
  assert.equal(await db().selectFrom("stored_file").select("path").where("path", "=", path).executeTakeFirst(), undefined);
  await reviewLater(admin, { leaseId: ids.lease }, "2027-12-10");
  assert.equal((await db().selectFrom("lease").select("documents_review_after").where("id", "=", ids.lease).executeTakeFirstOrThrow()).documents_review_after, "2027-12-10");
});

test("storage and rates: usage for administrators; a day's rate stored once, any member", { skip }, async () => {
  await assert.rejects(storageUsage(owner), NoAccess);
  const usage = await storageUsage(admin);
  assert.ok(usage.data_bytes > 0);
  assert.equal(typeof usage.files, "number");
  await assert.rejects(storeRates({ userId: ids.outsider }, [{ currency: "SEK", day: "2026-12-10", per_eur: 11.5, source: "ecb" }]), NoAccess);
  await storeRates(owner, [{ currency: "SEK", day: "2026-12-10", per_eur: 11.5, source: "ecb" }]);
  await storeRates(owner, [{ currency: "SEK", day: "2026-12-10", per_eur: 99, source: "ecb" }]); // another visit's: the first stays
  assert.deepEqual(await latestRates(owner), [{ currency: "SEK", day: "2026-12-10", per_eur: 11.5 }]);
});
