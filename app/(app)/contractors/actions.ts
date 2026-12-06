"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { sameCompanyName } from "@/lib/companies";
import { parseContractor, type ContractorError } from "@/lib/contractor-form";
import { listCompanies } from "@/lib/costs";
import { companyPath, getOrganization } from "@/lib/organization";
import { UUID } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";

// done: saved, so the Edit window closes. errors: per field ("contact-<n>-<field>" for a contact); "exists" on the
// name when another company has it. values: what was typed, so a refused save keeps it (the contacts and trades stay
// in the window's own state).
export type ContractorFormState = {
  errors?: Record<string, ContractorError | "exists">;
  failed?: boolean;
  done?: boolean;
  values?: Record<string, string>;
};

const typed = (formData: FormData) => ({
  values: Object.fromEntries(["name", "website", "street", "postalCode", "city", "country", "notes"].map((k) => [k, String(formData.get(k) ?? "")])),
});

// Add a contractor (id null) or save one: its own fields, then its contacts in one step (save_contractor_contacts).
// Owners, as Settings → Suppliers (the database allows the same).
export async function saveContractor(id: string | null, _state: ContractorFormState, formData: FormData): Promise<ContractorFormState> {
  await requireOwner();
  if (id !== null && !UUID.test(id)) return { failed: true, ...typed(formData) };
  const parsed = parseContractor(formData);
  if (!parsed.ok) return { errors: parsed.errors, ...typed(formData) };
  if (sameCompanyName(await listCompanies(), parsed.value.name, id ?? undefined)) return { errors: { name: "exists" }, ...typed(formData) };
  const supabase = await createClient();
  let companyId = id;
  if (companyId) {
    const { error } = await supabase.from("company").update(parsed.value).eq("id", companyId).eq("category", "maintenance");
    if (error) return { failed: true, ...typed(formData) };
  } else {
    const { data, error } = await supabase.from("company").insert({ ...parsed.value, category: "maintenance" }).select("id").single();
    if (error) return { failed: true, ...typed(formData) };
    companyId = data.id;
  }
  const { error } = await supabase.rpc("save_contractor_contacts", { p_company: companyId, p_contacts: parsed.contacts });
  if (error) return { failed: true, ...typed(formData) };
  revalidatePath("/", "layout");
  return { done: true };
}

// Archive a contractor that did work (it leaves the list and the Done by picker; its jobs keep its name), or restore it.
export async function archiveContractor(id: string, archive: boolean) {
  await requireOwner();
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("company")
    .update({ archived_at: archive ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("category", "maintenance");
  if (error) throw error;
  revalidatePath("/", "layout");
}

// Remove one added by mistake, then back to the list. Something you can't see may still use it (a company you have no
// role in): the database then refuses, and it is archived instead, so nothing is lost.
export async function removeContractor(id: string) {
  await requireOwner();
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("company").delete().eq("id", id).eq("category", "maintenance");
  if (error) await archiveContractor(id, true);
  revalidatePath("/", "layout");
  redirect(companyPath(await getOrganization(), "/contractors"));
}
