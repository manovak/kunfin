import assert from "node:assert/strict";
import test from "node:test";
import { canEdit, canOwn, roleIn } from "./roles.ts";

test("roleIn: an administrator is an owner everywhere; anything unknown is no role", () => {
  assert.equal(roleIn(true, null), "owner");
  assert.equal(roleIn(true, "viewer"), "owner");
  assert.equal(roleIn(false, "editor"), "editor");
  assert.equal(roleIn(false, "co_owner"), null);
  assert.equal(roleIn(false, undefined), null);
});

test("canEdit and canOwn follow the role table", () => {
  assert.deepEqual([canEdit({ role: "owner" }), canOwn({ role: "owner" })], [true, true]);
  assert.deepEqual([canEdit({ role: "editor" }), canOwn({ role: "editor" })], [true, false]);
  assert.deepEqual([canEdit({ role: "viewer" }), canOwn({ role: "viewer" })], [false, false]);
});
