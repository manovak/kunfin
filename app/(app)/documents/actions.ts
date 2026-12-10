"use server";

import { canEdit } from "@/lib/roles";
import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { getContract, getExpense, getUtility } from "@/lib/costs";
import { getLease } from "@/lib/leases";
import { getMaintenanceEntry } from "@/lib/maintenance";
import { addDocument, changeDocument, removeDocument as removeDocumentRow } from "@/lib/data/documents";
import { discardUpload } from "@/lib/data/files";
import { getDocument } from "@/lib/documents";
import { extraRefusal } from "@/lib/extras";
import { extraOf, getExtraParts, getProperty } from "@/lib/properties";
import { tried } from "@/lib/tried";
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

// Step 1: where the file goes, so the browser sends it there (lib/upload.ts sendFile; lib/data/files.ts checks who may).
export async function prepareDocumentUpload(propertyId: string, link: DocumentLink, file: FileInfo) {
  const can = await canAdd(propertyId, link);
  if (can !== true) return { ok: false, error: "failed", extraRefused: can === "extra" } as const;
  const meta = parseDocumentMeta(file);
  if (!meta.ok) return meta;
  const path = `${propertyId}/${crypto.randomUUID()}.${meta.value.extension}`;
  return { ok: true, path } as const;
}

// Step 2, after the upload: the row that lists the file, with its one-line note if one was given (Add documents). The
// path must be one step 1 could have made.
export async function saveDocument(propertyId: string, link: DocumentLink, path: string, file: FileInfo, note = "") {
  const can = await canAdd(propertyId, link);
  if (can !== true || note.trim().length > 200) return { ok: false, extraRefused: can === "extra" } as const;
  const meta = parseDocumentMeta(file);
  const expected = new RegExp(`^${propertyId}/[0-9a-f-]{36}\\.${meta.ok ? meta.value.extension : "-"}$`);
  if (!meta.ok || !expected.test(path)) return { ok: false } as const;
  const actor = { userId: (await requireEditor()).id };
  const { error } = await tried(() => addDocument(actor, {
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
  }));
  if (error) {
    await discardUpload(actor, path).catch(() => undefined); // don't keep a file nothing lists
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
  const change = { ...parsed.value, ...(extra.value === undefined ? {} : { extra_id: extra.value }) };
  const { error } = await tried(() => changeDocument({ userId: member.id }, document.id, change));
  if (error) return { ...extraRefusal(error), values };
  revalidatePath("/", "layout");
  return { done: true }; // its Edit dialog closes
}

// Owners and editors; its file goes with it.
export async function removeDocument(documentId: string) {
  const member = await requireEditor();
  const document = await getDocument(documentId);
  if (!document) return;
  const property = await getProperty(document.property_id);
  if (!property || property.archived_at) return;
  if (!canEdit(member)) return;
  await removeDocumentRow({ userId: member.id }, document.id);
  revalidatePath("/", "layout");
}
