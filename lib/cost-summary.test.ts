import assert from "node:assert/strict";
import test from "node:test";
import { costChanges, lastYear, monthlyAverage, type Amount } from "./cost-summary.ts";

const today = "2026-11-08";
// A monthly amount from one month to another (1–12) of a year.
const monthly = (year: string, from: number, to: number, cents: number): Amount[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ month: `${year}-${String(from + i).padStart(2, "0")}-01`, amount_cents: cents }));

// A long-term rental bought in mid-2025 (its fixed costs from August), with a one-off cost in October 2026.
const pricuva = [...monthly("2025", 8, 12, 2342), ...monthly("2026", 1, 12, 2342)];
const porez = [...monthly("2025", 9, 12, 4200), ...monthly("2026", 1, 12, 4200)];
const komunalna = monthly("2026", 1, 12, 637); // from January 2026
const partial = { utilities: [], fixed: [...pricuva, ...porez, ...komunalna], oneOff: [{ month: "2026-10-12", amount_cents: 43749 }] };

test("costChanges: last year only partly tracked (from August) shows no change, but its total and first month", () => {
  const changes = costChanges(partial, "2026", today);
  assert.deepEqual(changes.lastYear, { kind: "partial", from: "2025-08-01", cents: 28510 }); // 2025: €285.10 (from Aug)
  assert.equal(changes.total, null); // not "0%": the old month-for-month rule left out the new fee and the one-off cost
  assert.equal(changes.fixed, null);
  assert.equal(changes.oneOff, null);
  const in2026 = [...partial.fixed, ...partial.oneOff].filter((a) => a.month.startsWith("2026"));
  assert.equal(in2026.reduce((total, a) => total + a.amount_cents, 0), 129897); // €1,298.97
});

test("costChanges: a complete last year compares year totals, utilities month for month, the total each part by its rule", () => {
  const parts = {
    // Every month of 2025; in 2026 the bills are in up to September (October's not yet).
    utilities: [[...monthly("2025", 1, 12, 4000), ...monthly("2026", 1, 9, 5000)]],
    fixed: [...monthly("2025", 1, 12, 5000), ...monthly("2026", 1, 12, 6000)], // 2026 as scheduled, all year
    oneOff: [{ month: "2025-03-14", amount_cents: 10000 }, { month: "2026-05-02", amount_cents: 5000 }],
  };
  const changes = costChanges(parts, "2026", today);
  assert.equal(changes.lastYear.kind, "complete");
  assert.equal(changes.fixed, 20); // 720 against 600
  assert.equal(changes.oneOff, -50); // 50 so far against 100
  // Utilities January to September in both years: 450 against 360; with fixed and one-off 1220 against 1060.
  assert.equal(changes.total, 15);
  // Plain totals would read +3% (1220 against 1180 with all of 2025's bills): the bills still to come would hide the rise.
});

test("costChanges: nothing last year, nothing to compare", () => {
  const changes = costChanges({ utilities: [monthly("2026", 1, 10, 3000)], fixed: [], oneOff: [] }, "2026", today);
  assert.deepEqual(changes, { lastYear: { kind: "none" }, total: null, fixed: null, oneOff: null });
  assert.deepEqual(lastYear([{ month: "2025-12-01", amount_cents: 0 }], "2026"), { kind: "partial", from: "2025-12-01", cents: 0 }); // a 0 bill counts
});

test("monthlyAverage: costs so far over the months from the first with a cost; fixed costs ahead not yet", () => {
  const all = [...partial.fixed, ...partial.oneOff];
  assert.equal(monthlyAverage(all, "2025", today), 5702); // €285.10 over August to December
  assert.equal(monthlyAverage(all, "2026", today), 11156); // (71.79 × 11 + 437.49) over January to November; December ahead
  assert.equal(monthlyAverage(all, "2027", today), null); // a year ahead: nothing yet
  assert.equal(monthlyAverage([], "2026", today), null);
});
