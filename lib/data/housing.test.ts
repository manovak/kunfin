import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess, Refused } from "./access.ts";
import { addHomeContact, addHomeLease, addHomeRent, correctHomeRent, homeLeases, markHomeRentPaid, removeHomeContact, removeHomeRent, unmarkHomeRentPaid, updateHomeContact, updateHomeLease } from "./housing.ts";

// A home's rental agreement, its rent and the months paid, on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { editor: randomUUID(), viewer: randomUUID(), a: randomUUID(), home: randomUUID(), other: randomUUID(), garage: randomUUID() };
const editor = { userId: ids.editor };
const viewer = { userId: ids.viewer };
const agreement = { landlord_name: "Example Landlord", start_date: "2026-01-01", deposit_cents: 100_000 };

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values({ id: ids.a, slug: "company-a" }).execute();
  await db()
    .insertInto("member")
    .values([
      { user_id: ids.editor, display_name: "editor" },
      { user_id: ids.viewer, display_name: "viewer" },
    ])
    .execute();
  await db()
    .insertInto("membership")
    .values([
      { organization_id: ids.a, user_id: ids.editor, role: "editor" },
      { organization_id: ids.a, user_id: ids.viewer, role: "viewer" },
    ])
    .execute();
  await db()
    .insertInto("property")
    .values([
      { id: ids.home, organization_id: ids.a, street: "Cedrova 7", city: "Split", ownership: "rent", currency: "SEK" },
      { id: ids.other, organization_id: ids.a, street: "Cedrova 9", city: "Split" },
      { id: ids.garage, organization_id: ids.a, street: "Cedrova 7", city: "Split", type: "garage", name: "Garage" },
    ])
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("agreement: editors add one per home, in its currency, with its first rent; an extra's only where it was linked", { skip }, async () => {
  await assert.rejects(addHomeLease(viewer, ids.home, null, agreement, 50_000), NoAccess);
  const id = await addHomeLease(editor, ids.home, null, agreement, 50_000);
  const [saved] = await homeLeases(editor, { property: ids.home });
  assert.equal(saved.id, id);
  assert.equal(saved.currency, "SEK");
  assert.deepEqual(saved.home_rent.map((r) => [r.valid_from, r.amount_cents, r.currency]), [["2026-01-01", 50_000, "SEK"]]);
  await assert.rejects(addHomeLease(editor, ids.home, null, agreement, 50_000), "one open agreement for the home");
  await assert.rejects(addHomeLease(editor, ids.other, ids.garage, agreement, 9_000), (e: unknown) => e instanceof Refused && e.code === "KU007");

  // Its start moves the first rent; a deposit back above what was paid is refused (the table's check).
  await updateHomeLease(editor, id, { start_date: "2026-02-01" });
  assert.equal((await homeLeases(editor, { property: ids.home }))[0].home_rent[0].valid_from, "2026-02-01");
  await assert.rejects(updateHomeLease(editor, id, { end_date: "2026-11-30", deposit_returned_cents: 200_000, deposit_returned_on: "2026-12-01" }));
  await assert.rejects(updateHomeLease(viewer, id, { notice_months: 3 }), NoAccess);

  // Cancelled, it counts nothing and the home can take a new one.
  await updateHomeLease(editor, id, { cancelled_at: new Date() });
  assert.deepEqual(await homeLeases(editor, { property: ids.home }), []);
  await addHomeLease(editor, ids.home, null, agreement, 50_000);
});

test("rent: changes from a day, corrected amounts, and the first rent stays", { skip }, async () => {
  const [lease] = await homeLeases(editor, { property: ids.home });
  await addHomeRent(editor, lease.id, "2026-06-01", 55_000);
  let [saved] = await homeLeases(editor, { property: ids.home });
  const [first, later] = saved.home_rent;
  await correctHomeRent(editor, lease.id, later.id, 56_000);
  await assert.rejects(correctHomeRent(editor, lease.id, randomUUID(), 1), NoAccess);
  await assert.rejects(removeHomeRent(editor, lease.id, first.id), (e: unknown) => e instanceof Refused && e.code === "firstRent");
  await assert.rejects(addHomeRent(viewer, lease.id, "2026-09-01", 60_000), NoAccess);
  [saved] = await homeLeases(editor, { property: ids.home });
  assert.deepEqual(saved.home_rent.map((r) => r.amount_cents), [50_000, 56_000]);
  await removeHomeRent(editor, lease.id, later.id);
  [saved] = await homeLeases(editor, { property: ids.home });
  assert.equal(saved.home_rent.length, 1);
});

test("paid: a month marked by an editor, its day corrected, kept by Done, and removed", { skip }, async () => {
  const [lease] = await homeLeases(editor, { property: ids.home });
  await assert.rejects(markHomeRentPaid(viewer, lease.id, "2026-03-01", "2026-03-02"), NoAccess);
  await markHomeRentPaid(editor, lease.id, "2026-03-01", "2026-03-02");
  await markHomeRentPaid(editor, lease.id, "2026-03-01", "2026-03-04");
  await markHomeRentPaid(editor, lease.id, "2026-03-01", "2026-03-09", true); // Done on the Dashboard keeps the day
  const row = await db().selectFrom("rent_payment").select(["paid_on", "created_by"]).where("home_lease_id", "=", lease.id).executeTakeFirstOrThrow();
  assert.deepEqual(row, { paid_on: "2026-03-04", created_by: ids.editor });
  await unmarkHomeRentPaid(editor, lease.id, "2026-03-01");
  assert.deepEqual((await homeLeases(editor, { property: ids.home }))[0].rent_payment, []);
});

test("contacts: editors add, change and remove the landlord's contacts; a viewer can't; the table checks the forms", { skip }, async () => {
  const [lease] = await homeLeases(editor, { property: ids.home });
  const desk = { name: "Customer service", phone: "+447700900120", email: "desk@example.com", website: "https://example.com/support" };
  await assert.rejects(addHomeContact(viewer, lease.id, desk), NoAccess);
  await addHomeContact(editor, lease.id, desk);
  await addHomeContact(editor, lease.id, { name: "Anna Berg", phone: null, email: null, website: null });
  let [saved] = await homeLeases(viewer, { property: ids.home });
  assert.deepEqual(saved.home_lease_contact.map((c) => c.name), ["Customer service", "Anna Berg"]);
  const anna = saved.home_lease_contact[1];
  await assert.rejects(updateHomeContact(viewer, anna.id, { ...desk, name: "Anna" }), NoAccess);
  await updateHomeContact(editor, anna.id, { name: "Anna Berg", phone: "+447700900121", email: null, website: null });
  await assert.rejects(addHomeContact(editor, lease.id, { ...desk, phone: "0991234567" }), /CONSTRAINT `home_lease_contact.phone`/);
  await assert.rejects(removeHomeContact(viewer, anna.id), NoAccess);
  await removeHomeContact(editor, anna.id);
  [saved] = await homeLeases(editor, { property: ids.home });
  assert.deepEqual(saved.home_lease_contact.map((c) => [c.name, c.phone]), [["Customer service", "+447700900120"]]);
});
