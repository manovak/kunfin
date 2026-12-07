import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess, Refused } from "./access.ts";
import { addRent, cancelBooking, changeLease, createLease, markRentReceived, removeBooking, removeRent, saveBooking, tenantOib, updateLease } from "./lease-writes.ts";
import { leasesWithDetails } from "./leases.ts";

// Leases, rent, tenants and bookings, and the rules that ran in the Postgres database, on an empty TEST_DATABASE_URL
// (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { editor: randomUUID(), viewer: randomUUID(), outsider: randomUUID(), a: randomUUID(), flat: randomUUID(), holiday: randomUUID() };
const editor = { userId: ids.editor };
const viewer = { userId: ids.viewer };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Stockholm" }).format(new Date());
const terms = (start_date: string, end_date: string | null = null) => ({ start_date, end_date, notice_months: 2, due_day: 5, deposit_cents: 100_000 });
const ana = { id: null, first_name: "Ana", last_name: "Example", phone: null, email: null, oib: "12345678903" };
const ivo = { id: null, first_name: "Ivo", last_name: "Example", phone: null, email: "ivo@example.com", oib: null };
const refused = (code: string) => (error: unknown) => error instanceof Refused && error.code === code;
const stay = (check_in: string, check_out: string) => ({ check_in, check_out, guest_name: "Guest", guests: 2, source: "direct", payout_cents: 30_000, tourist_tax_cents: 500 });

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values({ id: ids.a, slug: "company-a" }).execute();
  await db()
    .insertInto("member")
    .values(["editor", "viewer", "outsider"].map((k) => ({ user_id: ids[k as keyof typeof ids], display_name: k })))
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
      { id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split", currency: "SEK" },
      { id: ids.holiday, organization_id: ids.a, street: "Lavandina 3", city: "Hvar" },
    ])
    .execute();
  await db()
    .insertInto("property_use")
    .values([
      { id: randomUUID(), property_id: ids.flat, use: "long_term", valid_from: "2020-01-01" },
      { id: randomUUID(), property_id: ids.holiday, use: "short_term", valid_from: "2020-01-01" },
    ])
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("lease: editors add one with its first rent and tenants, in the property's currency; no overlap, none outside long-term", { skip }, async () => {
  await assert.rejects(createLease(viewer, ids.flat, terms("2026-01-01"), 65_000, [ana]), NoAccess);
  await assert.rejects(createLease(editor, ids.flat, terms("2026-01-01"), 65_000, []), refused("noTenant"));
  const first = await createLease(editor, ids.flat, terms("2026-01-01"), 65_000, [ana, ivo]);
  const [saved] = await leasesWithDetails(editor, { id: first });
  assert.equal(saved.currency, "SEK");
  assert.equal(saved.due_day, 5);
  assert.deepEqual(saved.tenant.map((t) => t.first_name), ["Ana", "Ivo"]);
  assert.deepEqual(saved.rent_period.map((r) => [r.valid_from, r.amount_cents, r.currency]), [["2026-01-01", 65_000, "SEK"]]);
  await assert.rejects(createLease(editor, ids.flat, terms("2028-01-01"), 70_000, [ana]), refused("overlap"), "the first runs until further notice");
  await assert.rejects(createLease(editor, ids.holiday, terms("2026-01-01"), 70_000, [ana]), refused("KU001"));
  // The next one ends the open one in the same step (which must be there).
  await assert.rejects(createLease(editor, ids.holiday, terms("2026-01-01"), 70_000, [ana], "2025-12-31"), refused("noOpenLease"));
  const next = await createLease(editor, ids.flat, terms("2028-01-01", "2029-12-31"), 70_000, [ana], "2027-12-31");
  assert.equal((await leasesWithDetails(editor, { id: first }))[0].end_date, "2027-12-31");
  await assert.rejects(createLease(editor, ids.flat, terms("2027-06-01", "2027-06-30"), 1, [ana]), refused("overlap"));

  // Edit: the first rent moves with the start; a tenant taken off is marked; the last one stays.
  const [nextSaved] = await leasesWithDetails(editor, { id: next });
  const anaId = nextSaved.tenant[0].id;
  await updateLease(editor, next, { ...terms("2028-02-01", "2029-12-31"), deposit_paid_on: null }, 72_000, [{ ...ana, id: anaId }, ivo], []);
  const edited = (await leasesWithDetails(editor, { id: next }))[0];
  assert.deepEqual(edited.rent_period.map((r) => [r.valid_from, r.amount_cents]), [["2028-02-01", 72_000]]);
  assert.equal(edited.tenant.length, 2);
  const ivoId = edited.tenant.find((t) => t.first_name === "Ivo")!.id;
  await assert.rejects(updateLease(editor, next, { ...terms("2028-02-01", "2029-12-31"), deposit_paid_on: null }, 72_000, [], [anaId, ivoId]), refused("noTenant"));
  await updateLease(editor, next, { ...terms("2028-02-01", "2029-12-31"), deposit_paid_on: null }, 72_000, [{ ...ivo, id: ivoId }], [anaId]);
  assert.deepEqual((await leasesWithDetails(editor, { id: next }))[0].tenant.map((t) => t.first_name), ["Ivo"]);
  assert.equal(await tenantOib(viewer, anaId), "12345678903", "a removed tenant's data stays until its review");
  assert.equal(await tenantOib({ userId: ids.outsider }, anaId), null);
});

test("lease: cancelled only before it starts; rent changes removed only before they start", { skip }, async () => {
  const [running] = (await leasesWithDetails(editor, { property: ids.flat })).filter((l) => l.start_date <= today);
  await assert.rejects(changeLease(editor, running.id, { cancelled_at: new Date() }), refused("started"));
  await assert.rejects(removeRent(editor, running.id, running.rent_period[0].id), refused("fixedRent"));
  await addRent(editor, running.id, "2027-06-01", 68_000);
  const later = (await leasesWithDetails(editor, { id: running.id }))[0].rent_period.find((r) => r.valid_from === "2027-06-01")!;
  await removeRent(editor, running.id, later.id);
  await assert.rejects(addRent(viewer, running.id, "2027-06-01", 68_000), NoAccess);

  const [future] = (await leasesWithDetails(editor, { property: ids.flat })).filter((l) => l.start_date > today);
  await changeLease(editor, future.id, { cancelled_at: new Date() });
  // Cancelled, its days are free for another lease.
  await createLease(editor, ids.flat, terms("2028-03-01", "2028-12-31"), 70_000, [ana]);

  await markRentReceived(editor, running.id, "2026-02-01", "2026-02-04");
  await markRentReceived(editor, running.id, "2026-02-01", "2026-02-09", true);
  assert.deepEqual((await leasesWithDetails(editor, { id: running.id }))[0].rent_payment, [{ month: "2026-02-01", paid_on: "2026-02-04" }]);
});

test("bookings: no two share a night, only in a short-term rental; a cancelled one frees its nights", { skip }, async () => {
  await assert.rejects(saveBooking(viewer, ids.holiday, null, stay("2026-07-01", "2026-07-05")), NoAccess);
  const first = await saveBooking(editor, ids.holiday, null, stay("2026-07-01", "2026-07-05"));
  await saveBooking(editor, ids.holiday, null, stay("2026-07-05", "2026-07-08")); // check-in on the check-out day
  await assert.rejects(saveBooking(editor, ids.holiday, null, stay("2026-07-04", "2026-07-06")), refused("overlap"));
  await assert.rejects(saveBooking(editor, ids.flat, null, stay("2026-07-01", "2026-07-05")), refused("KU004"));
  await cancelBooking(editor, ids.holiday, first, 10_000);
  const [cancelled] = await db().selectFrom("booking").select(["payout_cents", "tourist_tax_cents", "cancelled_at"]).where("id", "=", first).execute();
  assert.equal(cancelled.payout_cents, 10_000);
  assert.equal(cancelled.tourist_tax_cents, null);
  const again = await saveBooking(editor, ids.holiday, null, stay("2026-07-02", "2026-07-04"));
  await removeBooking(editor, ids.holiday, again);
  assert.equal(await db().selectFrom("booking").select("id").where("id", "=", again).executeTakeFirst(), undefined);
});
