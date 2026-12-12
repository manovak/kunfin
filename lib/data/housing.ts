import { randomUUID } from "node:crypto";
import { sql, type Transaction, type Updateable } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { companiesFor, NoAccess, Refused, requireRow, type Actor } from "./access.ts";
import { asRow } from "./rows.ts";

// Homes rented from someone (Housing, docs/property-uses.md §4): the open agreements (a cancelled one is kept but
// counts nothing, so it is left out) in the companies the actor can see, each with its rents, soonest first, and the
// months paid. property: one property's, its own and its extras' (extra_id); extras: these extras' wherever they are.
export async function homeLeases(actor: Actor, filter: { property?: string; extras?: string[] } = {}) {
  const companies = await companiesFor(actor, "view");
  if (companies.length === 0 || filter.extras?.length === 0) return [];
  let query = db()
    .selectFrom("home_lease")
    .innerJoin("property", "property.id", "home_lease.property_id")
    .selectAll("home_lease")
    .where("property.organization_id", "in", companies)
    .where("home_lease.cancelled_at", "is", null);
  if (filter.property) query = query.where("home_lease.property_id", "=", filter.property);
  if (filter.extras) query = query.where("home_lease.extra_id", "in", filter.extras);
  const leases = await query.execute();
  if (leases.length === 0) return [];
  const ids = leases.map((l) => l.id);
  const [rents, payments, contacts] = await Promise.all([
    db().selectFrom("home_rent").selectAll().where("home_lease_id", "in", ids).orderBy("valid_from").execute(),
    db().selectFrom("rent_payment").select(["home_lease_id", "month", "paid_on"]).where("home_lease_id", "in", ids).execute(),
    db().selectFrom("home_lease_contact").selectAll().where("home_lease_id", "in", ids).orderBy("created_at").execute(),
  ]);
  return leases.map((lease) => ({
    ...asRow(lease),
    home_rent: rents.filter((r) => r.home_lease_id === lease.id).map(asRow),
    rent_payment: payments.filter((p) => p.home_lease_id === lease.id).map(({ month, paid_on }) => ({ month, paid_on })),
    home_lease_contact: contacts.filter((c) => c.home_lease_id === lease.id).map(asRow),
  }));
}

// The landlord's contacts on a rented home's agreement (Housing, owner-approved 12.12.2026): owners and editors of the
// property's company add, change and remove them. The table checks the phone's and email's forms and the web link.
export type HomeContactValues = { name: string; phone: string | null; email: string | null; website: string | null };

export async function addHomeContact(actor: Actor, leaseId: string, values: HomeContactValues): Promise<void> {
  await requireRow(actor, "home_lease", leaseId, "edit");
  await db().insertInto("home_lease_contact").values({ id: randomUUID(), home_lease_id: leaseId, ...values }).execute();
}

export async function updateHomeContact(actor: Actor, contactId: string, values: HomeContactValues): Promise<void> {
  await requireRow(actor, "home_lease_contact", contactId, "edit");
  await db().updateTable("home_lease_contact").set(values).where("id", "=", contactId).execute();
}

export async function removeHomeContact(actor: Actor, contactId: string): Promise<void> {
  await requireRow(actor, "home_lease_contact", contactId, "edit");
  await db().deleteFrom("home_lease_contact").where("id", "=", contactId).execute();
}

// Changing a home's rental agreement, its rent and the months paid (Housing): owners and editors of the property's
// company, as the Postgres version allowed. Its checks (dates, deposit, one open agreement for the home and one per
// extra, one rent per day, one payment per month) are the tables'; these are the rest of its rules: an agreement's
// currency and its rents' are the property's, an extra's agreement sits on a property the extra was linked to (KU007),
// the first rent stays, and a payment records who marked it.
type Tx = Transaction<DB>;
export type AgreementValues = Omit<Updateable<DB["home_lease"]>, "id" | "property_id" | "extra_id" | "currency" | "cancelled_at" | "created_at">;

// The agreement, locked for this transaction, after checking the actor may edit its company.
async function lockLease(tx: Tx, actor: Actor, id: string) {
  await requireRow(actor, "home_lease", id, "edit");
  const lease = await tx.selectFrom("home_lease").selectAll().where("id", "=", id).forUpdate().executeTakeFirst();
  if (!lease) throw new NoAccess();
  return lease;
}

const currencyOf = async (tx: Tx, propertyId: string) =>
  (await tx.selectFrom("property").select("currency").where("id", "=", propertyId).executeTakeFirstOrThrow()).currency;

// A new agreement for the property itself (extraId null) or one of its extras, with its first rent from its start.
export async function addHomeLease(actor: Actor, propertyId: string, extraId: string | null, values: AgreementValues & { start_date: string }, rentCents: number): Promise<string> {
  await requireRow(actor, "property", propertyId, "edit");
  return db()
    .transaction()
    .execute(async (tx) => {
      await tx.selectFrom("property").select("id").where("id", "=", propertyId).forUpdate().execute();
      if (extraId !== null) {
        const linked = await tx.selectFrom("property_link").select("id").where("property_id", "=", extraId).where("main_property_id", "=", propertyId).executeTakeFirst();
        if (!linked) throw new Refused("KU007");
      }
      const id = randomUUID();
      const currency = await currencyOf(tx, propertyId);
      await tx.insertInto("home_lease").values({ ...values, id, property_id: propertyId, extra_id: extraId, currency }).execute();
      await tx.insertInto("home_rent").values({ id: randomUUID(), home_lease_id: id, valid_from: values.start_date, amount_cents: rentCents, currency }).execute();
      return id;
    });
}

// The agreement's own fields (its Edit, Move out, Cancel). With a start date its first rent moves with it; one whose
// first rent is missing gets it (firstRentCents).
export async function updateHomeLease(actor: Actor, id: string, values: AgreementValues & { cancelled_at?: Date }, firstRentCents: number | null = null): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const lease = await lockLease(tx, actor, id);
      await tx.updateTable("home_lease").set(values).where("id", "=", id).execute();
      if (values.start_date === undefined) return;
      const first = await tx.selectFrom("home_rent").select("id").where("home_lease_id", "=", id).orderBy("valid_from").limit(1).executeTakeFirst();
      if (first) await tx.updateTable("home_rent").set({ valid_from: values.start_date }).where("id", "=", first.id).execute();
      else if (firstRentCents !== null) {
        const currency = await currencyOf(tx, lease.property_id);
        await tx.insertInto("home_rent").values({ id: randomUUID(), home_lease_id: id, valid_from: values.start_date, amount_cents: firstRentCents, currency }).execute();
      }
    });
}

// A new rent from a day.
export async function addHomeRent(actor: Actor, leaseId: string, validFrom: string, amountCents: number): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const lease = await lockLease(tx, actor, leaseId);
      const currency = await currencyOf(tx, lease.property_id);
      await tx.insertInto("home_rent").values({ id: randomUUID(), home_lease_id: leaseId, valid_from: validFrom, amount_cents: amountCents, currency }).execute();
    });
}

// A rent's amount corrected; its day stays.
export async function correctHomeRent(actor: Actor, leaseId: string, rentId: string, amountCents: number): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      await lockLease(tx, actor, leaseId);
      const { numUpdatedRows } = await tx.updateTable("home_rent").set({ amount_cents: amountCents }).where("id", "=", rentId).where("home_lease_id", "=", leaseId).executeTakeFirst();
      if (Number(numUpdatedRows) === 0) throw new NoAccess();
    });
}

// A rent change added by mistake; the first rent stays (Refused "firstRent").
export async function removeHomeRent(actor: Actor, leaseId: string, rentId: string): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      await lockLease(tx, actor, leaseId);
      const first = await tx.selectFrom("home_rent").select("id").where("home_lease_id", "=", leaseId).orderBy("valid_from").limit(1).executeTakeFirst();
      if (first?.id === rentId) throw new Refused("firstRent");
      await tx.deleteFrom("home_rent").where("id", "=", rentId).where("home_lease_id", "=", leaseId).execute();
    });
}

// A month of the agreement paid on a day (keep: a month already marked keeps its day, else the day is corrected).
export async function markHomeRentPaid(actor: Actor, leaseId: string, month: string, paidOn: string, keep = false): Promise<void> {
  await requireRow(actor, "home_lease", leaseId, "edit");
  const insert = db().insertInto("rent_payment").values({ id: randomUUID(), home_lease_id: leaseId, month, paid_on: paidOn, created_by: actor.userId });
  await insert.onDuplicateKeyUpdate({ paid_on: keep ? sql<string>`paid_on` : paidOn }).execute();
}

// A month not paid after all.
export async function unmarkHomeRentPaid(actor: Actor, leaseId: string, month: string): Promise<void> {
  await requireRow(actor, "home_lease", leaseId, "edit");
  await db().deleteFrom("rent_payment").where("home_lease_id", "=", leaseId).where("month", "=", month).execute();
}
