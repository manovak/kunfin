import { db } from "../db/client.ts";
import { companiesFor, refuseInDemo, type Actor } from "./access.ts";

// The signed-in person's own member row: what lib/auth.ts reads on every request, the preferences they change in
// Settings → My account, and deleting their account. Everyone changes only their own row (actor.userId).

export type MemberRow = {
  display_name: string;
  locale: string;
  theme: string;
  display_currency: string;
  is_admin: boolean;
  getting_started_hidden_at: Date | null;
  motion: string;
  shortcuts: boolean;
};

// Their member row, or null when they aren't a member or were removed.
export async function memberRow(actor: Actor): Promise<MemberRow | null> {
  const row = await db()
    .selectFrom("member")
    .select(["display_name", "locale", "theme", "display_currency", "is_admin", "getting_started_hidden_at", "motion", "shortcuts"])
    .where("user_id", "=", actor.userId)
    .where("removed_at", "is", null)
    .executeTakeFirst();
  return row ?? null;
}

export type MyChange = Partial<{
  display_name: string;
  locale: string;
  theme: string;
  motion: string;
  shortcuts: boolean;
  display_currency: string;
  getting_started_hidden_at: Date;
}>;

// Save one or more of their own preferences (validated by the caller); the name goes to their login too.
export async function updateMe(actor: Actor, change: MyChange): Promise<void> {
  await db().transaction().execute(async (tx) => {
    await tx.updateTable("member").set(change).where("user_id", "=", actor.userId).execute();
    if (change.display_name !== undefined) {
      await tx.updateTable("auth_user").set({ name: change.display_name, updated_at: new Date() }).where("id", "=", actor.userId).execute();
    }
  });
}

// Their own role in each company they have one in (My account lists them).
export async function myRoles(actor: Actor): Promise<{ organization_id: string; role: string }[]> {
  return db().selectFrom("membership").select(["organization_id", "role"]).where("user_id", "=", actor.userId).execute();
}

// What they may do in at least one of their companies: Settings shows its tabs by it.
export async function reach(actor: Actor): Promise<{ owns: boolean; edits: boolean }> {
  const [owns, edits] = await Promise.all([companiesFor(actor, "own"), companiesFor(actor, "edit")]);
  return { owns: owns.length > 0, edits: edits.length > 0 };
}

// Why they can't delete their account yet: the last administrator, or a company's only owner (ids). kunfin keeps an
// administrator, and every company keeps an owner, so whoever is the last one hands it on first.
export async function deleteBlockers(actor: Actor, isAdmin: boolean): Promise<{ lastAdmin: boolean; aloneIn: string[] }> {
  let lastAdmin = false;
  if (isAdmin) {
    const other = await db().selectFrom("member").select("user_id").where("is_admin", "=", true).where("removed_at", "is", null).where("user_id", "<>", actor.userId).executeTakeFirst();
    lastAdmin = !other;
  }
  const mine = await db().selectFrom("membership").select("organization_id").where("user_id", "=", actor.userId).where("role", "=", "owner").execute();
  if (mine.length === 0) return { lastAdmin, aloneIn: [] };
  const ids = mine.map((m) => m.organization_id);
  const others = await db().selectFrom("membership").select("organization_id").where("role", "=", "owner").where("user_id", "<>", actor.userId).where("organization_id", "in", ids).execute();
  return { lastAdmin, aloneIn: ids.filter((id) => !others.some((o) => o.organization_id === id)) };
}

// Delete their account (once deleteBlockers allows it): their login with its sessions, their member row, their roles,
// calendar link and sign-in links; invites they sent stay, without them. What they added (reminders, documents) stays,
// shown as by a former member.
export async function deleteAccount(actor: Actor): Promise<void> {
  refuseInDemo();
  const id = actor.userId;
  await db().transaction().execute(async (tx) => {
    await tx.deleteFrom("membership").where("user_id", "=", id).execute();
    await tx.deleteFrom("calendar_feed").where("user_id", "=", id).execute();
    await tx.deleteFrom("sign_in_link").where("user_id", "=", id).execute();
    await tx.updateTable("invitation").set({ invited_by: null }).where("invited_by", "=", id).execute();
    await tx.deleteFrom("member").where("user_id", "=", id).execute();
    await tx.deleteFrom("auth_session").where("user_id", "=", id).execute();
    await tx.deleteFrom("auth_account").where("user_id", "=", id).execute();
    await tx.deleteFrom("auth_user").where("id", "=", id).execute();
  });
}
