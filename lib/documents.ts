import { cache } from "react";
import { getActor, type Member } from "@/lib/auth";
import { documentsOf, findDocument, removeItemDocuments as removeItemRows } from "@/lib/data/documents";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { UUID } from "@/lib/properties";
import type { Tables } from "@/lib/supabase/database.types";
import { canEdit } from "@/lib/roles";

export type DocumentRow = Tables<"document">;
export const DOCUMENT_BUCKET = "documents"; // the Supabase version's private bucket: a backup's documents/ folder

// An item removed as added by mistake takes its documents with it (a one-off cost's receipts, a fixed cost's or a
// utility's documents), their files too (lib/data/documents.ts). Throws when something can't go, so the item stays.
export async function removeItemDocuments(propertyId: string, link: { expense_id: string } | { contract_id: string } | { utility_id: string }) {
  const actor = await getActor();
  if (!actor) throw new Error("Not signed in");
  await removeItemRows(actor, propertyId, link);
}

// A property's documents, newest first (the Insurance tab groups them by policy).
export const getDocuments = cache(async (propertyId: string): Promise<DocumentRow[]> => {
  const actor = await getActor();
  return actor ? documentsOf(actor, propertyId) : [];
});

// An item's documents for its Documents section (components/documents-section.tsx): the day each was added, and
// whether this member may remove it (owners any, a co-owner those they added; none on an archived property).
export function sectionDocuments(documents: DocumentRow[], member: Member, open: boolean) {
  return documents.map((d) => ({
    id: d.id,
    name: d.name,
    added: formatDate(member.locale, todayIso(new Date(d.created_at))),
    removable: open && canEdit(member),
  }));
}

export const getDocument = cache(async (documentId: string): Promise<DocumentRow | null> => {
  if (!UUID.test(documentId)) return null; // a typo in the URL is "not found", not a database error
  const actor = await getActor();
  return actor ? findDocument(actor, documentId) : null;
});
