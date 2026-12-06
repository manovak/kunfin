import type { Member } from "@/lib/auth";
import { listOrganizations, shownName } from "@/lib/organization";
import { createClient } from "@/lib/supabase/server";

export type DeleteRefusal = { kind: "lastAdmin" } | { kind: "onlyOwner"; companies: string[] };

// Why you can't delete your own account (Settings → My account), or null when you can. kunfin keeps an administrator
// and every company keeps an owner (the database refuses both), so whoever is the last one hands it on first.
export async function deleteRefusal(member: Member): Promise<DeleteRefusal | null> {
  const supabase = await createClient();
  if (member.isAdmin) {
    const { data, error } = await supabase.from("member").select("user_id").eq("is_admin", true).is("removed_at", null).neq("user_id", member.id).limit(1);
    if (error) throw error;
    if (data.length === 0) return { kind: "lastAdmin" };
  }
  const mine = await supabase.from("membership").select("organization_id").eq("user_id", member.id).eq("role", "owner");
  if (mine.error) throw mine.error;
  if (mine.data.length === 0) return null;
  const owners = await supabase
    .from("membership")
    .select("organization_id")
    .eq("role", "owner")
    .neq("user_id", member.id)
    .in("organization_id", mine.data.map((m) => m.organization_id));
  if (owners.error) throw owners.error;
  const alone = new Set(mine.data.map((m) => m.organization_id).filter((id) => !owners.data.some((o) => o.organization_id === id)));
  if (alone.size === 0) return null;
  const companies = (await listOrganizations()).filter((o) => alone.has(o.id)).map((o) => shownName(o) || "—");
  return { kind: "onlyOwner", companies };
}
