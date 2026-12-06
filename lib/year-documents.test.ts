import { test } from "node:test";
import assert from "node:assert/strict";
import { zipEntries } from "./year-documents.ts";

test("zipEntries: a folder per property, named by date and kind, unsafe characters out, taken names numbered", () => {
  const entries = zipEntries([
    { path: "p/b.pdf", name: "policy.pdf", property: "Gundulićeva 12", date: "2025-03-15", kind: "Insurance" },
    { path: "p/a.jpg", name: "receipt: boiler?", property: "Gundulićeva 12", date: "2025-01-10", kind: "Maintenance" },
    { path: "p/c.pdf", name: "Policy.PDF", property: "Gundulićeva 12", date: "2025-03-15", kind: "Insurance" },
    { path: "q/d.png", name: "plan", property: "Obala 3/4", date: "2025-06-01", kind: "Property documents" },
  ]);
  assert.deepEqual(entries, [
    { path: "p/a.jpg", entry: "Gundulićeva 12/2025-01-10 Maintenance - receipt boiler.jpg" },
    { path: "p/b.pdf", entry: "Gundulićeva 12/2025-03-15 Insurance - policy.pdf" },
    { path: "p/c.pdf", entry: "Gundulićeva 12/2025-03-15 Insurance - Policy (2).PDF" }, // the same name but for case
    { path: "q/d.png", entry: "Obala 3 4/2025-06-01 Property documents - plan.png" },
  ]);
});

test("zipEntries: a document for an extra names it after its kind, in its main property's folder", () => {
  const entries = zipEntries([
    { path: "p/1.pdf", name: "policy.pdf", property: "Ilica 5", date: "2026-03-01", kind: "Insurance", extra: "Parking 1" },
    { path: "p/2.pdf", name: "policy.pdf", property: "Ilica 5", date: "2026-03-01", kind: "Insurance", extra: null },
  ]);
  assert.deepEqual(entries.map((e) => e.entry), ["Ilica 5/2026-03-01 Insurance · Parking 1 - policy.pdf", "Ilica 5/2026-03-01 Insurance - policy.pdf"]);
});
