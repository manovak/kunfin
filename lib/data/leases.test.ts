import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { documentsOf, findDocument } from "./documents.ts";
import { bookingsOf, leaseEnds, leasesForReview, leasesWithDetails } from "./leases.ts";

// Leases, tenants, rents and bookings, read on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { viewer: randomUUID(), outsider: randomUUID(), a: randomUUID(), b: randomUUID(), flat: randomUUID(), inB: randomUUID() };
const lease = { running: randomUUID(), cancelled: randomUUID(), inB: randomUUID() };
const viewer = { userId: ids.viewer };

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values([{ id: ids.a, slug: "company-a" }, { id: ids.b, slug: "company-b" }]).execute();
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
      { id: ids.inB, organization_id: ids.b, street: "Cedrova 9", city: "Split" },
    ])
    .execute();
  await db()
    .insertInto("lease")
    .values([
      { id: lease.running, property_id: ids.flat, start_date: "2026-01-01" },
      { id: lease.cancelled, property_id: ids.flat, start_date: "2027-01-01", cancelled_at: new Date(), deposit_cents: 1000, deposit_paid_on: "2026-12-01" },
      { id: lease.inB, property_id: ids.inB, start_date: "2026-01-01" },
    ])
    .execute();
  await db()
    .insertInto("tenant")
    .values([
      { id: randomUUID(), lease_id: lease.running, first_name: "Ana", last_name: "Example", created_at: new Date("2026-01-01T10:00:00Z") },
      { id: randomUUID(), lease_id: lease.running, first_name: "Ivo", last_name: "Example", created_at: new Date("2026-01-02T10:00:00Z") },
      { id: randomUUID(), lease_id: lease.running, first_name: "Gone", last_name: "Example", removed_at: new Date() },
    ])
    .execute();
  await db()
    .insertInto("rent_period")
    .values([
      { id: randomUUID(), lease_id: lease.running, valid_from: "2026-07-01", amount_cents: 70_000 },
      { id: randomUUID(), lease_id: lease.running, valid_from: "2026-01-01", amount_cents: 65_000 },
    ])
    .execute();
  await db().insertInto("rent_payment").values({ id: randomUUID(), lease_id: lease.running, month: "2026-01-01", paid_on: "2026-01-05", created_by: ids.viewer }).execute();
  await db()
    .insertInto("document")
    .values({ id: randomUUID(), property_id: ids.flat, lease_id: lease.running, name: "Lease.pdf", path: `${ids.flat}/lease.pdf`, size_bytes: 10, mime_type: "application/pdf", uploaded_by: ids.viewer })
    .execute();
  await db().insertInto("home_lease").values({ id: randomUUID(), property_id: ids.flat, landlord_name: "Example Landlord", start_date: "2025-01-01", end_date: "2025-12-31" }).execute();
  await db()
    .insertInto("booking")
    .values([
      { id: randomUUID(), property_id: ids.flat, check_in: "2026-07-01", check_out: "2026-07-03", guest_name: "First", guests: 2, source: "direct", payout_cents: 100 },
      { id: randomUUID(), property_id: ids.flat, check_in: "2026-08-01", check_out: "2026-08-03", guest_name: "Second", guests: 2, source: "airbnb", payout_cents: 100 },
    ])
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("leases: only your companies', with tenants not removed, rents by date and the months paid", { skip }, async () => {
  const all = await leasesWithDetails(viewer);
  assert.deepEqual(all.map((l) => l.id).sort(), [lease.running, lease.cancelled].sort());
  const [running] = await leasesWithDetails(viewer, { property: ids.flat, id: lease.running });
  assert.deepEqual(running.tenant.map((t) => t.first_name), ["Ana", "Ivo"]);
  assert.deepEqual(running.rent_period.map((r) => r.amount_cents), [65_000, 70_000]);
  assert.deepEqual(running.rent_payment, [{ month: "2026-01-01", paid_on: "2026-01-05" }]);
  assert.equal(typeof running.created_at, "string");
  assert.deepEqual((await leasesWithDetails(viewer, { open: true })).map((l) => l.id), [lease.running]);
  assert.deepEqual(await leasesWithDetails(viewer, { id: lease.inB }), []);
  assert.deepEqual(await leasesWithDetails({ userId: ids.outsider }), []);
});

test("ends, review and bookings", { skip }, async () => {
  const ends = await leaseEnds(viewer);
  assert.equal(ends.length, 3, "two leases and the home's own agreement");
  assert.ok(ends.some((e) => e.end_date === "2025-12-31"));
  const [review] = (await leasesForReview(viewer)).filter((l) => l.id === lease.running);
  assert.equal(review.property.street, "Cedrova 7");
  assert.deepEqual(review.document.map((d) => d.name), ["Lease.pdf"]);
  assert.equal(review.tenant.length, 3, "removed tenants too: what is left of them is reviewed");
  assert.deepEqual((await bookingsOf(viewer, ids.flat)).map((b) => b.guest_name), ["Second", "First"]);
  assert.deepEqual(await bookingsOf(viewer, ids.inB), []);
});

test("documents: a property's records, and one by id, only for its company", { skip }, async () => {
  const [doc] = await documentsOf(viewer, ids.flat);
  assert.equal(doc.name, "Lease.pdf");
  assert.equal((await findDocument(viewer, doc.id))?.id, doc.id);
  assert.equal(await findDocument({ userId: ids.outsider }, doc.id), null);
  assert.equal(await findDocument(viewer, randomUUID()), null);
  assert.deepEqual(await documentsOf(viewer, ids.inB), []);
});
