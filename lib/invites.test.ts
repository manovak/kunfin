import assert from "node:assert/strict";
import test from "node:test";
import { daysLeft, inviteTokenHash, isEmail, newInviteToken, parseNewEmail } from "./invites.ts";

test("an invite token is long, random, and stored only as its 64-character hash", () => {
  const a = newInviteToken();
  const b = newInviteToken();
  assert.notEqual(a.token, b.token);
  assert.ok(a.token.length >= 40);
  assert.equal(a.hash.length, 64);
  assert.equal(inviteTokenHash(a.token), a.hash);
});

test("daysLeft rounds up and stops at 0", () => {
  const now = new Date("2026-11-16T12:00:00Z");
  assert.equal(daysLeft("2026-11-23T12:00:00Z", now), 7);
  assert.equal(daysLeft("2026-11-16T13:00:00Z", now), 1);
  assert.equal(daysLeft("2026-11-15T12:00:00Z", now), 0);
});

test("isEmail accepts a plain address only", () => {
  assert.equal(isEmail("ana@example.com"), true);
  assert.equal(isEmail("ana@example"), false);
  assert.equal(isEmail("ana @example.com"), false);
});

test("parseNewEmail: a real address, typed the same twice, and not the one you have", () => {
  assert.deepEqual(parseNewEmail(" New@Example.com ", "new@example.com", "old@example.com"), { ok: true, email: "new@example.com" });
  assert.deepEqual(parseNewEmail("no domain", "no domain", "old@example.com"), { ok: false, error: "emailInvalid" });
  assert.deepEqual(parseNewEmail(null, null, "old@example.com"), { ok: false, error: "emailInvalid" });
  assert.deepEqual(parseNewEmail("new@example.com", "new@example.org", "old@example.com"), { ok: false, error: "emailMismatch" });
  assert.deepEqual(parseNewEmail("Old@example.com", "old@example.com", "old@example.com"), { ok: false, error: "emailSame" });
});
