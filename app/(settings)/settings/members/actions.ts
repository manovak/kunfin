"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin, requireOwnerOf } from "@/lib/auth";
import { isEmail, newInviteToken } from "@/lib/invites";
import { isRole } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RoleError = "notAllowed" | "lastAdmin" | "failed";

// The database's refusals (membership_rules, set_admin, remove_member) as what the page says.
function why(error: { code?: string; message?: string } | null): RoleError | undefined {
  if (!error) return undefined;
  if (error.code === "23514") return "lastAdmin"; // the only rule left with that code: kunfin keeps an administrator
  return error.code === "42501" ? "notAllowed" : "failed";
}

// A person's role in a company, saved the moment it is picked; "" takes their access there away. Owners of that
// company (and administrators) only; the database checks the same and guards owners.
export async function setRole(organizationId: string, userId: string, role: string): Promise<{ error?: RoleError }> {
  await requireOwnerOf();
  if (!UUID.test(organizationId) || !UUID.test(userId) || (role !== "" && !isRole(role))) return { error: "failed" };
  const supabase = await createClient();
  const { error } =
    role === ""
      ? await supabase.from("membership").delete().eq("organization_id", organizationId).eq("user_id", userId)
      : await supabase.from("membership").upsert({ organization_id: organizationId, user_id: userId, role });
  revalidatePath("/settings/members");
  return { error: why(error) };
}

// Make someone an administrator, or take it back (administrators only; kunfin keeps one).
export async function setAdmin(userId: string, admin: boolean) {
  await requireOwnerOf();
  const supabase = await createClient();
  const { error } = UUID.test(userId) ? await supabase.rpc("set_admin", { p_user: userId, p_admin: admin }) : { error: { code: "", message: "" } };
  revalidatePath("/", "layout");
  redirect(membersPage(error, userId));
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
// company (only companies you own; the database checks the same). Gives back the link to send; only its hash is kept.
export async function inviteSomeone(_state: InviteState, formData: FormData): Promise<InviteState> {
  await requireOwnerOf();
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
        .filter((r) => UUID.test(r.organization_id) && isRole(r.role));
  if (!admin && roles.length === 0) return { error: "access", values };
  const { token, hash } = newInviteToken();
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_invitation", { p_email: email, p_name: name, p_admin: admin, p_roles: roles, p_token_hash: hash });
  if (error) return { error: "failed", values };
  revalidatePath("/settings/members");
  return { link: await inviteLink(token) };
}

// A new link for an invite (the old one stops working; 7 more days), to copy again. null: not allowed or gone.
export async function newInviteLink(invitationId: string): Promise<string | null> {
  await requireOwnerOf();
  if (!UUID.test(invitationId)) return null;
  const { token, hash } = newInviteToken();
  const supabase = await createClient();
  const { error } = await supabase.rpc("renew_invitation", { p_id: invitationId, p_token_hash: hash });
  revalidatePath("/settings/members");
  return error ? null : inviteLink(token);
}

export async function cancelInvite(invitationId: string) {
  await requireOwnerOf();
  const supabase = await createClient();
  if (UUID.test(invitationId)) await supabase.rpc("cancel_invitation", { p_id: invitationId });
  revalidatePath("/settings/members");
}

// Remove from kunfin (administrators): roles gone, signed out everywhere, the name kept on history.
export async function removeMember(userId: string) {
  await requireOwnerOf();
  const supabase = await createClient();
  const { error } = UUID.test(userId) ? await supabase.rpc("remove_member", { p_user: userId }) : { error: { code: "", message: "" } };
  revalidatePath("/", "layout");
  redirect(membersPage(error, userId));
}

// Back to Settings → Members, with why when refused and whose line it was about (at), where the page shows it.
function membersPage(error: { code?: string; message?: string } | null, at: string) {
  const page = "/settings/members";
  return error ? `${page}?error=${why(error)}${UUID.test(at) ? `&at=${at}` : ""}` : page;
}

// Copy sign-in link (a person's Edit, administrators only; not for yourself): a one-time link to choose a new password,
// for 24 hours, replacing that person's older ones (sign_in_link; app/reset uses it). Gives back the link; only its hash
// is kept. null: not made.
export async function newSignInLink(userId: string): Promise<string | null> {
  const member = await requireAdmin();
  if (!UUID.test(userId) || userId === member.id) return null;
  const { token, hash } = newInviteToken();
  const supabase = await createClient();
  await supabase.from("sign_in_link").delete().eq("user_id", userId);
  const { error } = await supabase.from("sign_in_link").insert({ user_id: userId, token_hash: hash });
  return error ? null : inviteLink(token, "reset");
}
