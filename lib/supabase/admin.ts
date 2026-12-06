import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

// The service key's client: it passes every rule, so it is used only where no one is signed in or the rules can't
// reach: accepting an invite (app/join), which makes the new person's account; using a sign-in link (app/reset), which
// sets a new password; the calendar link (lib/calendar-link.ts),
// which calendar apps read without signing in; and changing or deleting your own sign-in (Settings → My account). Server only: SUPABASE_SERVICE_ROLE_KEY has no NEXT_PUBLIC_ prefix, so it never reaches a browser.
export function createAdminClient() {
  if (typeof window !== "undefined") throw new Error("createAdminClient is server only");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY (see .env.example)");
  return createClient<Database>(supabaseEnv().url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
