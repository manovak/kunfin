"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn } from "@/lib/data/auth";
import { acceptInvite } from "@/lib/data/people";
import { browserLocale } from "@/lib/i18n";
import { NAME_MAX, parsePassword } from "@/lib/validate";

export type JoinState = { error?: "gone" | "exists" | "failed" | "passwordTooShort" | "passwordMismatch" };

// Join: the invite is taken first (so a link works once, even clicked twice), then the account, the member and their
// roles are made; anything failing puts the invite back and undoes the account (lib/data/people.ts). Then signed in,
// to the start page.
export async function join(token: string, _state: JoinState, formData: FormData): Promise<JoinState> {
  const parsed = parsePassword(formData.get("password"), formData.get("confirm"));
  if (!parsed.ok) return { error: parsed.error };
  if (typeof token !== "string") return { error: "gone" };
  const name = String(formData.get("name") ?? "").trim().slice(0, NAME_MAX);
  const joined = await acceptInvite(token, { name, password: parsed.password, locale: await browserLocale() });
  if ("error" in joined) return { error: joined.error };
  const { result } = await signIn(await headers(), joined.email, parsed.password);
  redirect(result === "ok" ? "/" : "/login");
}
