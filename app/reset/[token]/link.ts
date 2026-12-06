import { inviteTokenHash } from "@/lib/invites";
import { createAdminClient } from "@/lib/supabase/admin";

// The open sign-in link a secret belongs to (not used, not run out), for a member who isn't removed, with the email
// they sign in with. Read with the service key: the person is signed out. Not a server action, so it can't be called
// from a browser.
export async function openSignInLink(token: string): Promise<{ id: string; userId: string; email: string } | null> {
  const admin = createAdminClient();
  const { data: link } = await admin
    .from("sign_in_link")
    .select("id, user_id")
    .eq("token_hash", inviteTokenHash(token))
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!link) return null;
  const [{ data: member }, { data: user }] = await Promise.all([
    admin.from("member").select("removed_at").eq("user_id", link.user_id).maybeSingle(),
    admin.auth.admin.getUserById(link.user_id),
  ]);
  if (!member || member.removed_at || !user.user?.email) return null;
  return { id: link.id, userId: link.user_id, email: user.user.email };
}
