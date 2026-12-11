import { createHash, randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { db } from "../db/client.ts";
import { refuseInDemo } from "./access.ts";

// Sign-in (docs/security.md, Access), with Better Auth on kunfin's own database (db/migrations/0002_logins.sql):
// email and password only; nobody signs up (a login is made by the setup wizard or an invite: createLogin); a session
// lasts 30 days from the last visit; no IP address is kept anywhere; the cookies belong to this site's address only.
// Better Auth's web endpoints aren't published: kunfin calls it from its own server actions (auth.api), so the only
// way in is the sign-in form, whose attempts are limited here (allowAttempt).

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
    plugins: [nextCookies()], // last: sets the session cookie from a server action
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

export type SignInResult = "ok" | "invalid" | "limited";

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
    return { result: "ok", headers: signedIn.headers };
  } catch {
    countFailure(email);
    return { result: "invalid" };
  }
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
    await tx.deleteFrom("auth_user").where("id", "=", userId).execute();
  });
}
