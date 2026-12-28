"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn as signInWithPassword, signInWithCode, signInWithSetupCode } from "@/lib/data/auth";
import { signInAsDemo } from "@/lib/data/demo";

// The demo's "Sign in as …" (DEMO_MODE=1): one of its shown logins, at one click.
export async function signInDemo(person: string): Promise<void> {
  if (await signInAsDemo(await headers(), person)) redirect("/");
}

// email: what was typed, so a wrong password doesn't make you type it again. twoStep: the password was right and the
// code comes next (the same card shows the code step).
export type SignInState = { error?: "missing" | "invalid" | "limited"; email?: string; twoStep?: boolean };

export async function signIn(_state: SignInState, formData: FormData): Promise<SignInState> {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return { error: "missing", email: typeof email === "string" ? email : "" };
  }
  // On success the session cookie is set here (lib/data/auth.ts).
  const { result } = await signInWithPassword(await headers(), email, password);
  if (result === "twoStep") return { twoStep: true, email };
  if (result !== "ok") return { error: result, email };
  redirect("/");
}

export type CodeKind = "app" | "backup" | "setup";
export type CodeState = { error?: "missing" | "invalid" | "limited" | "expired" | "notAdmin" };

// The code step: the app's 6-digit code, a backup code, or an administrator's setup code (which turns two-step sign-in
// off, so it lands in My account to turn it on again). A backup code lands on the Dashboard with how many are left.
export async function signInCode(_state: CodeState, formData: FormData): Promise<CodeState> {
  const kind = formData.get("kind");
  const code = formData.get("code");
  if ((kind !== "app" && kind !== "backup" && kind !== "setup") || typeof code !== "string" || !code.trim()) return { error: "missing" };
  if (code.length > 200) return { error: "invalid" };
  const h = await headers();
  const { result } = kind === "setup" ? await signInWithSetupCode(h, code) : await signInWithCode(h, code, kind);
  if (result !== "ok") return { error: result };
  redirect(kind === "setup" ? "/settings/account" : kind === "backup" ? "/?backupCode=1" : "/");
}
