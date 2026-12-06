"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, redeemSignInLink } from "@/lib/data/auth";
import { parsePassword } from "@/lib/validate";

export type ResetState = { error?: "gone" | "failed" | "passwordTooShort" | "passwordMismatch" };

// Save and sign in: the link is taken first (so it works once, even pressed twice), then the new password is set and
// the person's other devices signed out; if that fails the link is given back. Then signed in here.
export async function resetPassword(token: string, _state: ResetState, formData: FormData): Promise<ResetState> {
  const parsed = parsePassword(formData.get("password"), formData.get("confirm"));
  if (!parsed.ok) return { error: parsed.error };
  let email: string | null;
  try {
    email = typeof token === "string" ? await redeemSignInLink(token, parsed.password) : null;
  } catch {
    return { error: "failed" };
  }
  if (!email) return { error: "gone" };
  const { result } = await signIn(await headers(), email, parsed.password);
  redirect(result === "ok" ? "/" : "/login");
}
