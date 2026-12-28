import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { resetCodeAttempts } from "../setup-code.ts";
import {
  backupCodeFrom,
  backupCodesOf,
  confirmTwoStep,
  createLogin,
  deleteLogin,
  renewBackupCodes,
  resetAttempts,
  sessionFrom,
  signIn,
  signInWithCode,
  signInWithSetupCode,
  startTwoStep,
  turnOffTwoStep,
  turnOffTwoStepFor,
  twoStepOf,
} from "./auth.ts";

// Two-step sign-in on TEST_DATABASE_URL (skipped without it), as a person and their authenticator app would do it.
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;
const SETUP_CODE = "a-setup-code-for-the-tests";
process.env.SETUP_CODE = SETUP_CODE;

const PASSWORD = "correct horse battery";
const device = () => new Headers({ host: "kunfin.test", "user-agent": "Example Browser" });
// The browser's next request: the cookies the last answer set (a session, or a half-done sign-in).
const withCookie = (set: Headers | undefined) => {
  const headers = device();
  headers.set("cookie", (set?.get("set-cookie") ?? "").split(/,(?=\s*[\w.-]+=)/).map((c) => c.split(";")[0].trim()).filter((c) => !c.endsWith("=")).join("; "));
  return headers;
};

// What an authenticator app shows for an otpauth:// address (RFC 6238: SHA-1, 6 digits, 30 seconds).
function appCode(uri: string, at = Date.now()): string {
  const key = new URL(uri).searchParams.get("secret") ?? "";
  let bits = "";
  for (const char of key.replace(/=+$/, "")) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(char.toUpperCase()).toString(2).padStart(5, "0");
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", bytes).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function person(admin = false) {
  const email = `p-${randomUUID().slice(0, 8)}@example.com`;
  const userId = await createLogin({ email, name: "Ana Horvat", password: PASSWORD });
  await db().insertInto("member").values({ user_id: userId, display_name: "Ana Horvat", is_admin: admin }).execute();
  return { email, userId };
}

// Signed in with the password, two-step sign-in turned on with the app: their session headers and the app's address.
async function withTwoStep(admin = false) {
  const who = await person(admin);
  const browser = withCookie((await signIn(device(), who.email, PASSWORD)).headers);
  const uri = await startTwoStep(browser, PASSWORD);
  assert.ok(uri);
  const confirmed = await confirmTwoStep(browser, who.userId, appCode(uri));
  assert.equal(confirmed.ok, true);
  return { ...who, uri, browser: withCookie(confirmed.headers) };
}

before(async () => {
  if (url) await migrate(url);
});
after(async () => {
  if (url) await db().destroy();
});

test("backupCodeFrom: capitals, spaces and a missing dash are the same code", () => {
  assert.equal(backupCodeFrom("7KQ2M X9WPA"), "7kq2m-x9wpa");
  assert.equal(backupCodeFrom("7kq2mx9wpa"), "7kq2m-x9wpa");
  assert.equal(backupCodeFrom(" 7kq2m-x9wpa "), "7kq2m-x9wpa");
});

test("turn on: the password first, the same key after another try, then the app's code", { skip }, async () => {
  resetAttempts();
  const who = await person();
  const browser = withCookie((await signIn(device(), who.email, PASSWORD)).headers);
  assert.equal(await startTwoStep(browser, "wrong password"), null);
  const uri = await startTwoStep(browser, PASSWORD);
  assert.match(uri ?? "", /^otpauth:\/\/totp\/kunfin:/);
  assert.equal(await startTwoStep(browser, PASSWORD), uri); // Back or a reload keeps the key the app scanned
  assert.equal((await twoStepOf(who.userId)).on, false); // not on until the code is typed
  assert.equal((await signIn(device(), who.email, PASSWORD)).result, "ok");
  assert.equal((await confirmTwoStep(browser, who.userId, "000000")).ok, appCode(uri ?? "") === "000000");
  const confirmed = await confirmTwoStep(browser, who.userId, appCode(uri ?? ""));
  assert.equal(confirmed.ok, true);
  const status = await twoStepOf(who.userId);
  assert.equal(status.on, true);
  assert.equal(status.codesLeft, 10);
  assert.ok((await backupCodesOf(who.userId)).every((code) => /^[a-z0-9]{5}-[a-z0-9]{5}$/.test(code)));
});

test("sign in: after the password the code, and only then a session", { skip }, async () => {
  resetAttempts();
  const { email, uri } = await withTwoStep();
  const half = await signIn(device(), email, PASSWORD);
  assert.equal(half.result, "twoStep");
  const pending = withCookie(half.headers);
  assert.equal(await sessionFrom(pending), null); // the password alone gets no one in
  const wrong = appCode(uri) === "123456" ? "654321" : "123456";
  assert.equal((await signInWithCode(pending, wrong, "app")).result, "invalid");
  const done = await signInWithCode(pending, appCode(uri), "app");
  assert.equal(done.result, "ok");
  assert.equal((await sessionFrom(withCookie(done.headers)))?.email, email);
});

test("sign in: 5 wrong codes lock the code step, even with the right one and a new sign-in", { skip }, async () => {
  resetAttempts();
  const { email, uri } = await withTwoStep();
  const pending = withCookie((await signIn(device(), email, PASSWORD)).headers);
  const wrong = appCode(uri) === "123456" ? "654321" : "123456";
  for (let i = 0; i < 5; i++) assert.equal((await signInWithCode(pending, wrong, "app")).result, "invalid");
  assert.equal((await signInWithCode(pending, appCode(uri), "app")).result, "limited");
  const again = withCookie((await signIn(device(), email, PASSWORD)).headers);
  assert.equal((await signInWithCode(again, appCode(uri), "app")).result, "limited");
});

test("backup codes: each works once, however it is typed; new ones replace them all", { skip }, async () => {
  resetAttempts();
  const { email, userId, browser } = await withTwoStep();
  const [first] = await backupCodesOf(userId);
  const used = await signInWithCode(withCookie((await signIn(device(), email, PASSWORD)).headers), first.toUpperCase().replace("-", " "), "backup");
  assert.equal(used.result, "ok");
  assert.equal((await twoStepOf(userId)).codesLeft, 9);
  assert.equal((await signInWithCode(withCookie((await signIn(device(), email, PASSWORD)).headers), first, "backup")).result, "invalid");
  assert.equal(await renewBackupCodes(browser, "wrong password"), null);
  const fresh = await renewBackupCodes(browser, PASSWORD);
  assert.equal(fresh?.length, 10);
  assert.ok(!fresh?.includes(first));
});

test("setup code: only an administrator, and it turns two-step sign-in off", { skip }, async () => {
  resetAttempts();
  resetCodeAttempts();
  const member = await withTwoStep();
  const notAdmin = await signInWithSetupCode(withCookie((await signIn(device(), member.email, PASSWORD)).headers), SETUP_CODE);
  assert.equal(notAdmin.result, "notAdmin");
  const admin = await withTwoStep(true);
  const pending = withCookie((await signIn(device(), admin.email, PASSWORD)).headers);
  assert.equal((await signInWithSetupCode(pending, "not the setup code")).result, "invalid");
  const done = await signInWithSetupCode(pending, SETUP_CODE);
  assert.equal(done.result, "ok");
  assert.equal((await sessionFrom(withCookie(done.headers)))?.email, admin.email);
  assert.equal((await twoStepOf(admin.userId)).on, false);
  assert.equal((await signIn(device(), admin.email, PASSWORD)).result, "ok");
  assert.equal((await signInWithSetupCode(device(), SETUP_CODE)).result, "expired"); // no half-done sign-in
});

test("turn off: by the person, or by an administrator who is then named", { skip }, async () => {
  resetAttempts();
  const own = await withTwoStep();
  await turnOffTwoStep(own.userId);
  assert.deepEqual(await twoStepOf(own.userId), { on: false, codesLeft: 0, offBy: null, offAt: null });
  const admin = await person(true);
  await db().updateTable("member").set({ display_name: "Marko Admin" }).where("user_id", "=", admin.userId).execute();
  const helped = await withTwoStep();
  await turnOffTwoStepFor(helped.userId, admin.userId);
  const status = await twoStepOf(helped.userId);
  assert.equal(status.on, false);
  assert.equal(status.offBy, "Marko Admin");
  assert.ok(status.offAt);
  assert.equal((await signIn(device(), helped.email, PASSWORD)).result, "ok");
  await deleteLogin(helped.userId); // its two-step row goes with it
  assert.equal(await db().selectFrom("auth_two_factor").select("id").where("user_id", "=", helped.userId).executeTakeFirst(), undefined);
});
