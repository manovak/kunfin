"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { sameCompanyName } from "@/lib/companies";
import { parseContractor, type ContractorError } from "@/lib/contractor-form";
import { listCompanies } from "@/lib/costs";
import { addSupplier, archiveSupplier, removeSupplier, saveContacts, updateSupplier } from "@/lib/data/suppliers";
import { companyPath, getOrganization } from "@/lib/organization";
import { UUID } from "@/lib/properties";

// A contractor's Edit (or + Add contractor): errors per field, failed when the save didn't go through, done to close.
export type ContractorFormState = {
  errors?: Record<string, ContractorError | "exists">;
  failed?: boolean;
  done?: boolean;
  values?: Record<string, string>;
};

const typed = (formData: FormData) => ({
  values: Object.fromEntries(["name", "website", "street", "postalCode", "city", "country", "notes"].map((k) => [k, String(formData.get(k) ?? "")])),
});

// Save a contractor (owners): its own fields, then its contacts as the Edit left them (lib/data/suppliers.ts).
export async function saveContractor(id: string | null, _state: ContractorFormState, formData: FormData): Promise<ContractorFormState> {
  const member = await requireOwner();
  const actor = { userId: member.id };
  if (id !== null && !UUID.test(id)) return { failed: true, ...typed(formData) };
  const parsed = parseContractor(formData);
  if (!parsed.ok) return { errors: parsed.errors, ...typed(formData) };
  if (sameCompanyName(await listCompanies(), parsed.value.name, id ?? undefined)) return { errors: { name: "exists" }, ...typed(formData) };
  let companyId = id;
  try {
    if (companyId) {
      if (!(await updateSupplier(actor, companyId, parsed.value, "maintenance"))) return { failed: true, ...typed(formData) };
    } else {
      companyId = (await addSupplier(actor, { ...parsed.value, category: "maintenance" })).id;
    }
    await saveContacts(actor, companyId, parsed.contacts.map((c) => ({ ...c, id: c.id ?? undefined })));
  } catch {
    return { failed: true, ...typed(formData) };
  }
  revalidatePath("/", "layout");
  return { done: true };
}

// Archive a contractor (or bring it back): it leaves the lists, its history stays.
export async function archiveContractor(id: string, archive: boolean) {
  const member = await requireOwner();
  if (!UUID.test(id)) return;
  await archiveSupplier({ userId: member.id }, id, archive, "maintenance");
  revalidatePath("/", "layout");
}

// Remove a contractor no job uses; one with jobs is archived instead.
export async function removeContractor(id: string) {
  const member = await requireOwner();
  if (!UUID.test(id)) return;
  if (!(await removeSupplier({ userId: member.id }, id, "maintenance"))) await archiveContractor(id, true);
  revalidatePath("/", "layout");
  redirect(companyPath(await getOrganization(), "/contractors"));
}
