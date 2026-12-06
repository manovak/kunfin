import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarItems, dayState, monthGrid, reminderDates } from "./calendar.ts";

const today = "2026-10-21";
const reminder = (id: string, due_on: string, repeat = "none", starts_on = due_on) => ({ id, property_id: null, contract_id: null, title: id, due_on, starts_on, repeat, notes: null, created_by: "u" });

test("reminderDates: a one-off on its day; a repeating one on every later date, month ends kept", () => {
  assert.deepEqual(reminderDates(reminder("a", "2026-10-30"), "2026-10-01", "2026-10-31"), ["2026-10-30"]);
  assert.deepEqual(reminderDates(reminder("a", "2026-10-30"), "2026-11-01", "2026-11-30"), []);
  const monthly = reminder("m", "2027-02-28", "monthly", "2027-01-31"); // done once already: due 28.02, counted from 31.01
  assert.deepEqual(reminderDates(monthly, "2027-01-01", "2027-01-31"), []); // before its current date
  assert.deepEqual(reminderDates(monthly, "2027-02-01", "2027-02-28"), ["2027-02-28"]);
  assert.deepEqual(reminderDates(monthly, "2027-03-01", "2027-04-30"), ["2027-03-31", "2027-04-30"]);
  const yearly = reminder("y", "2026-11-15", "yearly");
  assert.deepEqual(reminderDates(yearly, "2029-11-01", "2029-11-30"), ["2029-11-15"]);
  assert.deepEqual(reminderDates(yearly, "2029-10-01", "2029-10-31"), []);
});

test("calendarItems: rent due days from when rent is followed, grey once received, red when late", () => {
  const lease = { id: "l", property_id: "x", start_date: "2026-01-01", end_date: "2027-01-31", currency: "EUR", rent_period: [{ valid_from: "2026-01-01", amount_cents: 80000 }], tenant: [], due_day: 5, rent_payment: [{ month: "2026-11-01" }] };
  const home = { id: "h", property_id: "y", start_date: "2026-12-10", end_date: null, due_day: null, currency: "EUR", home_rent: [{ valid_from: "2026-12-10", amount_cents: 50000 }], rent_payment: [] };
  const items = calendarItems({ open: [], done: [], policies: [], leases: [lease], homes: [home] }, "2026-10-01", "2027-02-28", "2026-12-20");
  assert.deepEqual(
    items.map((i) => [i.kind, i.date, i.done]),
    [
      ["tenantRent", "2026-11-05", true], // October left out: before rent was followed (RENT_TRACKED_FROM)
      ["tenantRent", "2026-12-05", false],
      ["homeRentDue", "2026-12-10", false], // the 1st is before the start, so the start
      ["homeRentDue", "2027-01-01", false],
      ["tenantRent", "2027-01-05", false],
      ["leaseEnd", "2027-01-31", false], // and no rent in February
      ["homeRentDue", "2027-02-01", false],
    ],
  );
  assert.equal(dayState(items, "2026-12-05", "2026-12-20"), "overdue");
});

test("calendarItems: a fixed cost's reminder repeats only up to its cost's last day", () => {
  const cost = { ...reminder("t", "2026-11-15", "monthly"), contract_id: "c", until: "2026-12-31" };
  const dates = calendarItems({ open: [cost], done: [], policies: [], leases: [] }, "2026-11-01", "2027-02-28", today).map((i) => i.date);
  assert.deepEqual(dates, ["2026-11-15", "2026-12-15"]);
});

test("calendarItems: open, done and history; a passed renewal stays open", () => {
  const items = calendarItems(
    {
      open: [reminder("open", "2026-10-15")],
      done: [reminder("done", "2026-10-05")],
      policies: [{ id: "p", property_id: "x", renewal_date: "2026-10-10", company: null }],
      leases: [
        {
          id: "l",
          property_id: "x",
          start_date: "2026-01-01",
          end_date: "2026-10-31",
          currency: "EUR",
          tenant: [{ first_name: "Ana", last_name: "Horvat" }],
          rent_period: [
            { valid_from: "2026-01-01", amount_cents: 60000 },
            { valid_from: "2026-10-01", amount_cents: 65000 },
          ],
        },
      ],
    },
    "2026-10-01",
    "2026-10-31",
    today,
  );
  assert.deepEqual(
    items.map((i) => [i.key, i.done]),
    [
      ["c-l-2026-10-01", true],
      ["d-done", true],
      ["i-p", false],
      ["r-open-2026-10-15", false],
      ["e-l", false],
    ],
  );
});

test("calendarItems: a lease start on its day, grey once past", () => {
  const lease = (id: string, start_date: string) => ({ id, property_id: "x", start_date, end_date: null, currency: "EUR", rent_period: [], tenant: [] });
  const items = calendarItems({ open: [], done: [], policies: [], leases: [lease("past", "2026-10-01"), lease("next", "2026-10-25")] }, "2026-10-01", "2026-10-31", today);
  assert.deepEqual(
    items.map((i) => [i.key, i.done]),
    [
      ["s-past", true],
      ["s-next", false],
    ],
  );
});

test("dayState: overdue, planned, done or nothing", () => {
  const items = calendarItems({ open: [reminder("late", "2026-10-15"), reminder("soon", "2026-10-25")], done: [reminder("done", "2026-10-05")], policies: [], leases: [] }, "2026-10-01", "2026-10-31", today);
  assert.equal(dayState(items, "2026-10-15", today), "overdue");
  assert.equal(dayState(items, "2026-10-25", today), "planned");
  assert.equal(dayState(items, "2026-10-05", today), "done");
  assert.equal(dayState(items, "2026-10-06", today), null);
});

test("monthGrid: weeks start on Monday", () => {
  const october = monthGrid("2026-10"); // 1 October 2026 is a Thursday
  assert.equal(october.blanks, 3);
  assert.equal(october.days.length, 31);
  assert.equal(october.days[0], "2026-10-01");
  assert.equal(monthGrid("2027-02").days.length, 28);
  assert.equal(monthGrid("2027-03").blanks, 0); // a Monday
});

test("monthGrid: always six weeks, so the calendar never changes height", () => {
  assert.equal(monthGrid("2026-10").after, 8); // 3 + 31 + 8
  assert.equal(monthGrid("2027-02").after, 14); // a February from a Monday: four weeks and two empty ones
  assert.equal(monthGrid("2026-03").after, 5); // from a Sunday, 31 days: a day in each of the six weeks
  for (const month of ["2026-01", "2026-05", "2027-02", "2028-02"]) {
    const { blanks, days, after } = monthGrid(month);
    assert.equal(blanks + days.length + after, 42);
  }
});
