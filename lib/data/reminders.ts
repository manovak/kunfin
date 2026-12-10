import { db } from "../db/client.ts";
import { companiesFor, NoAccess, requireCompany, requireRow, type Actor } from "./access.ts";
import { asRow } from "./rows.ts";

// Reminders, and the dates Needs attention, the calendar and the Done list are worked out from, in the companies the
// actor can see. A reminder comes with provider: { utility_id } (a contract reminder's utility, else a fixed cost's)
// and, open ones, contract: { last_month } (its fixed cost's end), as the pages read them.

type ReminderRow = Awaited<ReturnType<ReturnType<typeof reminderRows>["execute"]>>[number];
const reminderRows = (ids: string[]) => db().selectFrom("reminder").selectAll().where("organization_id", "in", ids);

async function withProvider(rows: ReminderRow[]) {
  const providerIds = [...new Set(rows.flatMap((r) => (r.provider_id ? [r.provider_id] : [])))];
  const providers = providerIds.length ? await db().selectFrom("provider").select(["id", "utility_id"]).where("id", "in", providerIds).execute() : [];
  const utilityOf = new Map(providers.map((p) => [p.id, p.utility_id]));
  return rows.map((r) => ({ ...asRow(r), provider: r.provider_id ? { utility_id: utilityOf.get(r.provider_id) ?? null } : null }));
}

// One open reminder (a done one is only reopened from the Done list), or null when there is none or it isn't the
// actor's to see.
export async function openReminder(actor: Actor, id: string) {
  try {
    await requireRow(actor, "reminder", id, "view");
  } catch (error) {
    if (error instanceof NoAccess) return null;
    throw error;
  }
  const row = await db().selectFrom("reminder").selectAll().where("id", "=", id).where("done_at", "is", null).executeTakeFirst();
  return row ? asRow(row) : null;
}

// Every open reminder (with its fixed cost's last month) and every running insurance policy with a renewal date (with
// its insurer's name).
export async function openDates(actor: Actor) {
  const companies = await companiesFor(actor, "view");
  if (companies.length === 0) return { reminders: [], policies: [] };
  const [reminders, policies] = await Promise.all([
    reminderRows(companies).where("done_at", "is", null).execute(),
    db()
      .selectFrom("contract")
      .innerJoin("property", "property.id", "contract.property_id")
      .leftJoin("company", "company.id", "contract.company_id")
      .select(["contract.id", "contract.property_id", "contract.renewal_date", "company.name as insurer"])
      .where("property.organization_id", "in", companies)
      .where("contract.kind", "=", "insurance")
      .where("contract.last_month", "is", null) // an ended one no longer renews
      .where("contract.renewal_date", "is not", null)
      .execute(),
  ]);
  const contractIds = [...new Set(reminders.flatMap((r) => (r.contract_id ? [r.contract_id] : [])))];
  const ends = contractIds.length ? await db().selectFrom("contract").select(["id", "last_month"]).where("id", "in", contractIds).execute() : [];
  const lastMonth = new Map(ends.map((c) => [c.id, c.last_month]));
  return {
    reminders: (await withProvider(reminders)).map((r) => ({ ...r, contract: r.contract_id ? { last_month: lastMonth.get(r.contract_id) ?? null } : null })),
    policies: policies.map(({ insurer, ...p }) => ({ ...p, company: insurer === null ? null : { name: insurer } })),
  };
}

// A company's done reminders: due between from and to (the calendar), or the latest by when they were done (limit,
// the Done list), each with who ticked it off (doneByName), or doneByFormer: by someone whose account was deleted since.
export async function doneReminders(actor: Actor, organizationId: string, which: { from: string; to: string } | { limit: number }) {
  await requireCompany(actor, organizationId, "view");
  let query = reminderRows([organizationId]).where("done_at", "is not", null);
  query = "limit" in which ? query.orderBy("done_at", "desc").limit(which.limit) : query.where("due_on", ">=", which.from).where("due_on", "<=", which.to);
  const rows = await withProvider(await query.execute());
  const doers = [...new Set(rows.flatMap((r) => (r.done_by ? [r.done_by] : [])))];
  const members = doers.length ? await db().selectFrom("member").select(["user_id", "display_name"]).where("user_id", "in", doers).execute() : [];
  const names = new Map(members.map((m) => [m.user_id, m.display_name]));
  return rows.map((r) => ({ ...r, doneByName: (r.done_by && names.get(r.done_by)) || null, doneByFormer: !!r.done_by && !names.has(r.done_by) }));
}

// The newest backup, when and who made it: administrators only (null for anyone else, and before the first).
export async function lastBackup(actor: Actor): Promise<{ created_at: string; created_by: string } | null> {
  const admin = await db().selectFrom("member").select("is_admin").where("user_id", "=", actor.userId).where("removed_at", "is", null).executeTakeFirst();
  if (!admin?.is_admin) return null;
  const row = await db().selectFrom("backup_log").select(["created_at", "created_by"]).orderBy("created_at", "desc").limit(1).executeTakeFirst();
  return row ? asRow(row) : null;
}

// The Dashboard's "Get started" steps, for a company the actor can see: whether its properties (propertyIds) have a
// lease or a home's rental agreement, a fixed cost (not insurance), whether someone else has a role in it, and (an
// administrator) whether a backup was made.
export async function startProgress(actor: Actor, organizationId: string, propertyIds: string[]) {
  await requireCompany(actor, organizationId, "view");
  const owned = propertyIds.length
    ? (await db().selectFrom("property").select("id").where("organization_id", "=", organizationId).where("id", "in", propertyIds).execute()).map((p) => p.id)
    : [];
  const some = owned.length > 0;
  const found = (row: unknown) => row !== undefined;
  const [lease, home, cost, others, backup] = await Promise.all([
    some && db().selectFrom("lease").select("id").where("property_id", "in", owned).limit(1).executeTakeFirst().then(found),
    some && db().selectFrom("home_lease").select("id").where("property_id", "in", owned).limit(1).executeTakeFirst().then(found),
    some && db().selectFrom("contract").select("id").where("property_id", "in", owned).where("kind", "<>", "insurance").limit(1).executeTakeFirst().then(found),
    db().selectFrom("membership").select("user_id").where("organization_id", "=", organizationId).where("user_id", "<>", actor.userId).limit(1).executeTakeFirst().then(found),
    lastBackup(actor).then((last) => last !== null),
  ]);
  return { lease: lease || home, cost, others, backup };
}
