"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getMember } from "@/lib/auth";
import { signIn } from "@/lib/data/auth";
import { createAdministrator, createFirstCompany, isSetUp } from "@/lib/data/setup";
import { startDatabase } from "@/lib/db/startup";
import { isEmail } from "@/lib/invites";
import { allowCodeAttempt, codeMatches, codeProof, countWrongCode, PROOF_HOURS, proofIsValid, SETUP_COOKIE } from "@/lib/setup-code";
import { NAME_MAX, parsePassword } from "@/lib/validate";

// The setup wizard's steps (app/setup/page.tsx). Each checks again what the page checked: the wizard runs only while
// kunfin has no administrator, the account step only with the setup code's proof, the company step only for the
// administrator it made.

// Check again: run the database's start once more (after the host's settings changed) and show the wizard again.
export async function checkAgain() {
  await startDatabase();
  redirect("/setup");
}

export type CodeState = { error?: "wrong" | "limited" };

// The setup code: right, and the next step opens for an hour; wrong, and it says so (5 tries per 15 minutes).
export async function enterCode(_state: CodeState, formData: FormData): Promise<CodeState> {
  if (await isSetUp()) redirect("/login");
  if (!allowCodeAttempt()) return { error: "limited" };
  const typed = String(formData.get("code") ?? "");
  if (!codeMatches(typed)) {
    countWrongCode();
    return { error: "wrong" };
  }
  (await cookies()).set(SETUP_COOKIE, codeProof(Date.now()), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/setup",
    maxAge: PROOF_HOURS * 3600,
  });
  redirect("/setup?step=account");
}

export type AccountState = {
  error?: "nameRequired" | "nameTooLong" | "emailInvalid" | "passwordTooShort" | "passwordMismatch" | "failed";
  name?: string;
  email?: string;
};

// Your account: the administrator is made, signed in here, and the wizard goes on to the backup question.
export async function createAccount(_state: AccountState, formData: FormData): Promise<AccountState> {
  if (await isSetUp()) redirect("/login");
  const jar = await cookies();
  if (!proofIsValid(jar.get(SETUP_COOKIE)?.value)) redirect("/setup?step=code");
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const typed = { name, email };
  if (!name) return { error: "nameRequired", ...typed };
  if (name.length > NAME_MAX) return { error: "nameTooLong", ...typed };
  if (!isEmail(email)) return { error: "emailInvalid", ...typed };
  const password = parsePassword(formData.get("password"), formData.get("confirm"));
  if (!password.ok) return { error: password.error, ...typed };
  let made: string | null;
  try {
    made = await createAdministrator({ name, email, password: password.password });
  } catch {
    return { error: "failed", ...typed };
  }
  if (!made) redirect("/login"); // someone made one a moment ago
  jar.delete({ name: SETUP_COOKIE, path: "/setup" });
  await signIn(await headers(), email, password.password);
  redirect("/setup?step=backup");
}

export type CompanyState = { error?: "required" | "tooLong" | "failed"; name?: string };

// Your first company: made, owned by you, and kunfin is ready.
export async function createCompany(_state: CompanyState, formData: FormData): Promise<CompanyState> {
  const member = await getMember();
  if (!member?.isAdmin) redirect("/login");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "required", name };
  if (name.length > NAME_MAX) return { error: "tooLong", name };
  let slug: string | null;
  try {
    slug = await createFirstCompany({ userId: member.id }, name);
  } catch {
    return { error: "failed", name };
  }
  if (!slug) redirect("/");
  redirect("/setup?step=done");
}
