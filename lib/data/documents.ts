import { db } from "../db/client.ts";
import { NoAccess, requireRow, type Actor } from "./access.ts";
import { asRow } from "./rows.ts";

// Documents' records as the pages read them (the files themselves are opened elsewhere), in the companies the actor
// can see.

// A property's documents, newest first.
export async function documentsOf(actor: Actor, propertyId: string) {
  try {
    await requireRow(actor, "property", propertyId, "view");
  } catch (error) {
    if (error instanceof NoAccess) return [];
    throw error;
  }
  const rows = await db().selectFrom("document").selectAll().where("property_id", "=", propertyId).orderBy("created_at", "desc").execute();
  return rows.map(asRow);
}

type ItemLink = { expense_id: string } | { contract_id: string } | { utility_id: string };
const linkOf = (link: ItemLink) => Object.entries(link)[0] as ["expense_id" | "contract_id" | "utility_id", string];

// The file paths of an item's documents (a one-off cost's receipts, a fixed cost's or a utility's documents), for an
// editor of the property's company.
export async function itemDocumentPaths(actor: Actor, propertyId: string, link: ItemLink): Promise<string[]> {
  await requireRow(actor, "property", propertyId, "edit");
  const [column, id] = linkOf(link);
  return (await db().selectFrom("document").select("path").where(column, "=", id).where("property_id", "=", propertyId).execute()).map((d) => d.path);
}

// Their records, once the files are gone.
export async function removeItemDocumentRows(actor: Actor, propertyId: string, link: ItemLink): Promise<void> {
  await requireRow(actor, "property", propertyId, "edit");
  const [column, id] = linkOf(link);
  await db().deleteFrom("document").where(column, "=", id).where("property_id", "=", propertyId).execute();
}

// One document, or null when there is none or it isn't the actor's to see.
export async function findDocument(actor: Actor, id: string) {
  try {
    await requireRow(actor, "document", id, "view");
  } catch (error) {
    if (error instanceof NoAccess) return null;
    throw error;
  }
  const row = await db().selectFrom("document").selectAll().where("id", "=", id).executeTakeFirst();
  return row ? asRow(row) : null;
}
