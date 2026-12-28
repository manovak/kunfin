import { randomUUID } from "node:crypto";
import { db } from "../db/client.ts";
import { companiesFor, refuseInDemo, roleIn, type Actor, type Role } from "./access.ts";
import { createLogin, deleteLogin, passwordIsRight, tokenHash, turnOffTwoStepFor } from "./auth.ts";

// People (Settings → Members, /join): who is in kunfin, their roles, invites and sign-in links. The rules the Postgres
// version kept (create_invitation, set_admin, remove_member, membership_rules): owners invite to and give roles in the
// companies they own; only an administrator makes administrators, removes people, makes sign-in links and lowers or
// removes another owner; kunfin keeps an administrator.

const ROLES = ["owner", "editor", "viewer"] as const;
const isRole = (value: unknown): value is Role => typeof value === "string" && (ROLES as readonly string[]).includes(value);
const INVITE_DAYS = 7;
const SIGN_IN_LINK_HOURS = 24;

export type PeopleError = "notAllowed" | "lastAdmin" | "failed";
type Result = { error?: PeopleError };
export type InviteRole = { organization_id: string; role: Role };

async function isAdmin(actor: Actor): Promise<boolean> {
  const row = await db().selectFrom("member").select("is_admin").where("user_id", "=", actor.userId).where("removed_at", "is", null).executeTakeFirst();
  return Boolean(row?.is_admin);
}

async function anotherAdmin(userId: string): Promise<boolean> {
  const row = await db().selectFrom("member").select("user_id").where("is_admin", "=", true).where("removed_at", "is", null).where("user_id", "<>", userId).executeTakeFirst();
  return Boolean(row);
}

// The roles of an invite (json), as kunfin wrote them.
export function inviteRoles(raw: unknown): InviteRole[] {
  return Array.isArray(raw)
    ? raw.flatMap((r) => (r && typeof r === "object" && typeof r.organization_id === "string" && isRole(r.role) ? [{ organization_id: r.organization_id, role: r.role }] : []))
    : [];
}

// two_step: whether their sign-in asks for a code (an administrator can turn it off in their Edit).
export type DirectoryRow = { user_id: string; display_name: string; email: string; is_admin: boolean; two_step: boolean; last_active: Date | null };

// The people an owner sees in Members: an administrator sees everyone; an owner sees the administrators, themselves
// and whoever has a role in a company they own. Nobody for someone who owns no company. Administrators first, by name.
export async function directory(actor: Actor): Promise<DirectoryRow[]> {
  const owned = await companiesFor(actor, "own");
  if (owned.length === 0) return [];
  const admin = await isAdmin(actor);
  const rows = await db()
    .selectFrom("member")
    .innerJoin("auth_user", "auth_user.id", "member.user_id")
    .select(["member.user_id", "member.display_name", "auth_user.email", "member.is_admin", "auth_user.two_factor_enabled as two_step"])
    .where("member.removed_at", "is", null)
    .orderBy("member.is_admin", "desc")
    .orderBy("member.display_name")
    .execute();
  const inOwned = new Set((await db().selectFrom("membership").select("user_id").where("organization_id", "in", owned).execute()).map((r) => r.user_id));
  const seen = rows.filter((r) => admin || r.is_admin || r.user_id === actor.userId || inOwned.has(r.user_id));
  const ids = seen.map((r) => r.user_id);
  const active = ids.length
    ? await db().selectFrom("auth_session").select("user_id").select((eb) => eb.fn.max("updated_at").as("last")).where("user_id", "in", ids).groupBy("user_id").execute()
    : [];
  return seen.map((r) => ({ ...r, two_step: Boolean(r.two_step), last_active: (active.find((a) => a.user_id === r.user_id)?.last as Date | undefined) ?? null }));
}

// The roles in the companies the actor owns (Members' grid).
export async function rolesInOwned(actor: Actor): Promise<{ organization_id: string; user_id: string; role: string }[]> {
  const owned = await companiesFor(actor, "own");
  if (owned.length === 0) return [];
  return db().selectFrom("membership").select(["organization_id", "user_id", "role"]).where("organization_id", "in", owned).execute();
}

// A person's role in a company, or "" to take their access there away. Owners of that company (and administrators);
// lowering or removing another owner is for administrators.
export async function setRole(actor: Actor, organizationId: string, userId: string, role: Role | ""): Promise<Result> {
  refuseInDemo();
  if ((await roleIn(actor, organizationId)) !== "owner") return { error: "notAllowed" };
  const target = await db().selectFrom("member").select("user_id").where("user_id", "=", userId).where("removed_at", "is", null).executeTakeFirst();
  if (!target) return { error: "failed" };
  const current = await db().selectFrom("membership").select("role").where("organization_id", "=", organizationId).where("user_id", "=", userId).executeTakeFirst();
  if (current?.role === "owner" && role !== "owner" && userId !== actor.userId && !(await isAdmin(actor))) return { error: "notAllowed" };
  if (role === "") await db().deleteFrom("membership").where("organization_id", "=", organizationId).where("user_id", "=", userId).execute();
  else if (current) await db().updateTable("membership").set({ role }).where("organization_id", "=", organizationId).where("user_id", "=", userId).execute();
  else await db().insertInto("membership").values({ organization_id: organizationId, user_id: userId, role }).execute();
  return {};
}

// Make someone an administrator or take it back (administrators only; kunfin keeps one).
export async function setAdmin(actor: Actor, userId: string, admin: boolean): Promise<Result> {
  refuseInDemo();
  if (!(await isAdmin(actor))) return { error: "notAllowed" };
  if (!admin && !(await anotherAdmin(userId))) return { error: "lastAdmin" };
  await db().updateTable("member").set({ is_admin: admin }).where("user_id", "=", userId).where("removed_at", "is", null).execute();
  return {};
}

// Remove someone from kunfin (administrators, never themselves): their roles go, they are signed out everywhere, their
// name stays on what they did.
export async function removeMember(actor: Actor, userId: string): Promise<Result> {
  refuseInDemo();
  if (!(await isAdmin(actor)) || userId === actor.userId) return { error: "notAllowed" };
  const target = await db().selectFrom("member").select("is_admin").where("user_id", "=", userId).executeTakeFirst();
  if (!target) return { error: "failed" };
  if (target.is_admin && !(await anotherAdmin(userId))) return { error: "lastAdmin" };
  await db()
    .transaction()
    .execute(async (tx) => {
      await tx.deleteFrom("membership").where("user_id", "=", userId).execute();
      await tx.updateTable("member").set({ removed_at: new Date(), is_admin: false }).where("user_id", "=", userId).execute();
      await tx.deleteFrom("auth_session").where("user_id", "=", userId).execute();
    });
  return {};
}

export type OpenInviteRow = { id: string; email: string; is_admin: boolean; roles: InviteRole[]; invited_by: string | null; created_at: Date; expires_at: Date };

// The open invites the actor may see: every one for an administrator, else those to a company they own.
export async function openInvites(actor: Actor): Promise<OpenInviteRow[]> {
  const owned = new Set(await companiesFor(actor, "own"));
  if (owned.size === 0) return [];
  const admin = await isAdmin(actor);
  const rows = await db()
    .selectFrom("invitation")
    .select(["id", "email", "is_admin", "roles", "invited_by", "created_at", "expires_at"])
    .where("accepted_at", "is", null)
    .where("cancelled_at", "is", null)
    .orderBy("created_at", "desc")
    .execute();
  return rows.map((r) => ({ ...r, roles: inviteRoles(r.roles) })).filter((r) => admin || r.roles.some((role) => owned.has(role.organization_id)));
}

async function mayManageInvite(actor: Actor, invitationId: string, open: boolean): Promise<boolean> {
  const invite = await db().selectFrom("invitation").select(["roles", "accepted_at", "cancelled_at"]).where("id", "=", invitationId).executeTakeFirst();
  if (!invite || invite.accepted_at || (open && invite.cancelled_at)) return false;
  if (await isAdmin(actor)) return true;
  const owned = new Set(await companiesFor(actor, "own"));
  return inviteRoles(invite.roles).some((r) => owned.has(r.organization_id));
}

// Invite someone (owners): administrator (administrators only) or a role in companies the actor owns. An earlier open
// invite to the same email is cancelled; invites done with 30 days ago are cleaned away. token: the link's secret
// (only its hash is kept).
export async function createInvite(actor: Actor, invite: { email: string; name: string; admin: boolean; roles: InviteRole[]; token: string }): Promise<Result> {
  refuseInDemo();
  const owned = new Set(await companiesFor(actor, "own"));
  if (owned.size === 0 || (invite.admin && !(await isAdmin(actor)))) return { error: "notAllowed" };
  if (!invite.admin && invite.roles.length === 0) return { error: "failed" };
  if (invite.roles.some((r) => !owned.has(r.organization_id) || !isRole(r.role))) return { error: "notAllowed" };
  const email = invite.email.trim().toLowerCase();
  const monthAgo = new Date(Date.now() - 30 * 86_400_000);
  await db()
    .transaction()
    .execute(async (tx) => {
      await tx.deleteFrom("invitation").where((eb) => eb(eb.fn.coalesce("accepted_at", "cancelled_at", "expires_at"), "<", monthAgo)).execute();
      await tx.updateTable("invitation").set({ cancelled_at: new Date() }).where("email", "=", email).where("accepted_at", "is", null).where("cancelled_at", "is", null).execute();
      await tx
        .insertInto("invitation")
        .values({
          id: randomUUID(),
          email,
          name: invite.name.trim(),
          is_admin: invite.admin,
          roles: JSON.stringify(invite.admin ? [] : invite.roles),
          token_hash: tokenHash(invite.token),
          invited_by: actor.userId,
          expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000),
        })
        .execute();
    });
  return {};
}

// A new link for an open invite (the old one stops working; 7 more days).
export async function renewInvite(actor: Actor, invitationId: string, token: string): Promise<Result> {
  refuseInDemo();
  if (!(await mayManageInvite(actor, invitationId, true))) return { error: "notAllowed" };
  await db()
    .updateTable("invitation")
    .set({ token_hash: tokenHash(token), expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000) })
    .where("id", "=", invitationId)
    .execute();
  return {};
}

export async function cancelInvite(actor: Actor, invitationId: string): Promise<Result> {
  refuseInDemo();
  if (!(await mayManageInvite(actor, invitationId, false))) return { error: "notAllowed" };
  await db().updateTable("invitation").set({ cancelled_at: new Date() }).where("id", "=", invitationId).execute();
  return {};
}

// Turn off someone's two-step sign-in when they lost their phone and their backup codes (administrators, never for
// themselves, who use My account): their own password first, as the person would type theirs. They then sign in with
// their password and see in My account who turned it off.
export async function turnOffTwoStep(actor: Actor, userId: string, password: string): Promise<{ error?: PeopleError | "password" }> {
  refuseInDemo();
  if (!(await isAdmin(actor)) || userId === actor.userId) return { error: "notAllowed" };
  const target = await db().selectFrom("member").select("user_id").where("user_id", "=", userId).where("removed_at", "is", null).executeTakeFirst();
  if (!target) return { error: "failed" };
  if (!(await passwordIsRight(actor.userId, password))) return { error: "password" };
  await turnOffTwoStepFor(userId, actor.userId);
  return {};
}

// A one-time sign-in link for someone who forgot their password (administrators, never for themselves): 24 hours,
// replacing that person's older ones (app/reset uses it). token: the link's secret (only its hash is kept).
export async function createSignInLink(actor: Actor, userId: string, token: string): Promise<Result> {
  refuseInDemo();
  if (!(await isAdmin(actor)) || userId === actor.userId) return { error: "notAllowed" };
  const target = await db().selectFrom("member").select("user_id").where("user_id", "=", userId).where("removed_at", "is", null).executeTakeFirst();
  if (!target) return { error: "failed" };
  await db()
    .transaction()
    .execute(async (tx) => {
      await tx.deleteFrom("sign_in_link").where("user_id", "=", userId).execute();
      await tx
        .insertInto("sign_in_link")
        .values({ id: randomUUID(), user_id: userId, token_hash: tokenHash(token), created_by: actor.userId, expires_at: new Date(Date.now() + SIGN_IN_LINK_HOURS * 3_600_000) })
        .execute();
    });
  return {};
}

// The open invite a link's secret belongs to (not used, cancelled or run out). Read signed out: the secret is the key.
export async function openInvite(token: string): Promise<{ id: string; email: string; name: string; is_admin: boolean; roles: InviteRole[] } | null> {
  const row = await db()
    .selectFrom("invitation")
    .select(["id", "email", "name", "is_admin", "roles"])
    .where("token_hash", "=", tokenHash(token))
    .where("accepted_at", "is", null)
    .where("cancelled_at", "is", null)
    .where("expires_at", ">", new Date())
    .executeTakeFirst();
  return row ? { ...row, roles: inviteRoles(row.roles) } : null;
}

export type JoinResult = { email: string } | { error: "gone" | "exists" | "failed" };

// Join with an invite: the invite is taken first (so a link works once, even clicked twice), then the login, the member
// and their roles (in companies that still exist) are made; anything failing undoes the login and gives the invite back.
export async function acceptInvite(token: string, person: { name: string; password: string; locale: string }): Promise<JoinResult> {
  const invite = await openInvite(token);
  if (!invite) return { error: "gone" };
  const taken = await db().updateTable("invitation").set({ accepted_at: new Date() }).where("id", "=", invite.id).where("accepted_at", "is", null).executeTakeFirst();
  if (Number(taken.numUpdatedRows) === 0) return { error: "gone" };
  const giveBack = () => db().updateTable("invitation").set({ accepted_at: null }).where("id", "=", invite.id).execute();
  const exists = await db().selectFrom("auth_user").select("id").where("email", "=", invite.email).executeTakeFirst();
  if (exists) {
    await giveBack();
    return { error: "exists" };
  }
  let userId: string | null = null;
  try {
    userId = await createLogin({ email: invite.email, name: person.name || invite.name || invite.email, password: person.password });
    const id = userId;
    const companies = new Set((await db().selectFrom("organization").select("id").execute()).map((o) => o.id));
    await db()
      .transaction()
      .execute(async (tx) => {
        await tx.insertInto("member").values({ user_id: id, display_name: person.name || invite.name, is_admin: invite.is_admin, locale: person.locale }).execute();
        const roles = invite.roles.filter((r) => companies.has(r.organization_id));
        if (roles.length) await tx.insertInto("membership").values(roles.map((r) => ({ ...r, user_id: id }))).execute();
      });
    return { email: invite.email };
  } catch {
    if (userId) await deleteLogin(userId).catch(() => undefined);
    await giveBack();
    return { error: "failed" };
  }
}
