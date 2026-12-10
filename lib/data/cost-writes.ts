import { randomUUID } from "node:crypto";
import type { Insertable, Transaction, Updateable } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { companiesFor, NoAccess, Refused, requireRow, type Actor, type CompanyTable } from "./access.ts";
import { asRow } from "./rows.ts";

// Adding, changing and removing a property's money records and their reminders (Bills, Insurance, Tenant bills,
// Maintenance, a utility's or fixed cost's Paid to): owners and editors of the property's company, as the Postgres
// version allowed. Each call checks the role in the company of the row (or, for a new one, of the row it belongs to),
// and keeps the rules its triggers and policies kept:
// - an amount (a fixed cost's, a one-off cost, a tenant bill, a job's cost) is in the property's currency;
// - a row marked with an extra sits on a property that extra was linked to (KU007);
// - a new reminder belongs to its property's company and to who added it;
// - removing: a fixed cost takes its amounts, providers and reminders along, a utility its providers and their
//   reminders (one with tenant bills stays: "inUse"), a provider its reminders; a fixed cost's first amount stays
//   ("firstAmount"); a maintenance entry is never deleted, only marked removed ("kept").
// Tables and columns come from the code that calls this, never from a request.

export type RowTable = "contract" | "contract_amount" | "expense" | "utility" | "tenant_bill" | "provider" | "maintenance" | "reminder";
type Fixed = "id" | "currency" | "created_by" | "created_at" | "organization_id";
export type NewRow<T extends RowTable> = Omit<Insertable<DB[T]>, Fixed>;
// The row it belongs to (its property, cost or utility) can't change.
export type RowChange<T extends RowTable> = Omit<Updateable<DB[T]>, Fixed | "property_id" | "contract_id" | "utility_id">;
// Which rows: by id, or by what they belong to; open: a reminder not done.
export type Match = { id?: string; contract_id?: string; utility_id?: string; maintenance_id?: string; provider_id?: string; open?: boolean };

type Tx = Transaction<DB>;
type Loose = Record<string, unknown>;
const WITH_AMOUNT: RowTable[] = ["contract_amount", "expense", "tenant_bill", "maintenance"];
const WITH_EXTRA: RowTable[] = ["contract", "expense", "maintenance", "reminder"];

// The property a new row belongs to, after checking the actor may edit its company.
async function parentProperty(actor: Actor, table: RowTable, row: Loose): Promise<string> {
  const id = (column: string) => (typeof row[column] === "string" ? (row[column] as string) : null);
  const parent: [CompanyTable, string | null] =
    table === "contract_amount" ? ["contract", id("contract_id")]
    : table === "tenant_bill" ? ["utility", id("utility_id")]
    : table === "provider" ? (id("utility_id") ? ["utility", id("utility_id")] : ["contract", id("contract_id")])
    : ["property", id("property_id")];
  if (!parent[1]) throw new NoAccess();
  await requireRow(actor, parent[0], parent[1], "edit");
  if (parent[0] === "property") return parent[1];
  const owner = await db().selectFrom(parent[0] as "contract").select("property_id").where("id", "=", parent[1]).executeTakeFirstOrThrow();
  return owner.property_id;
}

// KU007: an extra marks a row only on a property it was linked to.
async function checkExtra(tx: Tx, propertyId: string, extraId: unknown): Promise<void> {
  if (typeof extraId !== "string") return;
  const linked = await tx.selectFrom("property_link").select("id").where("property_id", "=", extraId).where("main_property_id", "=", propertyId).executeTakeFirst();
  if (!linked) throw new Refused("KU007");
}

// Add a row; returns its id.
export async function addRow<T extends RowTable>(actor: Actor, table: T, values: NewRow<T>): Promise<string> {
  const row = values as Loose;
  const propertyId = await parentProperty(actor, table, row);
  return db()
    .transaction()
    .execute(async (tx) => {
      const property = await tx.selectFrom("property").select(["currency", "organization_id"]).where("id", "=", propertyId).forUpdate().executeTakeFirstOrThrow();
      if (WITH_EXTRA.includes(table)) await checkExtra(tx, propertyId, row.extra_id);
      const id = randomUUID();
      const extra: Loose = { id };
      if (WITH_AMOUNT.includes(table)) extra.currency = property.currency;
      if (table === "reminder") Object.assign(extra, { organization_id: property.organization_id, created_by: actor.userId, done_at: null, done_by: null, repeat_of: null });
      // The table is one of RowTable, named by the calling code.
      await tx.insertInto(table as "expense").values({ ...row, ...extra } as Insertable<DB["expense"]>).execute();
      return id;
    });
}

// The ids of the rows a match names, after checking the actor may edit each one's company.
async function matching(tx: Tx, actor: Actor, table: RowTable, match: Match): Promise<{ id: string; property_id: string | null }[]> {
  let query = tx.selectFrom(table as "reminder").select("id");
  for (const column of ["id", "contract_id", "utility_id", "maintenance_id", "provider_id"] as const) {
    const value = match[column];
    if (value !== undefined) query = query.where(column as "id", "=", value);
  }
  if (match.open) query = query.where("done_at", "is", null);
  const rows = await query.execute();
  const found: { id: string; property_id: string | null }[] = [];
  for (const { id } of rows) {
    await requireRow(actor, table, id, "edit");
    const owner = table === "contract_amount" || table === "tenant_bill" || table === "provider" ? null : await tx.selectFrom(table as "expense").select("property_id").where("id", "=", id).executeTakeFirst();
    found.push({ id, property_id: owner?.property_id ?? null });
  }
  return found;
}

// Change the rows a match names; returns how many.
export async function changeRows<T extends RowTable>(actor: Actor, table: T, match: Match, values: RowChange<T>): Promise<number> {
  return db()
    .transaction()
    .execute(async (tx) => {
      const rows = await matching(tx, actor, table, match);
      if (rows.length === 0) return 0;
      const change = values as Loose;
      if (WITH_EXTRA.includes(table) && change.extra_id) for (const row of rows) if (row.property_id) await checkExtra(tx, row.property_id, change.extra_id);
      await tx
        .updateTable(table as "expense")
        .set(change as Updateable<DB["expense"]>)
        .where("id", "in", rows.map((r) => r.id))
        .execute();
      return rows.length;
    });
}

async function removeReminders(tx: Tx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await tx.updateTable("reminder").set({ repeat_of: null }).where("repeat_of", "in", ids).execute();
  await tx.deleteFrom("reminder").where("id", "in", ids).execute();
}

const reminderIds = async (tx: Tx, column: "contract_id" | "provider_id", ids: string[]) =>
  ids.length ? (await tx.selectFrom("reminder").select("id").where(column, "in", ids).execute()).map((r) => r.id) : [];

async function removeProviders(tx: Tx, column: "contract_id" | "utility_id", parents: string[]): Promise<void> {
  const providers = (await tx.selectFrom("provider").select("id").where(column, "in", parents).execute()).map((p) => p.id);
  await removeReminders(tx, await reminderIds(tx, "provider_id", providers));
  if (providers.length) await tx.deleteFrom("provider").where("id", "in", providers).execute();
}

// Remove the rows a match names, with what goes along; returns how many.
export async function removeRows(actor: Actor, table: RowTable, match: Match): Promise<number> {
  if (table === "maintenance") throw new Refused("kept");
  try {
    return await db()
      .transaction()
      .execute(async (tx) => {
        const ids = (await matching(tx, actor, table, match)).map((r) => r.id);
        if (ids.length === 0) return 0;
        if (table === "contract_amount") {
          for (const id of ids) {
            const amount = await tx.selectFrom("contract_amount").select(["contract_id", "valid_from"]).where("id", "=", id).executeTakeFirstOrThrow();
            const first = await tx.selectFrom("contract_amount").select("valid_from").where("contract_id", "=", amount.contract_id).orderBy("valid_from").limit(1).executeTakeFirstOrThrow();
            if (amount.valid_from <= first.valid_from) throw new Refused("firstAmount");
          }
        }
        if (table === "contract") {
          await removeReminders(tx, await reminderIds(tx, "contract_id", ids));
          await removeProviders(tx, "contract_id", ids);
          await tx.deleteFrom("contract_amount").where("contract_id", "in", ids).execute();
        }
        if (table === "utility") await removeProviders(tx, "utility_id", ids);
        if (table === "provider") await removeReminders(tx, await reminderIds(tx, "provider_id", ids));
        if (table === "reminder") await removeReminders(tx, ids);
        else await tx.deleteFrom(table as "expense").where("id", "in", ids).execute();
        return ids.length;
      });
  } catch (error) {
    // 1451: a row still refers to it (a utility's tenant bills, an item's documents).
    if ((error as { errno?: number }).errno === 1451) throw new Refused("inUse");
    throw error;
  }
}

// Reminders tied to a property's records, in the companies the actor can see: a property's (property), these
// providers' (providers), or one maintenance entry's (maintenance); open: not done.
export async function remindersOf(actor: Actor, filter: { property?: string; providers?: string[]; maintenance?: string; withContract?: boolean; open?: boolean }) {
  const companies = await companiesFor(actor, "view");
  if (companies.length === 0 || filter.providers?.length === 0) return [];
  let query = db().selectFrom("reminder").selectAll().where("organization_id", "in", companies);
  if (filter.property) query = query.where("property_id", "=", filter.property);
  if (filter.providers) query = query.where("provider_id", "in", filter.providers);
  if (filter.maintenance) query = query.where("maintenance_id", "=", filter.maintenance);
  if (filter.withContract) query = query.where("contract_id", "is not", null);
  if (filter.open) query = query.where("done_at", "is", null);
  return (await query.orderBy("due_on").execute()).map(asRow);
}

// One provider period's utility or fixed cost, or null when there is none or it isn't the actor's to see.
export async function providerOwner(actor: Actor, providerId: string): Promise<{ utility_id: string | null; contract_id: string | null } | null> {
  try {
    await requireRow(actor, "provider", providerId, "view");
  } catch (error) {
    if (error instanceof NoAccess) return null;
    throw error;
  }
  return (await db().selectFrom("provider").select(["utility_id", "contract_id"]).where("id", "=", providerId).executeTakeFirst()) ?? null;
}
