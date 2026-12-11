import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { DEMO_LOGINS, DEMO_PASSWORD } from "../demo-data.ts";
import { Refused } from "./access.ts";
import { deleteLogin, endOtherSessions, endSession, passwordIsRight, setEmail, setPassword } from "./auth.ts";
import { restoreRows } from "./backup.ts";
import { refreshDemo, signInAsDemo } from "./demo.ts";
import { storeUpload } from "./files.ts";
import { deleteAccount } from "./me.ts";
import { cancelInvite, createInvite, createSignInLink, removeMember, renewInvite, setAdmin, setRole } from "./people.ts";
import { checkUses } from "./property-writes.ts";
import { companyProperties } from "./properties.ts";

// The demo's daily load, on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const count = async (table: "organization" | "property" | "member" | "auth_user" | "lease" | "booking") => Number((await db().selectFrom(table).select((eb) => eb.fn.countAll().as("n")).executeTakeFirstOrThrow()).n);

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
});
after(async () => {
  if (url) await db().destroy();
});

test("refreshDemo: loads the demo once a day (from 03:00 in Stockholm), and the next day starts again from fresh data", { skip }, async () => {
  const noon = new Date("2027-03-10T11:00:00Z");
  assert.equal(await refreshDemo(url as string, noon), "loaded");
  assert.deepEqual([await count("organization"), await count("property"), await count("member"), await count("auth_user")], [3, 14, 4, 4]);
  // Every document and photo has its file, a PDF or a JPEG as it says. Photos only where demo/photos is (kunfin-hub);
  // without it the properties have none, and the demo loads all the same.
  const stored = new Map((await db().selectFrom("stored_file").select(["path", "mime_type", "content"]).execute()).map((f) => [f.path, f]));
  const documents = (await db().selectFrom("document").select("path").execute()).map((d) => d.path);
  const photos = (await db().selectFrom("property").select("photo_path").where("photo_path", "is not", null).execute()).map((p) => p.photo_path as string);
  assert.ok(documents.length >= 15, `${documents.length} documents`);
  assert.equal(photos.length >= 8, existsSync(path.join("demo", "photos")), `${photos.length} photos`);
  for (const path of [...documents, ...photos]) {
    const file = stored.get(path);
    assert.ok(file, path);
    const start = [...file.content.subarray(0, 4)];
    assert.deepEqual(file.mime_type === "application/pdf" ? start : start.slice(0, 3), file.mime_type === "application/pdf" ? [0x25, 0x50, 0x44, 0x46] : [0xff, 0xd8, 0xff], path); // %PDF, or a JPEG's start
  }

  // Every login works with the shown password; every property keeps the app's own rules (KU001-KU005).
  const people = await db().selectFrom("auth_user").select(["id", "email"]).execute();
  for (const login of DEMO_LOGINS) {
    const person = people.find((p) => p.email === login.email);
    assert.ok(person && (await passwordIsRight(person.id, DEMO_PASSWORD)), login.email);
  }
  for (const { id } of await db().selectFrom("property").select("id").execute()) {
    await db().transaction().execute((tx) => checkUses(tx, id));
  }
  const admin = people.find((p) => p.email === DEMO_LOGINS[0].email)?.id as string;
  for (const { id } of await db().selectFrom("organization").select("id").execute()) assert.ok((await companyProperties({ userId: admin }, id)).length > 0);

  // The same demo day: nothing happens, also at 02:00 the next night (the day turns at 03:00).
  assert.equal(await refreshDemo(url as string, new Date("2027-03-11T01:00:00Z")), "current");
  // The next demo day: emptied and loaded again, nothing doubled.
  const leases = await count("lease");
  await db().updateTable("organization").set({ name: "Changed by a visitor" }).execute();
  assert.equal(await refreshDemo(url as string, new Date("2027-03-11T03:00:00Z")), "loaded");
  assert.deepEqual([await count("organization"), await count("property"), await count("auth_user"), await count("lease")], [3, 14, 4, leases]);
  assert.equal(await db().selectFrom("organization").select("id").where("name", "=", "Changed by a visitor").executeTakeFirst(), undefined);
});

test("in the demo, account changes, people, restore and file uploads are refused first; one-click sign-in is the demo's only", async () => {
  const actor = { userId: "00000000-0000-4000-8000-000000000009" };
  const blocked: [string, () => Promise<unknown>][] = [
    ["setPassword", () => setPassword(actor.userId, "a-new-password")],
    ["setEmail", () => setEmail(actor.userId, "new@example.com", "")],
    ["deleteLogin", () => deleteLogin(actor.userId)],
    ["endSession", () => endSession(actor.userId, "any")],
    ["endOtherSessions", () => endOtherSessions(actor.userId, "any")],
    ["deleteAccount", () => deleteAccount(actor)],
    ["setRole", () => setRole(actor, "any", actor.userId, "viewer")],
    ["setAdmin", () => setAdmin(actor, actor.userId, true)],
    ["removeMember", () => removeMember(actor, actor.userId)],
    ["createInvite", () => createInvite(actor, { email: "a@example.com", name: "A", admin: false, roles: [], token: "t" })],
    ["renewInvite", () => renewInvite(actor, "any", "t")],
    ["cancelInvite", () => cancelInvite(actor, "any")],
    ["createSignInLink", () => createSignInLink(actor, actor.userId, "t")],
    ["storeUpload", () => storeUpload(actor, "any", new Uint8Array([1]))],
    ["restoreRows", () => restoreRows(actor, {}, {})],
  ];
  process.env.DEMO_MODE = "1";
  try {
    for (const [name, call] of blocked) await assert.rejects(call(), (e: unknown) => e instanceof Refused && e.code === "demo", name);
  } finally {
    delete process.env.DEMO_MODE;
  }
  assert.equal(await signInAsDemo(new Headers(), "admin"), false, "no demo sign-in without DEMO_MODE");
});

test("refreshDemo: a database with data it didn't load is never touched", { skip }, async () => {
  await emptyTestDatabase(url as string);
  await migrate(url as string);
  await db().insertInto("organization").values({ id: "00000000-0000-4000-8000-000000000001", slug: "real-company", name: "Real company" }).execute();
  assert.equal(await refreshDemo(url as string), "refused");
  assert.deepEqual([await count("organization"), await count("property")], [1, 0]);
});
