import { randomUUID } from "node:crypto";
import { sql, type Transaction, type Updateable } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { NoAccess, Refused, requireRow, type Actor } from "./access.ts";
import { checkUses } from "./property-writes.ts";

// Leases, their rent, tenants and months received, and bookings (Lease & rent, Bookings): owners and editors of the
// property's company. The rules the Postgres version kept in constraints, functions and triggers run here, in the
// transaction that writes, with the property's row locked so two people can't take the same days; a broken one throws
// Refused:
// - "overlap": two leases of a property (that aren't cancelled) never share a day; two bookings never share a night
//   (a check-in on another's check-out day is fine);
// - KU001 / KU004: no lease outside a long-term rental, no booking outside a short-term one (property-writes.ts);
// - "started": a lease is cancelled only before it starts (in Europe/Stockholm, the app's time zone);
// - "noOpenLease": adding the next lease ends the one running until further notice, which must be there;
// - "noTenant": a lease keeps at least one tenant (removed ones stay in the database, marked);
// - "fixedRent": only a rent change that hasn't started is removed, never the first rent.
// A lease's and a booking's amounts are in the property's currency.

type Tx = Transaction<DB>;
export type TenantInput = { id: string | null; first_name: string; last_name: string; phone: string | null; email: string | null; oib: string | null };
type LeaseRow = DB["lease"];
export type LeaseTerms = { start_date: string; end_date: string | null; notice_months: number | null; due_day: number | null; deposit_cents: number | null };
export type LeaseChange = Omit<Updateable<LeaseRow>, "id" | "property_id" | "currency" | "created_at">;
export type Stay = { check_in: string; check_out: string; guest_name: string | null; guests: number; source: string; payout_cents: number; tourist_tax_cents: number | null; name_removed_at?: Date };

const stockholmToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Stockholm" }).format(new Date());

// The property locked for this transaction, after checking the actor may edit its company; its currency.
async function lockProperty(tx: Tx, actor: Actor, propertyId: string): Promise<string> {
  await requireRow(actor, "property", propertyId, "edit");
  const property = await tx.selectFrom("property").select("currency").where("id", "=", propertyId).forUpdate().executeTakeFirst();
  if (!property) throw new NoAccess();
  return property.currency;
}

// The lease, with its property locked, after checking the actor may edit its company.
async function lockLease(tx: Tx, actor: Actor, leaseId: string) {
  await requireRow(actor, "lease", leaseId, "edit");
  const lease = await tx.selectFrom("lease").selectAll().where("id", "=", leaseId).executeTakeFirst();
  if (!lease) throw new NoAccess();
  const currency = await lockProperty(tx, actor, lease.property_id);
  return { lease: await tx.selectFrom("lease").selectAll().where("id", "=", leaseId).forUpdate().executeTakeFirstOrThrow(), currency };
}

// Two leases of a property that aren't cancelled share no day (both ends count; no end: until further notice).
async function checkLeaseOverlap(tx: Tx, propertyId: string): Promise<void> {
  const leases = await tx.selectFrom("lease").select(["start_date", "end_date"]).where("property_id", "=", propertyId).where("cancelled_at", "is", null).orderBy("start_date").execute();
  for (const [i, lease] of leases.entries()) {
    const next = leases[i + 1];
    if (next && (lease.end_date === null || next.start_date <= lease.end_date)) throw new Refused("overlap");
  }
}

async function insertTenants(tx: Tx, leaseId: string, tenants: TenantInput[]): Promise<void> {
  // A millisecond apart, in the form's order: they are listed by when they were added.
  const now = Date.now();
  for (const [i, t] of tenants.entries()) {
    const { first_name, last_name, phone, email, oib } = t;
    await tx.insertInto("tenant").values({ id: randomUUID(), lease_id: leaseId, first_name, last_name, phone, email, oib, created_at: new Date(now + i) }).execute();
  }
}

// A new lease with its first rent (from its start) and its tenants. previousEnd: the last day of the lease running
// until further notice, set in the same step.
export async function createLease(actor: Actor, propertyId: string, terms: LeaseTerms, rentCents: number, tenants: TenantInput[], previousEnd: string | null = null): Promise<string> {
  if (tenants.length === 0) throw new Refused("noTenant");
  return db()
    .transaction()
    .execute(async (tx) => {
      const currency = await lockProperty(tx, actor, propertyId);
      if (previousEnd !== null) {
        const { numUpdatedRows } = await tx
          .updateTable("lease")
          .set({ end_date: previousEnd })
          .where("property_id", "=", propertyId)
          .where("end_date", "is", null)
          .where("cancelled_at", "is", null)
          .where("start_date", "<=", previousEnd)
          .executeTakeFirst();
        if (Number(numUpdatedRows) === 0) throw new Refused("noOpenLease");
      }
      const id = randomUUID();
      await tx.insertInto("lease").values({ ...terms, id, property_id: propertyId, currency }).execute();
      await tx.insertInto("rent_period").values({ id: randomUUID(), lease_id: id, valid_from: terms.start_date, amount_cents: rentCents, currency }).execute();
      await insertTenants(tx, id, tenants);
      await checkLeaseOverlap(tx, propertyId);
      await checkUses(tx, propertyId);
      return id;
    });
}

// A lease's Edit: its terms (and the deposit's paid day), its first rent (moved with the start), and its tenants: saved
// ones changed, new ones added, those in removed marked removed.
export async function updateLease(actor: Actor, leaseId: string, terms: LeaseTerms & { deposit_paid_on: string | null }, rentCents: number, tenants: TenantInput[], removed: string[]): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const { lease, currency } = await lockLease(tx, actor, leaseId);
      await tx.updateTable("lease").set(terms).where("id", "=", leaseId).execute();
      const { numUpdatedRows } = await tx
        .updateTable("rent_period")
        .set({ valid_from: terms.start_date, amount_cents: rentCents, currency })
        .where("lease_id", "=", leaseId)
        .where("valid_from", "=", lease.start_date)
        .executeTakeFirst();
      if (Number(numUpdatedRows) === 0) throw new NoAccess(); // its first rent is missing
      if (removed.length > 0) {
        await tx.updateTable("tenant").set({ removed_at: new Date() }).where("lease_id", "=", leaseId).where("id", "in", removed).where("removed_at", "is", null).execute();
      }
      for (const t of tenants.filter((t) => t.id !== null && !removed.includes(t.id))) {
        const { first_name, last_name, phone, email, oib } = t;
        await tx.updateTable("tenant").set({ first_name, last_name, phone, email, oib }).where("id", "=", t.id as string).where("lease_id", "=", leaseId).execute();
      }
      await insertTenants(tx, leaseId, tenants.filter((t) => t.id === null));
      const kept = await tx.selectFrom("tenant").select("id").where("lease_id", "=", leaseId).where("removed_at", "is", null).executeTakeFirst();
      if (!kept) throw new Refused("noTenant");
      await checkLeaseOverlap(tx, lease.property_id);
      await checkUses(tx, lease.property_id);
    });
}

// Some of a lease's own fields: the deposit paid, its end and the deposit's return, or cancelled (only before it starts).
export async function changeLease(actor: Actor, leaseId: string, values: LeaseChange): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const { lease } = await lockLease(tx, actor, leaseId);
      if (values.cancelled_at && stockholmToday() >= lease.start_date) throw new Refused("started");
      await tx.updateTable("lease").set(values).where("id", "=", leaseId).execute();
      await checkLeaseOverlap(tx, lease.property_id);
      await checkUses(tx, lease.property_id);
    });
}

// A new rent from a day.
export async function addRent(actor: Actor, leaseId: string, validFrom: string, amountCents: number): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const { currency } = await lockLease(tx, actor, leaseId);
      await tx.insertInto("rent_period").values({ id: randomUUID(), lease_id: leaseId, valid_from: validFrom, amount_cents: amountCents, currency }).execute();
    });
}

// A rent's amount corrected; its day stays.
export async function correctRent(actor: Actor, leaseId: string, periodId: string, amountCents: number): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      await lockLease(tx, actor, leaseId);
      const { numUpdatedRows } = await tx.updateTable("rent_period").set({ amount_cents: amountCents }).where("id", "=", periodId).where("lease_id", "=", leaseId).executeTakeFirst();
      if (Number(numUpdatedRows) === 0) throw new NoAccess();
    });
}

// A rent change that hasn't started, added by mistake; never the first rent.
export async function removeRent(actor: Actor, leaseId: string, periodId: string): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const { lease } = await lockLease(tx, actor, leaseId);
      const period = await tx.selectFrom("rent_period").select("valid_from").where("id", "=", periodId).where("lease_id", "=", leaseId).executeTakeFirst();
      if (!period) throw new NoAccess();
      if (period.valid_from <= stockholmToday() || period.valid_from <= lease.start_date) throw new Refused("fixedRent");
      await tx.deleteFrom("rent_period").where("id", "=", periodId).execute();
    });
}

// A month of a lease's rent received on a day (keep: a month already marked keeps its day, else the day is corrected).
export async function markRentReceived(actor: Actor, leaseId: string, month: string, paidOn: string, keep = false): Promise<void> {
  await requireRow(actor, "lease", leaseId, "edit");
  const insert = db().insertInto("rent_payment").values({ id: randomUUID(), lease_id: leaseId, month, paid_on: paidOn, created_by: actor.userId });
  await insert.onDuplicateKeyUpdate({ paid_on: keep ? sql<string>`paid_on` : paidOn }).execute();
}

// A month not received after all.
export async function unmarkRentReceived(actor: Actor, leaseId: string, month: string): Promise<void> {
  await requireRow(actor, "lease", leaseId, "edit");
  await db().deleteFrom("rent_payment").where("lease_id", "=", leaseId).where("month", "=", month).execute();
}

// A tenant's whole OIB, for a member of its company who pressed Show; null when there is none or it isn't theirs.
export async function tenantOib(actor: Actor, tenantId: string): Promise<string | null> {
  try {
    await requireRow(actor, "tenant", tenantId, "view");
  } catch (error) {
    if (error instanceof NoAccess) return null;
    throw error;
  }
  return (await db().selectFrom("tenant").select("oib").where("id", "=", tenantId).executeTakeFirst())?.oib ?? null;
}

// Two bookings of a property that aren't cancelled share no night.
async function checkBookingOverlap(tx: Tx, propertyId: string): Promise<void> {
  const stays = await tx.selectFrom("booking").select(["check_in", "check_out"]).where("property_id", "=", propertyId).where("cancelled_at", "is", null).orderBy("check_in").execute();
  if (stays.some((stay, i) => i > 0 && stay.check_in < stays[i - 1].check_out)) throw new Refused("overlap");
}

// Add a booking (id null) or change one. Returns its id.
export async function saveBooking(actor: Actor, propertyId: string, id: string | null, stay: Stay): Promise<string> {
  return db()
    .transaction()
    .execute(async (tx) => {
      const currency = await lockProperty(tx, actor, propertyId);
      const bookingId = id ?? randomUUID();
      if (id === null) await tx.insertInto("booking").values({ ...stay, id: bookingId, property_id: propertyId, currency }).execute();
      else {
        const { numUpdatedRows } = await tx.updateTable("booking").set(stay).where("id", "=", id).where("property_id", "=", propertyId).executeTakeFirst();
        if (Number(numUpdatedRows) === 0) throw new NoAccess();
      }
      await checkBookingOverlap(tx, propertyId);
      await checkUses(tx, propertyId);
      return bookingId;
    });
}

// A guest cancelled: the booking stays, marked, with what was still paid out and no tourist tax.
export async function cancelBooking(actor: Actor, propertyId: string, id: string, payoutCents: number): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      await lockProperty(tx, actor, propertyId);
      const { numUpdatedRows } = await tx
        .updateTable("booking")
        .set({ cancelled_at: new Date(), payout_cents: payoutCents, tourist_tax_cents: null })
        .where("id", "=", id)
        .where("property_id", "=", propertyId)
        .where("cancelled_at", "is", null)
        .executeTakeFirst();
      if (Number(numUpdatedRows) === 0) throw new NoAccess();
    });
}

// A booking added by mistake.
export async function removeBooking(actor: Actor, propertyId: string, id: string): Promise<void> {
  await requireRow(actor, "property", propertyId, "edit");
  await db().deleteFrom("booking").where("id", "=", id).where("property_id", "=", propertyId).execute();
}
