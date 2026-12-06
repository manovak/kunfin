import { inviteTokenHash } from "@/lib/invites";
import { createAdminClient } from "@/lib/supabase/admin";

// The open invite a link's secret belongs to (not used, cancelled or run out), read with the service key: the person
// has no account yet. Not a server action, so it can't be called from a browser.
export async function openInvite(token: string) {
  const { data } = await createAdminClient()
    .from("invitation")
    .select("id, email, name, is_admin, roles")
    .eq("token_hash", inviteTokenHash(token))
    .is("accepted_at", null)
    .is("cancelled_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return data;
}
