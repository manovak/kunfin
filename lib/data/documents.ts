import { randomUUID } from "node:crypto";
import type { Insertable } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { NoAccess, Refused, requireRow, type Actor } from "./access.ts";
import { removeStoredFiles } from "./files.ts";
import { asRow } from "./rows.ts";

// Documents' records, in the companies the actor can see, and their files (lib/data/files.ts) with them: a record
// removed takes its file in the same step. Owners and editors add, change and remove them; an extra marks a
// property's own document only on a property it was linked to (KU007).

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

// An item's documents (a one-off cost's receipts, a fixed cost's or a utility's documents) and their files, when the
// item goes as added by mistake.
export async function removeItemDocuments(actor: Actor, propertyId: string, link: ItemLink): Promise<void> {
  await requireRow(actor, "property", propertyId, "edit");
  const [column, id] = linkOf(link);
  await db()
    .transaction()
    .execute(async (tx) => {
      const docs = await tx.selectFrom("document").select("path").where(column, "=", id).where("property_id", "=", propertyId).execute();
      await tx.deleteFrom("document").where(column, "=", id).where("property_id", "=", propertyId).execute();
      await removeStoredFiles(tx, docs.map((d) => d.path));
    });
}

export type NewDocument = Omit<Insertable<DB["document"]>, "id" | "uploaded_by" | "created_at">;

// A document's record, for a file already stored at its path. Returns its id.
export async function addDocument(actor: Actor, values: NewDocument): Promise<string> {
  await requireRow(actor, "property", values.property_id, "edit");
  return db()
    .transaction()
    .execute(async (tx) => {
      if (values.extra_id) {
        const linked = await tx.selectFrom("property_link").select("id").where("property_id", "=", values.extra_id).where("main_property_id", "=", values.property_id).executeTakeFirst();
        if (!linked) throw new Refused("KU007");
      }
      const stored = await tx.selectFrom("stored_file").select("path").where("path", "=", values.path).executeTakeFirst();
      if (!stored) throw new NoAccess(); // its file was never stored
      const id = randomUUID();
      await tx.insertInto("document").values({ ...values, id, uploaded_by: actor.userId }).execute();
      return id;
    });
}

// A document's note and, for a property's own document, its type and the extra it is for.
export async function changeDocument(actor: Actor, id: string, values: { note?: string | null; category?: string | null; extra_id?: string | null }): Promise<void> {
  await requireRow(actor, "document", id, "edit");
  await db()
    .transaction()
    .execute(async (tx) => {
      const doc = await tx.selectFrom("document").select("property_id").where("id", "=", id).executeTakeFirstOrThrow();
      if (values.extra_id) {
        const linked = await tx.selectFrom("property_link").select("id").where("property_id", "=", values.extra_id).where("main_property_id", "=", doc.property_id).executeTakeFirst();
        if (!linked) throw new Refused("KU007");
      }
      await tx.updateTable("document").set(values).where("id", "=", id).execute();
    });
}

// A document and its file.
export async function removeDocument(actor: Actor, id: string): Promise<void> {
  await requireRow(actor, "document", id, "edit");
  await db()
    .transaction()
    .execute(async (tx) => {
      const doc = await tx.selectFrom("document").select("path").where("id", "=", id).forUpdate().executeTakeFirst();
      if (!doc) throw new NoAccess();
      await tx.deleteFrom("document").where("id", "=", id).execute();
      await removeStoredFiles(tx, [doc.path]);
    });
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
