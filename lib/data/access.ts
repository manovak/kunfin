import { db } from "../db/client.ts";
import { isDemo } from "../demo.ts";

// The one door to the data (docs/security.md, Access). MySQL has no row-level rules, so every read and write of a
// company's data goes through lib/data/, and every function there asks this file first: who is acting, which company
// the row belongs to, and whether their role there allows it. A lint rule keeps the database client out of every
// other folder.
//
// The rules are the ones the Postgres version kept (company_role, can_view, can_edit, can_own):
// - an administrator is an owner in every company;
// - anyone else has the role their membership gives them in that company (owner, editor or viewer), or none;
// - a removed person has no role anywhere;
// - view needs any role, edit an owner or editor, own an owner.
// Which need each action has (a viewer reads, an editor adds a reminder, an owner changes a lease) is decided where
// the action lives, in lib/data.

// The signed-in person (from their session).
export type Actor = { userId: string };
export type Role = "owner" | "editor" | "viewer";
export type Need = "view" | "edit" | "own";

// One error for "no such row" and "not yours", so an id from another company tells nothing about it.
export class NoAccess extends Error {
  constructor() {
    super("Not found");
    this.name = "NoAccess";
  }
}

// A rule of kunfin's data refused a change, with the code the Postgres version raised (KU001…), so a form can say why.
export class Refused extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`Refused: ${code}`);
    this.name = "Refused";
    this.code = code;
  }
}

// The demo (DEMO_MODE=1, lib/demo.ts) switches off account changes, people, restore and file uploads: refused here
// ("demo"), whatever a page sends; the screens show those buttons locked.
export function refuseInDemo(): void {
  if (isDemo()) throw new Refused("demo");
}

export function allows(role: Role | null, need: Need): boolean {
  if (!role) return false;
  if (need === "view") return true;
  if (need === "edit") return role === "owner" || role === "editor";
  return role === "owner";
}

// The actor as a member: null when they aren't one, or were removed.
async function memberOf(actor: Actor) {
  const member = await db().selectFrom("member").select(["user_id", "is_admin"]).where("user_id", "=", actor.userId).where("removed_at", "is", null).executeTakeFirst();
  return member ?? null;
}

// The actor's role in a company, or null.
export async function roleIn(actor: Actor, organizationId: string): Promise<Role | null> {
  const member = await memberOf(actor);
  if (!member) return null;
  if (member.is_admin) {
    const company = await db().selectFrom("organization").select("id").where("id", "=", organizationId).executeTakeFirst();
    return company ? "owner" : null;
  }
  const membership = await db()
    .selectFrom("membership")
    .select("role")
    .where("organization_id", "=", organizationId)
    .where("user_id", "=", actor.userId)
    .executeTakeFirst();
  return (membership?.role as Role | undefined) ?? null;
}

// Throws NoAccess unless the actor's role in the company allows the need; returns the role.
export async function requireCompany(actor: Actor, organizationId: string, need: Need): Promise<Role> {
  const role = await roleIn(actor, organizationId);
  if (!allows(role, need)) throw new NoAccess();
  return role as Role;
}

// The companies where the actor's role allows the need, for lists across companies (an administrator: every one).
export async function companiesFor(actor: Actor, need: Need = "view"): Promise<string[]> {
  const member = await memberOf(actor);
  if (!member) return [];
  if (member.is_admin) return (await db().selectFrom("organization").select("id").execute()).map((row) => row.id);
  const roles = need === "view" ? ["owner", "editor", "viewer"] : need === "edit" ? ["owner", "editor"] : ["owner"];
  const rows = await db().selectFrom("membership").select("organization_id").where("user_id", "=", actor.userId).where("role", "in", roles).execute();
  return rows.map((row) => row.organization_id);
}

// Suppliers and contractors are shared by every company: an editor anywhere adds one, an owner anywhere changes or
// removes one, every member reads them.
export async function requireSomewhere(actor: Actor, need: Need): Promise<void> {
  if ((await companiesFor(actor, need)).length === 0) throw new NoAccess();
}

// How a row reaches its company: its own organization_id, or a column pointing at the row it belongs to (the first
// one that is set). Tables that belong to no single company (suppliers, people, invites, rates) aren't here.
type Parent = { column: string; table: string }; // table: another key of PATHS
const PATHS = {
  organization: "self",
  property: "organization_id",
  reminder: "organization_id",
  lease: [{ column: "property_id", table: "property" }],
  booking: [{ column: "property_id", table: "property" }],
  contract: [{ column: "property_id", table: "property" }],
  expense: [{ column: "property_id", table: "property" }],
  utility: [{ column: "property_id", table: "property" }],
  maintenance: [{ column: "property_id", table: "property" }],
  document: [{ column: "property_id", table: "property" }],
  property_use: [{ column: "property_id", table: "property" }],
  property_link: [{ column: "property_id", table: "property" }],
  home_lease: [{ column: "property_id", table: "property" }],
  tenant: [{ column: "lease_id", table: "lease" }],
  rent_period: [{ column: "lease_id", table: "lease" }],
  contract_amount: [{ column: "contract_id", table: "contract" }],
  tenant_bill: [{ column: "utility_id", table: "utility" }],
  home_rent: [{ column: "home_lease_id", table: "home_lease" }],
  home_lease_contact: [{ column: "home_lease_id", table: "home_lease" }],
  rent_payment: [
    { column: "lease_id", table: "lease" },
    { column: "home_lease_id", table: "home_lease" },
  ],
  provider: [
    { column: "utility_id", table: "utility" },
    { column: "contract_id", table: "contract" },
  ],
} satisfies Record<string, "self" | "organization_id" | Parent[]>;
export type CompanyTable = keyof typeof PATHS;

// The company a row belongs to, or null when there is no such row. Table and column names come from PATHS only.
export async function companyOf(table: CompanyTable, id: string): Promise<string | null> {
  const path: "self" | "organization_id" | readonly Parent[] = PATHS[table];
  if (path === "self") {
    const row = await db().selectFrom("organization").select("id").where("id", "=", id).executeTakeFirst();
    return row?.id ?? null;
  }
  const columns = path === "organization_id" ? ["organization_id"] : path.map((parent) => parent.column);
  // A dynamic table is fine here: it is one of PATHS' keys, never a value from a request.
  const row = (await db()
    .selectFrom(table as "lease")
    .select(columns as "property_id"[])
    .where("id", "=", id)
    .executeTakeFirst()) as Record<string, string | null> | undefined;
  if (!row) return null;
  if (path === "organization_id") return row.organization_id ?? null;
  const parent = path.find((candidate) => row[candidate.column]);
  return parent ? companyOf(parent.table as CompanyTable, row[parent.column] as string) : null;
}

// For an action on one row, given its id (from a form or an address): loads the row's company and checks the actor's
// role there. Throws NoAccess for a row that doesn't exist and for one the actor may not touch; returns the company.
// The company in the address is never enough: always ask with the row.
export async function requireRow(actor: Actor, table: CompanyTable, id: string, need: Need): Promise<string> {
  const organizationId = await companyOf(table, id);
  if (!organizationId) throw new NoAccess();
  await requireCompany(actor, organizationId, need);
  return organizationId;
}

// What only administrators do across every company (Settings → Backup & Export: storage, exports, people's data).
export async function requireAdmin(actor: Actor): Promise<void> {
  if (!(await memberOf(actor))?.is_admin) throw new NoAccess();
}
