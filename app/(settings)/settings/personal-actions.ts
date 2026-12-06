"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import { todayIso } from "@/lib/i18n/locale";
import { shiftDate } from "@/lib/lease-rules";
import { personData, type PersonData } from "@/lib/person-data";
import { UUID } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";

export type ReviewState = { done?: boolean; error?: "none" | "failed" };

// Remove selected (Settings → Backup & Export → Former tenants, administrators), for one person: their phone, email and
// OIB when "contacts" is ticked (the day is kept), and the ticked documents of their lease (only that lease's; the file
// first, then the row, as on the Documents tab, on an archived property too). Their name, the lease and its rent stay.
export async function removeTenantData(tenantId: string, leaseId: string, _state: ReviewState, formData: FormData): Promise<ReviewState> {
  await requireAdmin();
  if (!UUID.test(tenantId) || !UUID.test(leaseId)) return { error: "failed" };
  const contacts = formData.get("contacts") === "on";
  const ids = formData.getAll("document").map(String).filter((id) => UUID.test(id));
  if (!contacts && ids.length === 0) return { error: "none" };
  const supabase = await createClient();
  if (contacts) {
    const { error } = await supabase
      .from("tenant")
      .update({ phone: null, email: null, oib: null, contact_cleared_at: new Date().toISOString() })
      .eq("id", tenantId)
      .is("contact_cleared_at", null);
    if (error) return { error: "failed" };
  }
  if (ids.length > 0) {
    const { data, error } = await supabase.from("document").select("id, path").in("id", ids).eq("lease_id", leaseId);
    if (error) return { error: "failed" };
    if (data.length > 0) {
      const { error: filesError } = await supabase.storage.from(DOCUMENT_BUCKET).remove(data.map((d) => d.path));
      if (filesError) return { error: "failed" };
      const { error: rowsError } = await supabase.from("document").delete().in("id", data.map((d) => d.id));
      if (rowsError) return { error: "failed" };
    }
  }
  revalidatePath("/", "layout");
  return { done: true };
}

// Keep 1 more year: still needed (an open dispute, unpaid rent, a deposit not settled), so what the window showed comes
// up again a year from today: their contact details, their lease's documents, or both.
export async function keepTenantData(tenantId: string, leaseId: string, parts: { contacts: boolean; documents: boolean }) {
  await requireAdmin();
  if (!UUID.test(tenantId) || !UUID.test(leaseId)) return;
  const supabase = await createClient();
  const later = shiftDate(todayIso(), 12);
  if (parts.contacts) {
    const { error } = await supabase.from("tenant").update({ review_after: later }).eq("id", tenantId);
    if (error) throw error;
  }
  if (parts.documents) {
    const { error } = await supabase.from("lease").update({ documents_review_after: later }).eq("id", leaseId);
    if (error) throw error;
  }
  revalidatePath("/", "layout");
}

// One person's data, for its window: what kunfin holds about the person behind these tenant rows (ids, comma-separated).
export async function loadPerson(ids: string): Promise<PersonData | null> {
  const member = await requireAdmin();
  const tenants = ids.split(",").filter((id) => UUID.test(id));
  return tenants.length > 0 ? personData(tenants, member.locale) : null;
}
