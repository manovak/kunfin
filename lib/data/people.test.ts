import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { createLogin, signIn } from "./auth.ts";
import * as people from "./people.ts";

// People on an empty TEST_DATABASE_URL (skipped without it; the one administrator must be the only one): two
// companies, an administrator, an owner of each.
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const company = { a: randomUUID(), b: randomUUID() };
let admin = "";
let ownerA = "";
let ownerB = "";

async function person(isAdmin = false) {
  const userId = await createLogin({ email: `m-${randomUUID().slice(0, 8)}@example.com`, name: "Example", password: "a good password" });
  await db().insertInto("member").values({ user_id: userId, display_name: "Example", is_admin: isAdmin }).execute();
  return userId;
}

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  const suffix = randomUUID().slice(0, 8);
  await db().insertInto("organization").values([{ id: company.a, slug: `people-a-${suffix}` }, { id: company.b, slug: `people-b-${suffix}` }]).execute();
  admin = await person(true);
  ownerA = await person();
  ownerB = await person();
  await db().insertInto("membership").values([{ organization_id: company.a, user_id: ownerA, role: "owner" }, { organization_id: company.b, user_id: ownerB, role: "owner" }]).execute();
});
after(async () => {
  if (url) await db().destroy();
});

const as = (userId: string) => ({ userId });
const email = () => `invite-${randomUUID().slice(0, 8)}@example.com`;

test("invites: owners to their own companies only; administrators only by an administrator", { skip }, async () => {
  assert.deepEqual(await people.createInvite(as(ownerA), { email: email(), name: "", admin: false, roles: [{ organization_id: company.a, role: "editor" }], token: randomUUID() }), {});
  assert.equal((await people.createInvite(as(ownerA), { email: email(), name: "", admin: false, roles: [{ organization_id: company.b, role: "editor" }], token: randomUUID() })).error, "notAllowed");
  assert.equal((await people.createInvite(as(ownerA), { email: email(), name: "", admin: true, roles: [], token: randomUUID() })).error, "notAllowed");
  assert.deepEqual(await people.createInvite(as(admin), { email: email(), name: "", admin: true, roles: [], token: randomUUID() }), {});
  // Each owner sees the invites to their own companies; the administrator sees all.
  const seenByB = await people.openInvites(as(ownerB));
  assert.ok(seenByB.every((i) => i.roles.some((r) => r.organization_id === company.b)));
  assert.ok((await people.openInvites(as(admin))).length >= 2);
});

test("joining: the link works once, makes the login, the member and their roles", { skip }, async () => {
  const token = randomUUID();
  const address = email();
  await people.createInvite(as(ownerA), { email: address, name: "Eva", admin: false, roles: [{ organization_id: company.a, role: "viewer" }], token });
  const joined = await people.acceptInvite(token, { name: "Eva Example", password: "a good password", locale: "hr" });
  assert.deepEqual(joined, { email: address });
  assert.deepEqual(await people.acceptInvite(token, { name: "Again", password: "a good password", locale: "en" }), { error: "gone" });
  const login = await db().selectFrom("auth_user").select("id").where("email", "=", address).executeTakeFirstOrThrow();
  const member = await db().selectFrom("member").selectAll().where("user_id", "=", login.id).executeTakeFirstOrThrow();
  assert.equal(member.display_name, "Eva Example");
  assert.equal(member.locale, "hr");
  const roles = await db().selectFrom("membership").select(["organization_id", "role"]).where("user_id", "=", login.id).execute();
  assert.deepEqual(roles, [{ organization_id: company.a, role: "viewer" }]);
  assert.equal((await signIn(new Headers({ host: "kunfin.test" }), address, "a good password")).result, "ok");
  // A second invite to an email that already has a login can't be used to make another.
  const again = randomUUID();
  await people.createInvite(as(ownerA), { email: address, name: "", admin: false, roles: [{ organization_id: company.a, role: "editor" }], token: again });
  assert.deepEqual(await people.acceptInvite(again, { name: "", password: "a good password", locale: "en" }), { error: "exists" });
});

test("roles: an owner gives roles in their company only; only an administrator lowers another owner", { skip }, async () => {
  const someone = await person();
  assert.deepEqual(await people.setRole(as(ownerA), company.a, someone, "owner"), {});
  assert.equal((await people.setRole(as(ownerA), company.b, someone, "viewer")).error, "notAllowed");
  const coOwner = await person();
  await people.setRole(as(admin), company.a, coOwner, "owner");
  assert.equal((await people.setRole(as(ownerA), company.a, coOwner, "viewer")).error, "notAllowed");
  assert.deepEqual(await people.setRole(as(admin), company.a, coOwner, "viewer"), {});
  assert.deepEqual(await people.setRole(as(ownerA), company.a, coOwner, ""), {});
  assert.equal(await db().selectFrom("membership").select("role").where("user_id", "=", coOwner).executeTakeFirst(), undefined);
});

test("administrators and removing: an administrator only, and kunfin keeps one", { skip }, async () => {
  assert.equal((await people.setAdmin(as(ownerA), ownerB, true)).error, "notAllowed");
  assert.equal((await people.setAdmin(as(admin), admin, false)).error, "lastAdmin");
  assert.equal((await people.removeMember(as(admin), admin)).error, "notAllowed"); // never yourself
  const leaving = await person();
  await people.setRole(as(ownerA), company.a, leaving, "editor");
  await db().insertInto("auth_session").values({ id: randomUUID(), user_id: leaving, token: randomUUID(), expires_at: new Date(Date.now() + 86_400_000) }).execute();
  assert.equal((await people.removeMember(as(ownerA), leaving)).error, "notAllowed");
  assert.deepEqual(await people.removeMember(as(admin), leaving), {});
  const gone = await db().selectFrom("member").select("removed_at").where("user_id", "=", leaving).executeTakeFirstOrThrow();
  assert.ok(gone.removed_at);
  assert.equal(await db().selectFrom("membership").select("role").where("user_id", "=", leaving).executeTakeFirst(), undefined);
  assert.equal(await db().selectFrom("auth_session").select("id").where("user_id", "=", leaving).executeTakeFirst(), undefined);
});

test("sign-in links: an administrator makes them, never for themselves; a new one replaces the old", { skip }, async () => {
  assert.equal((await people.createSignInLink(as(ownerA), ownerB, randomUUID())).error, "notAllowed");
  assert.equal((await people.createSignInLink(as(admin), admin, randomUUID())).error, "notAllowed");
  await people.createSignInLink(as(admin), ownerB, randomUUID());
  await people.createSignInLink(as(admin), ownerB, randomUUID());
  const links = await db().selectFrom("sign_in_link").select("id").where("user_id", "=", ownerB).execute();
  assert.equal(links.length, 1);
});

test("directory: an owner sees administrators, themselves and people in their companies", { skip }, async () => {
  const seenByB = (await people.directory(as(ownerB))).map((p) => p.user_id);
  assert.ok(seenByB.includes(admin) && seenByB.includes(ownerB));
  assert.ok(!seenByB.includes(ownerA), "an owner of another company only");
  const noOwner = await person();
  assert.deepEqual(await people.directory(as(noOwner)), []);
});
