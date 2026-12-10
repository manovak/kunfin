import { sql, type Kysely } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { companiesFor, NoAccess, requireCompany, requireRow, type Actor } from "./access.ts";
import { asRow } from "./rows.ts";

// Properties as the pages read them (docs/property-types-extras.md): a company's main properties and its extras, their
// use history and links, and which ones are in use. Every read is limited to the companies the actor can see.

const visibleCompanies = (actor: Actor) => companiesFor(actor, "view");

// A company's main properties (never an extra linked to one), by street.
export async function companyProperties(actor: Actor, organizationId: string) {
  await requireCompany(actor, organizationId, "view");
  const rows = await db().selectFrom("property").selectAll().where("organization_id", "=", organizationId).where("main_property_id", "is", null).orderBy("street").execute();
  return rows.map(asRow);
}

// A company's extras, archived ones too, by name.
export async function companyExtras(actor: Actor, organizationId: string) {
  await requireCompany(actor, organizationId, "view");
  const rows = await db().selectFrom("property").selectAll().where("organization_id", "=", organizationId).where("main_property_id", "is not", null).orderBy("name").execute();
  return rows.map(asRow);
}

// One property, or null when there is none or it isn't the actor's to see.
export async function findProperty(actor: Actor, id: string) {
  try {
    await requireRow(actor, "property", id, "view");
  } catch (error) {
    if (error instanceof NoAccess) return null;
    throw error;
  }
  const row = await db().selectFrom("property").selectAll().where("id", "=", id).executeTakeFirst();
  return row ? asRow(row) : null;
}

// An extra's link history: which main property it belonged to, from when.
export async function propertyLinks(actor: Actor, propertyId: string): Promise<{ main_property_id: string | null; valid_from: string }[]> {
  await requireRow(actor, "property", propertyId, "view");
  return db().selectFrom("property_link").select(["main_property_id", "valid_from"]).where("property_id", "=", propertyId).execute();
}

// The active main properties of every company the actor can see, by street (Settings → Calendar, Notifications).
export async function activeMainProperties(actor: Actor) {
  const ids = await visibleCompanies(actor);
  if (ids.length === 0) return [];
  return db()
    .selectFrom("property")
    .select(["id", "organization_id", "street", "type"])
    .where("organization_id", "in", ids)
    .where("archived_at", "is", null)
    .where("main_property_id", "is", null)
    .orderBy("street")
    .execute();
}

// Every visible property's use history, by date.
export async function propertyUses(actor: Actor): Promise<{ property_id: string; use: string; valid_from: string }[]> {
  const ids = await visibleCompanies(actor);
  if (ids.length === 0) return [];
  return db()
    .selectFrom("property_use")
    .innerJoin("property", "property.id", "property_use.property_id")
    .select(["property_use.property_id", "property_use.use", "property_use.valid_from"])
    .where("property.organization_id", "in", ids)
    .orderBy("property_use.valid_from")
    .execute();
}

// Properties with a lease running on a day (the sidebar's dots). A cancelled lease never runs.
export async function rentedPropertyIds(actor: Actor, today: string): Promise<Set<string>> {
  const ids = await visibleCompanies(actor);
  if (ids.length === 0) return new Set();
  const rows = await db()
    .selectFrom("lease")
    .innerJoin("property", "property.id", "lease.property_id")
    .select("lease.property_id")
    .where("property.organization_id", "in", ids)
    .where("lease.cancelled_at", "is", null)
    .where("lease.start_date", "<=", today)
    .where((eb) => eb.or([eb("lease.end_date", "is", null), eb("lease.end_date", ">=", today)]))
    .execute();
  return new Set(rows.map((r) => r.property_id));
}

// The visible properties among the ids fixed queries pick (a property column, an extra's, a link's main property).
async function visibleAmong(actor: Actor, queries: string[]): Promise<Set<string>> {
  const companies = await visibleCompanies(actor);
  if (companies.length === 0) return new Set();
  // sql.raw is safe here: the queries are the constants below, never a value from a request.
  const { rows } = await sql<{ id: string }>`select distinct p.id from property p join (${sql.raw(queries.join(" union "))}) used on used.id = p.id where p.organization_id in (${sql.join(companies)})`.execute(db());
  return new Set(rows.map((r) => r.id));
}

const own = (tables: string[]) => tables.map((t) => `select property_id as id from ${t}`);
const BILLED = "select u.property_id as id from utility u join tenant_bill b on b.utility_id = u.id";

// Properties that can't be deleted, only archived: a lease, fixed cost, one-off cost, document, job, tenant bill, home's
// rental agreement, booking or reminder of its own (utilities without bills go along with a property added by
// mistake); a main property with extras, now or before; an extra a cost, document, job, reminder or agreement is
// marked with.
export const usedPropertyIds = (actor: Actor) =>
  visibleAmong(actor, [
    ...own(["lease", "contract", "expense", "document", "maintenance", "home_lease", "booking", "reminder"]),
    BILLED,
    ...["contract", "expense", "document", "maintenance", "reminder", "home_lease"].map((t) => `select extra_id as id from ${t}`),
    "select main_property_id as id from property_link",
  ]);

// Properties whose currency is fixed: a lease, fixed cost or insurance, one-off cost, home's rental agreement, booking,
// maintenance cost or tenant bill.
const WITH_AMOUNTS = [...own(["lease", "contract", "expense", "home_lease", "booking"]), "select property_id as id from maintenance where cost_cents is not null", BILLED];
export const propertyIdsWithAmounts = (actor: Actor) => visibleAmong(actor, WITH_AMOUNTS);

// Whether one property's currency is fixed, read in a writer's transaction (KU003).
export async function hasAmounts(ex: Kysely<DB>, propertyId: string): Promise<boolean> {
  const { rows } = await sql`select 1 from (${sql.raw(WITH_AMOUNTS.join(" union "))}) used where used.id = ${propertyId} limit 1`.execute(ex);
  return rows.length > 0;
}

// A new copy that is still empty (no property, supplier or reminder yet): only then can a backup be restored into it,
// so a restore never replaces data.
export async function isEmptyCopy(): Promise<boolean> {
  const [property, company, reminder] = await Promise.all([
    db().selectFrom("property").select("id").limit(1).executeTakeFirst(),
    db().selectFrom("company").select("id").limit(1).executeTakeFirst(),
    db().selectFrom("reminder").select("id").limit(1).executeTakeFirst(),
  ]);
  return !property && !company && !reminder;
}
