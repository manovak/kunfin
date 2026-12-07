import { db } from "../db/client.ts";
import { NoAccess, requireRow, type Actor } from "./access.ts";
import { asRow } from "./rows.ts";

// A property's money records as the pages read them: fixed costs (with their amounts over time and who they are paid
// to), one-off costs, utilities (with their tenant bills and providers) and the maintenance log. Each read is one
// property's, and empty (or null) for a property the actor can't see. Paid to: the company's name (company).

async function canSee(actor: Actor, propertyId: string): Promise<boolean> {
  try {
    await requireRow(actor, "property", propertyId, "view");
    return true;
  } catch (error) {
    if (error instanceof NoAccess) return false;
    throw error;
  }
}

// The names of these companies (suppliers), to add as company: { name } to the rows that name one.
async function companyNames(ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const rows = wanted.length ? await db().selectFrom("company").select(["id", "name"]).where("id", "in", wanted).execute() : [];
  const names = new Map(rows.map((r) => [r.id, r.name]));
  return <R extends { company_id: string | null }>(row: R) => {
    const name = row.company_id ? names.get(row.company_id) : undefined;
    return { ...asRow(row), company: name === undefined ? null : { name } };
  };
}

// Who these utilities or fixed costs are paid to over time, oldest first.
async function providersOf(column: "utility_id" | "contract_id", ids: string[]) {
  if (ids.length === 0) return [];
  return db().selectFrom("provider").selectAll().where(column, "in", ids).orderBy("valid_from").execute();
}

// A property's fixed costs (oldest first, amounts by month) and one-off costs (newest first). contractId: only that
// fixed cost.
export async function costsOf(actor: Actor, propertyId: string, contractId?: string) {
  if (!(await canSee(actor, propertyId))) return { contracts: [], expenses: [] };
  let contractQuery = db().selectFrom("contract").selectAll().where("property_id", "=", propertyId).orderBy("created_at");
  if (contractId) contractQuery = contractQuery.where("id", "=", contractId);
  const [contracts, expenses] = await Promise.all([
    contractQuery.execute(),
    db().selectFrom("expense").selectAll().where("property_id", "=", propertyId).orderBy("spent_on", "desc").orderBy("created_at", "desc").execute(),
  ]);
  const ids = contracts.map((c) => c.id);
  const [amounts, providers] = await Promise.all([
    ids.length ? db().selectFrom("contract_amount").selectAll().where("contract_id", "in", ids).orderBy("valid_from").execute() : [],
    providersOf("contract_id", ids),
  ]);
  const named = await companyNames([...contracts, ...expenses, ...providers].map((r) => r.company_id));
  return {
    contracts: contracts.map((c) => ({
      ...named(c),
      contract_amount: amounts.filter((a) => a.contract_id === c.id).map(asRow),
      provider: providers.filter((p) => p.contract_id === c.id).map(named),
    })),
    expenses: expenses.map(named),
  };
}

// A property's utilities (oldest first) with all their bills, by month, and who they are paid to. utilityId: only that
// one.
export async function utilitiesOf(actor: Actor, propertyId: string, utilityId?: string) {
  if (!(await canSee(actor, propertyId))) return [];
  let query = db().selectFrom("utility").selectAll().where("property_id", "=", propertyId).orderBy("created_at");
  if (utilityId) query = query.where("id", "=", utilityId);
  const utilities = await query.execute();
  const ids = utilities.map((u) => u.id);
  const [bills, providers] = await Promise.all([
    ids.length ? db().selectFrom("tenant_bill").selectAll().where("utility_id", "in", ids).orderBy("month").execute() : [],
    providersOf("utility_id", ids),
  ]);
  const named = await companyNames(providers.map((p) => p.company_id));
  return utilities.map((u) => ({
    ...asRow(u),
    tenant_bill: bills.filter((b) => b.utility_id === u.id).map(asRow),
    provider: providers.filter((p) => p.utility_id === u.id).map(named),
  }));
}

// One tenant bill, only if its utility belongs to this property, with that utility's kind and name.
export async function tenantBillOf(actor: Actor, propertyId: string, billId: string) {
  if (!(await canSee(actor, propertyId))) return null;
  const row = await db()
    .selectFrom("tenant_bill")
    .innerJoin("utility", "utility.id", "tenant_bill.utility_id")
    .selectAll("tenant_bill")
    .select(["utility.property_id", "utility.kind", "utility.name"])
    .where("tenant_bill.id", "=", billId)
    .where("utility.property_id", "=", propertyId)
    .executeTakeFirst();
  if (!row) return null;
  const { property_id, kind, name, ...bill } = row;
  return { ...asRow(bill), utility: { property_id, kind, name } };
}

// A property's maintenance log, newest first, without removed entries (kept in the database, shown nowhere). entryId:
// only that one.
export async function maintenanceOf(actor: Actor, propertyId: string, entryId?: string) {
  if (!(await canSee(actor, propertyId))) return [];
  let query = db()
    .selectFrom("maintenance")
    .selectAll()
    .where("property_id", "=", propertyId)
    .where("removed_at", "is", null)
    .orderBy("done_on", "desc")
    .orderBy("created_at", "desc");
  if (entryId) query = query.where("id", "=", entryId);
  const entries = await query.execute();
  const named = await companyNames(entries.map((e) => e.company_id));
  return entries.map(named);
}

// The open reminders of a property's maintenance entries (Remind me next time), soonest first.
export async function maintenanceReminders(actor: Actor, propertyId: string) {
  if (!(await canSee(actor, propertyId))) return [];
  return db()
    .selectFrom("reminder")
    .select(["maintenance_id", "due_on"])
    .where("property_id", "=", propertyId)
    .where("maintenance_id", "is not", null)
    .where("done_at", "is", null)
    .orderBy("due_on")
    .execute();
}

// The companies a property already uses (its fixed costs and insurance, one-off costs, maintenance, and its utilities'
// and fixed costs' providers over time), listed first when picking one.
export async function companiesUsedBy(actor: Actor, propertyId: string): Promise<Set<string>> {
  if (!(await canSee(actor, propertyId))) return new Set();
  const own = (table: "contract" | "expense" | "maintenance") =>
    db().selectFrom(table).select("company_id").where("property_id", "=", propertyId).where("company_id", "is not", null).execute();
  const [contracts, expenses, jobs, providers] = await Promise.all([
    own("contract"),
    own("expense"),
    own("maintenance"),
    db()
      .selectFrom("provider")
      .leftJoin("utility", "utility.id", "provider.utility_id")
      .leftJoin("contract", "contract.id", "provider.contract_id")
      .select("provider.company_id")
      .where("provider.company_id", "is not", null)
      .where((eb) => eb.or([eb("utility.property_id", "=", propertyId), eb("contract.property_id", "=", propertyId)]))
      .execute(),
  ]);
  return new Set([...contracts, ...expenses, ...jobs, ...providers].flatMap((r) => (r.company_id ? [r.company_id] : [])));
}
