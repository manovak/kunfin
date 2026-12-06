import { createHash, randomBytes } from "node:crypto";

// An invite link's secret (in the link, never stored) and its hash (stored in invitation.token_hash).
export function newInviteToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: inviteTokenHash(token) };
}

export const inviteTokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

// The days an invite link still works (rounded up); 0 once it has run out.
export function daysLeft(expiresAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / 86_400_000));
}

// A plain email check for the invite form: a name, an @, a domain with a dot; no spaces.
export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;

// A new sign-in email (My account → Email): typed twice, trimmed and lower-cased like an invite's, and not the one
// you have now.
export function parseNewEmail(email: unknown, confirm: unknown, current: string) {
  const clean = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");
  const value = clean(email);
  if (!isEmail(value)) return { ok: false, error: "emailInvalid" } as const;
  if (value !== clean(confirm)) return { ok: false, error: "emailMismatch" } as const;
  if (value === clean(current)) return { ok: false, error: "emailSame" } as const;
  return { ok: true, email: value } as const;
}
