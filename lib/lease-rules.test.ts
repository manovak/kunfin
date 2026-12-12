import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, addMonths, addYear, billMonths, billsTotal, firstYear, utilityTiles, pickYear, renewalState, changeMonths, costChangeMonths, costEnded, costEndsOn, costLastMonths, fixedTotals, yearChange, costStartMonths, inForce, leaseAccess, monthRange, removableAmounts, removableChanges, rentChangeRange, rentOutsideLease, rentRows, splitLeases } from "./lease-rules.ts";

test("addMonths and monthRange step through months across years", () => {
  assert.equal(addMonths("2026-11-15", 2), "2027-01-01");
  assert.equal(addMonths("2026-01-31", -1), "2025-12-01");
  assert.deepEqual(monthRange("2026-11-20", "2027-02-01"), ["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"]);
  assert.deepEqual(monthRange("2026-03-01", "2026-02-28"), []);
});

test("removableChanges: only changes that have not started, never the first amount", () => {
  const periods = [rent("2027-03-01"), rent("2026-01-01"), rent("2026-10-01"), rent("2027-01-01")];
  assert.deepEqual(removableChanges(periods, "2026-10-19").map((p) => p.valid_from), ["2027-03-01", "2027-01-01"]);
  assert.deepEqual(removableChanges([rent("2027-01-01")], "2026-10-19"), []); // a lease or cost starting later keeps its first amount
});

test("removableAmounts: a cost's amounts but the first, started or not (one added by mistake)", () => {
  const amounts = [rent("2025-10-01"), rent("2025-09-01"), rent("2027-01-01"), rent("2025-11-01")];
  assert.deepEqual(removableAmounts(amounts).map((a) => a.valid_from), ["2025-10-01", "2027-01-01", "2025-11-01"]);
  assert.deepEqual(removableAmounts([rent("2025-09-01")]), []); // the only amount stays: it sets when the cost starts
});

test("renewalState: ok, soon from 30 days before (as in Needs attention), expired once the date has passed", () => {
  assert.equal(renewalState("2026-12-30", "2026-10-20"), "ok");
  assert.equal(renewalState("2026-11-20", "2026-10-20"), "ok"); // 31 days
  assert.equal(renewalState("2026-11-19", "2026-10-20"), "soon"); // 30 days
  assert.equal(renewalState("2026-10-20", "2026-10-20"), "soon"); // the renewal day itself
  assert.equal(renewalState("2026-10-19", "2026-10-20"), "expired");
  assert.equal(renewalState("2027-03-01", "2027-01-30"), "soon"); // 30 days, across a short February
});

test("addYear moves a renewal one year on", () => {
  assert.equal(addYear("2026-10-30"), "2027-10-30");
  assert.equal(addYear("2028-02-29"), "2029-02-28");
});

test("firstYear: the year bought (or the agreement's start), else ten years back, never after this year", () => {
  assert.equal(firstYear("2018", "2026-10-19"), "2018");
  assert.equal(firstYear("2021-03-15", "2026-10-19"), "2021"); // a home we rent: its agreement's start
  assert.equal(firstYear(null, "2026-10-19"), "2016");
  assert.equal(firstYear("2027", "2026-10-19"), "2026");
});

test("pickYear offers every year from the first one to this year, plus other years with entries, this year by default", () => {
  const dates = ["2024-05-04", "2026-01-01", "2024-01-31"];
  assert.deepEqual(pickYear(dates, "2026-10-19", undefined, "2024"), { years: ["2024", "2025", "2026"], year: "2026" });
  assert.equal(pickYear(dates, "2026-10-19", "2025", "2024").year, "2025"); // an empty past year can be shown
  assert.deepEqual(pickYear([], "2026-10-19", "2023", "2025"), { years: ["2025", "2026"], year: "2026" }); // before the first year: this year
  assert.deepEqual(pickYear(["2022-06-01", "2027-07-10"], "2026-10-19", "2027", "2025").years, ["2022", "2025", "2026", "2027"]); // entries outside stay reachable
  assert.deepEqual(pickYear([], "2026-10-19", ["2024"], "2026"), { years: ["2026"], year: "2026" });
  assert.deepEqual(pickYear([], "2026-10-19", "2028", "2026", "2028"), { years: ["2026", "2027", "2028"], year: "2028" }); // years ahead (utility bills)
});

test("fixed cost months: start, last month and amount changes", () => {
  const start = costStartMonths("2026-10-19");
  assert.deepEqual([start[0], start.at(-1), start.length], ["2016-10-01", "2028-10-01", 145]);
  const bills = billMonths("2026-10-19", "2005");
  assert.deepEqual([bills[0], bills.at(-1), bills.length], ["2005-01-01", "2028-10-01", 286]); // from January of the first year to 24 months ahead
  const amounts = [rent("2026-01-01"), rent("2026-07-01")];
  assert.equal(costLastMonths(amounts, "2026-10-19")[0], "2026-07-01"); // not before the latest amount
  assert.deepEqual(costChangeMonths({ last_month: "2026-09-01", contract_amount: amounts }, "2026-10-19"), [
    "2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01", "2026-08-01", "2026-09-01",
  ]);
  assert.deepEqual(costChangeMonths({ last_month: null, contract_amount: [] }, "2026-10-19"), []);
  assert.deepEqual([costEndsOn("2026-02-01"), costEndsOn("2026-12-01"), costEndsOn(null)], ["2026-02-28", "2026-12-31", null]);
});

test("changeMonths for a fixed cost runs up to and including its last month", () => {
  const amounts = [rent("2026-01-01"), rent("2026-07-01")];
  assert.deepEqual(changeMonths("2026-01-01", "2026-09-01", amounts, "2026-10-19"), ["2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01", "2026-08-01", "2026-09-01"]);
});

test("leaseAccess keeps ended leases as they were, except a deposit return still to record", () => {
  const ended = { start_date: "2025-01-01", end_date: "2026-09-30", deposit_cents: 100000, deposit_returned_on: null };
  assert.equal(leaseAccess({ ...ended, end_date: null }, "2026-10-19", false), "open");
  assert.equal(leaseAccess({ ...ended, end_date: "2026-10-19" }, "2026-10-19", false), "open"); // the last day still runs
  assert.equal(leaseAccess(ended, "2026-10-19", false), "deposit");
  assert.equal(leaseAccess({ ...ended, deposit_returned_on: "2026-10-05" }, "2026-10-19", false), "closed");
  assert.equal(leaseAccess({ ...ended, deposit_cents: null }, "2026-10-19", false), "closed");
  assert.equal(leaseAccess({ ...ended, end_date: null }, "2026-10-19", true), "closed"); // archived property
  const cancelled = { ...ended, start_date: "2027-01-01", end_date: null, cancelled_at: "2026-10-10T08:00:00Z" };
  assert.equal(leaseAccess(cancelled, "2026-10-19", false), "closed");
  // a deposit paid before the tenant backed out: only its refund can still be recorded
  assert.equal(leaseAccess({ ...cancelled, deposit_paid_on: "2026-10-01" }, "2026-10-19", false), "deposit");
  assert.equal(leaseAccess({ ...cancelled, deposit_paid_on: "2026-10-01", deposit_returned_on: "2026-10-12" }, "2026-10-19", false), "closed");
  assert.equal(leaseAccess({ ...cancelled, deposit_paid_on: "2026-10-01" }, "2026-10-19", true), "closed"); // archived property
});

const lease = (id: string, start_date: string, end_date: string | null) => ({ id, start_date, end_date });
const rent = (valid_from: string) => ({ valid_from });

test("splitLeases sorts leases into current, upcoming and previous", () => {
  const leases = [lease("old", "2024-01-01", "2025-06-30"), lease("next", "2027-01-01", null), lease("now", "2025-07-01", "2026-12-31"), lease("older", "2022-01-01", "2023-12-31")];
  const { current, upcoming, previous } = splitLeases(leases, "2026-10-19");
  assert.equal(current?.id, "now");
  assert.deepEqual(upcoming.map((l) => l.id), ["next"]);
  assert.deepEqual(previous.map((l) => l.id), ["old", "older"]);
  assert.equal(splitLeases([lease("ends", "2026-01-01", "2026-10-19")], "2026-10-19").current?.id, "ends"); // the last day still counts
  assert.equal(splitLeases([lease("ends", "2026-01-01", "2026-10-18")], "2026-10-19").current, null);
});

test("splitLeases puts a cancelled lease only among the previous ones, even when its dates run today or later", () => {
  const cancelled = (id: string, start_date: string) => ({ ...lease(id, start_date, null), cancelled_at: "2020-01-01T00:00:00Z" });
  const leases = [lease("now", "2025-07-01", "2027-03-31"), cancelled("backedOut", "2027-04-01"), cancelled("never", "2025-07-01"), lease("old", "2024-01-01", "2025-06-30")];
  const { current, upcoming, previous } = splitLeases(leases, "2026-10-19");
  assert.equal(current?.id, "now");
  assert.deepEqual(upcoming, []);
  assert.deepEqual(previous.map((l) => l.id), ["backedOut", "never", "old"]); // latest start first
});

test("rentRows labels each rent for the lease page, newest first, with its last day", () => {
  const rows = (lease: Parameters<typeof rentRows>[0]) => rentRows(lease, "2026-10-22").map((r) => `${r.kind} ${r.period.valid_from} ${r.until}`);
  const rents = [rent("2024-03-01"), rent("2027-01-01"), rent("2025-03-01")];
  assert.deepEqual(rows({ start_date: "2024-03-01", end_date: "2027-03-31", rent_period: rents }), [
    "scheduled 2027-01-01 null",
    "now 2025-03-01 2026-12-31",
    "earlier 2024-03-01 2025-02-28",
  ]);
  assert.deepEqual(rows({ start_date: "2027-04-01", end_date: null, rent_period: [rent("2027-04-01"), rent("2028-01-01")] }), [
    "scheduled 2028-01-01 null",
    "first 2027-04-01 2027-12-31",
  ]);
  assert.deepEqual(rows({ start_date: "2021-06-01", end_date: "2024-02-29", rent_period: [rent("2021-06-01"), rent("2022-06-01")] }), [
    "last 2022-06-01 2024-02-29",
    "earlier 2021-06-01 2022-05-31",
  ]);
  assert.deepEqual(rows({ start_date: "2021-06-01", end_date: null, cancelled_at: "2021-05-01T08:00:00Z", rent_period: [rent("2021-06-01")] }), ["first 2021-06-01 null"]);
});

test("addDays steps across months and years", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2024-03-01", -1), "2024-02-29");
});

test("inForce takes the latest rent already started, or the first one", () => {
  const periods = [rent("2027-01-01"), rent("2026-01-01")];
  assert.equal(inForce(periods, "2026-10-19")?.valid_from, "2026-01-01");
  assert.equal(inForce(periods, "2027-01-01")?.valid_from, "2027-01-01");
  assert.equal(inForce(periods, "2025-12-01")?.valid_from, "2026-01-01");
});

test("rentChangeRange runs from the day after the start to the end, or two years ahead", () => {
  assert.deepEqual(rentChangeRange({ start_date: "2026-10-15", end_date: "2027-02-01" }, "2026-10-19"), { from: "2026-10-16", until: "2027-02-01" });
  assert.deepEqual(rentChangeRange({ start_date: "2026-01-01", end_date: null }, "2026-10-19"), { from: "2026-01-02", until: "2028-10-19" });
  assert.equal(rentChangeRange({ start_date: "2026-01-01", end_date: "2026-01-01" }, "2026-10-19"), null); // a one-day lease
});

test("rentOutsideLease catches a rent change before the start or after the end", () => {
  const periods = [rent("2026-01-01"), rent("2026-07-01")];
  assert.equal(rentOutsideLease("2026-01-01", null, periods), null);
  assert.equal(rentOutsideLease("2026-07-01", null, periods), "start"); // the change would no longer come after the start
  assert.equal(rentOutsideLease("2026-01-01", "2026-06-30", periods), "end");
  assert.equal(rentOutsideLease("2026-01-01", "2026-07-01", periods), null);
  assert.equal(rentOutsideLease("2026-03-01", "2026-04-01", [rent("2026-01-01")]), null); // the first rent moves with the start
});

test("costEnded: once its last month is over, not before", () => {
  assert.equal(costEnded({ last_month: null }, "2026-11-06"), false);
  assert.equal(costEnded({ last_month: "2026-11-01" }, "2026-11-30"), false);
  assert.equal(costEnded({ last_month: "2026-10-01" }, "2026-11-01"), true);
});

test("fixedTotals: today's amounts of the running costs, as a month and a year", () => {
  const cost = (amounts: [string, number, string][], last_month: string | null = null) => ({
    last_month,
    contract_amount: amounts.map(([valid_from, amount_cents, frequency]) => ({ valid_from, amount_cents, frequency })),
  });
  const totals = fixedTotals(
    [
      cost([["2025-01-01", 4200, "monthly"]]),
      cost([["2026-01-01", 3000, "quarterly"]]),
      cost([["2024-05-01", 10000, "yearly"], ["2026-05-01", 12000, "yearly"], ["2027-05-01", 99999, "yearly"]]), // in force: 120
      cost([["2026-12-01", 5000, "monthly"]]), // not started yet
      cost([["2025-01-01", 7000, "monthly"]], "2026-09-01"), // ended
    ],
    "2026-11-06",
  );
  assert.deepEqual(totals, { month: 6200, year: 74400 }); // 42 × 12 + 30 × 4 + 120 = 744 a year
});

test("yearChange: month for month against the year before, only months with a bill in both; none when no month matches", () => {
  const bills = [
    { month: "2025-01-01", amount_cents: 10000 },
    { month: "2025-02-01", amount_cents: 10000 },
    { month: "2025-12-01", amount_cents: 20000 },
    { month: "2026-01-01", amount_cents: 9000 },
    { month: "2026-02-01", amount_cents: 9400 },
  ];
  const after = "2027-01-15"; // 2026 is over
  assert.equal(yearChange([bills], "2026", after), -8); // 184 against 200 (January and February; December 2026 has none)
  assert.equal(yearChange([bills], "2025", after), null); // nothing in 2024
  // The total: each utility month for month, so one started late doesn't look like a jump.
  const late = [{ month: "2025-12-01", amount_cents: 5000 }, { month: "2026-01-01", amount_cents: 6000 }, { month: "2026-12-01", amount_cents: 5500 }];
  assert.equal(yearChange([bills, late], "2026", after), -4); // 184 + 55 against 200 + 50
  // A month without a bill (0) compares like any other month.
  const zero = [{ month: "2025-03-01", amount_cents: 0 }, { month: "2025-04-01", amount_cents: 5000 }, { month: "2026-03-01", amount_cents: 2000 }, { month: "2026-04-01", amount_cents: 0 }];
  assert.equal(yearChange([zero], "2026", after), -60); // 20 against 50
  assert.equal(yearChange([[{ month: "2025-05-01", amount_cents: 0 }, { month: "2026-05-01", amount_cents: 3000 }]], "2026", after), null); // nothing the year before
});

test("yearChange: this year only up to this month, so a fixed cost's months ahead (scheduled) don't count", () => {
  const monthly = (year: string, cents: number) => Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, "0")}-01`, amount_cents: cents }));
  const fee = [...monthly("2025", 10000), ...monthly("2026", 11000)];
  const extra = [{ month: "2025-12-01", amount_cents: 50000 }, { month: "2026-12-01", amount_cents: 0 }]; // December, still ahead
  assert.equal(yearChange([fee, extra], "2026", "2026-11-08"), 10); // January to November only: 1210 against 1100
  assert.equal(yearChange([fee, extra], "2026", "2027-01-15"), -22); // once 2026 is over, the whole year: 1320 against 1700
  assert.equal(yearChange([fee], "2027", "2026-11-08"), null); // a year ahead has nothing to compare yet
});

test("yearChange: a lease that started mid-year compares only the months its tenant paid in both years", () => {
  // The tenant moved in in July 2025, so its utility bills start then; 2026 has January to October.
  const months = (year: string, from: number, to: number, cents: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({ month: `${year}-${String(from + i).padStart(2, "0")}-01`, amount_cents: cents }));
  const water = [...months("2025", 7, 12, 4000), ...months("2026", 1, 10, 5000)];
  assert.equal(yearChange([water], "2026", "2026-11-08"), 25); // July to October: 200 against 160, not 500 against 240
  assert.equal(yearChange([water], "2025", "2026-11-08"), null); // nothing in 2024
});

test("utilityTiles: one tile per type, a tile each when a type has several (by their labels, numbered when the same), each Other on its own", () => {
  const bill = (month: string, amount_cents: number) => ({ month, amount_cents });
  const utilities = [
    { id: "e1", kind: "electricity", label: "Electricity · Grid", tenant_bill: [bill("2025-01-01", 10000), bill("2026-01-01", 12000)] },
    { id: "e2", kind: "electricity", label: "Electricity", tenant_bill: [bill("2025-01-01", 5000), bill("2026-01-01", 4000), bill("2026-02-01", 4000)] },
    { id: "w", kind: "water", label: "Water", tenant_bill: [bill("2026-03-01", 2000)] },
    { id: "o1", kind: "other", label: "Heating", tenant_bill: [bill("2026-01-01", 3000)] },
    { id: "o2", kind: "other", label: "Garage power", tenant_bill: [] },
  ];
  const tiles = utilityTiles(utilities, "2026", "2026-11-08", (kind) => ({ electricity: "Electricity", water: "Water" })[kind] ?? kind);
  assert.deepEqual(
    tiles.map((t) => [t.key, t.label, t.total, t.change]),
    [
      ["e1", "Electricity · Grid", 12000, 20], // two electricity utilities: a tile each (120 against 100 in January)
      ["e2", "Electricity", 8000, -20], // 40 against 50 in January; February has no 2025 bill
      ["water", "Water", 2000, null],
      ["o1", "Heating", 3000, null], // each Other stays its own tile, by its name
      ["o2", "Garage power", null, null],
    ],
  );
});

test("utilityTiles: two utilities of a type with the same label are numbered", () => {
  const one = { kind: "electricity", label: "Electricity", tenant_bill: [] };
  assert.deepEqual(utilityTiles([{ ...one, id: "a" }, { ...one, id: "b" }], "2026", "2026-11-08", (kind) => kind).map((t) => t.label), ["Electricity 1", "Electricity 2"]);
});

test("billsTotal: a 0 bill shows as an amount (kr 0.00), only no bills at all as none", () => {
  assert.equal(billsTotal([]), null);
  assert.equal(billsTotal([{ amount_cents: 0 }]), 0);
  assert.equal(billsTotal([{ amount_cents: 0 }, { amount_cents: 4550 }]), 4550);
});
