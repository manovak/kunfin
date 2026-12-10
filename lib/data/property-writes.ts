import { randomUUID } from "node:crypto";
import type { Transaction, Updateable } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { NoAccess, Refused, requireCompany, requireRow, type Actor } from "./access.ts";
import { moveStoredFile, removeStoredFiles } from "./files.ts";
import { hasAmounts } from "./properties.ts";

// Adding and changing properties and their extras (docs/property-types-extras.md), owners of the property's company
// only. The rules the Postgres version kept in triggers and functions run here, in the transaction that writes, with
// the property's row locked; a broken one throws Refused with the same code:
// - KU001 / KU004: no lease outside a long-term rental, no booking outside a short-term one;
// - KU002: a property always has a use; KU005: every use fits its type;
// - KU003: the currency of a property with amounts is fixed;
// - KU006: an extra is a garage, parking spot or storage of an apartment, house or business space in its company;
// - KU008 / KU010: a link change is dated after the extra's latest one, and today at the latest;
// - KU009: an extra with a lease on or after the day isn't linked.
// What triggers did too: a new property's starting utilities and first use; main_property_id follows the latest link;
// a main property's extras are archived and moved with it, and its reminders move with it.

type Tx = Transaction<DB>;
type PropertyRow = DB["property"];
export type PropertyValues = Omit<Updateable<PropertyRow>, "id" | "organization_id" | "main_property_id" | "land_register" | "sold_on" | "sale_price_cents" | "archived_at" | "created_at"> & {
  land_register?: Record<string, string>;
};
export type NewExtra = { type: string; name: string; ownership: string; rent_cents: number | null; since: string | null };
export type UsePeriod = { use: string; valid_from: string };

const MAIN_TYPES = ["apartment", "house", "business"];
const EXTRA_TYPES = ["garage", "parking", "storage"];
// The uses each type offers (lib/uses.ts usesFor).
const usesOf = (type: string) => (type === "apartment" || type === "house" ? ["long_term", "short_term", "primary_home", "holiday_home", "not_in_use"] : ["long_term", "own_use", "not_in_use"]);

const toColumns = ({ land_register, ...rest }: PropertyValues) => ({ ...rest, ...(land_register !== undefined && { land_register: JSON.stringify(land_register) }) });

// "YYYY-MM-DD" arithmetic, in UTC so no clock change moves it.
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const monthOf = (day: string) => `${day.slice(0, 7)}-01`;

// Today in the company's time zone (else Europe/Stockholm), as the app's todayIso.
async function companyToday(tx: Tx, organizationId: string): Promise<string> {
  const company = await tx.selectFrom("organization").select("time_zone").where("id", "=", organizationId).executeTakeFirst();
  return new Intl.DateTimeFormat("en-CA", { timeZone: company?.time_zone ?? "Europe/Stockholm" }).format(new Date());
}

// The property, locked for this transaction, after checking the actor owns its company.
async function lockProperty(tx: Tx, actor: Actor, id: string) {
  await requireRow(actor, "property", id, "own");
  const property = await tx.selectFrom("property").selectAll().where("id", "=", id).forUpdate().executeTakeFirst();
  if (!property) throw new NoAccess();
  return property;
}

// KU001, KU002, KU004, KU005 for one property's use history, as it is in this transaction. Each use runs from its day
// until the next one's; the first also covers everything before it.
export async function checkUses(tx: Tx, propertyId: string): Promise<void> {
  const property = await tx.selectFrom("property").select("type").where("id", "=", propertyId).executeTakeFirst();
  if (!property) return;
  const uses = await tx.selectFrom("property_use").select(["use", "valid_from"]).where("property_id", "=", propertyId).orderBy("valid_from").execute();
  if (uses.length === 0) throw new Refused("KU002");
  if (uses.some((u) => !usesOf(property.type).includes(u.use))) throw new Refused("KU005");
  const periods = uses.map((u, i) => ({ use: u.use, from: i === 0 ? null : u.valid_from, next: uses[i + 1]?.valid_from ?? null }));
  const leases = await tx.selectFrom("lease").select(["start_date", "end_date"]).where("property_id", "=", propertyId).where("cancelled_at", "is", null).execute();
  // A lease's last day counts; a booking's check-out day doesn't.
  const lease = leases.some((l) => periods.some((p) => p.use !== "long_term" && (p.from === null || l.end_date === null || p.from <= l.end_date) && (p.next === null || l.start_date < p.next)));
  if (lease) throw new Refused("KU001");
  const bookings = await tx.selectFrom("booking").select(["check_in", "check_out"]).where("property_id", "=", propertyId).where("cancelled_at", "is", null).execute();
  const booking = bookings.some((b) => periods.some((p) => p.use !== "short_term" && (p.from === null || p.from < b.check_out) && (p.next === null || b.check_in < p.next)));
  if (booking) throw new Refused("KU004");
}

// KU006 for a property's current link and its own extras.
async function checkFit(tx: Tx, propertyId: string): Promise<void> {
  const pairs = await tx
    .selectFrom("property as e")
    .innerJoin("property as m", "m.id", "e.main_property_id")
    .select(["e.type as extraType", "m.type as mainType", "e.organization_id as extraCompany", "m.organization_id as mainCompany"])
    .where((eb) => eb.or([eb("e.id", "=", propertyId), eb("e.main_property_id", "=", propertyId)]))
    .execute();
  if (pairs.some((p) => !EXTRA_TYPES.includes(p.extraType) || !MAIN_TYPES.includes(p.mainType) || p.extraCompany !== p.mainCompany)) throw new Refused("KU006");
}

// A link from a day; main_property_id follows the latest one.
async function addLink(tx: Tx, propertyId: string, mainId: string | null, on: string): Promise<void> {
  await tx.insertInto("property_link").values({ id: randomUUID(), property_id: propertyId, main_property_id: mainId, valid_from: on }).execute();
  const latest = await tx.selectFrom("property_link").select("main_property_id").where("property_id", "=", propertyId).orderBy("valid_from", "desc").limit(1).executeTakeFirst();
  await tx.updateTable("property").set({ main_property_id: latest?.main_property_id ?? null }).where("id", "=", propertyId).execute();
}

async function deleteReminders(tx: Tx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await tx.updateTable("reminder").set({ repeat_of: null }).where("repeat_of", "in", ids).execute();
  await tx.deleteFrom("reminder").where("id", "in", ids).execute();
}

// Running costs of a property (and, with extraId, only those marked with that extra) end with the month before on; the
// reminders of their providers go.
async function endCosts(tx: Tx, propertyId: string, extraId: string | null, on: string): Promise<void> {
  const last = monthOf(dayBefore(on));
  let query = tx
    .selectFrom("contract")
    .select("id")
    .where("property_id", "=", propertyId)
    .where((eb) => eb.or([eb("last_month", "is", null), eb("last_month", ">", last)]));
  if (extraId) query = query.where("extra_id", "=", extraId);
  const ended = (await query.execute()).map((c) => c.id);
  if (ended.length === 0) return;
  await tx.updateTable("contract").set({ last_month: last }).where("id", "in", ended).execute();
  const reminders = await tx.selectFrom("reminder").innerJoin("provider", "provider.id", "reminder.provider_id").select("reminder.id").where("provider.contract_id", "in", ended).execute();
  await deleteReminders(tx, reminders.map((r) => r.id));
}

// An extra's open agreement on its main property ends the day before on, or is cancelled when it starts on or after.
async function endExtraAgreement(tx: Tx, mainId: string, extraId: string, on: string): Promise<void> {
  const open = tx.updateTable("home_lease").where("property_id", "=", mainId).where("extra_id", "=", extraId).where("cancelled_at", "is", null);
  await open.set({ cancelled_at: new Date() }).where("start_date", ">=", on).execute();
  await open
    .set({ end_date: dayBefore(on) })
    .where((eb) => eb.or([eb("end_date", "is", null), eb("end_date", ">=", on)]))
    .execute();
}

// From on, one use: the earlier ones stay, and the first use moves back to the day before rather than going (it also
// covers the time before it, which keeps its use).
async function useFrom(tx: Tx, propertyId: string, use: string, on: string): Promise<void> {
  const first = await tx.selectFrom("property_use").select(["id", "valid_from"]).where("property_id", "=", propertyId).orderBy("valid_from").limit(1).executeTakeFirst();
  if (first && first.valid_from >= on) await tx.updateTable("property_use").set({ valid_from: dayBefore(on) }).where("id", "=", first.id).execute();
  await tx.deleteFrom("property_use").where("property_id", "=", propertyId).where("valid_from", ">=", on).execute();
  await tx.insertInto("property_use").values({ id: randomUUID(), property_id: propertyId, use, valid_from: on }).execute();
}

// KU010, KU008: a link change is dated today at the latest, and after the extra's latest one.
async function checkLinkDate(tx: Tx, extra: { id: string; organization_id: string }, on: string): Promise<void> {
  if (on > (await companyToday(tx, extra.organization_id))) throw new Refused("KU010");
  const latest = await tx.selectFrom("property_link").select("valid_from").where("property_id", "=", extra.id).orderBy("valid_from", "desc").limit(1).executeTakeFirst();
  if (latest && on <= latest.valid_from) throw new Refused("KU008");
}

type Main = { id: string; organization_id: string; street: string; postal_code: string | null; city: string; country: string; currency: string };

// Extras added to a main property, from today: each at its address, in its company and currency, not in use, without
// starting utilities (its bills are the main property's). A rented one gets its rental agreement from since, with its
// rent then and the landlord of the main property's own agreement (none: its Edit asks).
async function insertExtras(tx: Tx, main: Main, extras: NewExtra[], today: string): Promise<string[]> {
  const ids: string[] = [];
  const landlord = await tx
    .selectFrom("home_lease")
    .select("landlord_name")
    .where("property_id", "=", main.id)
    .where("extra_id", "is", null)
    .where("cancelled_at", "is", null)
    .executeTakeFirst();
  const { street, postal_code, city, country, currency } = main;
  for (const x of extras) {
    const id = randomUUID();
    await tx.insertInto("property").values({ id, organization_id: main.organization_id, type: x.type, name: x.name, ownership: x.ownership, street, postal_code, city, country, currency }).execute();
    await tx.insertInto("property_use").values({ id: randomUUID(), property_id: id, use: "not_in_use", valid_from: today }).execute();
    await addLink(tx, id, main.id, today);
    if (x.ownership === "rent" && x.since && x.rent_cents !== null) {
      const lease = randomUUID();
      await tx
        .insertInto("home_lease")
        .values({ id: lease, property_id: main.id, extra_id: id, landlord_name: landlord?.landlord_name ?? null, start_date: x.since, currency })
        .execute();
      await tx.insertInto("home_rent").values({ id: randomUUID(), home_lease_id: lease, valid_from: x.since, amount_cents: x.rent_cents, currency }).execute();
    }
    await checkUses(tx, id);
    ids.push(id);
  }
  await checkFit(tx, main.id);
  return ids;
}

const isMain = (p: { main_property_id: string | null; archived_at: Date | null; type: string }) => p.main_property_id === null && p.archived_at === null && MAIN_TYPES.includes(p.type);

// A new property (the Add property wizard) with the id the wizard made: its starting utilities, its use from today
// and its extras, in one step.
export async function createProperty(actor: Actor, organizationId: string, id: string, values: PropertyValues & { street: string; city: string }, use: string, extras: NewExtra[]): Promise<void> {
  await requireCompany(actor, organizationId, "own");
  await db()
    .transaction()
    .execute(async (tx) => {
      await tx.insertInto("property").values({ ...toColumns(values), street: values.street, city: values.city, id, organization_id: organizationId }).execute();
      await tx
        .insertInto("utility")
        .values(["electricity", "water", "trash"].map((kind) => ({ id: randomUUID(), property_id: id, kind })))
        .execute();
      const today = await companyToday(tx, organizationId);
      await tx.insertInto("property_use").values({ id: randomUUID(), property_id: id, use, valid_from: today }).execute();
      await checkUses(tx, id);
      if (extras.length === 0) return;
      const main = await tx.selectFrom("property").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
      if (!isMain(main)) throw new Refused("KU006");
      await insertExtras(tx, main, extras, today);
    });
}

// Extras added to a main property (an apartment, house or business space, not archived). Returns their ids.
export async function addExtras(actor: Actor, mainId: string, extras: NewExtra[]): Promise<string[]> {
  return db()
    .transaction()
    .execute(async (tx) => {
      const main = await lockProperty(tx, actor, mainId);
      if (!isMain(main)) throw new Refused("KU006");
      return insertExtras(tx, main, extras, await companyToday(tx, main.organization_id));
    });
}

// Some of a property's columns (a section of its Edit, its photo, its loan, Hide on "Finish setting up"). A new photo
// must have been stored; the one it replaces (or removes) goes.
export async function updateProperty(actor: Actor, id: string, values: PropertyValues): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const saved = await lockProperty(tx, actor, id);
      if (values.currency !== undefined && values.currency !== saved.currency && (await hasAmounts(tx, id))) throw new Refused("KU003");
      const newPhoto = values.photo_path !== undefined && values.photo_path !== saved.photo_path;
      if (newPhoto && values.photo_path && !(await tx.selectFrom("stored_file").select("path").where("path", "=", values.photo_path).executeTakeFirst())) throw new NoAccess();
      await tx.updateTable("property").set(toColumns(values)).where("id", "=", id).execute();
      if (newPhoto) await removeStoredFiles(tx, [saved.photo_path]);
      if (values.type !== undefined && values.type !== saved.type) {
        await checkUses(tx, id);
        await checkFit(tx, id);
      }
    });
}

// A property's whole use history, with its type when given, so a type and uses that only fit together change at once.
export async function saveUses(actor: Actor, id: string, history: UsePeriod[], type?: string): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      await lockProperty(tx, actor, id);
      if (type !== undefined) await tx.updateTable("property").set({ type }).where("id", "=", id).execute();
      await tx.deleteFrom("property_use").where("property_id", "=", id).execute();
      if (history.length > 0) {
        await tx
          .insertInto("property_use")
          .values(history.map((u) => ({ id: randomUUID(), property_id: id, use: u.use, valid_from: u.valid_from })))
          .execute();
      }
      await checkUses(tx, id);
      if (type !== undefined) await checkFit(tx, id);
    });
}

// Archive a property or bring it back. A main property takes along its extras archived with it (the same moment), never
// one archived (or sold) on its own before.
export async function setArchived(actor: Actor, id: string, archived: boolean): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const saved = await lockProperty(tx, actor, id);
      const at = archived ? new Date() : null;
      if ((saved.archived_at === null) === (at === null)) return; // already so: keeps the moment its extras share
      await tx.updateTable("property").set({ archived_at: at }).where("id", "=", id).execute();
      if (saved.main_property_id !== null) return;
      const before = saved.archived_at;
      await tx
        .updateTable("property")
        .set({ archived_at: at })
        .where("main_property_id", "=", id)
        .where((eb) => (before === null ? eb("archived_at", "is", null) : eb("archived_at", "=", before)))
        .execute();
    });
}

// Move a property to another active company the actor owns too; its extras and its reminders (and theirs) go along. An
// extra never moves on its own.
export async function moveProperty(actor: Actor, id: string, to: string): Promise<void> {
  await requireCompany(actor, to, "own");
  await db()
    .transaction()
    .execute(async (tx) => {
      const saved = await lockProperty(tx, actor, id);
      if (saved.main_property_id !== null) throw new Refused("KU006");
      const target = await tx.selectFrom("organization").select("archived_at").where("id", "=", to).executeTakeFirst();
      if (!target || target.archived_at !== null) throw new Refused("archivedCompany");
      const extras = (await tx.selectFrom("property").select("id").where("main_property_id", "=", id).execute()).map((e) => e.id);
      const moving = [id, ...extras];
      await tx.updateTable("property").set({ organization_id: to }).where("id", "in", moving).execute();
      await tx.updateTable("reminder").set({ organization_id: to }).where("property_id", "in", moving).execute();
    });
}

// Delete a property added by mistake: refused (Refused "inUse") when anything was recorded with it, or it is or was a
// main property with extras. Its starting utilities (no bills), their providers and their reminders, its uses and its
// links go with it.
export async function deleteProperty(actor: Actor, id: string): Promise<void> {
  try {
    await db()
      .transaction()
      .execute(async (tx) => {
        await lockProperty(tx, actor, id);
        const utilities = (await tx.selectFrom("utility").select("id").where("property_id", "=", id).execute()).map((u) => u.id);
        if (utilities.length > 0) {
          const providers = (await tx.selectFrom("provider").select("id").where("utility_id", "in", utilities).execute()).map((p) => p.id);
          if (providers.length > 0) {
            await deleteReminders(tx, (await tx.selectFrom("reminder").select("id").where("provider_id", "in", providers).execute()).map((r) => r.id));
            await tx.deleteFrom("provider").where("id", "in", providers).execute();
          }
          await tx.deleteFrom("utility").where("id", "in", utilities).execute();
        }
        await tx.deleteFrom("property_use").where("property_id", "=", id).execute();
        await tx.deleteFrom("property_link").where("property_id", "=", id).execute();
        const { photo_path } = await tx.selectFrom("property").select("photo_path").where("id", "=", id).executeTakeFirstOrThrow();
        await tx.deleteFrom("property").where("id", "=", id).execute();
        await removeStoredFiles(tx, [photo_path]);
      });
  } catch (error) {
    // 1451: a row still refers to it (a lease, a cost, a bill, a document, a reminder, an extra's link).
    if ((error as { errno?: number }).errno === 1451) throw new Refused("inUse");
    throw error;
  }
}

// The extra's row for Unlink, Sold or Link: locked, owned by the actor, and (linked) on its main property now or
// (unlinked) on its own; neither archived.
async function lockExtra(tx: Tx, actor: Actor, id: string, linked: boolean) {
  const extra = await lockProperty(tx, actor, id);
  if ((extra.main_property_id !== null) !== linked || extra.archived_at !== null || !EXTRA_TYPES.includes(extra.type)) throw new Refused("KU006");
  return extra;
}

// Unlink: from on the extra is a property of its own, with its use and address. What was recorded until then stays on
// the main property; its running costs and agreement there end, and its open reminders that belong to no cost, job or
// provider come along.
export async function unlinkExtra(actor: Actor, id: string, on: string, use: string, address: { street: string; postal_code: string | null; city: string; country: string }): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const extra = await lockExtra(tx, actor, id, true);
      const main = extra.main_property_id as string;
      await checkLinkDate(tx, extra, on);
      await addLink(tx, id, null, on);
      await useFrom(tx, id, use, on);
      await tx.updateTable("property").set(address).where("id", "=", id).execute();
      await endCosts(tx, main, id, on);
      await endExtraAgreement(tx, main, id, on);
      await tx
        .updateTable("reminder")
        .set({ property_id: id, extra_id: null })
        .where("property_id", "=", main)
        .where("extra_id", "=", id)
        .where("done_at", "is", null)
        .where("contract_id", "is", null)
        .where("maintenance_id", "is", null)
        .where("provider_id", "is", null)
        .execute();
      await checkUses(tx, id);
    });
}

// Sold (with its price, unless rented) or Stopped renting: the extra is archived from on; its running costs and
// agreement on the main property end.
export async function endExtra(actor: Actor, id: string, on: string, priceCents: number | null): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const extra = await lockExtra(tx, actor, id, true);
      const main = extra.main_property_id as string;
      await checkLinkDate(tx, extra, on);
      const price = extra.ownership === "rent" ? null : priceCents;
      await tx.updateTable("property").set({ sold_on: on, sale_price_cents: price, archived_at: new Date() }).where("id", "=", id).execute();
      await endCosts(tx, main, id, on);
      await endExtraAgreement(tx, main, id, on);
    });
}

// Link one you have: an extra on its own becomes the main property's from on; its own past stays its own and its own
// running costs end. Refused (KU009) while it has a lease or a rental agreement on or after on.
export async function linkExtra(actor: Actor, id: string, mainId: string, on: string): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const main = await lockProperty(tx, actor, mainId);
      const extra = await lockExtra(tx, actor, id, false);
      if (!isMain(main) || main.organization_id !== extra.organization_id) throw new Refused("KU006");
      await checkLinkDate(tx, extra, on);
      const runs = (table: "lease" | "home_lease") =>
        tx
          .selectFrom(table)
          .select("id")
          .where("property_id", "=", id)
          .where("cancelled_at", "is", null)
          .where((eb) => eb.or([eb("end_date", "is", null), eb("end_date", ">=", on)]))
          .executeTakeFirst();
      if ((await runs("lease")) || (await runs("home_lease"))) throw new Refused("KU009");
      await addLink(tx, id, mainId, on);
      await useFrom(tx, id, "not_in_use", on);
      await endCosts(tx, id, null, on);
      await checkUses(tx, id);
      await checkFit(tx, id);
    });
}

// The documents an unlinked extra may take along from its last main property (lib/extras.ts movingDocuments picks).
export async function extraDocuments(actor: Actor, mainId: string, extraId: string) {
  await requireRow(actor, "property", extraId, "own");
  return db()
    .selectFrom("document")
    .select(["id", "path", "property_id", "extra_id", "contract_id", "maintenance_id", "lease_id", "expense_id", "utility_id"])
    .where("property_id", "=", mainId)
    .where("extra_id", "=", extraId)
    .execute();
}

// One such document's record and its file moved to the extra: path is the same file name in the extra's folder. Only a document on the extra's last main property, marked with it and tied to nothing else, of an extra
// now on its own and not archived.
export async function moveExtraDocument(actor: Actor, documentId: string, path: string): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const doc = await tx.selectFrom("document").selectAll().where("id", "=", documentId).forUpdate().executeTakeFirst();
      if (!doc?.extra_id) throw new NoAccess();
      const extra = await lockExtra(tx, actor, doc.extra_id, false);
      const last = await tx
        .selectFrom("property_link")
        .select("main_property_id")
        .where("property_id", "=", extra.id)
        .where("main_property_id", "is not", null)
        .orderBy("valid_from", "desc")
        .limit(1)
        .executeTakeFirst();
      const slash = doc.path.indexOf("/");
      const tied = doc.contract_id || doc.maintenance_id || doc.lease_id || doc.expense_id || doc.utility_id;
      if (tied || doc.property_id !== last?.main_property_id || slash <= 0 || path !== `${extra.id}${doc.path.slice(slash)}`) throw new NoAccess();
      await moveStoredFile(tx, doc.path, path);
      await tx.updateTable("document").set({ property_id: extra.id, extra_id: null, path }).where("id", "=", doc.id).execute();
    });
}
