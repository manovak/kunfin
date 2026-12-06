"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireEditorSomewhere, requireOwnerOf } from "@/lib/auth";
import { sameCompanyName } from "@/lib/companies";
import { listCompanies } from "@/lib/costs";
import { archiveCompany as archiveCompanyRow, createCompany, deleteCompany as deleteCompanyRow, saveCompanySettings } from "@/lib/data/companies";
import { addSupplier, removeSupplier, updateSupplier } from "@/lib/data/suppliers";
import { UUID } from "@/lib/properties";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import { isTimeZone } from "@/lib/i18n/locale";
import { getOrganization } from "@/lib/organization";
import { createClient } from "@/lib/supabase/server";
import { findCatalogEntry } from "@/lib/supplier-catalog";
import { MAX_DOCUMENT_BYTES, NAME_MAX, parseCompany, parseOrganization, type SupplierError } from "@/lib/validate";

// done: saved, so the company dialog closes; company: the one just added (a company picker selects it). duplicate: a
// company already has that name (upper and lower case alike), so nothing was saved; a picker offers to select it.
type SavedCompany = { id: string; name: string; category: string };
export type CompanyFormState = {
  errors?: Record<string, SupplierError>;
  values?: Record<string, string>;
  failed?: boolean;
  done?: boolean;
  company?: SavedCompany;
  duplicate?: SavedCompany;
};

// What was typed, so a failed save keeps it.
const typed = (formData: FormData) => ({
  values: {
    name: String(formData.get("name") ?? ""),
    category: String(formData.get("category") ?? ""),
    website: String(formData.get("website") ?? ""),
    catalogKey: String(formData.get("catalogKey") ?? ""),
  },
});

// "From the list" in a supplier's Edit: undefined when the form has no such field (left as it is), null for Not
// linked, the catalog key of an entry that is in a list, or "invalid".
function parseLink(formData: FormData): string | null | undefined | "invalid" {
  if (!formData.has("catalogKey")) return undefined;
  const value = String(formData.get("catalogKey"));
  if (!value) return null;
  return findCatalogEntry(value) ? value : "invalid";
}

// The company dialogs stay on their Settings page: a save refreshes it (the list shows the change) and tells the dialog to close.
function saved(): CompanyFormState {
  revalidatePath("/", "layout");
  return { done: true };
}

// The company that already has this name, if any (except: the one being renamed).
const sameName = async (name: string, except?: string) => {
  const found = sameCompanyName(await listCompanies(), name, except);
  return found && { id: found.id, name: found.name, category: found.category };
};

export async function addCompany(_state: CompanyFormState, formData: FormData): Promise<CompanyFormState> {
  const member = await requireEditorSomewhere(); // editors add a supplier from a bill's list too
  const parsed = parseCompany(formData);
  if (!parsed.ok) return { errors: parsed.errors, ...typed(formData) };
  const duplicate = await sameName(parsed.value.name);
  if (duplicate) return { duplicate, ...typed(formData) };
  try {
    const company = await addSupplier({ userId: member.id }, parsed.value);
    return { ...saved(), company };
  } catch {
    return { failed: true, ...typed(formData) };
  }
}

export async function updateCompany(companyId: string, _state: CompanyFormState, formData: FormData): Promise<CompanyFormState> {
  const member = await requireOwnerOf();
  const parsed = parseCompany(formData);
  if (!parsed.ok) return { errors: parsed.errors, ...typed(formData) };
  const duplicate = await sameName(parsed.value.name, companyId);
  if (duplicate) return { duplicate, ...typed(formData) };
  const link = parseLink(formData);
  if (link === "invalid") return { errors: { catalogKey: "required" }, ...typed(formData) };
  try {
    const changed = await updateSupplier({ userId: member.id }, companyId, { ...parsed.value, ...(link !== undefined && { catalog_key: link }) });
    if (!changed) return { failed: true, ...typed(formData) };
  } catch {
    return { failed: true, ...typed(formData) };
  }
  return saved();
}

// + Add on a country's list (Settings → Suppliers → Directory; a bill's picker too, so editors): the entry becomes one
// of your suppliers, with its website and catalog key. A supplier you already have by that name is linked to the
// entry instead (owners; its own website kept), so it isn't added twice. company: the one added or linked.
export async function addFromCatalog(catalogKey: string): Promise<{ company?: SavedCompany; failed?: boolean }> {
  const member = await requireEditorSomewhere();
  const actor = { userId: member.id };
  const found = findCatalogEntry(catalogKey);
  if (!found) return { failed: true };
  const { entry } = found;
  const companies = await listCompanies();
  const have = companies.find((c) => c.catalog_key === catalogKey) ?? sameCompanyName(companies, entry.name);
  if (have) {
    if (!have.catalog_key) {
      // Only owners may edit a supplier; for an editor it stays as it was, which is fine.
      await updateSupplier(actor, have.id, { catalog_key: catalogKey, website: have.website ?? entry.website ?? null }).catch(() => false);
    }
    revalidatePath("/", "layout");
    return { company: { id: have.id, name: have.name, category: have.category } };
  }
  try {
    const company = await addSupplier(actor, { name: entry.name, category: "bills", website: entry.website ?? null, catalog_key: catalogKey });
    revalidatePath("/", "layout");
    return { company };
  } catch {
    return { failed: true };
  }
}

// A company's Edit (Settings → Companies). error: the name is missing or too long; failed: anything else; name: what was typed.
export type CompanyEditState = { error?: "required" | "tooLong"; failed?: boolean; name?: string; done?: boolean };

// A company's name, logo and time zone, from its Edit in Settings → Companies. Owners of that company and administrators:
// the database allows only them (an update it refuses changes no row, which counts as failed). A replaced or removed
// logo's file goes.
export async function saveCompany(organizationId: string, _state: CompanyEditState, formData: FormData): Promise<CompanyEditState> {
  const member = await requireOwnerOf();
  const name = String(formData.get("name") ?? "");
  const parsed = parseOrganization(formData);
  if (!parsed.ok) return parsed.error === "tooLong" ? { error: "tooLong", name } : { failed: true, name };
  if (!parsed.name) return { error: "required", name };
  const zone = String(formData.get("timeZone") ?? "");
  if (!UUID.test(organizationId) || !isTimeZone(zone)) return { failed: true, name };
  // A replaced logo's old file stays until files move to kunfin's own storage (they still live in Supabase).
  const result = await saveCompanySettings({ userId: member.id }, organizationId, {
    name: parsed.name,
    time_zone: zone,
    ...(parsed.logo !== "keep" && { logo_path: parsed.logo || null }),
  }).catch(() => ({ error: "failed" as const }));
  if (result.error) return { failed: true, name };
  revalidatePath("/", "layout"); // the name, logo and "today" change everywhere
  return { done: true };
}

// Step 1 of a logo: a one-time upload address, so the browser sends the picture (already shrunk) straight to private
// storage; the dialog then saves the path. png: keep a PNG a PNG (a transparent background stays transparent).
// shortcut: a logo uploaded in a dialog that is then cancelled stays in storage unused; clean up if that ever adds up.
export async function prepareLogoUpload(size: number, png: boolean) {
  await requireOwnerOf();
  if (!Number.isInteger(size) || size < 1 || size > MAX_DOCUMENT_BYTES) return { ok: false } as const;
  const path = `organization/${crypto.randomUUID()}.${png ? "png" : "jpg"}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUploadUrl(path);
  if (error) return { ok: false } as const;
  return { ok: true, path, token: data.token } as const;
}

export type NewCompanyState = { error?: "required" | "tooLong" | "full" | "failed"; name?: string; done?: boolean };

// Settings → Companies → New company (administrators; the database allows only them, and 5 companies at most). It
// starts in the time zone of the company you are in; its web name comes from its name (organization_slug).
export async function addOrganization(_state: NewCompanyState, formData: FormData): Promise<NewCompanyState> {
  const member = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "required", name };
  if (name.length > NAME_MAX) return { error: "tooLong", name };
  const result = await createCompany({ userId: member.id }, name, (await getOrganization()).timeZone).catch(() => ({ error: "failed" as const }));
  if (result.error) return { error: result.error === "full" ? "full" : "failed", name };
  revalidatePath("/", "layout");
  return { done: true };
}

export type CompanyError = "lastCompany" | "full" | "hasProperties" | "failed";

// Back to Settings → Companies (one address for every company), with why when refused and which company (at), so the
// page shows it in that company's line.
function companiesPage(error: string | undefined, at = "") {
  const page = "/settings/companies";
  if (!error) return page;
  const why: CompanyError = error === "lastCompany" || error === "full" || error === "hasProperties" ? error : "failed";
  return `${page}?error=${why}${UUID.test(at) ? `&at=${at}` : ""}`;
}

// Archive a company that has properties, or restore it, from Settings → Companies (administrators). Nothing is deleted;
// the database keeps one company active and at most 5.
export async function archiveCompany(organizationId: string, archive: boolean) {
  const member = await requireAdmin();
  const result = UUID.test(organizationId) ? await archiveCompanyRow({ userId: member.id }, organizationId, archive) : { error: "failed" };
  revalidatePath("/", "layout");
  redirect(companiesPage(result.error, organizationId));
}

// Remove a company without properties, from its Edit (administrators): its company-wide reminders and roles go with it,
// and its logo's file (remove_company).
export async function deleteCompany(organizationId: string) {
  const member = await requireAdmin();
  if (!UUID.test(organizationId)) redirect(companiesPage("failed"));
  // Its logo's file stays until files move to kunfin's own storage (they still live in Supabase).
  const result = await deleteCompanyRow({ userId: member.id }, organizationId).catch(() => ({ error: "failed" as const }));
  revalidatePath("/", "layout");
  redirect(companiesPage(result.error, organizationId));
}

// Only a company no cost uses; the database refuses the others (the dialog hides the button for them).
export async function removeCompany(companyId: string) {
  const member = await requireOwnerOf();
  if (!(await removeSupplier({ userId: member.id }, companyId))) throw new Error("This supplier is still in use");
  revalidatePath("/", "layout");
}
