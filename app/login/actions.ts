"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn as signInWithPassword } from "@/lib/data/auth";
import { signInAsDemo } from "@/lib/data/demo";

// The demo's "Sign in as …" (DEMO_MODE=1): one of its shown logins, at one click.
export async function signInDemo(person: string): Promise<void> {
  if (await signInAsDemo(await headers(), person)) redirect("/");
}

// email: what was typed, so a wrong password doesn't make you type it again.
export type SignInState = { error?: "missing" | "invalid" | "limited"; email?: string };

export async function signIn(_state: SignInState, formData: FormData): Promise<SignInState> {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return { error: "missing", email: typeof email === "string" ? email : "" };
  }
  // On success the session cookie is set here (lib/data/auth.ts).
  const { result } = await signInWithPassword(await headers(), email, password);
  if (result !== "ok") return { error: result, email };
  redirect("/");
}
