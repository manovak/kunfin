import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import {
  allowAttempt,
  createLogin,
  deleteLogin,
  endOtherSessions,
  listSessions,
  openSignInLink,
  passwordIsRight,
  resetAttempts,
  sessionFrom,
  setEmail,
  setPassword,
  signIn,
  signOut,
  tokenHash,
  redeemSignInLink,
} from "./auth.ts";

// Sign-in on TEST_DATABASE_URL (skipped without it): logins are made here as the wizard and invites will make them.
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const PASSWORD = "correct horse battery";
const device = (agent = "Example Browser") => new Headers({ host: "kunfin.test", "user-agent": agent });
// The browser's next request: the session cookie a sign-in set.
const withCookie = (signedIn: Headers | undefined, agent?: string) => {
  const cookie = (signedIn?.get("set-cookie") ?? "").split(/,(?=\s*\w+=)/).map((c) => c.split(";")[0].trim()).join("; ");
  const headers = device(agent);
  headers.set("cookie", cookie);
  return headers;
};

async function person(extra: { removed?: boolean } = {}) {
  const email = `p-${randomUUID().slice(0, 8)}@example.com`;
  const userId = await createLogin({ email, name: "Ana Horvat", password: PASSWORD });
  await db().insertInto("member").values({ user_id: userId, display_name: "Ana Horvat", removed_at: extra.removed ? new Date() : null }).execute();
  return { email, userId };
}

before(async () => {
  if (url) await migrate(url);
});
after(async () => {
  if (url) await db().destroy();
});

test("sign in: the right password opens a session that the cookie finds, without an IP address", { skip }, async () => {
  resetAttempts();
  const { email, userId } = await person();
  const signedIn = await signIn(device(), email.toUpperCase(), PASSWORD); // the email is matched in any case
  assert.equal(signedIn.result, "ok");
  const session = await sessionFrom(withCookie(signedIn.headers));
  assert.equal(session?.userId, userId);
  const row = await db().selectFrom("auth_session").selectAll().where("user_id", "=", userId).executeTakeFirstOrThrow();
  assert.ok(!row.ip_address, "no IP address is kept");
  assert.equal(row.user_agent, "Example Browser");
  const days = (row.expires_at.getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 29 && days <= 30, `a session lasts 30 days (${days})`);
});

test("sign in: a wrong password, an unknown email and a removed member are all just invalid", { skip }, async () => {
  resetAttempts();
  const { email } = await person();
  const removed = await person({ removed: true });
  assert.equal((await signIn(device(), email, "wrong password")).result, "invalid");
  assert.equal((await signIn(device(), "nobody@example.com", PASSWORD)).result, "invalid");
  assert.equal((await signIn(device(), removed.email, PASSWORD)).result, "invalid");
  assert.equal(await sessionFrom(device()), null); // no cookie, no session
});

test("sign in: 5 wrong passwords stop that email for 15 minutes, even with the right one", { skip }, async () => {
  resetAttempts();
  const { email } = await person();
  for (let i = 0; i < 5; i++) assert.equal((await signIn(device(), email, "wrong password")).result, "invalid");
  assert.equal((await signIn(device(), email, PASSWORD)).result, "limited");
  assert.equal(allowAttempt(email, Date.now() + 15 * 60 * 1000 + 1), true); // the window ends
  resetAttempts();
});

test("sessions: listed for their person, this device first; sign out others and sign out", { skip }, async () => {
  resetAttempts();
  const { email, userId } = await person();
  const phone = withCookie((await signIn(device("Phone"), email, PASSWORD)).headers, "Phone");
  const laptop = withCookie((await signIn(device("Laptop"), email, PASSWORD)).headers, "Laptop");
  const here = (await sessionFrom(laptop))!;
  const list = await listSessions(userId, here.token);
  assert.deepEqual(list.map((s) => [s.userAgent, s.current]), [["Laptop", true], ["Phone", false]]);
  await endOtherSessions(userId, here.token);
  assert.equal(await sessionFrom(phone), null);
  assert.equal((await sessionFrom(laptop))?.userId, userId);
  await signOut(laptop);
  assert.equal(await sessionFrom(laptop), null);
});

test("password and email: a new password signs out every device; a new email keeps this one", { skip }, async () => {
  resetAttempts();
  const { email, userId } = await person();
  const browser = withCookie((await signIn(device(), email, PASSWORD)).headers);
  assert.equal(await passwordIsRight(userId, PASSWORD), true);
  assert.equal(await passwordIsRight(userId, "not it"), false);
  await setPassword(userId, "a brand new password");
  assert.equal(await sessionFrom(browser), null);
  assert.equal((await signIn(device(), email, PASSWORD)).result, "invalid");
  const again = withCookie((await signIn(device(), email, "a brand new password")).headers);
  const token = (await sessionFrom(again))!.token;
  const other = await person();
  assert.equal(await setEmail(userId, other.email, token), false); // taken
  const newEmail = `n-${randomUUID().slice(0, 8)}@example.com`;
  assert.equal(await setEmail(userId, newEmail, token), true);
  assert.equal((await sessionFrom(again))?.email, newEmail);
  assert.equal((await signIn(device(), newEmail, "a brand new password")).result, "ok");
});

test("sign-in link: works once, before it runs out, then the new password signs in", { skip }, async () => {
  resetAttempts();
  const { email, userId } = await person();
  const token = randomUUID();
  await db()
    .insertInto("sign_in_link")
    .values({ id: randomUUID(), user_id: userId, token_hash: tokenHash(token), created_by: userId, expires_at: new Date(Date.now() + 3_600_000) })
    .execute();
  assert.equal((await openSignInLink(token))?.email, email);
  assert.equal(await redeemSignInLink(token, "chosen from the link"), email);
  assert.equal(await redeemSignInLink(token, "a second time"), null);
  assert.equal((await signIn(device(), email, "chosen from the link")).result, "ok");
  const late = randomUUID();
  await db().insertInto("sign_in_link").values({ id: randomUUID(), user_id: userId, token_hash: tokenHash(late), created_by: userId, expires_at: new Date(Date.now() - 1000) }).execute();
  assert.equal(await openSignInLink(late), null);
});

test("deleteLogin: the login, its password and its sessions go", { skip }, async () => {
  resetAttempts();
  const { email, userId } = await person();
  const browser = withCookie((await signIn(device(), email, PASSWORD)).headers);
  await deleteLogin(userId);
  assert.equal(await sessionFrom(browser), null);
  assert.equal(await db().selectFrom("auth_account").select("id").where("user_id", "=", userId).executeTakeFirst(), undefined);
});
