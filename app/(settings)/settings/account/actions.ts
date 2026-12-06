"use server";

import { createClient as createSignInClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteRefusal } from "@/lib/account";
import { requireMember } from "@/lib/auth";
import { isCurrency } from "@/lib/currency";
import { parseNewEmail } from "@/lib/invites";
import { isLocale } from "@/lib/i18n/locale";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { isMotion, isTheme, NAME_MAX, parsePassword } from "@/lib/validate";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Your name (My account → Name → Edit, in a dialog). done closes it; name: what was typed, kept after an error.
export type Preference = "locale" | "theme" | "motion" | "shortcuts";
export type NameState ={ error?: "nameTooLong" | "saveFailed"; done?: boolean; name?: string };

export async function updateName(_state: NameState, formData: FormData): Promise<NameState> {
  const member = await requireMember();
  const raw = formData.get("name");
  const name = typeof raw === "string" ? raw.trim() : "";
  if (name.length > NAME_MAX) return { error: "nameTooLong", name };
  const supabase = await createClient();
  const { error } = await supabase.from("member").update({ display_name: name }).eq("user_id", member.id);
  if (error) return { error: "saveFailed", name };
  revalidatePath("/", "layout"); // reminders and documents show the new name
  return { done: true };
}

// Your language, appearance, motion or keyboard shortcuts, saved the moment you pick it (no Save button). false: not
// saved (the page says so).
export async function savePreference(key: Preference, value: string): Promise<boolean> {
  const member = await requireMember();
  const change =
    key === "locale" ? (isLocale(value) ? { locale: value } : null)
    : key === "theme" ? (isTheme(value) ? { theme: value } : null)
    : key === "motion" ? (isMotion(value) ? { motion: value } : null)
    : value === "on" || value === "off" ? { shortcuts: value === "on" }
    : null;
  if (!change) return false;
  const supabase = await createClient();
  const { error } = await supabase.from("member").update(change).eq("user_id", member.id);
  if (error) return false;
  revalidatePath("/", "layout"); // the whole app re-renders in the new language or look
  return true;
}

// The Dashboard's "Show amounts in": the member's own choice, kept with their language and theme so it follows them to
// every device. Anything not on the list is ignored.
export async function setDisplayCurrency(currency: string): Promise<void> {
  const member = await requireMember();
  if (!isCurrency(currency)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("member").update({ display_currency: currency }).eq("user_id", member.id);
  if (error) throw error;
  revalidatePath("/");
}

export type PasswordState = { error?: "currentWrong" | "passwordTooShort" | "passwordMismatch" | "passwordSame" | "passwordFailed" };

// Change password: the current one first, the new one twice. Then every device is signed out, this one too, and the
// sign-in page asks for the new password. A redirect, so nothing is returned once it worked.
export async function changePassword(_state: PasswordState, formData: FormData): Promise<PasswordState> {
  const member = await requireMember();
  const current = formData.get("current");
  if (typeof current !== "string" || current === "") return { error: "currentWrong" };
  const parsed = parsePassword(formData.get("password"), formData.get("confirm"));
  if (!parsed.ok) return { error: parsed.error };
  if (parsed.password === current) return { error: "passwordSame" };
  if (!(await passwordIsRight(member.email, current))) return { error: "currentWrong" };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.password });
  if (error) return { error: error.code === "same_password" ? "passwordSame" : "passwordFailed" };
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login?changed=1");
}

export type EmailState = {
  error?: "currentWrong" | "emailInvalid" | "emailMismatch" | "emailSame" | "emailTaken" | "emailFailed";
  done?: boolean;
  email?: string;
  confirm?: string;
};

// Change email: the new one twice, then your password. It changes at once, with no link to click, because kunfin can't
// send email yet (add one when it can). Every other device is signed out; this one stays, with the new email.
export async function changeEmail(_state: EmailState, formData: FormData): Promise<EmailState> {
  const member = await requireMember();
  const typed = { email: String(formData.get("email") ?? ""), confirm: String(formData.get("confirm") ?? "") };
  const parsed = parseNewEmail(typed.email, typed.confirm, member.email);
  if (!parsed.ok) return { error: parsed.error, ...typed };
  const password = formData.get("password");
  if (typeof password !== "string" || password === "" || !(await passwordIsRight(member.email, password))) return { error: "currentWrong", ...typed };
  const { error } = await createAdminClient().auth.admin.updateUserById(member.id, { email: parsed.email, email_confirm: true });
  if (error) return { error: error.code === "email_exists" ? "emailTaken" : "emailFailed", ...typed };
  const supabase = await createClient();
  const others = await supabase.auth.signOut({ scope: "others" });
  if (others.error) throw others.error;
  await supabase.auth.refreshSession(); // this device's sign-in carries the new email now, not at the next refresh
  revalidatePath("/", "layout");
  return { done: true };
}

// Whether this is your password: a sign-in of its own that keeps nothing (no cookies), signed out again at once.
// Supabase can check it in an update itself only with a server switch, which a copy may not have.
async function passwordIsRight(email: string, password: string): Promise<boolean> {
  const { url, key } = supabaseEnv();
  const check = createSignInClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { error } = await check.auth.signInWithPassword({ email, password });
  if (error) return false;
  await check.auth.signOut({ scope: "local" });
  return true;
}

export type DeleteState = { error?: "currentWrong" | "refused" | "deleteFailed" };

// Delete my account: your password first, and not while you're the last administrator or a company's only owner
// (deleteRefusal). The sign-in goes, and with it your member row and roles (the database cascades); what you added
// stays, shown as by a Former member. Then the sign-in page says so.
export async function deleteMyAccount(_state: DeleteState, formData: FormData): Promise<DeleteState> {
  const member = await requireMember();
  const password = formData.get("password");
  if (typeof password !== "string" || password === "" || !(await passwordIsRight(member.email, password))) return { error: "currentWrong" };
  if (await deleteRefusal(member)) return { error: "refused" };
  const { error } = await createAdminClient().auth.admin.deleteUser(member.id);
  if (error) return { error: "deleteFailed" };
  // The sign-in is gone already; this only clears this browser's cookies.
  await (await createClient()).auth.signOut({ scope: "local" }).catch(() => undefined);
  redirect("/login?deleted=1");
}

// Sign out on all other devices: every sign-in but this one ends.
export async function signOutOthers(): Promise<void> {
  await requireMember();
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) throw error;
  revalidatePath("/settings/account");
}

// Sign out one of your own devices from the list (end_my_session refuses anyone else's).
export async function endSession(id: string): Promise<void> {
  await requireMember();
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_my_session", { target: id });
  if (error) throw error;
  revalidatePath("/settings/account");
}

// Hide on the Dashboard's Get started card (app/(app)/getting-started.tsx): for you only, for good.
export async function hideGettingStarted() {
  const member = await requireMember();
  const supabase = await createClient();
  const { error } = await supabase.from("member").update({ getting_started_hidden_at: new Date().toISOString() }).eq("user_id", member.id);
  if (error) throw error;
  revalidatePath("/", "layout");
}
