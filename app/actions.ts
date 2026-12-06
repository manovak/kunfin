"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signOut as endThisSession } from "@/lib/data/auth";

// Sign out on this device only; the others stay signed in (Settings → My account can sign them out).
export async function signOut() {
  await endThisSession(await headers());
  redirect("/login");
}
