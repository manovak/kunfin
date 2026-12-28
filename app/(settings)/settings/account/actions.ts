"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { deleteRefusal } from "@/lib/account";
import { getSession, requireMember } from "@/lib/auth";
import { isCurrency } from "@/lib/currency";
import {
  backupCodesOf,
  confirmTwoStep,
  endOtherSessions,
  endSession as endOneSession,
  passwordIsRight,
  renewBackupCodes,
  setEmail,
  setPassword,
  signOut,
  startTwoStep,
  turnOffTwoStep,
} from "@/lib/data/auth";
import { deleteAccount, updateMe } from "@/lib/data/me";
import { parseNewEmail } from "@/lib/invites";
import { isLocale } from "@/lib/i18n/locale";
import { isMotion, isTheme, NAME_MAX, parsePassword } from "@/lib/validate";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Your name (My account → Name → Edit, in a dialog). done closes it; name: what was typed, kept after an error.
export type Preference = "locale" | "theme" | "motion" | "shortcuts";
export type NameState = { error?: "nameTooLong" | "saveFailed"; done?: boolean; name?: string };

export async function updateName(_state: NameState, formData: FormData): Promise<NameState> {
  const member = await requireMember();
  const raw = formData.get("name");
  const name = typeof raw === "string" ? raw.trim() : "";
  if (name.length > NAME_MAX) return { error: "nameTooLong", name };
  try {
    await updateMe({ userId: member.id }, { display_name: name });
  } catch {
    return { error: "saveFailed", name };
  }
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
  try {
    await updateMe({ userId: member.id }, change);
  } catch {
    return false;
  }
  revalidatePath("/", "layout"); // the whole app re-renders in the new language or look
  return true;
}

// The Dashboard's "Show amounts in": the member's own choice, kept with their language and theme so it follows them to
// every device. Anything not on the list is ignored.
export async function setDisplayCurrency(currency: string): Promise<void> {
  const member = await requireMember();
  if (!isCurrency(currency)) return;
  await updateMe({ userId: member.id }, { display_currency: currency });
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
  if (!(await passwordIsRight(member.id, current))) return { error: "currentWrong" };
  try {
    await setPassword(member.id, parsed.password);
  } catch {
    return { error: "passwordFailed" };
  }
  await signOut(await headers()); // the session is gone already; this clears this browser's cookie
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
  const session = await getSession();
  if (!session) redirect("/login");
  const typed = { email: String(formData.get("email") ?? ""), confirm: String(formData.get("confirm") ?? "") };
  const parsed = parseNewEmail(typed.email, typed.confirm, member.email);
  if (!parsed.ok) return { error: parsed.error, ...typed };
  const password = formData.get("password");
  if (typeof password !== "string" || password === "" || !(await passwordIsRight(member.id, password))) return { error: "currentWrong", ...typed };
  let changed: boolean;
  try {
    changed = await setEmail(member.id, parsed.email, session.token);
  } catch {
    return { error: "emailFailed", ...typed };
  }
  if (!changed) return { error: "emailTaken", ...typed };
  revalidatePath("/", "layout");
  return { done: true };
}

export type DeleteState = { error?: "currentWrong" | "refused" | "deleteFailed" };

// Delete my account: your password first, and not while you're the last administrator or a company's only owner
// (deleteRefusal). The sign-in goes, and with it your member row and roles; what you added stays, shown as by a Former
// member. Then the sign-in page says so.
export async function deleteMyAccount(_state: DeleteState, formData: FormData): Promise<DeleteState> {
  const member = await requireMember();
  const password = formData.get("password");
  if (typeof password !== "string" || password === "" || !(await passwordIsRight(member.id, password))) return { error: "currentWrong" };
  if (await deleteRefusal(member)) return { error: "refused" };
  try {
    await deleteAccount({ userId: member.id });
  } catch {
    return { error: "deleteFailed" };
  }
  await signOut(await headers()); // the sign-in is gone already; this only clears this browser's cookie
  redirect("/login?deleted=1");
}

// --- Two-step sign-in (My account; lib/data/auth.ts) ---

// Turning it on, step 1: your password, then the address the authenticator app adds (shown as a QR code and a key).
export type StartState = { error?: "currentWrong" | "failed"; uri?: string };

export async function startTwoStepSignIn(_state: StartState, formData: FormData): Promise<StartState> {
  await requireMember();
  const password = formData.get("password");
  if (typeof password !== "string" || password === "") return { error: "currentWrong" };
  try {
    const uri = await startTwoStep(await headers(), password);
    return uri ? { uri } : { error: "currentWrong" };
  } catch {
    return { error: "failed" };
  }
}

// Turning it on, step 2: the code from the app; then it is on, and step 3 shows the backup codes. The page refreshes
// when the window closes (app/(settings)/settings/account/two-step.tsx), so the row says On.
export type CodesState = { error?: "wrongCode" | "currentWrong" | "failed"; codes?: string[] };

export async function confirmTwoStepSignIn(_state: CodesState, formData: FormData): Promise<CodesState> {
  const member = await requireMember();
  const code = formData.get("code");
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return { error: "wrongCode" };
  try {
    if (!(await confirmTwoStep(await headers(), member.id, code)).ok) return { error: "wrongCode" };
    return { codes: await backupCodesOf(member.id) };
  } catch {
    return { error: "failed" };
  }
}

// New backup codes (the old ones stop working): your password first.
export async function newBackupCodes(_state: CodesState, formData: FormData): Promise<CodesState> {
  await requireMember();
  const password = formData.get("password");
  if (typeof password !== "string" || password === "") return { error: "currentWrong" };
  try {
    const codes = await renewBackupCodes(await headers(), password);
    return codes ? { codes } : { error: "currentWrong" };
  } catch {
    return { error: "failed" };
  }
}

export type OffState = { error?: "currentWrong" | "failed"; done?: boolean };

// Turn it off: your password first; then sign-in asks for the password only.
export async function turnOffTwoStepSignIn(_state: OffState, formData: FormData): Promise<OffState> {
  const member = await requireMember();
  const password = formData.get("password");
  if (typeof password !== "string" || password === "" || !(await passwordIsRight(member.id, password))) return { error: "currentWrong" };
  try {
    await turnOffTwoStep(member.id);
  } catch {
    return { error: "failed" };
  }
  revalidatePath("/settings/account");
  return { done: true };
}

// Sign out on all other devices: every sign-in but this one ends.
export async function signOutOthers(): Promise<void> {
  const member = await requireMember();
  const session = await getSession();
  if (!session) return;
  await endOtherSessions(member.id, session.token);
  revalidatePath("/settings/account");
}

// Sign out one of your own devices from the list (someone else's does nothing).
export async function endSession(id: string): Promise<void> {
  const member = await requireMember();
  if (!UUID.test(id)) return;
  await endOneSession(member.id, id);
  revalidatePath("/settings/account");
}

// Hide on the Dashboard's Get started card (app/(app)/getting-started.tsx): for you only, for good.
export async function hideGettingStarted() {
  const member = await requireMember();
  await updateMe({ userId: member.id }, { getting_started_hidden_at: new Date() });
  revalidatePath("/", "layout");
}
