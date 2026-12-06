import { cache } from "react";
import type { Member } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { UUID } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";
import { canEdit } from "@/lib/roles";

export type DocumentRow = Tables<"document">;
export const DOCUMENT_BUCKET = "documents"; // private; files are opened through short-lived signed URLs

// An item removed as added by mistake takes its documents with it (a one-off cost's receipts, a fixed cost's or a
// utility's documents): the files first, while their rows still name who uploaded them (the storage rule), then the
// rows. Throws when something can't go, so the item stays.
export async function removeItemDocuments(propertyId: string, link: { expense_id: string } | { contract_id: string } | { utility_id: string }) {
  const [column, id] = Object.entries(link)[0] as ["expense_id" | "contract_id" | "utility_id", string];
  const supabase = await createClient();
  const { data, error } = await supabase.from("document").select("path").eq(column, id).eq("property_id", propertyId);
  if (error) throw error;
  if (data.length === 0) return;
  const { error: filesError } = await supabase.storage.from(DOCUMENT_BUCKET).remove(data.map((d) => d.path));
  if (filesError) throw filesError;
  const { error: rowsError } = await supabase.from("document").delete().eq(column, id).eq("property_id", propertyId);
  if (rowsError) throw rowsError;
}

// A property's documents, newest first (the Insurance tab groups them by policy).
export const getDocuments = cache(async (propertyId: string): Promise<DocumentRow[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("document").select("*").eq("property_id", propertyId).order("created_at", { ascending: false });
  if (error) throw error;
  return data;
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
  const supabase = await createClient();
  const { data, error } = await supabase.from("document").select("*").eq("id", documentId).maybeSingle();
  if (error) throw error;
  return data;
});
