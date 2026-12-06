import { test } from "node:test";
import assert from "node:assert/strict";
import { dueBy, tenantReviews } from "./tenant-review.ts";

const tenant = (id: string, over: object = {}) => ({ id, first_name: "Ivana", last_name: id, phone: "on file", email: null, oib: null, contact_cleared_at: null, review_after: null, left: null, ...over });
const doc = { id: "d1", name: "Lease contract.pdf", added: "2012-03-01" };
const lease = (ended: string | null, tenants: ReturnType<typeof tenant>[], over: object = {}) => ({ id: `l-${tenants[0]?.id}`, propertyId: "p", property: "Gundulićeva 12", ended, documentsReviewAfter: null, documents: [], tenants, ...over });
const today = "2026-11-23";

test("tenantReviews: contact details 3 years after a tenant left, until cleared; Keep 1 more year moves it; nothing left, nothing to review", () => {
  const reviews = tenantReviews(
    [
      lease("2023-12-13", [tenant("A"), tenant("cleared", { contact_cleared_at: "2026-01-01T10:00:00Z" }), tenant("nothing", { phone: null })]),
      lease("2020-02-28", [tenant("kept", { review_after: "2027-02-28", email: "x@example.com", oib: "12345678903" })]),
      lease(null, [tenant("renting"), tenant("removed", { left: "2023-03-01" })]), // the lease runs; one was taken off early
      lease("2026-12-31", [tenant("ending")]), // hasn't left yet
    ],
    today,
  );
  assert.deepEqual(
    reviews.map((r) => [r.id, r.left, r.reviewOn, r.details]),
    [
      ["removed", "2023-03-01", "2026-03-01", ["phone"]],
      ["A", "2023-12-13", "2026-12-13", ["phone"]],
      ["kept", "2020-02-28", "2027-02-28", ["phone", "email", "oib"]],
    ],
  );
  assert.deepEqual(dueBy(reviews, today).map((r) => r.id), ["removed"]); // due now
  assert.deepEqual(dueBy(reviews, "2026-12-23").map((r) => r.id), ["removed", "A"]); // within the reminders' 30 days
});

test("tenantReviews: a lease's documents 11 years after the end of the year it ended, once (with its first tenant); dueBy shows only what is due", () => {
  const old = lease("2014-12-13", [tenant("first", { contact_cleared_at: "2018-01-01T10:00:00Z" }), tenant("second", { contact_cleared_at: "2018-01-01T10:00:00Z" })], { documents: [doc] });
  const recent = lease("2023-06-30", [tenant("B")], { documents: [doc] }); // contacts due 2026, documents only in 2034
  const reviews = tenantReviews([old, recent, lease("2014-01-31", [tenant("C")], { documents: [doc], documentsReviewAfter: "2027-01-31" })], today);
  assert.deepEqual(
    reviews.map((r) => [r.id, r.reviewOn, r.documentsOn, r.documents.length]),
    [
      ["C", "2017-01-31", "2027-01-31", 1], // its contacts (3 years) are due; its documents were kept a year more
      ["first", "2025-12-31", "2025-12-31", 1], // 2014 + 11, at the year's end
      ["B", "2026-06-30", "2034-12-31", 1],
    ],
  );
  const due = dueBy(reviews, today);
  assert.deepEqual(due.map((r) => [r.id, r.details.length, r.documents.length]), [["C", 1, 0], ["first", 0, 1], ["B", 1, 0]]);
});
