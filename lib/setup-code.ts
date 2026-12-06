import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// The setup wizard's guard (app/setup): the setup code its host was given (SETUP_CODE). Anyone can open a new copy's
// address, so making its administrator needs a code only its owner knows. The right code gives a proof cookie for an
// hour, which the next step asks for; wrong codes are limited as sign-in attempts are.

export const SETUP_COOKIE = "kunfin.setup";
export const PROOF_HOURS = 1;
const MIN_LENGTH = 12;

// The code, or null when it isn't set (or too short to guard anything).
export function setupCode(env = process.env.SETUP_CODE): string | null {
  const code = env?.trim();
  return code && code.length >= MIN_LENGTH ? code : null;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

// Whether the typed code is the setup code, in constant time (compares the hashes, so the length tells nothing).
export function codeMatches(typed: string, code = setupCode()): boolean {
  if (!code) return false;
  return timingSafeEqual(digest(typed.trim()), digest(code));
}

// The proof that the right code was typed at a time (ms): when, and a signature only the code can make.
export function codeProof(at: number, code = setupCode()): string {
  if (!code) throw new Error("SETUP_CODE is not set");
  return `${at}.${createHmac("sha256", code).update(`kunfin-setup:${at}`).digest("base64url")}`;
}

// Whether a proof cookie is one this code made, within the hour.
export function proofIsValid(value: string | undefined, now = Date.now(), code = setupCode()): boolean {
  if (!value || !code) return false;
  const at = Number(value.split(".")[0]);
  if (!Number.isFinite(at) || at > now || now - at > PROOF_HOURS * 3_600_000) return false;
  const expected = Buffer.from(codeProof(at, code));
  const given = Buffer.from(value);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// Wrong codes, counted in this server's memory: 5 within 15 minutes, then everyone waits until the window ends.
const WINDOW_MS = 15 * 60 * 1000;
const LIMIT = 5;
const KEY = Symbol.for("kunfin.setupAttempts");
const store = globalThis as typeof globalThis & { [KEY]?: number[] };

export function allowCodeAttempt(now = Date.now()): boolean {
  store[KEY] = (store[KEY] ?? []).filter((at) => now - at < WINDOW_MS);
  return store[KEY].length < LIMIT;
}

export function countWrongCode(now = Date.now()) {
  store[KEY] = [...(store[KEY] ?? []), now];
}

// For the tests: start counting again.
export function resetCodeAttempts() {
  store[KEY] = [];
}

// What kunfin tried to connect to, for the "can't reach its database" step: never the password.
export function databaseTarget(url = process.env.DATABASE_URL): { server: string; database: string; user: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return {
      server: `${parsed.hostname}, port ${parsed.port || "3306"}`,
      database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
      user: decodeURIComponent(parsed.username),
    };
  } catch {
    return null;
  }
}
