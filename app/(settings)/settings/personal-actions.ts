"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { clearTenantContacts, removeLeaseDocuments, reviewLater } from "@/lib/data/person";
import { todayIso } from "@/lib/i18n/locale";
import { shiftDate } from "@/lib/lease-rules";
import { personData, type PersonData } from "@/lib/person-data";
import { UUID } from "@/lib/properties";

export type ReviewState = { done?: boolean; error?: "none" | "failed" };

// Remove selected (Settings → Backup & Export → Former tenants, administrators), for one person: their phone, email and
// OIB when "contacts" is ticked (the day is kept), and the ticked documents of their lease with their files (only that
// lease's, on an archived property too). Their name, the lease and its rent stay.
export async function removeTenantData(tenantId: string, leaseId: string, _state: ReviewState, formData: FormData): Promise<ReviewState> {
  const member = await requireAdmin();
  if (!UUID.test(tenantId) || !UUID.test(leaseId)) return { error: "failed" };
  const actor = { userId: member.id };
  const contacts = formData.get("contacts") === "on";
  const ids = formData.getAll("document").map(String).filter((id) => UUID.test(id));
  if (!contacts && ids.length === 0) return { error: "none" };
  try {
    if (contacts) await clearTenantContacts(actor, tenantId);
    await removeLeaseDocuments(actor, leaseId, ids);
  } catch {
    return { error: "failed" };
  }
  revalidatePath("/", "layout");
  return { done: true };
}

// Keep 1 more year: still needed (an open dispute, unpaid rent, a deposit not settled), so what the window showed comes
// up again a year from today: their contact details, their lease's documents, or both.
export async function keepTenantData(tenantId: string, leaseId: string, parts: { contacts: boolean; documents: boolean }) {
  const member = await requireAdmin();
  if (!UUID.test(tenantId) || !UUID.test(leaseId)) return;
  const actor = { userId: member.id };
  const later = shiftDate(todayIso(), 12);
  if (parts.contacts) await reviewLater(actor, { tenantId }, later);
  if (parts.documents) await reviewLater(actor, { leaseId }, later);
  revalidatePath("/", "layout");
}

// One person's data, for its window: what kunfin holds about the person behind these tenant rows (ids, comma-separated).
export async function loadPerson(ids: string): Promise<PersonData | null> {
  const member = await requireAdmin();
  const tenants = ids.split(",").filter((id) => UUID.test(id));
  return tenants.length > 0 ? personData(tenants, member.locale) : null;
}
