import { randomUUID } from "node:crypto";
import { db } from "../db/client.ts";
import { companiesFor, companyOf, NoAccess, requireCompany, roleIn, type Actor } from "./access.ts";
import { removeStoredFiles } from "./files.ts";

// The companies someone may see (lib/organization.ts, proxy.ts): their own (every one for an administrator).

export type CompanyRow = {
  id: string;
  name: string | null;
  slug: string;
  logo_path: string | null;
  time_zone: string | null;
  created_at: string;
  archived_at: string | null;
};

// The actor's companies, archived ones too, unsorted.
export async function listCompanies(actor: Actor): Promise<CompanyRow[]> {
  const ids = await companiesFor(actor, "view");
  if (ids.length === 0) return [];
  const rows = await db()
    .selectFrom("organization")
    .select(["id", "name", "slug", "logo_path", "time_zone", "created_at", "archived_at"])
    .where("id", "in", ids)
    .execute();
  return rows.map((row) => ({ ...row, created_at: row.created_at.toISOString(), archived_at: row.archived_at?.toISOString() ?? null }));
}

// The companies the actor owns (an administrator: every one).
export async function ownedCompanyIds(actor: Actor): Promise<string[]> {
  return companiesFor(actor, "own");
}

// The company of a property the actor may see, or null.
export async function propertyCompanyId(actor: Actor, propertyId: string): Promise<string | null> {
  const organizationId = await companyOf("property", propertyId);
  if (!organizationId) return null;
  try {
    await requireCompany(actor, organizationId, "view");
    return organizationId;
  } catch {
    return null;
  }
}

// The company the actor used last (member.last_company_id), or null.
export async function lastCompanyId(actor: Actor): Promise<string | null> {
  const row = await db().selectFrom("member").select("last_company_id").where("user_id", "=", actor.userId).executeTakeFirst();
  return row?.last_company_id ?? null;
}

// Remember the company whose page the actor opened; false when it isn't one of theirs.
export async function rememberCompany(actor: Actor, slug: string): Promise<boolean> {
  const company = (await listCompanies(actor)).find((c) => c.slug === slug);
  if (!company) return false;
  await db().updateTable("member").set({ last_company_id: company.id }).where("user_id", "=", actor.userId).execute();
  return true;
}

// Managing the companies themselves (Settings → Companies), with the rules the Postgres version kept
// (organization_limit, remove_company): administrators make, archive and remove companies, at most 5 and always one
// active; owners of a company (and administrators) change its name and time zone.
export type CompanyChangeError = "notAllowed" | "full" | "lastCompany" | "hasProperties" | "failed";
const MAX_COMPANIES = 5;

async function isAdmin(actor: Actor): Promise<boolean> {
  const row = await db().selectFrom("member").select("is_admin").where("user_id", "=", actor.userId).where("removed_at", "is", null).executeTakeFirst();
  return Boolean(row?.is_admin);
}

// A new company (administrators), in the given time zone; its address comes from its name (a number added when taken).
export async function createCompany(actor: Actor, name: string, timeZone: string): Promise<{ error?: CompanyChangeError }> {
  if (!(await isAdmin(actor))) return { error: "notAllowed" };
  const { companySlug } = await import("./setup.ts");
  return db()
    .transaction()
    .execute(async (tx) => {
      const all = await tx.selectFrom("organization").select("slug").forUpdate().execute();
      if (all.length >= MAX_COMPANIES) return { error: "full" as const };
      const base = companySlug(name);
      let slug = base;
      for (let n = 2; all.some((o) => o.slug === slug); n++) slug = `${base}-${n}`;
      await tx.insertInto("organization").values({ id: randomUUID(), name, slug, time_zone: timeZone }).execute();
      return {};
    });
}

// A company's name, time zone and logo (owners of it). logo: undefined keeps it, null removes it; a new one must have
// been stored, and the one it replaces goes. Returns the logo it replaced.
export async function saveCompanySettings(actor: Actor, organizationId: string, values: { name: string; time_zone: string; logo_path?: string | null }): Promise<{ error?: CompanyChangeError; oldLogo?: string | null }> {
  if ((await roleIn(actor, organizationId)) !== "owner") return { error: "notAllowed" };
  return db()
    .transaction()
    .execute(async (tx) => {
      const before = await tx.selectFrom("organization").select("logo_path").where("id", "=", organizationId).forUpdate().executeTakeFirst();
      const replaced = values.logo_path !== undefined && before?.logo_path !== values.logo_path;
      if (replaced && values.logo_path && !(await tx.selectFrom("stored_file").select("path").where("path", "=", values.logo_path).executeTakeFirst())) throw new NoAccess();
      await tx.updateTable("organization").set(values).where("id", "=", organizationId).execute();
      const oldLogo = replaced ? (before?.logo_path ?? null) : null;
      await removeStoredFiles(tx, [oldLogo]);
      return { oldLogo };
    });
}

// Archive a company, or bring it back (administrators); one company always stays active.
export async function archiveCompany(actor: Actor, organizationId: string, archive: boolean): Promise<{ error?: CompanyChangeError }> {
  if (!(await isAdmin(actor))) return { error: "notAllowed" };
  if (archive) {
    const others = await db().selectFrom("organization").select("id").where("archived_at", "is", null).where("id", "<>", organizationId).executeTakeFirst();
    if (!others) return { error: "lastCompany" };
  }
  await db().updateTable("organization").set({ archived_at: archive ? new Date() : null }).where("id", "=", organizationId).execute();
  return {};
}

// Remove a company without properties (administrators); its company-wide reminders and its roles go with it, and it
// is no one's last-used company, and its logo's file goes. Returns that logo's path.
export async function deleteCompany(actor: Actor, organizationId: string): Promise<{ error?: CompanyChangeError; oldLogo?: string | null }> {
  if (!(await isAdmin(actor))) return { error: "notAllowed" };
  const others = await db().selectFrom("organization").select("id").where("id", "<>", organizationId).where("archived_at", "is", null).executeTakeFirst();
  if (!others) return { error: "lastCompany" };
  const property = await db().selectFrom("property").select("id").where("organization_id", "=", organizationId).executeTakeFirst();
  if (property) return { error: "hasProperties" };
  const before = await db().selectFrom("organization").select("logo_path").where("id", "=", organizationId).executeTakeFirst();
  if (!before) return { error: "failed" };
  await db()
    .transaction()
    .execute(async (tx) => {
      await tx.updateTable("reminder").set({ repeat_of: null }).where("organization_id", "=", organizationId).execute();
      await tx.deleteFrom("reminder").where("organization_id", "=", organizationId).execute();
      await tx.deleteFrom("membership").where("organization_id", "=", organizationId).execute();
      await tx.updateTable("member").set({ last_company_id: null }).where("last_company_id", "=", organizationId).execute();
      await tx.deleteFrom("organization").where("id", "=", organizationId).execute();
      await removeStoredFiles(tx, [before.logo_path]);
    });
  return { oldLogo: before.logo_path };
}

// What Settings → Companies counts per company the actor can see: its properties (archived and extras too), its
// company-wide reminders (no property) and its people's roles.
export async function companiesOverview(actor: Actor) {
  const ids = await companiesFor(actor, "view");
  if (ids.length === 0) return { properties: [], reminders: [], roles: [] };
  const [properties, reminders, roles] = await Promise.all([
    db().selectFrom("property").select(["organization_id", "archived_at", "main_property_id"]).where("organization_id", "in", ids).execute(),
    db().selectFrom("reminder").select("organization_id").where("property_id", "is", null).where("organization_id", "in", ids).execute(),
    db().selectFrom("membership").select(["organization_id", "user_id", "role"]).where("organization_id", "in", ids).execute(),
  ]);
  return { properties: properties.map((p) => ({ ...p, archived_at: p.archived_at?.toISOString() ?? null })), reminders, roles };
}

// Where the actor's properties are (country, postal code, town), in all their companies: the suppliers directory's
// countries and regions to show first.
export async function propertyPlaces(actor: Actor): Promise<{ country: string; postal_code: string | null; city: string | null }[]> {
  const ids = await companiesFor(actor, "view");
  if (ids.length === 0) return [];
  return db().selectFrom("property").select(["country", "postal_code", "city"]).where("organization_id", "in", ids).execute();
}
