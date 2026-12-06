import assert from "node:assert/strict";
import test from "node:test";
import { groupFigures, yearPart, type ChangeRule, type GroupPart } from "./dashboard.ts";
import { FIXED_RATES, type Rates } from "./rates.ts";

const rates: Rates = { ...FIXED_RATES, SEK: 10 };
const year = (rent: number, costs: number, months = 12) => Array.from({ length: 12 }, (_, i) => (i < months ? { rent, costs } : { rent: 0, costs: 0 }));
const part = (currency: string, now: { rent: number; costs: number }[], before: { rent: number; costs: number }[], lastMonth: number): GroupPart => {
  const rent = now.slice(0, lastMonth).reduce((s, m) => s + m.rent, 0);
  const costs = now.slice(0, lastMonth).reduce((s, m) => s + m.costs, 0);
  return { currency, months: now, before, beforeInUse: Array(12).fill(true), soFar: { rent, costs, result: rent - costs }, rule: "amount" };
};
// The same parts, each judged by one rule (every property in a group has its kind's rule).
const ruled = (rule: ChangeRule, parts: GroupPart[]) => parts.map((p) => ({ ...p, rule }));

test("groupFigures: properties in other currencies added up in the viewer's, ≈ when converted", () => {
  const figures = groupFigures(ruled("amount", [part("EUR", year(100000, 20000), year(100000, 20000), 11), part("SEK", year(500000, 100000), year(500000, 100000), 11)]), "EUR", rates, 11);
  assert.deepEqual(figures.soFar.rent, { cents: 1100000 + 550000, approx: true, missing: [] });
  assert.equal(figures.soFar.result.cents, 11 * 80000 + 11 * 40000);
  assert.deepEqual(figures.lastYear, { result: 11 * 80000 + 11 * 40000 }); // last year's result over the same months
  assert.deepEqual(figures.months[11], { rent: 150000, costs: 30000 }); // December, expected, in euros
  assert.equal(figures.change.result, 0); // the same as last year
});

test("groupFigures: the change compares January to this month of both years; result up is +, costs as costs", () => {
  const now = year(110000, 30000);
  const before = year(100000, 20000);
  const { change } = groupFigures(ruled("amount", [part("EUR", now, before, 3)]), "EUR", rates, 3);
  assert.equal(change.result, 0); // 80000 a month both years
  assert.equal(change.costs, 50); // 30000 against 20000
  const loss = groupFigures(ruled("amount", [part("EUR", year(0, 30000), year(0, 20000), 3)]), "EUR", rates, 3).change;
  assert.equal(loss.result, -50); // a loss of 90000 against 60000: down, against the size of last year's
});

test("groupFigures: no change without an amount last year in every month so far", () => {
  const before = year(100000, 0, 5); // tracked only to May
  assert.equal(groupFigures(ruled("amount", [part("EUR", year(100000, 0), before, 6)]), "EUR", rates, 6).change.result, null);
  assert.equal(groupFigures(ruled("amount", [part("EUR", year(100000, 0), before, 5)]), "EUR", rates, 5).change.result, 0);
  // Another property's months don't fill the gap: each property counted this year must be complete on its own.
  const other = part("EUR", year(0, 0), [...year(0, 0, 5).slice(0, 5), ...year(0, 5000).slice(5)], 6);
  assert.equal(groupFigures(ruled("amount", [part("EUR", year(100000, 0), before, 6), other]), "EUR", rates, 6).change.result, null);
  assert.equal(groupFigures(ruled("amount", [part("EUR", year(100000, 0), year(0, 0), 6)]), "EUR", rates, 6).change.costs, null);
});

test("groupFigures: a currency without a rate is left out and named", () => {
  const { soFar } = groupFigures(ruled("amount", [part("EUR", year(100000, 0), year(0, 0), 2), part("RSD", year(900000, 0), year(0, 0), 2)]), "EUR", rates, 2);
  assert.deepEqual(soFar.rent, { cents: 200000, approx: false, missing: ["RSD"] });
});


test("groupFigures, rule rent: long-term rentals compare only when last year had rent in every month so far", () => {
  const rentedFromSeptember = year(0, 5000).map((m, i) => (i >= 8 ? { rent: 100000, costs: 5000 } : m)); // costs all year
  const now = year(100000, 5000);
  assert.notEqual(groupFigures(ruled("amount", [part("EUR", now, rentedFromSeptember, 11)]), "EUR", rates, 11).change.result, null); // any amount: compared
  assert.equal(groupFigures(ruled("rent", [part("EUR", now, rentedFromSeptember, 11)]), "EUR", rates, 11).change.result, null); // no rent Jan–Aug
  assert.equal(groupFigures(ruled("rent", [part("EUR", now, year(100000, 5000), 11)]), "EUR", rates, 11).change.result, 0);
});

test("groupFigures, rule use: short-term rentals compare when they had that use every month so far, bookings or not", () => {
  const seasonal = year(0, 2000).map((m, i) => (i >= 5 && i <= 8 ? { rent: 300000, costs: 2000 } : m)); // June–September
  const allYear = { ...part("EUR", seasonal, seasonal, 11), beforeInUse: Array(12).fill(true) };
  assert.equal(groupFigures(ruled("use", [allYear]), "EUR", rates, 11).change.result, 0);
  const fromMay = { ...allYear, beforeInUse: Array.from({ length: 12 }, (_, i) => i >= 4) };
  assert.equal(groupFigures(ruled("use", [fromMay]), "EUR", rates, 11).change.result, null);
});

test("groupFigures: one property rented all last year doesn't vouch for one rented only from autumn", () => {
  const allYear = part("EUR", year(100000, 5000), year(100000, 5000), 11);
  const fromSeptember = part("EUR", year(100000, 5000), year(0, 5000).map((m, i) => (i >= 8 ? { rent: 100000, costs: 5000 } : m)), 11);
  assert.equal(groupFigures(ruled("rent", [allYear, fromSeptember]), "EUR", rates, 11).change.result, null);
  const soldLastYear = part("EUR", year(0, 0), year(0, 0), 11); // nothing this year: not counted
  assert.equal(groupFigures(ruled("rent", [allYear, soldLastYear]), "EUR", rates, 11).change.result, 0);
});

test("groupFigures: a Total of long-term and short-term judges each property by its own kind's rule", () => {
  const longAllYear = { ...part("EUR", year(100000, 5000), year(100000, 5000), 11), rule: "rent" as const };
  const shortSeasonal = { ...part("EUR", year(0, 1000), year(0, 1000), 11), rule: "use" as const }; // no bookings, short-term all year
  const total = groupFigures([longAllYear, shortSeasonal], "EUR", rates, 11);
  assert.equal(total.change.result, 0);
  assert.deepEqual(total.lastYear, { result: 11 * 95000 - 11 * 1000 });
  const shortFromMay = { ...shortSeasonal, beforeInUse: Array.from({ length: 12 }, (_, i) => i >= 4) };
  assert.deepEqual(groupFigures([longAllYear, shortFromMay], "EUR", rates, 11).lastYear, null); // one incomplete: no comparison
});

test("yearPart: our own use counts in the homes' group, as its pages count it", () => {
  const input = { leases: [], costs: [], expenses: [], bills: [{ id: "power", month: "2026-03-01", amount_cents: 4500 }], uses: [{ use: "own_use" as const, valid_from: "2020-01-01" }] };
  const { now, part } = yearPart(input, "EUR", "2026", "2026-10-25", "home", "amount");
  assert.equal(now.inGroup, true);
  assert.equal(groupFigures([part], "EUR", rates, 10).soFar.costs.cents, 4500);
});
