import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess, Refused } from "./access.ts";
import { saveCompanySettings } from "./companies.ts";
import { addDocument, removeDocument, removeItemDocuments } from "./documents.ts";
import { companyLogo, discardUpload, documentFile, propertyPhoto, sniffType, storeUpload } from "./files.ts";
import { updateProperty } from "./property-writes.ts";

// Files kept in the database: who may store and open them, what is accepted, and that a file goes with its row, on an
// empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { owner: randomUUID(), editor: randomUUID(), viewer: randomUUID(), outsider: randomUUID(), a: randomUUID(), b: randomUUID(), flat: randomUUID(), inB: randomUUID() };
const as = (userId: string) => ({ userId });
const PDF = new TextEncoder().encode("%PDF-1.4 example");
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const HTML = new TextEncoder().encode("<html><script>alert(1)</script>");
const docPath = (property: string, ext = "pdf") => `${property}/${randomUUID()}.${ext}`;
const refused = (code: string) => (error: unknown) => error instanceof Refused && error.code === code;
const stored = async (path: string) => Boolean(await db().selectFrom("stored_file").select("path").where("path", "=", path).executeTakeFirst());
const doc = (path: string) => ({ property_id: ids.flat, path, name: "Lease.pdf", size_bytes: PDF.length, mime_type: "application/pdf", category: "other" });

test("sniffType: the bytes say what a file is", () => {
  assert.equal(sniffType(PDF), "application/pdf");
  assert.equal(sniffType(JPEG), "image/jpeg");
  assert.equal(sniffType(PNG), "image/png");
  assert.equal(sniffType(HTML), null);
});

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values([{ id: ids.a, slug: "company-a" }, { id: ids.b, slug: "company-b" }]).execute();
  await db()
    .insertInto("member")
    .values(["owner", "editor", "viewer", "outsider"].map((k) => ({ user_id: ids[k as keyof typeof ids], display_name: k })))
    .execute();
  await db()
    .insertInto("membership")
    .values([
      { organization_id: ids.a, user_id: ids.owner, role: "owner" },
      { organization_id: ids.a, user_id: ids.editor, role: "editor" },
      { organization_id: ids.a, user_id: ids.viewer, role: "viewer" },
    ])
    .execute();
  await db()
    .insertInto("property")
    .values([
      { id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split" },
      { id: ids.inB, organization_id: ids.b, street: "Cedrova 9", city: "Split" },
    ])
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("store: editors add documents to their properties; only what the name says, at most 5 MB, never over another", { skip }, async () => {
  const path = docPath(ids.flat);
  await assert.rejects(storeUpload(as(ids.viewer), path, PDF), NoAccess);
  await assert.rejects(storeUpload(as(ids.editor), docPath(ids.inB), PDF), NoAccess, "another company's property");
  await assert.rejects(storeUpload(as(ids.editor), `../${path}`, PDF), NoAccess, "a path that is no file's");
  await assert.rejects(storeUpload(as(ids.editor), path, HTML), refused("wrongType"));
  await assert.rejects(storeUpload(as(ids.editor), docPath(ids.flat, "png"), JPEG), refused("wrongType"), "a JPEG named .png");
  await assert.rejects(storeUpload(as(ids.editor), path, new Uint8Array(5 * 1024 * 1024 + 1)), refused("tooBig"));
  await storeUpload(as(ids.editor), path, PDF);
  await assert.rejects(storeUpload(as(ids.editor), path, PDF), refused("exists"));
  await assert.rejects(storeUpload(as(ids.editor), `property-photos/${ids.flat}/${randomUUID()}.jpg`, JPEG), NoAccess, "a photo is the owners'");
});

test("documents: open for members, removed with their file; an upload no row names is discarded", { skip }, async () => {
  const path = docPath(ids.flat);
  await storeUpload(as(ids.editor), path, PDF);
  await assert.rejects(addDocument(as(ids.editor), doc(docPath(ids.flat))), NoAccess, "a file never stored");
  const id = await addDocument(as(ids.editor), doc(path));
  const file = await documentFile(as(ids.viewer), id);
  assert.deepEqual([file?.name, file?.mime_type, file?.content.toString()], ["Lease.pdf", "application/pdf", "%PDF-1.4 example"]);
  assert.equal(await documentFile(as(ids.outsider), id), null);
  await discardUpload(as(ids.editor), path);
  assert.ok(await stored(path), "a file a row names stays");
  await removeDocument(as(ids.editor), id);
  assert.equal(await stored(path), false);

  const loose = docPath(ids.flat);
  await storeUpload(as(ids.editor), loose, PDF);
  await discardUpload(as(ids.editor), loose);
  assert.equal(await stored(loose), false);

  const expense = randomUUID();
  await db().insertInto("expense").values({ id: expense, property_id: ids.flat, spent_on: "2026-02-01", description: "Paint", amount_cents: 100 }).execute();
  const receipt = docPath(ids.flat);
  await storeUpload(as(ids.editor), receipt, PDF);
  await addDocument(as(ids.editor), { ...doc(receipt), category: null, expense_id: expense });
  await removeItemDocuments(as(ids.editor), ids.flat, { expense_id: expense });
  assert.equal(await stored(receipt), false);
});

test("photo and logo: set by owners, seen by members; the one replaced goes", { skip }, async () => {
  const first = `property-photos/${ids.flat}/${randomUUID()}.jpg`;
  const second = `property-photos/${ids.flat}/${randomUUID()}.jpg`;
  await storeUpload(as(ids.owner), first, JPEG);
  await storeUpload(as(ids.owner), second, JPEG);
  await assert.rejects(updateProperty(as(ids.owner), ids.flat, { photo_path: `property-photos/${ids.flat}/${randomUUID()}.jpg` }), NoAccess, "never stored");
  await updateProperty(as(ids.owner), ids.flat, { photo_path: first });
  assert.equal((await propertyPhoto(as(ids.viewer), ids.flat))?.mime_type, "image/jpeg");
  assert.equal(await propertyPhoto(as(ids.outsider), ids.flat), null);
  await updateProperty(as(ids.owner), ids.flat, { photo_path: second });
  assert.equal(await stored(first), false);

  const logo = `organization/${randomUUID()}.png`;
  await assert.rejects(storeUpload(as(ids.editor), logo, PNG), NoAccess, "a logo is an owner's");
  await storeUpload(as(ids.owner), logo, PNG);
  await saveCompanySettings(as(ids.owner), ids.a, { name: "Example Estate", time_zone: "Europe/Zagreb", logo_path: logo });
  assert.equal((await companyLogo(as(ids.viewer), ids.a))?.mime_type, "image/png");
  assert.equal(await companyLogo(as(ids.outsider), ids.a), null);
  await saveCompanySettings(as(ids.owner), ids.a, { name: "Example Estate", time_zone: "Europe/Zagreb", logo_path: null });
  assert.equal(await stored(logo), false);
});
