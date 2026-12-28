import { createHash, randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { expireCookie, setSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { db } from "../db/client.ts";
import { allowCodeAttempt, codeMatches, countWrongCode } from "../setup-code.ts";
import { refuseInDemo } from "./access.ts";

// Sign-in (docs/security.md, Access), with Better Auth on kunfin's own database (db/migrations/0002_logins.sql):
// email and password, then a 6-digit code for those who turned on two-step sign-in (0005_two_step_sign_in.sql); nobody
// signs up (a login is made by the setup wizard or an invite: createLogin); a session lasts 30 days from the last
// visit; no IP address is kept anywhere; the cookies belong to this site's address only.
// Better Auth's web endpoints aren't published: kunfin calls it from its own server actions (auth.api), so the only
// way in is the sign-in form, whose attempts are limited here (allowAttempt) and by the two-factor plugin.

// The way in for an administrator who lost both the phone and the backup codes: after the right password, the server's
// SETUP_CODE in place of the code (lib/setup-code.ts, its wrong tries limited as in the setup wizard). Their two-step
// sign-in is turned off, and they are signed in to turn it on again with a new phone.
type CodeBody = { code: string };
// Its body, checked the way Better Auth checks its own (a Standard Schema), without adding a schema library.
const codeBody = {
  "~standard": {
    version: 1 as const,
    vendor: "kunfin",
    validate: (value: unknown) =>
      typeof value === "object" && value !== null && "code" in value && typeof value.code === "string" ? { value: { code: value.code } } : { issues: [{ message: "A code is needed" }] },
    types: undefined as unknown as { input: CodeBody; output: CodeBody },
  },
};
const setupCodeWayIn = {
  id: "kunfin-setup-code",
  endpoints: {
    signInWithSetupCode: createAuthEndpoint("/kunfin/setup-code", { method: "POST", body: codeBody }, async (ctx) => {
      const typed = ctx.body.code;
      const cookie = ctx.context.createAuthCookie("two_factor");
      const challenge = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
      const pending = challenge ? await ctx.context.internalAdapter.findVerificationValue(challenge) : null;
      if (!challenge || !pending || pending.expiresAt <= new Date()) return ctx.json({ result: "expired" as const });
      const admin = await db().selectFrom("member").select("user_id").where("user_id", "=", pending.value).where("is_admin", "=", true).where("removed_at", "is", null).executeTakeFirst();
      if (!admin) return ctx.json({ result: "notAdmin" as const });
      if (!allowCodeAttempt()) return ctx.json({ result: "limited" as const });
      if (!codeMatches(typed)) {
        countWrongCode();
        return ctx.json({ result: "invalid" as const });
      }
      const consumed = await ctx.context.internalAdapter.consumeVerificationValue(challenge);
      if (consumed?.value !== pending.value) return ctx.json({ result: "expired" as const });
      await removeTwoStep(pending.value, null);
      const user = await ctx.context.internalAdapter.findUserById(pending.value);
      const session = user ? await ctx.context.internalAdapter.createSession(user.id, false) : null;
      if (!user || !session) return ctx.json({ result: "expired" as const });
      await setSessionCookie(ctx, { session, user });
      expireCookie(ctx, cookie);
      return ctx.json({ result: "ok" as const });
    }),
  },
};

type Auth = ReturnType<typeof build>;

const SESSION_DAYS = 30;

function build(secret: string) {
  return betterAuth({
    appName: "kunfin",
    secret,
    // kunfin runs at whatever address its host gives it; there is no address to set (the setup wizard asks for none).
    baseURL: { allowedHosts: ["*"] },
    database: { db: db(), type: "mysql" },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8, maxPasswordLength: 128 },
    user: {
      modelName: "auth_user",
      fields: { emailVerified: "email_verified", createdAt: "created_at", updatedAt: "updated_at" },
    },
    session: {
      modelName: "auth_session",
      expiresIn: SESSION_DAYS * 24 * 60 * 60,
      updateAge: 24 * 60 * 60, // a visit moves the end on, at most once a day
      fields: {
        userId: "user_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    account: {
      modelName: "auth_account",
      fields: {
        userId: "user_id",
        accountId: "account_id",
        providerId: "provider_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    verification: {
      modelName: "auth_verification",
      fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at" },
    },
    // Its rate limit counts per IP address; kunfin keeps none, and limits sign-in attempts itself (allowAttempt).
    rateLimit: { enabled: false },
    advanced: {
      cookiePrefix: "kunfin",
      // A production server is reached over https (its host's proxy ends it), so its cookies are sent over https only.
      useSecureCookies: process.env.NODE_ENV === "production",
      database: { generateId: "uuid" },
      ipAddress: { disableIpTracking: true },
    },
    telemetry: { enabled: false },
    plugins: [
      twoFactor({
        issuer: "kunfin", // the app shows "kunfin (their email)"
        schema: {
          user: { fields: { twoFactorEnabled: "two_factor_enabled" } },
          twoFactor: {
            modelName: "auth_two_factor",
            fields: { userId: "user_id", backupCodes: "backup_codes", failedVerificationCount: "failed_verification_count", lockedUntil: "locked_until" },
          },
        },
        // As the password: 5 wrong codes lock the code step for 15 minutes.
        accountLockout: { maxFailedAttempts: PER_EMAIL, durationSeconds: WINDOW_MS / 1000 },
        // Lower case and digits only, so a code typed with capitals, spaces or no dash still counts (backupCodeFrom).
        backupCodeOptions: { customBackupCodesGenerate: () => Array.from({ length: BACKUP_CODES }, () => generateRandomString(10, "a-z", "0-9")).map((c) => `${c.slice(0, 5)}-${c.slice(5)}`) },
      }),
      setupCodeWayIn,
      nextCookies(), // last: sets the session cookie from a server action
    ],
  });
}

// The secret that signs the session cookie: BETTER_AUTH_SECRET when set, otherwise made once and kept in the database,
// so a new copy needs nothing but its database (the first server to start makes it; the others read the same one).
async function secret(): Promise<string> {
  const fromEnv = process.env.BETTER_AUTH_SECRET;
  if (fromEnv) return fromEnv;
  await db()
    .insertInto("app_setting")
    .values({ name: "auth_secret", value: randomBytes(32).toString("base64url") })
    .ignore()
    .execute();
  const row = await db().selectFrom("app_setting").select("value").where("name", "=", "auth_secret").executeTakeFirstOrThrow();
  return row.value;
}

const KEY = Symbol.for("kunfin.auth");
const store = globalThis as typeof globalThis & { [KEY]?: Promise<Auth> };

export function getAuth(): Promise<Auth> {
  store[KEY] ??= secret().then(build);
  return store[KEY];
}

export type Session = { userId: string; email: string; token: string };

// The signed-in person for a request's headers (its cookie), or null. Expired or ended sessions are null.
export async function sessionFrom(headers: Headers): Promise<Session | null> {
  const auth = await getAuth();
  const found = await auth.api.getSession({ headers });
  if (!found) return null;
  return { userId: found.user.id, email: found.user.email, token: found.session.token };
}

// The same, for proxy.ts on every request, with the cookies to send back: a visit moves the session's end on (once a
// day), and the browser's cookie must move with it.
export async function sessionWithCookies(headers: Headers): Promise<{ session: Session | null; setCookies: string[] }> {
  const auth = await getAuth();
  const found = await auth.api.getSession({ headers, returnHeaders: true });
  const session = found.response ? { userId: found.response.user.id, email: found.response.user.email, token: found.response.session.token } : null;
  return { session, setCookies: found.headers.getSetCookie() };
}

// Sign-in attempts, counted in this server's memory (no IP address, nothing stored): 5 wrong ones for an email, or 50
// in all, within 15 minutes, and that email (or everyone) waits until the window ends. A right password clears its
// email's count.
const WINDOW_MS = 15 * 60 * 1000;
const PER_EMAIL = 5;
const IN_ALL = 50;
const LIMITS = Symbol.for("kunfin.signInAttempts");
const attempts = ((globalThis as typeof globalThis & { [LIMITS]?: Map<string, number[]> })[LIMITS] ??= new Map());

function recent(key: string, now: number) {
  const list = (attempts.get(key) ?? []).filter((at: number) => now - at < WINDOW_MS);
  attempts.set(key, list);
  return list;
}

export function allowAttempt(email: string, now = Date.now()): boolean {
  return recent(`email:${email}`, now).length < PER_EMAIL && recent("all", now).length < IN_ALL;
}

function countFailure(email: string, now = Date.now()) {
  recent(`email:${email}`, now).push(now);
  recent("all", now).push(now);
}

// For the tests: start counting again.
export function resetAttempts() {
  attempts.clear();
}

// "twoStep": the password was right and the code comes next (signInWithCode); a short-lived cookie holds the half-done
// sign-in for 10 minutes, no session yet.
export type SignInResult = "ok" | "twoStep" | "invalid" | "limited";

// Sign in with email and password; on success the session cookie is set (from a server action) and returned in
// headers. "invalid" for a wrong password, an unknown email, and someone who isn't (or is no longer) a member alike.
export async function signIn(headers: Headers, typedEmail: string, password: string): Promise<{ result: SignInResult; headers?: Headers }> {
  const email = typedEmail.trim().toLowerCase();
  if (!allowAttempt(email)) return { result: "limited" };
  const member = await db()
    .selectFrom("auth_user")
    .innerJoin("member", "member.user_id", "auth_user.id")
    .select("member.user_id")
    .where("auth_user.email", "=", email)
    .where("member.removed_at", "is", null)
    .executeTakeFirst();
  if (!member) {
    countFailure(email);
    return { result: "invalid" };
  }
  const auth = await getAuth();
  try {
    const signedIn = await auth.api.signInEmail({ body: { email, password, rememberMe: true }, headers, returnHeaders: true });
    attempts.delete(`email:${email}`);
    return { result: "twoFactorRedirect" in signedIn.response ? "twoStep" : "ok", headers: signedIn.headers };
  } catch {
    countFailure(email);
    return { result: "invalid" };
  }
}

// --- Two-step sign-in (Settings → My account; docs/security.md) ---

const BACKUP_CODES = 10;

// Better Auth's refusal, by its code ("INVALID_CODE", "INVALID_PASSWORD" …), or null for anything else. Read from the
// error's body, not instanceof: a bundle can hold two copies of its APIError class.
function refusal(error: unknown): string | null {
  const body: unknown = typeof error === "object" && error !== null && "body" in error ? error.body : null;
  return typeof body === "object" && body !== null && "code" in body && typeof body.code === "string" ? body.code : null;
}

// A backup code as typed ("7KQ2M X9WPA", "7kq2mx9wpa") in the form they are made ("7kq2m-x9wpa").
export function backupCodeFrom(typed: string): string {
  const plain = typed.toLowerCase().replace(/[^a-z0-9]/g, "");
  return plain.length === 10 ? `${plain.slice(0, 5)}-${plain.slice(5)}` : plain;
}

// "expired": the half-done sign-in ran out (10 minutes) or had too many wrong codes: sign in with the password again.
export type CodeResult = "ok" | "invalid" | "limited" | "expired";

function codeRefusal(error: unknown): Exclude<CodeResult, "ok"> {
  const code = refusal(error);
  if (code === "INVALID_CODE" || code === "INVALID_BACKUP_CODE") return "invalid";
  if (code === "ACCOUNT_TEMPORARILY_LOCKED") return "limited";
  if (code === "INVALID_TWO_FACTOR_COOKIE" || code === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" || code === "TOTP_NOT_ENABLED") return "expired";
  throw error;
}

// The code step of a sign-in: the 6-digit code from the app, or one backup code (used up by this). On success the
// session cookie is set, as after the password, and returned in headers.
export async function signInWithCode(headers: Headers, typed: string, kind: "app" | "backup"): Promise<{ result: CodeResult; headers?: Headers }> {
  const auth = await getAuth();
  try {
    const signedIn =
      kind === "app"
        ? await auth.api.verifyTOTP({ body: { code: typed.replace(/\s/g, "") }, headers, returnHeaders: true })
        : await auth.api.verifyBackupCode({ body: { code: backupCodeFrom(typed) }, headers, returnHeaders: true });
    return { result: "ok", headers: signedIn.headers };
  } catch (error) {
    return { result: codeRefusal(error) };
  }
}

// The administrator's way in (setupCodeWayIn above): "notAdmin" for anyone else, who asks an administrator instead.
export async function signInWithSetupCode(headers: Headers, typed: string): Promise<{ result: CodeResult | "notAdmin"; headers?: Headers }> {
  const auth = await getAuth();
  const done = await auth.api.signInWithSetupCode({ body: { code: typed }, headers, returnHeaders: true });
  return { result: done.response.result, headers: done.headers };
}

export type TwoStep = { on: boolean; codesLeft: number; offBy: string | null; offAt: Date | null };

// A person's two-step sign-in for My account: on or off, backup codes left, and who turned it off for them.
export async function twoStepOf(userId: string): Promise<TwoStep> {
  const row = await db()
    .selectFrom("auth_user")
    .leftJoin("member as by", "by.user_id", "auth_user.two_factor_off_by")
    .select(["auth_user.two_factor_enabled", "auth_user.two_factor_off_at", "by.display_name as off_by"])
    .where("auth_user.id", "=", userId)
    .executeTakeFirst();
  const on = Boolean(row?.two_factor_enabled);
  return { on, codesLeft: on ? (await backupCodesOf(userId)).length : 0, offBy: row?.off_by ?? null, offAt: row?.two_factor_off_at ?? null };
}

// The backup codes still unused (shown once, at the end of turning it on).
export async function backupCodesOf(userId: string): Promise<string[]> {
  const auth = await getAuth();
  // No cookie or address is used here, but Better Auth wants a host to resolve its own address (baseURL above).
  const found = await auth.api.viewBackupCodes({ body: { userId }, headers: new Headers({ host: "localhost" }) }).catch(() => null);
  return found?.backupCodes ?? [];
}

// Turning it on, step 1 (the password): the address the authenticator app adds (otpauth://…, shown as a QR code and as
// its key). A setup that was started and not finished keeps its key, so a code from an app that already scanned it
// still works after Back, a reload or another try. null: the password isn't right.
export async function startTwoStep(headers: Headers, password: string): Promise<string | null> {
  refuseInDemo();
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers });
  if (!session) return null;
  const started = await db().selectFrom("auth_two_factor").select("verified").where("user_id", "=", session.user.id).executeTakeFirst();
  try {
    if (started && !started.verified) return (await auth.api.getTOTPURI({ body: { password }, headers })).totpURI;
    const enabled = await auth.api.enableTwoFactor({ body: { password }, headers });
    return "totpURI" in enabled && enabled.totpURI ? enabled.totpURI : null;
  } catch (error) {
    const code = refusal(error);
    if (code === "INVALID_PASSWORD") return null;
    throw error;
  }
}

// Turning it on, step 2: the code from the app proves it is set up; from now on sign-in asks for it. The session is
// replaced (its new cookie in headers), and an administrator's earlier turn-off note goes. ok false: a wrong code.
export async function confirmTwoStep(headers: Headers, userId: string, code: string): Promise<{ ok: boolean; headers?: Headers }> {
  refuseInDemo();
  const auth = await getAuth();
  let confirmed: Headers;
  try {
    confirmed = (await auth.api.verifyTOTP({ body: { code: code.replace(/\s/g, "") }, headers, returnHeaders: true })).headers;
  } catch (error) {
    if (refusal(error) === "INVALID_CODE") return { ok: false };
    throw error;
  }
  await db().updateTable("auth_user").set({ two_factor_off_by: null, two_factor_off_at: null }).where("id", "=", userId).execute();
  return { ok: true, headers: confirmed };
}

// 10 new backup codes (the old ones stop working). null: the password isn't right.
export async function renewBackupCodes(headers: Headers, password: string): Promise<string[] | null> {
  refuseInDemo();
  const auth = await getAuth();
  try {
    return (await auth.api.generateBackupCodes({ body: { password }, headers })).backupCodes;
  } catch (error) {
    if (refusal(error) === "INVALID_PASSWORD") return null;
    throw error;
  }
}

// Two-step sign-in off: the key and the backup codes go, sign-in asks for the password only. by: the administrator
// who did it for someone else (shown in that person's My account), or null when they did it themselves (or with the
// setup code). Their devices stay signed in.
async function removeTwoStep(userId: string, by: string | null): Promise<void> {
  await db().transaction().execute(async (tx) => {
    await tx.deleteFrom("auth_two_factor").where("user_id", "=", userId).execute();
    await tx.updateTable("auth_user").set({ two_factor_enabled: false, two_factor_off_by: by, two_factor_off_at: by ? new Date() : null, updated_at: new Date() }).where("id", "=", userId).execute();
  });
}

// The person turns their own off (My account; the caller has checked their password).
export async function turnOffTwoStep(userId: string): Promise<void> {
  refuseInDemo();
  await removeTwoStep(userId, null);
}

// An administrator turns it off for someone who lost their phone and backup codes (lib/data/people.ts checks that
// they are an administrator and typed their own password).
export async function turnOffTwoStepFor(userId: string, administrator: string): Promise<void> {
  refuseInDemo();
  await removeTwoStep(userId, administrator);
}

// Sign out this device only: its session ends, the cookie goes.
export async function signOut(headers: Headers): Promise<void> {
  const auth = await getAuth();
  await auth.api.signOut({ headers }).catch(() => undefined);
}

// A new login, for the setup wizard and invites (never from a form directly): the person can then sign in with this
// email and password. Returns the login's id, which their member row uses.
export async function createLogin(login: { email: string; name: string; password: string }): Promise<string> {
  const context = await (await getAuth()).$context;
  const user = await context.internalAdapter.createUser({ email: login.email.trim().toLowerCase(), name: login.name, emailVerified: true }, { method: "admin" });
  await context.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: await context.password.hash(login.password) });
  return user.id;
}

// Whether this is the person's password.
export async function passwordIsRight(userId: string, password: string): Promise<boolean> {
  const account = await db().selectFrom("auth_account").select("password").where("user_id", "=", userId).where("provider_id", "=", "credential").executeTakeFirst();
  if (!account?.password) return false;
  const context = await (await getAuth()).$context;
  return context.password.verify({ hash: account.password, password });
}

// A new password, then every device of theirs is signed out (this one too: the sign-in page asks for it).
export async function setPassword(userId: string, password: string): Promise<void> {
  refuseInDemo();
  const context = await (await getAuth()).$context;
  const hash = await context.password.hash(password);
  await db().transaction().execute(async (tx) => {
    await tx.updateTable("auth_account").set({ password: hash, updated_at: new Date() }).where("user_id", "=", userId).where("provider_id", "=", "credential").execute();
    await tx.deleteFrom("auth_session").where("user_id", "=", userId).execute();
  });
}

// A new email to sign in with, at once (kunfin can't send email yet, so there is no link to click). Every other device
// is signed out; this one (keep) stays. false: another login has that email.
export async function setEmail(userId: string, email: string, keep: string): Promise<boolean> {
  refuseInDemo();
  const taken = await db().selectFrom("auth_user").select("id").where("email", "=", email).where("id", "<>", userId).executeTakeFirst();
  if (taken) return false;
  await db().transaction().execute(async (tx) => {
    await tx.updateTable("auth_user").set({ email, updated_at: new Date() }).where("id", "=", userId).execute();
    await tx.deleteFrom("auth_session").where("user_id", "=", userId).where("token", "<>", keep).execute();
  });
  return true;
}

export type DeviceSession = { id: string; userAgent: string | null; createdAt: Date; lastActive: Date; current: boolean };

// Where you are signed in (Settings → My account): this device first, then by last use. Ended and expired ones aren't
// listed. lastActive: when a visit last moved the session on (at most once a day).
export async function listSessions(userId: string, current: string): Promise<DeviceSession[]> {
  const rows = await db()
    .selectFrom("auth_session")
    .select(["id", "token", "user_agent", "created_at", "updated_at"])
    .where("user_id", "=", userId)
    .where("expires_at", ">", new Date())
    .orderBy("updated_at", "desc")
    .execute();
  return rows
    .map((row) => ({ id: row.id, userAgent: row.user_agent, createdAt: row.created_at, lastActive: row.updated_at, current: row.token === current }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

// Sign out every device of yours but this one.
export async function endOtherSessions(userId: string, keep: string): Promise<void> {
  refuseInDemo();
  await db().deleteFrom("auth_session").where("user_id", "=", userId).where("token", "<>", keep).execute();
}

// Sign out one of your own devices (someone else's id does nothing).
export async function endSession(userId: string, sessionId: string): Promise<void> {
  refuseInDemo();
  await db().deleteFrom("auth_session").where("user_id", "=", userId).where("id", "=", sessionId).execute();
}

// A link's secret as kept in the database (SHA-256, as invites): the secret itself is only in the link.
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

// The open sign-in link a secret belongs to (not used, not run out), for a member who isn't removed and has a login.
export async function openSignInLink(token: string): Promise<{ id: string; userId: string; email: string } | null> {
  const link = await db()
    .selectFrom("sign_in_link")
    .innerJoin("member", "member.user_id", "sign_in_link.user_id")
    .innerJoin("auth_user", "auth_user.id", "sign_in_link.user_id")
    .select(["sign_in_link.id", "sign_in_link.user_id", "auth_user.email"])
    .where("sign_in_link.token_hash", "=", tokenHash(token))
    .where("sign_in_link.used_at", "is", null)
    .where("sign_in_link.expires_at", ">", new Date())
    .where("member.removed_at", "is", null)
    .executeTakeFirst();
  return link ? { id: link.id, userId: link.user_id, email: link.email } : null;
}

// Use a sign-in link: taken first (so it works once, even sent twice), then the new password is set and every device
// signed out; if that fails the link is given back. Returns the email to sign in with, or null when the link is gone.
export async function redeemSignInLink(token: string, password: string): Promise<string | null> {
  const link = await openSignInLink(token);
  if (!link) return null;
  const taken = await db().updateTable("sign_in_link").set({ used_at: new Date() }).where("id", "=", link.id).where("used_at", "is", null).executeTakeFirst();
  if (Number(taken.numUpdatedRows) === 0) return null;
  try {
    await setPassword(link.userId, password);
  } catch (error) {
    await db().updateTable("sign_in_link").set({ used_at: null }).where("id", "=", link.id).execute();
    throw error;
  }
  return link.email;
}

// The login goes: its sessions, its password and itself. (Deleting an account: lib/data/me.ts.)
export async function deleteLogin(userId: string): Promise<void> {
  refuseInDemo();
  await db().transaction().execute(async (tx) => {
    await tx.deleteFrom("auth_session").where("user_id", "=", userId).execute();
    await tx.deleteFrom("auth_account").where("user_id", "=", userId).execute();
    await tx.deleteFrom("auth_two_factor").where("user_id", "=", userId).execute();
    await tx.deleteFrom("auth_user").where("id", "=", userId).execute();
  });
}
