"use server";

import { redirect } from "next/navigation";
import { browserLocale } from "@/lib/i18n";
import { isRole } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { NAME_MAX, parsePassword } from "@/lib/validate";
import { openInvite } from "./invite";

export type JoinState = { error?: "gone" | "exists" | "failed" | "passwordTooShort" | "passwordMismatch" };

// Join: the invite is taken first (so a link works once, even clicked twice), then the account, the member and their
// roles are made; anything failing puts the invite back and undoes the account. Then signed in, to the start page.
export async function join(token: string, _state: JoinState, formData: FormData): Promise<JoinState> {
  const parsed = parsePassword(formData.get("password"), formData.get("confirm"));
  if (!parsed.ok) return { error: parsed.error };
  const invite = typeof token === "string" ? await openInvite(token) : null;
  if (!invite) return { error: "gone" };
  const admin = createAdminClient();
  const taken = await admin.from("invitation").update({ accepted_at: new Date().toISOString() }).eq("id", invite.id).is("accepted_at", null).select("id");
  if (taken.error || taken.data.length === 0) return { error: "gone" };
  const giveBack = () => admin.from("invitation").update({ accepted_at: null }).eq("id", invite.id);

  const created = await admin.auth.admin.createUser({ email: invite.email, password: parsed.password, email_confirm: true });
  if (created.error || !created.data.user) {
    await giveBack();
    return { error: created.error?.code === "email_exists" ? "exists" : "failed" };
  }
  const userId = created.data.user.id;
  const name = String(formData.get("name") ?? "").trim().slice(0, NAME_MAX) || invite.name;
  const roles = (Array.isArray(invite.roles) ? invite.roles : []).flatMap((r) =>
    r && typeof r === "object" && !Array.isArray(r) && typeof r.organization_id === "string" && isRole(r.role)
      ? [{ organization_id: r.organization_id, user_id: userId, role: r.role }]
      : [],
  );
  const member = await admin.from("member").insert({ user_id: userId, display_name: name, is_admin: invite.is_admin, locale: await browserLocale() });
  const membership = member.error || roles.length === 0 ? { error: member.error } : await admin.from("membership").insert(roles);
  if (member.error || membership.error) {
    await admin.from("membership").delete().eq("user_id", userId);
    await admin.from("member").delete().eq("user_id", userId);
    await admin.auth.admin.deleteUser(userId);
    await giveBack();
    return { error: "failed" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: invite.email, password: parsed.password });
  redirect(error ? "/login" : "/");
}
