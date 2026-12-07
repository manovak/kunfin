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
