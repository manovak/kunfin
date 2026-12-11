import { sql, type Kysely, type Transaction } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { NoAccess, Refused, refuseInDemo, requireAdmin, requireRow, requireSomewhere, type Actor } from "./access.ts";

// Uploaded files, kept in the database (stored_file, db/migrations/0003_files.sql). A file is reached only through the
// row that names it, so who may read or write one is who may read or change that row:
// - a property's document: <property id>/<random id>.<pdf|jpg|png>; its editors add one, its members open it;
// - a property's photo: property-photos/<property id>/<random id>.jpg; its owners set it, its members see it;
// - a company's logo: organization/<random id>.<png|jpg>; an owner adds one, its members see it.
// An upload is checked to really be the PDF, JPEG or PNG it says it is, at most 5 MB, and never replaces a file.

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const DOCUMENT = new RegExp(`^(${ID})/${ID}\\.(pdf|jpg|png)$`);
const PHOTO = new RegExp(`^property-photos/(${ID})/${ID}\\.jpg$`);
const LOGO = new RegExp(`^organization/${ID}\\.(png|jpg)$`);
const TYPE_OF: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" };

// What a path is for, and the type its name says.
function pathKind(path: string): { kind: "document" | "photo"; propertyId: string; type: string } | { kind: "logo"; type: string } | null {
  const document = DOCUMENT.exec(path);
  if (document) return { kind: "document", propertyId: document[1], type: TYPE_OF[document[2]] };
  const photo = PHOTO.exec(path);
  if (photo) return { kind: "photo", propertyId: photo[1], type: "image/jpeg" };
  const logo = LOGO.exec(path);
  return logo ? { kind: "logo", type: TYPE_OF[logo[1]] } : null;
}

// The type the bytes themselves show (their first bytes), or null for anything else.
export function sniffType(bytes: Uint8Array): string | null {
  const starts = (...head: number[]) => head.every((b, i) => bytes[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf"; // %PDF-
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return null;
}

// Checks the actor may write the file at path; returns what it is.
async function requireWrite(actor: Actor, path: string) {
  const kind = pathKind(path);
  if (!kind) throw new NoAccess();
  if (kind.kind === "logo") await requireSomewhere(actor, "own");
  else await requireRow(actor, "property", kind.propertyId, kind.kind === "photo" ? "own" : "edit");
  return kind;
}

// Keep an uploaded file at its path. Refused: "wrongType" (not the PDF, JPEG or PNG its name says), "tooBig", "exists".
export async function storeUpload(actor: Actor, path: string, bytes: Uint8Array): Promise<void> {
  refuseInDemo();
  const kind = await requireWrite(actor, path);
  if (bytes.length < 1 || bytes.length > MAX_FILE_BYTES) throw new Refused("tooBig");
  if (sniffType(bytes) !== kind.type) throw new Refused("wrongType");
  try {
    await db()
      .insertInto("stored_file")
      .values({ path, content: Buffer.from(bytes), mime_type: kind.type, size_bytes: bytes.length, created_by: actor.userId })
      .execute();
  } catch (error) {
    if ((error as { errno?: number }).errno === 1062) throw new Refused("exists");
    throw error;
  }
}

// An upload no row came to name (its save failed): it goes, unless a row names it after all.
export async function discardUpload(actor: Actor, path: string): Promise<void> {
  await requireWrite(actor, path);
  const named = await Promise.all([
    db().selectFrom("document").select("id").where("path", "=", path).executeTakeFirst(),
    db().selectFrom("property").select("id").where("photo_path", "=", path).executeTakeFirst(),
    db().selectFrom("organization").select("id").where("logo_path", "=", path).executeTakeFirst(),
  ]);
  if (named.some(Boolean)) return;
  await db().deleteFrom("stored_file").where("path", "=", path).execute();
}

type StoredFile = { content: Buffer; mime_type: string };
const fileAt = (path: string): Promise<StoredFile | undefined> => db().selectFrom("stored_file").select(["content", "mime_type"]).where("path", "=", path).executeTakeFirst();

// null when the row isn't the actor's to see (or doesn't exist).
async function seen<T>(check: () => Promise<unknown>, read: () => Promise<T>): Promise<T | null> {
  try {
    await check();
  } catch (error) {
    if (error instanceof NoAccess) return null;
    throw error;
  }
  return read();
}

// A document's file with its name, for its members.
export async function documentFile(actor: Actor, documentId: string): Promise<(StoredFile & { name: string }) | null> {
  return seen(
    () => requireRow(actor, "document", documentId, "view"),
    async () => {
      const doc = await db().selectFrom("document").select(["path", "name"]).where("id", "=", documentId).executeTakeFirst();
      const file = doc && (await fileAt(doc.path));
      return file ? { ...file, name: doc.name } : null;
    },
  );
}

// A property's photo, for its members.
export async function propertyPhoto(actor: Actor, propertyId: string): Promise<StoredFile | null> {
  return seen(
    () => requireRow(actor, "property", propertyId, "view"),
    async () => {
      const property = await db().selectFrom("property").select("photo_path").where("id", "=", propertyId).executeTakeFirst();
      return (property?.photo_path && (await fileAt(property.photo_path))) || null;
    },
  );
}

// A company's logo, for its members.
export async function companyLogo(actor: Actor, organizationId: string): Promise<StoredFile | null> {
  return seen(
    () => requireRow(actor, "organization", organizationId, "view"),
    async () => {
      const company = await db().selectFrom("organization").select("logo_path").where("id", "=", organizationId).executeTakeFirst();
      return (company?.logo_path && (await fileAt(company.logo_path))) || null;
    },
  );
}

// For lib/data's own writes, in the transaction that removes or replaces the row naming them (the caller has checked
// the actor's role): files gone, or one moved to a new path.
export async function removeStoredFiles(ex: Kysely<DB> | Transaction<DB>, paths: (string | null)[]): Promise<void> {
  const gone = paths.filter((p): p is string => typeof p === "string" && p.length > 0);
  if (gone.length) await ex.deleteFrom("stored_file").where("path", "in", gone).execute();
}

export async function moveStoredFile(tx: Transaction<DB>, from: string, to: string): Promise<void> {
  await tx.updateTable("stored_file").set({ path: to }).where("path", "=", from).execute();
}

// Which of these paths have a stored file (a document listed whose file is missing is left out of a download).
export async function storedAmong(actor: Actor, paths: string[]): Promise<Set<string>> {
  await requireSomewhere(actor, "view");
  if (paths.length === 0) return new Set();
  return new Set((await db().selectFrom("stored_file").select("path").where("path", "in", paths).execute()).map((f) => f.path));
}

// How much kunfin keeps (Settings → Backup & Export, administrators): its data's size (the files' table left out) and
// its files' count and size.
export async function storageUsage(actor: Actor): Promise<{ data_bytes: number; file_bytes: number; files: number }> {
  await requireAdmin(actor);
  const [tables, files] = await Promise.all([
    db()
      .selectFrom(sql<{ table_name: string; size: number }>`(select table_name, data_length + index_length as size from information_schema.tables where table_schema = database())`.as("t"))
      .select(sql<number>`coalesce(sum(size), 0)`.as("bytes"))
      .where("table_name", "<>", "stored_file")
      .executeTakeFirstOrThrow(),
    db().selectFrom("stored_file").select([sql<number>`count(*)`.as("files"), sql<number>`coalesce(sum(size_bytes), 0)`.as("bytes")]).executeTakeFirstOrThrow(),
  ]);
  return { data_bytes: Number(tables.bytes), file_bytes: Number(files.bytes), files: Number(files.files) };
}

// Any stored file by its path, for an administrator (the backup takes every file).
export async function fileForBackup(actor: Actor, path: string): Promise<StoredFile | null> {
  await requireAdmin(actor);
  return (await fileAt(path)) ?? null;
}
