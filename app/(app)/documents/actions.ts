"use server";

import { canEdit } from "@/lib/roles";
import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { getContract, getExpense, getUtility } from "@/lib/costs";
import { getLease } from "@/lib/leases";
import { getMaintenanceEntry } from "@/lib/maintenance";
import { DOCUMENT_BUCKET, getDocument } from "@/lib/documents";
import { extraRefusal } from "@/lib/extras";
import { extraOf, getExtraParts, getProperty } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import { isDocumentCategory, parseDocumentEdit, parseDocumentMeta } from "@/lib/validate";
import type { CostFormState } from "../properties/[id]/bills/actions";

type FileInfo = { name: string; size: number; type: string };
// What a document belongs to besides its property: an insurance policy or fixed cost (contractId), a maintenance entry,
// a lease, a one-off cost (its receipt) or a utility; at most one. With none of them it is the property's own document,
// which needs a category (its type) and may be for one of the property's extras (extraId; an item's documents go with
// their item's extra).
export type DocumentLink = { contractId?: string; maintenanceId?: string; leaseId?: string; expenseId?: string; utilityId?: string; category?: string; extraId?: string };

const linkCount = (link: DocumentLink) => [link.contractId, link.maintenanceId, link.leaseId, link.expenseId, link.utilityId].filter(Boolean).length;

// Owners and editors add documents (viewers can't); nothing changes on an archived property. The policy, entry, lease or cost must
// be this property's. "extra": the extra it is for isn't one of the property's (the For select says so).
async function canAdd(propertyId: string, link: DocumentLink): Promise<boolean | "extra"> {
  await requireEditor();
  const property = await getProperty(propertyId);
  if (!property || property.archived_at || linkCount(link) > 1) return false;
  if (link.extraId && (linkCount(link) > 0 || !(await getExtraParts(property, {})).current.some(([id]) => id === link.extraId))) return "extra";
  if (link.contractId) return (await getContract(propertyId, link.contractId)) !== null;
  if (link.maintenanceId) return (await getMaintenanceEntry(propertyId, link.maintenanceId)) !== null;
  if (link.leaseId) return (await getLease(propertyId, link.leaseId)) !== null;
  if (link.expenseId) return (await getExpense(propertyId, link.expenseId)) !== null;
  if (link.utilityId) return (await getUtility(propertyId, link.utilityId)) !== null;
  return isDocumentCategory(link.category);
}

// Step 1: a one-time upload address, so the browser sends the file straight to storage
// (requests through the app itself are limited to about 4.5 MB on Vercel).
export async function prepareDocumentUpload(propertyId: string, link: DocumentLink, file: FileInfo) {
  const can = await canAdd(propertyId, link);
  if (can !== true) return { ok: false, error: "failed", extraRefused: can === "extra" } as const;
  const meta = parseDocumentMeta(file);
  if (!meta.ok) return meta;
  const path = `${propertyId}/${crypto.randomUUID()}.${meta.value.extension}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUploadUrl(path);
  if (error) return { ok: false, error: "failed" } as const;
  return { ok: true, path, token: data.token } as const;
}

// Step 2, after the upload: the row that lists the file, with its one-line note if one was given (Add documents). The
// path must be one step 1 could have made.
export async function saveDocument(propertyId: string, link: DocumentLink, path: string, file: FileInfo, note = "") {
  const can = await canAdd(propertyId, link);
  if (can !== true || note.trim().length > 200) return { ok: false, extraRefused: can === "extra" } as const;
  const meta = parseDocumentMeta(file);
  const expected = new RegExp(`^${propertyId}/[0-9a-f-]{36}\\.${meta.ok ? meta.value.extension : "-"}$`);
  if (!meta.ok || !expected.test(path)) return { ok: false } as const;
  const supabase = await createClient();
  const { error } = await supabase.from("document").insert({
    property_id: propertyId,
    contract_id: link.contractId ?? null,
    maintenance_id: link.maintenanceId ?? null,
    lease_id: link.leaseId ?? null,
    expense_id: link.expenseId ?? null,
    utility_id: link.utilityId ?? null,
    category: linkCount(link) === 0 ? (link.category ?? null) : null,
    extra_id: linkCount(link) === 0 ? (link.extraId ?? null) : null,
    path,
    name: meta.value.name,
    size_bytes: meta.value.size_bytes,
    mime_type: meta.value.mime_type,
    note: note.trim() || null,
  });
  if (error) {
    await supabase.storage.from(DOCUMENT_BUCKET).remove([path]); // don't keep a file nothing lists
    return { ok: false, extraRefused: error.code === "KU007" } as const;
  }
  revalidatePath("/", "layout");
  return { ok: true } as const;
}

// The note and, for the property's own documents, the type and the extra it is for: owners or whoever uploaded it
// (the database allows changing only these three). Back to the Documents tab.
export async function updateDocument(documentId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const member = await requireEditor();
  const values = { note: String(formData.get("note") ?? ""), category: String(formData.get("category") ?? ""), extraId: String(formData.get("extraId") ?? "") };
  const document = await getDocument(documentId);
  const property = document && (await getProperty(document.property_id));
  if (!document || !property || property.archived_at || !canEdit(member)) {
    return { failed: true, values };
  }
  const own = !document.contract_id && !document.maintenance_id && !document.lease_id && !document.expense_id && !document.utility_id;
  const parsed = parseDocumentEdit(formData, own);
  const extra = own ? await extraOf(property.id, formData, document.extra_id) : ({ ok: true, value: undefined } as const);
  if (!parsed.ok || !extra.ok) return { errors: parsed.ok ? {} : parsed.errors, extraRefused: !extra.ok, values };
  const supabase = await createClient();
  const { error } = await supabase.from("document").update({ ...parsed.value, ...(extra.value === undefined ? {} : { extra_id: extra.value }) }).eq("id", document.id);
  if (error) return { ...extraRefusal(error), values };
  revalidatePath("/", "layout");
  return { done: true }; // its Edit dialog closes
}

// Owners, or whoever uploaded it. The file goes first, while its row still names the uploader (the storage rule).
export async function removeDocument(documentId: string) {
  const member = await requireEditor();
  const document = await getDocument(documentId);
  if (!document) return;
  const property = await getProperty(document.property_id);
  if (!property || property.archived_at) return;
  if (!canEdit(member)) return;
  const supabase = await createClient();
  const { error: fileError } = await supabase.storage.from(DOCUMENT_BUCKET).remove([document.path]);
  if (fileError) throw fileError;
  const { error } = await supabase.from("document").delete().eq("id", document.id);
  if (error) throw error;
  revalidatePath("/", "layout");
}
