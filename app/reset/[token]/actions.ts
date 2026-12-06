"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { parsePassword } from "@/lib/validate";
import { openSignInLink } from "./link";

export type ResetState = { error?: "gone" | "failed" | "passwordTooShort" | "passwordMismatch" };

// Save and sign in: the link is taken first (so it works once, even pressed twice), then the new password is set; if
// that fails the link is given back. Then signed in here, and signed out on the person's other devices.
export async function resetPassword(token: string, _state: ResetState, formData: FormData): Promise<ResetState> {
  const parsed = parsePassword(formData.get("password"), formData.get("confirm"));
  if (!parsed.ok) return { error: parsed.error };
  const link = typeof token === "string" ? await openSignInLink(token) : null;
  if (!link) return { error: "gone" };
  const admin = createAdminClient();
  const taken = await admin.from("sign_in_link").update({ used_at: new Date().toISOString() }).eq("id", link.id).is("used_at", null).select("id");
  if (taken.error || taken.data.length === 0) return { error: "gone" };
  const { error: changed } = await admin.auth.admin.updateUserById(link.userId, { password: parsed.password });
  if (changed) {
    await admin.from("sign_in_link").update({ used_at: null }).eq("id", link.id);
    return { error: "failed" };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: link.email, password: parsed.password });
  if (!error) await supabase.auth.signOut({ scope: "others" });
  redirect(error ? "/login" : "/");
}
