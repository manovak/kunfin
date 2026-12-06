import { db } from "../db/client.ts";
import { companiesFor, companyOf, requireCompany, type Actor } from "./access.ts";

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
