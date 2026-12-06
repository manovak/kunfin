import assert from "node:assert/strict";
import test from "node:test";
import { dayOfYear, daysInYear, placeOf, rentalStatus, rentalStretches, rowRank, share, stretchParts } from "./timeline.ts";

const TODAY = "2026-11-14";
const longTerm = [{ use: "long_term" as const, valid_from: "2020-01-01" }];
const shortTerm = [{ use: "short_term" as const, valid_from: "2020-01-01" }];

test("dayOfYear and daysInYear: days from 1 January", () => {
  assert.equal(dayOfYear("2026-01-01", "2026"), 0);
  assert.equal(dayOfYear("2026-12-31", "2026"), 364);
  assert.equal(dayOfYear("2025-12-31", "2026"), -1);
  assert.equal(daysInYear("2026"), 365);
  assert.equal(daysInYear("2028"), 366);
});

test("rentalStretches: a lease all year, one without an end runs to the year's end; a cancelled one never ran", () => {
  const input = { leases: [{ start_date: "2025-09-01", end_date: null }, { start_date: "2026-03-01", end_date: "2026-04-30", cancelled_at: "2026-02-01" }], bookings: [], uses: longTerm };
  assert.deepEqual(rentalStretches(input, "2026", TODAY), [{ from: 0, to: 365, kind: "lease" }]);
});

test("rentalStretches: the days up to today without a lease are empty; none after today", () => {
  const input = { leases: [{ start_date: "2025-01-01", end_date: "2026-09-11" }], bookings: [], uses: longTerm };
  assert.deepEqual(rentalStretches(input, "2026", TODAY), [
    { from: 0, to: dayOfYear("2026-09-12", "2026"), kind: "lease" },
    { from: dayOfYear("2026-09-12", "2026"), to: dayOfYear("2026-11-15", "2026"), kind: "empty" },
  ]);
  // A lease ahead: empty until it starts, nothing drawn after today but the lease.
  const ahead = { leases: [{ start_date: "2026-12-01", end_date: null }], bookings: [], uses: longTerm };
  assert.deepEqual(rentalStretches(ahead, "2026", TODAY), [
    { from: 0, to: dayOfYear("2026-11-15", "2026"), kind: "empty" },
    { from: dayOfYear("2026-12-01", "2026"), to: 365, kind: "lease" },
  ]);
});

test("rentalStretches: a short-term rental's stays, never empty; a stay across New Year is cut to the year", () => {
  const input = {
    leases: [],
    bookings: [
      { check_in: "2026-09-01", check_out: "2026-09-22", cancelled_at: null },
      { check_in: "2026-10-01", check_out: "2026-10-05", cancelled_at: "2026-09-15" },
      { check_in: "2026-12-28", check_out: "2027-01-04", cancelled_at: null },
    ],
    uses: shortTerm,
  };
  assert.deepEqual(rentalStretches(input, "2026", TODAY), [
    { from: dayOfYear("2026-09-01", "2026"), to: dayOfYear("2026-09-22", "2026"), kind: "booking" },
    { from: dayOfYear("2026-12-28", "2026"), to: 365, kind: "booking" },
  ]);
});

test("rentalStretches: only the long-term months can be empty when the use changed", () => {
  const uses = [{ use: "short_term" as const, valid_from: "2020-01-01" }, { use: "long_term" as const, valid_from: "2026-07-01" }];
  const input = { leases: [{ start_date: "2026-08-01", end_date: null }], bookings: [], uses };
  assert.deepEqual(rentalStretches(input, "2026", TODAY), [
    { from: dayOfYear("2026-07-01", "2026"), to: dayOfYear("2026-08-01", "2026"), kind: "empty" },
    { from: dayOfYear("2026-08-01", "2026"), to: 365, kind: "lease" },
  ]);
});

test("rentalStatus: rented until its end or on, ending within 90 days, empty since the last lease ended, short-term nights", () => {
  const lease = (start_date: string, end_date: string | null) => ({ leases: [{ start_date, end_date }], bookings: [], uses: longTerm });
  assert.deepEqual(rentalStatus(lease("2025-09-01", "2027-08-31"), TODAY, 0), { kind: "rented", until: "2027-08-31" });
  assert.deepEqual(rentalStatus(lease("2025-09-01", null), TODAY, 0), { kind: "rented", until: null });
  assert.deepEqual(rentalStatus(lease("2025-09-01", "2027-02-12"), TODAY, 0), { kind: "ending", until: "2027-02-12" });
  assert.deepEqual(rentalStatus(lease("2025-09-01", "2027-02-13"), TODAY, 0), { kind: "rented", until: "2027-02-13" });
  assert.deepEqual(rentalStatus(lease("2025-01-01", "2026-09-11"), TODAY, 0), { kind: "empty", since: "2026-09-12" });
  assert.deepEqual(rentalStatus({ leases: [], bookings: [], uses: longTerm }, TODAY, 0), { kind: "empty", since: null });
  assert.deepEqual(rentalStatus({ leases: [], bookings: [], uses: shortTerm }, TODAY, 21), { kind: "short", nights: 21 });
});

test("rowRank: empty, then ending, then a to-do, then the rest", () => {
  assert.equal(rowRank({ kind: "empty", since: null }, false), 0);
  assert.equal(rowRank({ kind: "ending", until: "2026-12-31" }, true), 1);
  assert.equal(rowRank({ kind: "rented", until: null }, true), 2);
  assert.equal(rowRank({ kind: "short", nights: 3 }, false), 3);
});

test("share: whole percent of the year, at least 1 for anything with a length", () => {
  assert.equal(share(365, "2026"), 100);
  assert.equal(share(1, "2026"), 1);
  assert.equal(share(0, "2026"), 0);
  assert.equal(share(73, "2026"), 20);
});

test("stretchParts: stretches and the gaps between them, in order; an overlap starts where the one before ends", () => {
  const year = "2026";
  assert.deepEqual(stretchParts([{ from: 0, to: 365, kind: "lease" }], year), [{ grow: 100, kind: "lease" }]);
  assert.deepEqual(stretchParts([{ from: 243, to: 264, kind: "booking" }], year), [
    { grow: 67, kind: null },
    { grow: 6, kind: "booking" },
    { grow: 28, kind: null },
  ]);
  assert.deepEqual(stretchParts([{ from: 0, to: 200, kind: "lease" }, { from: 150, to: 300, kind: "booking" }], year), [
    { grow: 55, kind: "lease" },
    { grow: 27, kind: "booking" },
    { grow: 18, kind: null },
  ]);
  assert.deepEqual(stretchParts([], year), [{ grow: 100, kind: null }]);
});

test("placeOf: a day's place in whole percent, never at the very edge", () => {
  assert.equal(placeOf("2026-11-14", "2026"), 87);
  assert.equal(placeOf("2026-01-01", "2026"), 1);
  assert.equal(placeOf("2026-12-31", "2026"), 99);
});
