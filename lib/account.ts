import type { Member } from "@/lib/auth";
import { deleteBlockers } from "@/lib/data/me";
import { listOrganizations, shownName } from "@/lib/organization";

export type DeleteRefusal = { kind: "lastAdmin" } | { kind: "onlyOwner"; companies: string[] };

// Why you can't delete your own account (Settings → My account), or null when you can. kunfin keeps an administrator
// and every company keeps an owner, so whoever is the last one hands it on first.
export async function deleteRefusal(member: Member): Promise<DeleteRefusal | null> {
  const { lastAdmin, aloneIn } = await deleteBlockers({ userId: member.id }, member.isAdmin);
  if (lastAdmin) return { kind: "lastAdmin" };
  if (aloneIn.length === 0) return null;
  const companies = (await listOrganizations()).filter((o) => aloneIn.includes(o.id)).map((o) => shownName(o) || "—");
  return { kind: "onlyOwner", companies };
}
