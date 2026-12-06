import { randomUUID } from "node:crypto";
import { db } from "../db/client.ts";
import { companiesFor, NoAccess, requireSomewhere, type Actor } from "./access.ts";

// Suppliers and contractors (the company table; Settings → Suppliers, Contractors), shared by all of kunfin's
// companies, as the Postgres version kept them: every member reads them, an editor of any company adds one, an owner
// of any company changes or removes one (one still in use can't be removed: its links refuse). Rows come back in the
// shape the pages read (times as ISO text).

export type SupplierRow = {
  id: string;
  name: string;
  category: string;
  website: string | null;
  catalog_key: string | null;
  trades: string[];
  street: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
};
export type ContactRow = { id: string; company_id: string; name: string; role: string | null; phone: string | null; email: string | null; is_main: boolean; created_at: string };
export type SupplierValues = Partial<Omit<SupplierRow, "id" | "created_at" | "archived_at">> & { name: string };

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const COLUMNS = ["id", "name", "category", "website", "catalog_key", "trades", "street", "postal_code", "city", "country", "notes", "archived_at", "created_at"] as const;
const shape = (r: { archived_at: Date | null; created_at: Date } & Omit<SupplierRow, "archived_at" | "created_at">): SupplierRow => ({
  ...r,
  archived_at: iso(r.archived_at),
  created_at: r.created_at.toISOString(),
});
const toColumns = (v: Partial<SupplierValues>) => {
  const { trades, ...rest } = v;
  return { ...rest, ...(trades !== undefined && { trades: JSON.stringify(trades) }) };
};

// Every supplier and contractor, by name (members only).
export async function listSuppliers(actor: Actor): Promise<SupplierRow[]> {
  await requireSomewhere(actor, "view");
  return (await db().selectFrom("company").select(COLUMNS).orderBy("name").execute()).map(shape);
}

// Contractors (category maintenance) with their contacts, by name; one by id (null when it isn't one).
export async function listContractors(actor: Actor): Promise<(SupplierRow & { company_contact: ContactRow[] })[]> {
  await requireSomewhere(actor, "view");
  const companies = (await db().selectFrom("company").select(COLUMNS).where("category", "=", "maintenance").orderBy("name").execute()).map(shape);
  const contacts = companies.length
    ? await db()
        .selectFrom("company_contact")
        .select(["id", "company_id", "name", "role", "phone", "email", "is_main", "created_at"])
        .where("company_id", "in", companies.map((c) => c.id))
        .orderBy("created_at")
        .execute()
    : [];
  return companies.map((c) => ({
    ...c,
    company_contact: contacts.filter((k) => k.company_id === c.id).map((k) => ({ ...k, created_at: k.created_at.toISOString() })),
  }));
}

export async function getContractor(actor: Actor, id: string) {
  return (await listContractors(actor)).find((c) => c.id === id) ?? null;
}

// A contractor's jobs in the companies the actor can see, latest first (removed ones left out), with their property's
// street and documents (newest first).
export async function contractorJobs(actor: Actor, companyId: string) {
  const visible = await companiesFor(actor, "view");
  if (visible.length === 0) return [];
  const jobs = await db()
    .selectFrom("maintenance")
    .innerJoin("property", "property.id", "maintenance.property_id")
    .select(["maintenance.id", "maintenance.done_on", "maintenance.work", "maintenance.cost_cents", "maintenance.currency", "maintenance.property_id", "property.street"])
    .where("maintenance.company_id", "=", companyId)
    .where("maintenance.removed_at", "is", null)
    .where("property.organization_id", "in", visible)
    .orderBy("maintenance.done_on", "desc")
    .execute();
  const documents = jobs.length
    ? await db().selectFrom("document").selectAll().where("maintenance_id", "in", jobs.map((j) => j.id)).orderBy("created_at", "desc").execute()
    : [];
  return jobs.map(({ street, ...job }) => ({
    ...job,
    property: { street },
    document: documents.filter((d) => d.maintenance_id === job.id).map((d) => ({ ...d, created_at: d.created_at.toISOString() })),
  }));
}

// Add a supplier (an editor of any company; a contractor needs an owner: the caller checks). Returns it.
export async function addSupplier(actor: Actor, values: SupplierValues): Promise<{ id: string; name: string; category: string }> {
  await requireSomewhere(actor, "edit");
  const id = randomUUID();
  const row = { category: "bills", ...toColumns(values), id, name: values.name };
  await db().insertInto("company").values(row).execute();
  return { id, name: values.name, category: row.category };
}

// Change a supplier or contractor (an owner of any company). category: only the one with that category, when given.
export async function updateSupplier(actor: Actor, id: string, values: Partial<SupplierValues>, category?: string): Promise<boolean> {
  await requireSomewhere(actor, "own");
  let query = db().updateTable("company").set(toColumns(values)).where("id", "=", id);
  if (category) query = query.where("category", "=", category);
  return Number((await query.executeTakeFirst()).numUpdatedRows) > 0;
}

export async function archiveSupplier(actor: Actor, id: string, archive: boolean, category?: string): Promise<void> {
  await requireSomewhere(actor, "own");
  let query = db().updateTable("company").set({ archived_at: archive ? new Date() : null }).where("id", "=", id);
  if (category) query = query.where("category", "=", category);
  await query.execute();
}

// Remove a supplier or contractor no cost or job uses (an owner of any company); its contacts go with it. false: it is
// still in use (or isn't one).
export async function removeSupplier(actor: Actor, id: string, category?: string): Promise<boolean> {
  await requireSomewhere(actor, "own");
  try {
    return await db()
      .transaction()
      .execute(async (tx) => {
        await tx.deleteFrom("company_contact").where("company_id", "=", id).execute();
        let query = tx.deleteFrom("company").where("id", "=", id);
        if (category) query = query.where("category", "=", category);
        if (Number((await query.executeTakeFirst()).numDeletedRows) === 0) throw new NoAccess();
        return true;
      });
  } catch {
    return false;
  }
}

export type ContactInput = { id?: string; name: string; role: string | null; phone: string | null; email: string | null; is_main: boolean };

// A contractor's contacts as the Edit left them (an owner of any company): ones left out go, the rest are saved in
// order, and one is the main contact (the first marked, else the first).
export async function saveContacts(actor: Actor, companyId: string, contacts: ContactInput[]): Promise<void> {
  await requireSomewhere(actor, "own");
  const main = Math.max(0, contacts.findIndex((c) => c.is_main));
  await db()
    .transaction()
    .execute(async (tx) => {
      const keep = contacts.flatMap((c) => (c.id ? [c.id] : []));
      let gone = tx.deleteFrom("company_contact").where("company_id", "=", companyId);
      if (keep.length) gone = gone.where("id", "not in", keep);
      await gone.execute();
      await tx.updateTable("company_contact").set({ is_main: false }).where("company_id", "=", companyId).execute();
      // New contacts are a millisecond apart, in the Edit's order: the list is ordered by when each was added, and
      // contacts saved in the same moment would otherwise come back in any order.
      const now = Date.now();
      for (const [i, c] of contacts.entries()) {
        const values = { name: c.name, role: c.role, phone: c.phone, email: c.email, is_main: i === main };
        if (c.id) await tx.updateTable("company_contact").set(values).where("id", "=", c.id).where("company_id", "=", companyId).execute();
        else await tx.insertInto("company_contact").values({ ...values, id: randomUUID(), company_id: companyId, created_at: new Date(now + i) }).execute();
      }
    });
}

// How many records use each supplier (fixed costs, expenses, jobs, providers), in the companies the actor can see:
// Settings → Suppliers' counts (one in use can't be removed).
export async function supplierUses(actor: Actor): Promise<Map<string, number>> {
  const visible = await companiesFor(actor, "view");
  const uses = new Map<string, number>();
  if (visible.length === 0) return uses;
  const add = (rows: { company_id: string | null }[]) => {
    for (const { company_id } of rows) if (company_id) uses.set(company_id, (uses.get(company_id) ?? 0) + 1);
  };
  const viaProperty = (table: "contract" | "expense" | "maintenance") =>
    db()
      .selectFrom(table)
      .innerJoin("property", "property.id", `${table}.property_id`)
      .select(`${table}.company_id as company_id`)
      .where(`${table}.company_id`, "is not", null)
      .where("property.organization_id", "in", visible)
      .execute();
  const [contracts, expenses, jobs, providers] = await Promise.all([
    viaProperty("contract"),
    viaProperty("expense"),
    viaProperty("maintenance"),
    db()
      .selectFrom("provider")
      .leftJoin("utility", "utility.id", "provider.utility_id")
      .leftJoin("contract", "contract.id", "provider.contract_id")
      .innerJoin("property", (join) => join.on((eb) => eb.or([eb("property.id", "=", eb.ref("utility.property_id")), eb("property.id", "=", eb.ref("contract.property_id"))])))
      .select("provider.company_id as company_id")
      .where("provider.company_id", "is not", null)
      .where("property.organization_id", "in", visible)
      .execute(),
  ]);
  for (const rows of [contracts, expenses, jobs, providers]) add(rows);
  return uses;
}
