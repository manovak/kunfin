"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin, requireOwnerOf } from "@/lib/auth";
import * as people from "@/lib/data/people";
import { isEmail, newInviteToken } from "@/lib/invites";
import { isRole } from "@/lib/roles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RoleError = people.PeopleError;

// A person's role in a company, saved the moment it is picked; "" takes their access there away. Owners of that
// company (and administrators); lib/data/people.ts checks the same and guards owners.
export async function setRole(organizationId: string, userId: string, role: string): Promise<{ error?: RoleError }> {
  const member = await requireOwnerOf();
  if (!UUID.test(organizationId) || !UUID.test(userId) || (role !== "" && !isRole(role))) return { error: "failed" };
  const result = await people.setRole({ userId: member.id }, organizationId, userId, role === "" ? "" : role);
  revalidatePath("/settings/members");
  return result;
}

// Make someone an administrator, or take it back (administrators only; kunfin keeps one).
export async function setAdmin(userId: string, admin: boolean) {
  const member = await requireOwnerOf();
  const result = UUID.test(userId) ? await people.setAdmin({ userId: member.id }, userId, admin) : { error: "failed" as const };
  revalidatePath("/", "layout");
  redirect(membersPage(result.error, userId));
}

// The link a secret makes on this site's own address: an invite's (/join) or a sign-in link's (/reset).
async function inviteLink(token: string, path = "join") {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/${path}/${token}`;
}

export type InviteState = { error?: "email" | "access" | "failed"; link?: string; values?: { email: string; name: string } };

// Invite someone: an email, a name to start with, and administrator (administrators only) or a role in each chosen
// company (only companies you own; lib/data checks the same). Gives back the link to send; only its hash is kept.
export async function inviteSomeone(_state: InviteState, formData: FormData): Promise<InviteState> {
  const member = await requireOwnerOf();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim().slice(0, 100);
  const values = { email, name };
  if (!isEmail(email)) return { error: "email", values };
  const admin = formData.get("access") === "admin";
  const roles = admin
    ? []
    : formData
        .getAll("company")
        .map(String)
        .map((id) => ({ organization_id: id, role: String(formData.get(`role-${id}`) ?? "") }))
        .flatMap((r) => (UUID.test(r.organization_id) && isRole(r.role) ? [{ organization_id: r.organization_id, role: r.role }] : []));
  if (!admin && roles.length === 0) return { error: "access", values };
  const { token } = newInviteToken();
  const result = await people.createInvite({ userId: member.id }, { email, name, admin, roles, token });
  if (result.error) return { error: "failed", values };
  revalidatePath("/settings/members");
  return { link: await inviteLink(token) };
}

// A new link for an invite (the old one stops working; 7 more days), to copy again. null: not allowed or gone.
export async function newInviteLink(invitationId: string): Promise<string | null> {
  const member = await requireOwnerOf();
  if (!UUID.test(invitationId)) return null;
  const { token } = newInviteToken();
  const result = await people.renewInvite({ userId: member.id }, invitationId, token);
  revalidatePath("/settings/members");
  return result.error ? null : inviteLink(token);
}

export async function cancelInvite(invitationId: string) {
  const member = await requireOwnerOf();
  if (UUID.test(invitationId)) await people.cancelInvite({ userId: member.id }, invitationId);
  revalidatePath("/settings/members");
}

// Remove from kunfin (administrators): roles gone, signed out everywhere, the name kept on history.
export async function removeMember(userId: string) {
  const member = await requireOwnerOf();
  const result = UUID.test(userId) ? await people.removeMember({ userId: member.id }, userId) : { error: "failed" as const };
  revalidatePath("/", "layout");
  redirect(membersPage(result.error, userId));
}

// Back to Settings → Members, with why when refused and whose line it was about (at), where the page shows it.
function membersPage(error: RoleError | undefined, at: string) {
  const page = "/settings/members";
  return error ? `${page}?error=${error}${UUID.test(at) ? `&at=${at}` : ""}` : page;
}

export type TwoStepOffState = { error?: "password" | "failed"; done?: boolean };

// Turn off someone's two-step sign-in (a person's Edit, administrators only; not for yourself): your own password
// first. They then sign in with their password, and My account tells them who turned it off.
export async function turnOffTwoStep(userId: string, _state: TwoStepOffState, formData: FormData): Promise<TwoStepOffState> {
  const member = await requireAdmin();
  const password = formData.get("password");
  if (!UUID.test(userId) || userId === member.id) return { error: "failed" };
  if (typeof password !== "string" || password === "") return { error: "password" };
  const result = await people.turnOffTwoStep({ userId: member.id }, userId, password).catch(() => ({ error: "failed" as const }));
  if (result.error) return { error: result.error === "password" ? "password" : "failed" };
  revalidatePath("/settings/members");
  return { done: true };
}

// Copy sign-in link (a person's Edit, administrators only; not for yourself): a one-time link to choose a new password,
// for 24 hours, replacing that person's older ones (app/reset uses it). Gives back the link; only its hash is kept.
// null: not made.
export async function newSignInLink(userId: string): Promise<string | null> {
  const member = await requireAdmin();
  if (!UUID.test(userId) || userId === member.id) return null;
  const { token } = newInviteToken();
  const result = await people.createSignInLink({ userId: member.id }, userId, token);
  return result.error ? null : inviteLink(token, "reset");
}
