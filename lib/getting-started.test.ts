import assert from "node:assert/strict";
import test from "node:test";
import { firstCompany, startCard } from "./getting-started.ts";

const none = { property: false, lease: false, cost: false, member: false, backup: false };

test("startCard: five steps for an administrator, four (no backup) for an owner; gone once hidden or all done", () => {
  assert.equal(startCard(none, true, false)?.length, 5);
  assert.deepEqual(
    startCard({ ...none, property: true }, false, false)?.map((s) => [s.step, s.done]),
    [["property", true], ["lease", false], ["cost", false], ["member", false]],
  );
  assert.equal(startCard(none, true, true), null);
  assert.equal(startCard({ property: true, lease: true, cost: true, member: true, backup: false }, false, false), null); // an owner never needs the backup
  assert.notEqual(startCard({ property: true, lease: true, cost: true, member: true, backup: false }, true, false), null);
});

test("firstCompany: the one made first", () => {
  const a = { id: "a", created_at: "2026-11-01T10:00:00Z" };
  const b = { id: "b", created_at: "2026-10-01T10:00:00Z" };
  assert.equal(firstCompany([a, b])?.id, "b");
  assert.equal(firstCompany([]), undefined);
});
