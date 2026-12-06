"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// email: what was typed, so a wrong password doesn't make you type it again.
export type SignInState = { error?: "missing" | "invalid"; email?: string };

export async function signIn(_state: SignInState, formData: FormData): Promise<SignInState> {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return { error: "missing", email: typeof email === "string" ? email : "" };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) return { error: "invalid", email };
  redirect("/");
}
