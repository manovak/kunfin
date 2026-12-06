import { test } from "node:test";
import assert from "node:assert/strict";
import { isMarkableMonth, rentDueOn, rentMonths } from "./rent-payments.ts";

const agreement = { start_date: "2026-08-10", end_date: null, due_day: 25, rents: [{ valid_from: "2026-08-10", amount_cents: 1221000 }] };

test("rentDueOn: the due day, a short month's last day, never before the start", () => {
  assert.equal(rentDueOn("2026-11-01", agreement), "2026-11-25");
  assert.equal(rentDueOn("2027-02-01", { start_date: "2026-01-01", due_day: 31 }), "2027-02-28");
  assert.equal(rentDueOn("2026-08-01", { start_date: "2026-08-10", due_day: 5 }), "2026-08-10");
  assert.equal(rentDueOn("2026-12-01", { start_date: "2026-01-01", due_day: null }), "2026-12-01");
});

test("isMarkableMonth: a month's 1st, up to 3 months ahead, any month before", () => {
  assert.equal(isMarkableMonth("2027-02-01", "2026-11-19"), true);
  assert.equal(isMarkableMonth("2027-03-01", "2026-11-19"), false);
  assert.equal(isMarkableMonth("2020-01-01", "2026-11-19"), true);
  assert.equal(isMarkableMonth("2026-11-15", "2026-11-19"), false);
  assert.equal(isMarkableMonth("2026-13-01", "2026-11-19"), false);
  assert.equal(isMarkableMonth(undefined, "2026-11-19"), false);
});

test("rentMonths: paid, late from November 2026 on, due this month, upcoming, none outside or before following", () => {
  const paid = new Map([["2026-09-01", "2026-09-24"]]);
  const states = (today: string) => rentMonths(agreement, paid, "2026", today).map((m) => m.state);
  // 19.11: before the start none; Aug and Oct unpaid before November: none; Sep paid; Nov due on the 25th; Dec upcoming.
  assert.deepEqual(states("2026-11-19"), ["none", "none", "none", "none", "none", "none", "none", "none", "paid", "none", "due", "upcoming"]);
  // 26.11: November's day has passed unpaid, so it is late.
  assert.deepEqual(states("2026-11-26").slice(10), ["late", "upcoming"]);
  const nov = rentMonths(agreement, paid, "2026", "2026-11-19")[10];
  assert.deepEqual(nov, { month: "2026-11-01", dueOn: "2026-11-25", amountCents: 1221000, paidOn: null, state: "due", markable: true });
  // Outside the agreement: no amount; still markable.
  assert.deepEqual(rentMonths(agreement, paid, "2026", "2026-11-19")[0], { month: "2026-01-01", dueOn: "2026-08-10", amountCents: null, paidOn: null, state: "none", markable: true });
});

test("rentMonths: an ended agreement's later months are none, a paid one stays paid", () => {
  const ended = { ...agreement, end_date: "2026-12-10" };
  const months = rentMonths(ended, new Map([["2027-01-01", "2026-12-30"]]), "2027", "2026-12-30");
  assert.equal(months[0].state, "paid");
  assert.equal(months[1].state, "none");
});
