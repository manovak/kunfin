import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

// Server-only Supabase client acting as the signed-in user; Row Level Security decides what it may see. The browser's
// own User-Agent goes along, so a sign-in made here records the device it was made on (My account → Where you're
// signed in), not this server.
export async function createClient() {
  const cookieStore = await cookies();
  const userAgent = (await headers()).get("user-agent");
  const { url, key } = supabaseEnv();
  return createServerClient<Database>(url, key, {
    global: userAgent ? { headers: { "User-Agent": userAgent } } : undefined,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          // httpOnly: no script can read the session (see proxy.ts).
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, { ...options, httpOnly: true }));
        } catch {
          // Server Components can't set cookies; proxy.ts refreshes the session for them.
        }
      },
    },
  });
}
