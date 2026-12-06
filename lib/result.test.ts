import { test } from "node:test";
import assert from "node:assert/strict";
import { cardYears, costParts, countedSoFar, dueItems, kindsOf, occupancy, removalChange, sumResults, yearResult } from "./result.ts";

// One real property, amounts and dates only: rent 500 € from 1.9.2025; income tax 42 €/month from 09/2025; HOA fee
// 23.42 €/month from 08/2025; municipal fee 6.37 €/month from 01/2026; insurance 169.61 € a year from 16.6.2025;
// a one-off 437.49 € on 12.10.2026; bought in 2025 for 91,977 €.
const TODAY = "2026-10-25";
const PRICE = 9197700;
const rent = (valid_from: string, amount_cents: number) => ({ valid_from, amount_cents });
const amount = (valid_from: string, amount_cents: number, frequency: string) => ({ valid_from, amount_cents, frequency });
const cost = (id: string, from: string, cents: number, frequency = "monthly", last_month: string | null = null) => ({
  id,
  kind: "other",
  start_date: null,
  last_month,
  contract_amount: [amount(from, cents, frequency)],
});
const insurance = { id: "ins", kind: "insurance", start_date: "2025-06-16", last_month: null, contract_amount: [amount("2025-06-01", 16961, "yearly")] };
const property = {
  leases: [{ start_date: "2025-09-01", end_date: null, rent_period: [rent("2025-09-01", 50000)] }],
  costs: [cost("tax", "2025-09-01", 4200), cost("hoa", "2025-08-01", 2342), cost("municipal", "2026-01-01", 637), insurance],
  expenses: [{ spent_on: "2026-10-12", amount_cents: 43749, label: "Boiler" }],
};
const percent = (cents: number, base: number) => Math.round((1000 * cents) / base) / 10;

test("2026 so far: everything due up to today, each amount in full", () => {
  const { status, soFar } = yearResult(property, "2026", TODAY);
  assert.equal(status, "current");
  assert.deepEqual(soFar, { rent: 500000, costs: 132500, result: 367500 });
  assert.equal(percent(soFar.result, PRICE), 4.0);
});

test("2026 expected: everything due in the year", () => {
  const { expected } = yearResult(property, "2026", TODAY);
  assert.deepEqual(expected, { rent: 600000, costs: 146858, result: 453142 });
  assert.equal(percent(expected.result, PRICE), 4.9);
});

test("2025 is complete: rent from September, the HOA fee from August, the insurance in June", () => {
  const { status, soFar, expected } = yearResult(property, "2025", TODAY);
  assert.equal(status, "past");
  assert.deepEqual(expected, { rent: 200000, costs: 45471, result: 154529 });
  assert.deepEqual(soFar, expected);
  assert.equal(percent(expected.result, PRICE), 1.7);
});

test("2027 hasn't started: nothing so far, the renewal and every month expected", () => {
  const { status, soFar, expected } = yearResult(property, "2027", TODAY);
  assert.equal(status, "future");
  assert.deepEqual(soFar, { rent: 0, costs: 0, result: 0 });
  assert.deepEqual(expected, { rent: 600000, costs: 103109, result: 496891 });
  assert.equal(percent(expected.result, PRICE), 5.4);
});

test("the months: rent, costs, what to name, and the result to date", () => {
  const { months } = yearResult(property, "2026", TODAY);
  assert.equal(months.length, 12);
  assert.deepEqual(months[0], { rent: 50000, costs: 4200 + 2342 + 637, events: [], toDate: 50000 - 7179 });
  assert.deepEqual(
    months[5].events.map((e) => [e.type, e.cents]),
    [["insurance", 16961]],
  );
  assert.deepEqual(
    months[9].events.map((e) => [e.type, e.cents, e.label]),
    [["oneOff", 43749, "Boiler"]],
  );
  assert.equal(months[11].toDate, 453142);
});

test("the items list every amount of the year with its date, soonest first, marked so far or expected", () => {
  const { items } = yearResult(property, "2026", TODAY);
  assert.equal(items.length, 12 + 12 * 3 + 1 + 1);
  assert.deepEqual(items.find((i) => i.type === "insurance"), { date: "2026-06-16", cents: 16961, type: "insurance", id: "ins", soFar: true });
  assert.equal(items.filter((i) => i.type === "rent" && !i.soFar).length, 2);
  assert.ok(items.every((item, i) => i === 0 || items[i - 1].date <= item.date));
});

test("on the 1st of a month, that month's rent already counts in full", () => {
  assert.equal(yearResult(property, "2026", "2026-10-01").soFar.rent, 500000);
  assert.equal(yearResult(property, "2026", "2026-09-30").soFar.rent, 450000);
});

test("a rent change counts from the first rent due on or after its start", () => {
  const lease = { start_date: "2026-01-01", end_date: null, rent_period: [rent("2026-01-01", 50000), rent("2026-07-01", 55000)] };
  assert.equal(yearResult({ leases: [lease], costs: [], expenses: [] }, "2026", TODAY).expected.rent, 6 * 50000 + 6 * 55000);
  // a change on 15 June: June's rent was due on the 1st, so July is the first at the new amount
  const midMonth = { ...lease, rent_period: [rent("2026-01-01", 50000), rent("2026-06-15", 55000)] };
  assert.equal(yearResult({ leases: [midMonth], costs: [], expenses: [] }, "2026", TODAY).expected.rent, 6 * 50000 + 6 * 55000);
});

test("a lease that starts mid-month counts its first rent on its start date, and none after its end", () => {
  const lease = { start_date: "2026-03-15", end_date: "2026-08-10", rent_period: [rent("2026-03-15", 60000)] };
  const input = { leases: [lease], costs: [], expenses: [] };
  assert.equal(yearResult(input, "2026", "2026-03-14").soFar.rent, 0);
  assert.equal(yearResult(input, "2026", "2026-03-15").soFar.rent, 60000);
  assert.equal(yearResult(input, "2026", TODAY).expected.rent, 6 * 60000); // March to August
});

test("a cancelled lease counts no rent", () => {
  const lease = { start_date: "2026-01-01", end_date: null, cancelled_at: "2025-12-01T10:00:00Z", rent_period: [rent("2026-01-01", 60000)] };
  assert.equal(yearResult({ leases: [lease], costs: [], expenses: [] }, "2026", TODAY).expected.rent, 0);
});

test("a fixed cost starting mid-year counts from its start month; quarterly and yearly ones every 3 or 12 months", () => {
  const costs = [cost("monthly", "2026-05-01", 1000), cost("quarterly", "2026-02-01", 3000, "quarterly"), cost("yearly", "2026-03-01", 12000, "yearly")];
  const items = dueItems({ leases: [], costs, expenses: [] }, "2026-01-01", "2026-12-31");
  assert.equal(items.filter((i) => i.id === "monthly").length, 8);
  assert.deepEqual(
    items.filter((i) => i.id === "quarterly").map((i) => i.date),
    ["2026-02-01", "2026-05-01", "2026-08-01", "2026-11-01"],
  );
  assert.deepEqual(
    items.filter((i) => i.id === "yearly").map((i) => [i.date, i.cents]),
    [["2026-03-01", 12000]],
  );
});

test("a fixed cost stops after its last month and uses the amount in force", () => {
  const changed = { ...cost("hoa", "2026-01-01", 5000, "monthly", "2026-09-01"), contract_amount: [amount("2026-01-01", 5000, "monthly"), amount("2026-07-01", 6000, "monthly")] };
  const items = dueItems({ leases: [], costs: [changed], expenses: [] }, "2026-01-01", "2026-12-31");
  assert.deepEqual(
    items.map((i) => i.cents),
    [5000, 5000, 5000, 5000, 5000, 5000, 6000, 6000, 6000],
  );
});

test("a year with no lease has no rent, only its costs", () => {
  const { expected } = yearResult(property, "2024", TODAY);
  assert.deepEqual(expected, { rent: 0, costs: 0, result: 0 });
  assert.deepEqual(yearResult({ ...property, leases: [] }, "2026", TODAY).expected.rent, 0);
});

test("insurance renews every year on its start date, at the premium in force, until it ends", () => {
  const renewed = { ...insurance, contract_amount: [amount("2025-06-01", 16961, "yearly"), amount("2026-06-01", 18000, "yearly")] };
  assert.deepEqual(
    dueItems({ leases: [], costs: [renewed], expenses: [] }, "2025-01-01", "2027-12-31").map((i) => [i.date, i.cents]),
    [["2025-06-16", 16961], ["2026-06-16", 18000], ["2027-06-16", 18000]],
  );
  const ended = { ...insurance, last_month: "2026-05-01" };
  assert.equal(dueItems({ leases: [], costs: [ended], expenses: [] }, "2026-01-01", "2026-12-31").length, 0);
  // no start date stored: the 1st of its first premium's month
  const undated = { ...insurance, start_date: null };
  assert.deepEqual(dueItems({ leases: [], costs: [undated], expenses: [] }, "2026-01-01", "2026-12-31").map((i) => i.date), ["2026-06-01"]);
});

test("one-off costs and maintenance count in full on their date", () => {
  const expenses = [
    { spent_on: "2026-02-03", amount_cents: 1500, label: "Lock" },
    { spent_on: "2026-04-20", amount_cents: 9000, label: "Roof", maintenance: true },
  ];
  assert.deepEqual(
    dueItems({ leases: [], costs: [], expenses }, "2026-01-01", "2026-12-31").map((i) => [i.date, i.type, i.cents]),
    [["2026-02-03", "oneOff", 1500], ["2026-04-20", "maintenance", 9000]],
  );
});

test("a loan payment counts every month on the start's day (the last day in shorter months) until it ends", () => {
  const loan = { payment_cents: 30000, start: "2024-01-31", end: "2026-06-30" };
  const items = dueItems({ leases: [], costs: [], expenses: [], loan }, "2026-01-01", "2026-12-31");
  assert.deepEqual(
    items.map((i) => [i.date, i.type, i.cents]),
    [
      ["2026-01-31", "loan", 30000],
      ["2026-02-28", "loan", 30000],
      ["2026-03-31", "loan", 30000],
      ["2026-04-30", "loan", 30000],
      ["2026-05-31", "loan", 30000],
      ["2026-06-30", "loan", 30000],
    ],
  );
});

test("a property without a loan has no loan payments", () => {
  assert.equal(dueItems(property, "2025-01-01", "2027-12-31").filter((i) => i.type === "loan").length, 0);
});

test("countedSoFar: everything a cost has counted up to today, and since when", () => {
  assert.deepEqual(countedSoFar(cost("hoa", "2025-08-01", 2342), TODAY), { cents: 15 * 2342, since: "2025-08-01" });
  assert.deepEqual(countedSoFar(insurance, TODAY), { cents: 2 * 16961, since: "2025-06-16" });
  assert.equal(countedSoFar(cost("later", "2026-12-01", 1000), TODAY), null);
});

test("removalChange: how much results so far move when one of a cost's amounts goes", () => {
  const tax = (...extra: [string, number][]) => ({
    ...cost("tax", "2025-09-01", 4200),
    contract_amount: [amount("2025-09-01", 4200, "monthly"), ...extra.map(([from, cents]) => amount(from, cents, "monthly"))],
  });
  // the same amount entered again by mistake: removing it changes nothing
  assert.equal(removalChange(tax(["2025-10-01", 4200], ["2025-11-01", 4200]), "2025-10-01", TODAY), 0);
  // 50 € from July (4 months up to today) instead of 42 €: removing it lowers the costs, so the results go up by 32 €
  assert.equal(removalChange(tax(["2026-07-01", 5000]), "2026-07-01", TODAY), 4 * 800);
  // a change that hasn't started hasn't counted
  assert.equal(removalChange(tax(["2027-01-01", 5000]), "2027-01-01", TODAY), 0);
});

test("sumResults adds up several properties' totals", () => {
  assert.deepEqual(
    sumResults([
      { rent: 50000, costs: 6000, result: 44000 },
      { rent: 0, costs: 12000, result: -12000 },
    ]),
    { rent: 50000, costs: 18000, result: 32000 },
  );
  assert.deepEqual(sumResults([]), { rent: 0, costs: 0, result: 0 });
});

// Results by use (docs/property-uses.md §5): Cedrova-shaped, fake figures. A primary home until August 2020, rented
// from September 2020: rent 500 € a month, a fixed cost 30 € a month since 2016, insurance 200 € every 16 June, a loan
// payment of 283.54 € on the 1st since 2017.
const homeThenRented = {
  uses: [
    { use: "primary_home" as const, valid_from: "2016-12-12" },
    { use: "long_term" as const, valid_from: "2020-09-01" },
  ],
  leases: [{ start_date: "2020-09-01", end_date: null, rent_period: [rent("2020-09-01", 50000)] }],
  costs: [cost("fee", "2016-01-01", 3000), { ...insurance, start_date: "2016-06-16", contract_amount: [amount("2016-06-01", 20000, "yearly")] }],
  expenses: [],
  loan: { payment_cents: 28354, start: "2017-01-01", end: "2032-01-01" },
};

test("a year with no rented months counts nothing in Result & return, and says which use it had", () => {
  const year = yearResult(homeThenRented, "2019", TODAY);
  assert.equal(year.inGroup, false);
  assert.deepEqual(year.items, []);
  assert.deepEqual(year.expected, { rent: 0, costs: 0, result: 0 });
  assert.deepEqual(year.otherPeriods, [{ use: "primary_home", from: "2019-01-01", to: "2019-12-31" }]);
});

test("a partly rented year counts only the amounts due in its rented months", () => {
  const year = yearResult(homeThenRented, "2020", TODAY);
  assert.equal(year.inGroup, true);
  assert.equal(year.expected.rent, 4 * 50000);
  // The fixed cost and the loan from September (the 1st of the month the rental starts counts); the insurance on
  // 16.06.2020 fell in the home months.
  assert.equal(year.expected.costs, 4 * 3000 + 4 * 28354);
  assert.ok(!year.items.some((item) => item.type === "insurance"));
  assert.deepEqual(year.otherPeriods, [{ use: "primary_home", from: "2020-01-01", to: "2020-08-31" }]);
  assert.equal(year.months[7].toDate, 0); // flat at 0 until August
});

test("a fully rented year has no other use to mention", () => {
  const year = yearResult(homeThenRented, "2021", TODAY);
  assert.deepEqual(year.otherPeriods, []);
  assert.equal(year.expected.rent, 12 * 50000);
});

test("without a use history every amount counts, as before uses existed", () => {
  assert.equal(yearResult({ ...homeThenRented, uses: undefined }, "2019", TODAY).expected.costs, 12 * 3000 + 20000 + 12 * 28354);
});

test("the home card's view of the same year: only the home months count", () => {
  const year = yearResult(homeThenRented, "2020", TODAY, "home");
  assert.equal(year.expected.rent, 0);
  assert.equal(year.expected.costs, 8 * 3000 + 20000 + 8 * 28354);
  assert.deepEqual(year.otherPeriods, [{ use: "long_term", from: "2020-09-01", to: "2020-12-31" }]);
});

test("rented, then a home from the day after the lease ends: the rent of the last month counts, nothing after", () => {
  const rentedThenHome = {
    uses: [
      { use: "long_term" as const, valid_from: "2020-09-01" },
      { use: "primary_home" as const, valid_from: "2026-07-01" },
    ],
    leases: [{ start_date: "2020-09-01", end_date: "2026-06-30", rent_period: [rent("2020-09-01", 50000)] }],
    costs: [cost("fee", "2016-01-01", 3000)],
    expenses: [],
  };
  const year = yearResult(rentedThenHome, "2026", TODAY);
  assert.equal(year.expected.rent, 6 * 50000);
  assert.equal(year.expected.costs, 6 * 3000);
  assert.deepEqual(year.otherPeriods, [{ use: "primary_home", from: "2026-07-01", to: "2026-12-31" }]);
});

test("this year rented only from next month: in the group, but nothing so far", () => {
  const fromNovember = { ...homeThenRented, uses: [homeThenRented.uses[0], { use: "long_term" as const, valid_from: "2026-11-01" }] };
  const year = yearResult({ ...fromNovember, leases: [{ start_date: "2026-11-01", end_date: null, rent_period: [rent("2026-11-01", 50000)] }] }, "2026", TODAY);
  assert.equal(year.inGroup, true);
  assert.deepEqual(year.soFar, { rent: 0, costs: 0, result: 0 });
  assert.equal(year.expected.rent, 2 * 50000);
});

// Homes and properties not in use (increment 4): utility bills are owner costs in every use but a long-term rental.
const bill = (id: string, month: string, amount_cents: number) => ({ id, month, amount_cents });

test("a utility bill counts on its month's 1st, as a utility", () => {
  const items = dueItems({ leases: [], costs: [], expenses: [], bills: [bill("power", "2026-03-01", 4500)] }, "2026-01-01", "2026-12-31");
  assert.deepEqual(items, [{ date: "2026-03-01", cents: 4500, type: "utility", id: "power" }]);
});

test("a utility bill is the tenant's in a long-term rental month, the owners' cost in any other use", () => {
  const uses = (use: "long_term" | "short_term" | "primary_home") => [{ use, valid_from: "2020-01-01" }];
  const input = (use: "long_term" | "short_term" | "primary_home") => ({ leases: [], costs: [], expenses: [], bills: [bill("power", "2026-03-01", 4500)], uses: uses(use) });
  assert.equal(yearResult(input("long_term"), "2026", TODAY).expected.costs, 0);
  assert.equal(yearResult(input("short_term"), "2026", TODAY).expected.costs, 4500);
  assert.equal(yearResult(input("primary_home"), "2026", TODAY, "home").expected.costs, 4500);
});

test("the months a year had the group's use: up to today this year, all of them in another year", () => {
  assert.equal(yearResult(homeThenRented, "2019", TODAY, "home").monthsInGroup, 12);
  assert.equal(yearResult(homeThenRented, "2020", TODAY, "home").monthsInGroup, 8);
  const homeNow = { leases: [], costs: [], expenses: [], uses: [{ use: "primary_home" as const, valid_from: "2020-01-01" }] };
  assert.equal(yearResult(homeNow, "2026", TODAY, "home").monthsInGroup, 10); // January to October, today 25.10.
  assert.equal(yearResult(homeNow, "2027", TODAY, "home").monthsInGroup, 12);
});

test("a home's year split by kind: housing, bills, utilities, insurance, maintenance", () => {
  const home = { ...homeThenRented, bills: [bill("power", "2019-03-01", 4500)], expenses: [{ spent_on: "2019-05-02", amount_cents: 9000, label: "Boiler", maintenance: true }, { spent_on: "2019-07-01", amount_cents: 1200, label: "Paint" }] };
  const { items } = yearResult(home, "2019", TODAY, "home");
  assert.deepEqual(costParts(items), { housing: 12 * 28354, bills: 12 * 3000 + 1200, utilities: 4500, insurance: 20000, maintenance: 9000, extras: 0 });
});

test("a home this year: so far, expected and the average a month of the months so far", () => {
  const homeNow = { leases: [], costs: [cost("fee", "2020-01-01", 3000)], expenses: [], uses: [{ use: "primary_home" as const, valid_from: "2020-01-01" }] };
  const year = yearResult(homeNow, "2026", TODAY, "home");
  assert.equal(year.soFar.costs, 10 * 3000);
  assert.equal(year.expected.costs, 12 * 3000);
  assert.equal(year.costPerMonth, 3000);
  assert.equal(yearResult(homeNow, "2027", TODAY, "home").costPerMonth, 3000); // a future year: expected ÷ its months
});

test("a property not in use counts the same costs, in its own group", () => {
  const idle = { leases: [], costs: [cost("fee", "2020-01-01", 3000)], expenses: [], bills: [bill("power", "2026-03-01", 4500)], uses: [{ use: "not_in_use" as const, valid_from: "2020-01-01" }] };
  const year = yearResult(idle, "2026", TODAY, "idle");
  assert.equal(year.expected.costs, 12 * 3000 + 4500);
  assert.equal(yearResult(idle, "2026", TODAY, "home").inGroup, false);
});

test("bills on the 1st of the months around a change of use: August the home's, September the tenant's", () => {
  const withBills = { ...homeThenRented, bills: [bill("power", "2020-08-01", 4500), bill("power", "2020-09-01", 5000)] };
  assert.equal(costParts(yearResult(withBills, "2020", TODAY, "home").items).utilities, 4500);
  assert.ok(!yearResult(withBills, "2020", TODAY).items.some((item) => item.type === "utility"));
});

test("a short-term rental's result counts its utility bills", () => {
  const shortTerm = { leases: [], costs: [], expenses: [], bills: [bill("power", "2021-03-01", 4500)], uses: [{ use: "short_term" as const, valid_from: "2020-01-01" }] };
  assert.equal(yearResult(shortTerm, "2021", TODAY).expected.result, -4500);
});

// A home rented from someone (increment 6): its rent is the owners' housing cost, in full on its due day.
const rentedHome = (over: Record<string, unknown> = {}) => ({
  leases: [],
  costs: [],
  expenses: [],
  uses: [{ use: "primary_home" as const, valid_from: "2025-01-01" }],
  home: { start_date: "2026-01-01", end_date: null, due_day: 31, rents: [rent("2026-01-01", 100000), rent("2026-03-01", 110000)], deposit_cents: null, deposit_returned_cents: null, deposit_returned_on: null, ...over },
});

test("a home's rent counts on its due day, the month's last day when it has no such day", () => {
  const dates = dueItems(rentedHome(), "2026-01-01", "2026-04-30").map((i) => [i.date, i.type, i.cents]);
  assert.deepEqual(dates, [
    ["2026-01-31", "homeRent", 100000],
    ["2026-02-28", "homeRent", 100000],
    ["2026-03-31", "homeRent", 110000], // the change from 1 March counts from March
    ["2026-04-30", "homeRent", 110000],
  ]);
});

test("a home's first rent is on the agreement's start when the due day comes before it, and none after its end", () => {
  const dates = dueItems(rentedHome({ start_date: "2026-03-15", end_date: "2026-05-20", due_day: null, rents: [rent("2026-03-15", 100000)] }), "2026-01-01", "2026-12-31").map((i) => i.date);
  assert.deepEqual(dates, ["2026-03-15", "2026-04-01", "2026-05-01"]);
});

test("the part of a home's deposit that doesn't come back is a housing cost on the day it is settled", () => {
  const kept = dueItems(rentedHome({ end_date: "2026-04-30", deposit_cents: 100000, deposit_returned_cents: 80000, deposit_returned_on: "2026-05-15" }), "2026-05-01", "2026-12-31");
  assert.deepEqual(kept, [{ date: "2026-05-15", cents: 20000, type: "homeDeposit" }]);
  const allBack = dueItems(rentedHome({ end_date: "2026-04-30", deposit_cents: 100000, deposit_returned_cents: 100000, deposit_returned_on: "2026-05-15" }), "2026-05-01", "2026-12-31");
  assert.deepEqual(allBack, []);
});

test("the home card counts the rent as housing", () => {
  const year = yearResult(rentedHome(), "2026", TODAY, "home");
  assert.equal(costParts(year.items).housing, 2 * 100000 + 10 * 110000);
});

test("a rented extra's agreement counts as the home's, marked with the extra, so as Extras", () => {
  const garage = { extra_id: "g", start_date: "2026-06-01", end_date: null, due_day: 25, rents: [rent("2026-06-01", 120000)], deposit_cents: null, deposit_returned_cents: null, deposit_returned_on: null };
  const input = { ...rentedHome(), extraHomes: [garage] };
  assert.deepEqual(dueItems(input, "2026-06-01", "2026-07-31").filter((i) => i.extraId).map((i) => [i.date, i.type, i.cents, i.extraId]), [
    ["2026-06-25", "homeRent", 120000, "g"],
    ["2026-07-25", "homeRent", 120000, "g"],
  ]);
  const parts = costParts(yearResult(input, "2026", TODAY, "home").items);
  assert.equal(parts.housing, 2 * 100000 + 10 * 110000); // the home's own rent, as before
  assert.equal(parts.extras, 7 * 120000); // June to December
});

// A short-term rental's bookings (increment 7): the payout is income and the tourist tax a cost, both on check-in.
const letShort = (bookings: Record<string, unknown>[]) => ({
  leases: [],
  costs: [],
  expenses: [],
  uses: [{ use: "short_term" as const, valid_from: "2026-01-01" }],
  bookings: bookings.map((b) => ({ check_in: "2026-07-12", check_out: "2026-07-19", payout_cents: 124000, tourist_tax_cents: null, cancelled_at: null, ...b })),
});

test("a booking's payout is income on check-in, also when it checks out in the next year", () => {
  const input = letShort([{ check_in: "2026-12-28", payout_cents: 80000 }]);
  assert.equal(yearResult(input, "2026", TODAY).expected.rent, 80000);
  assert.equal(yearResult(input, "2027", TODAY).expected.rent, 0);
});

test("a booking's tourist tax is a cost on check-in", () => {
  assert.deepEqual(dueItems(letShort([{ tourist_tax_cents: 2400 }]), "2026-01-01", "2026-12-31"), [
    { date: "2026-07-12", cents: 124000, type: "booking" },
    { date: "2026-07-12", cents: 2400, type: "touristTax" },
  ]);
  const year = yearResult(letShort([{ tourist_tax_cents: 2400 }]), "2026", TODAY);
  assert.deepEqual([year.expected.rent, year.expected.costs], [124000, 2400]);
});

test("a cancelled booking counts what was still paid out, and no tourist tax", () => {
  const items = dueItems(letShort([{ payout_cents: 30000, tourist_tax_cents: 2400, cancelled_at: "2026-06-01T10:00:00Z" }]), "2026-01-01", "2026-12-31");
  assert.deepEqual(items, [{ date: "2026-07-12", cents: 30000, type: "booking" }]);
});

test("cardYears: from the purchase year, else the first lease or booking, to next year", () => {
  const none = { leases: [], costs: [], expenses: [] };
  assert.deepEqual(cardYears({ purchase_year: null }, none, TODAY, undefined).years, ["2026", "2027"]);
  const booked = { ...none, bookings: [{ check_in: "2024-08-01", check_out: "2024-08-05", payout_cents: 1, tourist_tax_cents: null, cancelled_at: null }] };
  const years = cardYears({ purchase_year: null }, booked, TODAY, "2024");
  assert.deepEqual([years.fromYear, years.year, years.firstRental], [2024, "2024", "2024-08-01"]);
  assert.equal(cardYears({ purchase_year: 2020 }, booked, TODAY, undefined).fromYear, 2020);
  // A cancelled booking that paid nothing never rented it out.
  const cancelled = { ...none, bookings: [{ check_in: "2023-05-01", check_out: "2023-05-03", payout_cents: 0, tourist_tax_cents: null, cancelled_at: "2023-04-01T10:00:00Z" }, ...booked.bookings] };
  assert.equal(cardYears({ purchase_year: null }, cancelled, TODAY, undefined).firstRental, "2024-08-01");
});

test("a short-term rental's result counts its payouts, less the tourist tax", () => {
  assert.equal(yearResult(letShort([{ check_in: "2026-03-01", payout_cents: 50000, tourist_tax_cents: 1000 }]), "2026", TODAY).expected.result, 49000);
});

// Occupancy (increment 8): nights booked ÷ nights passed while a short-term rental. A night is its evening's date.
const stays = (...dates: [string, string][]) => dates.map(([check_in, check_out]) => ({ check_in, check_out, cancelled_at: null }));
const letFrom2026: { use: "short_term"; valid_from: string }[] = [{ use: "short_term", valid_from: "2026-01-01" }];

test("occupancy: 10 nights booked of 30 passed", () => {
  assert.deepEqual(occupancy(stays(["2026-01-05", "2026-01-15"]), letFrom2026, "2026", "2026-01-31"), { booked: 10, passed: 30 });
});

test("occupancy: a stay across New Year counts its nights in each year", () => {
  const newYear = stays(["2025-12-29", "2026-01-03"]);
  const uses = [{ use: "short_term" as const, valid_from: "2025-01-01" }];
  assert.equal(occupancy(newYear, uses, "2025", TODAY)?.booked, 3);
  assert.equal(occupancy(newYear, uses, "2026", TODAY)?.booked, 2);
});

test("occupancy: nights in another use's months count in neither", () => {
  const uses = [...letFrom2026, { use: "long_term" as const, valid_from: "2026-03-01" }];
  assert.deepEqual(occupancy(stays(["2026-02-27", "2026-03-03"]), uses, "2026", TODAY), { booked: 2, passed: 59 });
});

test("occupancy: a cancelled stay has no nights", () => {
  const cancelled = [{ check_in: "2026-01-05", check_out: "2026-01-15", cancelled_at: "2026-01-02T10:00:00Z" }];
  assert.deepEqual(occupancy(cancelled, letFrom2026, "2026", "2026-01-31"), { booked: 0, passed: 30 });
});

test("occupancy: nothing for a future year, or before a short-term night has passed", () => {
  assert.equal(occupancy([], letFrom2026, "2027", TODAY), null);
  assert.equal(occupancy([], [{ use: "primary_home", valid_from: "2016-01-01" }, { use: "short_term", valid_from: "2026-12-01" }], "2026", TODAY), null);
  assert.equal(occupancy([], letFrom2026, "2026", "2026-01-01"), null); // the first night ends tomorrow
});

test("occupancy: a first short-term rental counts from its own date or first booking, not from before", () => {
  const june = stays(["2026-06-01", "2026-06-11"]);
  // Added today as a short-term rental, its bookings entered from June: June 1 to October 24.
  assert.deepEqual(occupancy(june, [{ use: "short_term", valid_from: "2026-10-31" }], "2026", TODAY), { booked: 10, passed: 146 });
  assert.equal(occupancy(june, [{ use: "short_term", valid_from: "2026-10-31" }], "2025", TODAY), null);
  // Listed from March, booked from June: the empty months count.
  assert.deepEqual(occupancy(june, [{ use: "short_term", valid_from: "2026-03-01" }], "2026", TODAY), { booked: 10, passed: 238 });
});

test("occupancy: a stay running over today counts its nights up to last night; a leap year has 366", () => {
  assert.deepEqual(occupancy(stays(["2026-01-25", "2026-02-05"]), letFrom2026, "2026", "2026-01-31"), { booked: 6, passed: 30 });
  assert.equal(occupancy([], [{ use: "short_term", valid_from: "2024-01-01" }], "2024", TODAY)?.passed, 366);
});

test("one use of a group (the Dashboard): a property that went from short-term to long-term rental in July", () => {
  const changed = {
    leases: [{ start_date: "2026-07-01", end_date: null, rent_period: [rent("2026-07-01", 50000)] }],
    costs: [cost("fee", "2026-01-01", 1000)],
    expenses: [],
    uses: [{ use: "short_term" as const, valid_from: "2020-01-01" }, { use: "long_term" as const, valid_from: "2026-07-01" }],
  };
  const long = yearResult(changed, "2026", TODAY, "long_term");
  const short = yearResult(changed, "2026", TODAY, "short_term");
  assert.deepEqual(long.soFar, { rent: 4 * 50000, costs: 4 * 1000, result: 4 * 49000 }); // July to October
  assert.deepEqual(short.soFar, { rent: 0, costs: 6 * 1000, result: -6000 }); // January to June
  assert.equal(long.monthsInGroup + short.monthsInGroup, 10);
  assert.deepEqual(yearResult(changed, "2026", TODAY).soFar, { rent: 200000, costs: 10000, result: 190000 }); // the rental group: both
  assert.equal(yearResult(changed, "2026", TODAY, "primary_home").inGroup, false);
});

test("dueItems: an amount for an extra of the property carries it (extraId), one for the property none", () => {
  const items = dueItems(
    {
      leases: [],
      costs: [{ id: "c1", last_month: null, contract_amount: [{ valid_from: "2026-01-01", amount_cents: 6000, frequency: "monthly" }], extra_id: "x1" }],
      expenses: [
        { spent_on: "2026-01-10", amount_cents: 500, label: "Lock", extra_id: "x1" },
        { spent_on: "2026-01-12", amount_cents: 700, label: "Paint", extra_id: null },
      ],
    },
    "2026-01-01",
    "2026-01-31",
  );
  assert.deepEqual(
    items.map((item) => [item.type, item.extraId]),
    [["cost", "x1"], ["oneOff", "x1"], ["oneOff", undefined]],
  );
  assert.equal("extraId" in items[2], false);
});

test("costParts: anything marked with an extra counts as extras, whatever its type; kindsOf keeps it apart", () => {
  const items = [
    { date: "2026-01-01", cents: 11000, type: "cost" as const, extraId: "garage" },
    { date: "2026-02-01", cents: 3000, type: "maintenance" as const, extraId: "garage" },
    { date: "2026-03-01", cents: 2000, type: "insurance" as const, extraId: "garage" },
    { date: "2026-01-01", cents: 5000, type: "cost" as const },
  ];
  assert.deepEqual(costParts(items), { housing: 0, bills: 5000, utilities: 0, insurance: 0, maintenance: 0, extras: 16000 });
  assert.deepEqual(kindsOf(costParts(items)), { housing: 0, bills: 5000, insurance: 0, extras: 16000 });
});
