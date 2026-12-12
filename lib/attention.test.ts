import { test } from "node:test";
import assert from "node:assert/strict";
import { aheadItems, attentionItems, attentionTone, daysUntil, groupAttention } from "./attention.ts";

const today = "2026-10-20";
type Input = Parameters<typeof attentionItems>[0];
const reminder = (id: string, due_on: string) => ({ id, property_id: null, contract_id: null, title: id, due_on, repeat: "none", notes: null, created_by: "u" });
const lease = (over: Partial<Input["leases"][number]>) => ({
  id: "l",
  property_id: "p",
  start_date: "2026-01-01",
  end_date: null,
  notice_months: null,
  deposit_cents: null,
  deposit_paid_on: null,
  deposit_returned_on: null,
  currency: "EUR",
  rent_period: [{ valid_from: "2026-01-01", amount_cents: 60000 }],
  tenant: [
    { first_name: "Ana", last_name: "Horvat" },
    { first_name: "Ivan", last_name: "Horvat" },
  ],
  ...over,
});
// Every item but a tenant's rent, which each lease here would also bring (its own tests are at the end).
const notRent = (items: { kind: string; key: string }[]) => items.filter((i) => i.kind !== "tenantRent").map((i) => i.key);
const keys = (input: Partial<Input>) => notRent(attentionItems({ reminders: [], policies: [], leases: [], ...input }, today));

test("a reminder shows from 30 days before its date and stays once late, soonest first", () => {
  const reminders = [reminder("week", "2026-10-27"), reminder("edge", "2026-11-19"), reminder("after", "2026-11-20"), reminder("late", "2026-09-01"), reminder("next-year", "2027-03-01")];
  assert.deepEqual(keys({ reminders }), ["r-late", "r-week", "r-edge"]);
});

test("attentionTone: late before today, soon within 7 days (today too), plain from 8 to 30", () => {
  assert.deepEqual(["2026-10-19", today, "2026-10-27", "2026-10-28", "2026-11-19"].map((date) => attentionTone(date, today)), ["late", "soon", "soon", "plain", "plain"]);
});

test("a fixed cost's reminder stops once its cost has ended", () => {
  const cost = (id: string, due_on: string, until: string) => ({ ...reminder(id, due_on), contract_id: "c", repeat: "monthly", until });
  assert.deepEqual(keys({ reminders: [cost("in", "2026-10-25", "2026-10-31"), cost("after", "2026-10-25", "2026-09-30")] }), ["r-in"]);
});

test("All upcoming has every date however far off, soonest first, but no ended cost's reminder and no deposits", () => {
  const ended = { ...reminder("ended", "2026-11-01"), contract_id: "c", until: "2026-10-31" };
  const policy = { id: "p1", property_id: "p", renewal_date: "2027-05-01", company: null };
  const rents = [{ valid_from: "2027-01-01", amount_cents: 60000 }, { valid_from: "2027-07-01", amount_cents: 65000 }];
  const next = lease({ id: "n", start_date: "2027-01-01", end_date: "2027-12-31", deposit_cents: 50000, rent_period: rents });
  const items = aheadItems({ reminders: [reminder("next-year", "2027-03-01"), ended, reminder("late", "2026-09-01")], policies: [policy], leases: [lease({}), next] }, today);
  assert.deepEqual(notRent(items), ["r-late", "s-n", "r-next-year", "i-p1", "c-n-2027-07-01", "e-n"]);
});

test("an insurance renewal shows from 30 days before, and stays once passed until renewed", () => {
  const policy = (id: string, renewal_date: string | null) => ({ id, property_id: "p", renewal_date, company: null });
  assert.deepEqual(keys({ policies: [policy("soon", "2026-11-19"), policy("later", "2026-11-20"), policy("passed", "2026-10-01"), policy("none", null)] }), [
    "i-passed",
    "i-soon",
  ]);
});

test("a lease end shows from its notice period before (2 months without one), until the end date", () => {
  assert.deepEqual(keys({ leases: [lease({ id: "two", end_date: "2026-12-20" })] }), ["e-two"]);
  assert.deepEqual(keys({ leases: [lease({ id: "early", end_date: "2026-12-21" })] }), []);
  assert.deepEqual(keys({ leases: [lease({ id: "notice", end_date: "2027-01-20", notice_months: 3 })] }), ["e-notice"]);
  assert.deepEqual(keys({ leases: [lease({ id: "ended", end_date: "2026-10-19" })] }), []);
  // A shorter notice still shows from 30 days before, like everything else.
  assert.deepEqual(keys({ leases: [lease({ id: "short", end_date: "2026-11-19", notice_months: 0 })] }), ["e-short"]);
  assert.deepEqual(keys({ leases: [lease({ id: "short", end_date: "2026-11-20", notice_months: 0 })] }), []);
});

test("a rent change shows from 30 days before it starts; a lease's first rent doesn't", () => {
  const rents = [
    { valid_from: "2026-01-01", amount_cents: 60000 },
    { valid_from: "2026-11-01", amount_cents: 65000 },
    { valid_from: "2027-01-01", amount_cents: 70000 },
  ];
  assert.deepEqual(keys({ leases: [lease({ rent_period: rents })] }), ["c-l-2026-11-01"]);
  // its start shows as a lease start instead
  assert.deepEqual(keys({ leases: [lease({ start_date: "2026-11-01", rent_period: [{ valid_from: "2026-11-01", amount_cents: 60000 }] })] }), ["s-l"]);
});

test("a lease start shows from 30 days before until that day, with the tenants' names", () => {
  assert.deepEqual(keys({ leases: [lease({ id: "soon", start_date: "2026-11-19" })] }), ["s-soon"]);
  assert.deepEqual(keys({ leases: [lease({ id: "today", start_date: today })] }), ["s-today"]);
  assert.deepEqual(keys({ leases: [lease({ id: "early", start_date: "2026-11-20" })] }), []);
  assert.deepEqual(keys({ leases: [lease({ id: "started", start_date: "2026-10-19" })] }), []);
  const [start] = attentionItems({ reminders: [], policies: [], leases: [lease({ start_date: "2026-11-01" })] }, today);
  assert.equal(start.kind === "leaseStart" && start.tenants, "Ana Horvat, Ivan Horvat");
});

test("an ended lease's deposit return shows from its end until it is recorded", () => {
  const ended = { id: "x", end_date: "2026-09-30", deposit_cents: 120000 };
  assert.deepEqual(keys({ leases: [lease(ended)] }), ["p-x"]);
  assert.deepEqual(keys({ leases: [lease({ ...ended, deposit_returned_on: "2026-10-05" })] }), []);
  assert.deepEqual(keys({ leases: [lease({ ...ended, deposit_cents: null })] }), []); // no deposit, nothing to return
  assert.deepEqual(keys({ leases: [lease({ ...ended, end_date: today })] }), ["e-x"]); // its last day still runs: only the lease end
  const [item] = attentionItems({ reminders: [], policies: [], leases: [lease(ended)] }, today);
  assert.equal(item.kind === "depositReturn" && `${item.leaseId} ${item.date} ${item.tenants}`, "x 2026-09-30 Ana Horvat, Ivan Horvat");
});

test("a cancelled lease whose deposit was paid asks for its refund from the day it was cancelled", () => {
  const cancelled = { id: "z", property_id: "p", cancelled_on: "2026-10-12", deposit_cents: 60000, tenant: [{ first_name: "Ana", last_name: "Horvat" }] };
  const [item] = attentionItems({ reminders: [], policies: [], leases: [], cancelled: [cancelled] }, today);
  assert.equal(item.kind === "depositReturn" && `${item.key} ${item.leaseId} ${item.date} ${item.tenants}`, "p-z z 2026-10-12 Ana Horvat");
  assert.deepEqual(keys({ cancelled: [{ ...cancelled, deposit_cents: null }] }), []);
});

test("a deposit not recorded as paid shows from 30 days before the start until it is, for leases from the button's day", () => {
  const coming = { id: "y", start_date: "2026-11-15", deposit_cents: 144000 };
  assert.deepEqual(keys({ leases: [lease(coming)] }), ["s-y", "u-y"]); // with its lease start
  assert.deepEqual(keys({ leases: [lease({ ...coming, deposit_paid_on: "2026-10-18" })] }), ["s-y"]);
  assert.deepEqual(keys({ leases: [lease({ ...coming, start_date: "2026-11-20" })] }), []); // more than 30 days ahead
  assert.deepEqual(keys({ leases: [lease({ ...coming, start_date: "2026-01-01" })] }), []); // started before the button existed
  const later = notRent(attentionItems({ reminders: [], policies: [], leases: [lease(coming)] }, "2026-12-01"));
  assert.deepEqual(later, ["u-y"]); // the lease runs and it still isn't recorded
});

test("groups: overdue, the next 30 days, later", () => {
  const groups = groupAttention([{ date: "2026-10-19" }, { date: today }, { date: "2026-11-19" }, { date: "2026-11-20" }], today);
  assert.deepEqual(groups.overdue.map((i) => i.date), ["2026-10-19"]);
  assert.deepEqual(groups.nextMonth.map((i) => i.date), [today, "2026-11-19"]);
  assert.deepEqual(groups.later.map((i) => i.date), ["2026-11-20"]);
});

test("daysUntil counts calendar days, also across the clock change", () => {
  assert.equal(daysUntil(today, today), 0);
  assert.equal(daysUntil("2026-10-21", today), 1);
  assert.equal(daysUntil("2026-11-01", today), 12);
  assert.equal(daysUntil("2026-10-15", today), -5);
});

// A home rented from someone (Housing): its next rent, from 7 days before its due day (today 20.10.2026).
const homeLease = (over: Record<string, unknown> = {}) => ({
  id: "h",
  property_id: "p",
  start_date: "2025-03-01",
  end_date: null,
  due_day: 25,
  currency: "SEK",
  home_rent: [{ valid_from: "2025-03-01", amount_cents: 1250000 }],
  rent_payment: [] as { month: string }[],
  ...over,
});

test("a home's rent shows from 30 days before its due day, with its amount", () => {
  const items = attentionItems({ reminders: [], policies: [], leases: [], homes: [homeLease()] }, today);
  assert.deepEqual(items, [{ kind: "homeRentDue", key: "h-h-2026-10-25", date: "2026-10-25", propertyId: "p", amountCents: 1250000, currency: "SEK", homeLeaseId: "h", month: "2026-10-01", extraId: null }]);
  // A rented extra's, on its main property: the same, marked with the extra (named after the property, the Extras tab).
  const garage = attentionItems({ reminders: [], policies: [], leases: [], homes: [homeLease({ id: "g", extra_id: "x" })] }, today);
  assert.deepEqual(garage.map((i) => i.kind === "homeRentDue" && [i.propertyId, i.extraId]), [["p", "x"]]);
  assert.deepEqual(keys({ homes: [homeLease({ due_day: null })] }), ["h-h-2026-11-01"]); // the 1st of November, 12 days away
});

test("an ended home agreement brings no rent; All upcoming lists the next one", () => {
  assert.deepEqual(keys({ homes: [homeLease({ end_date: "2026-09-30" })] }), []);
  assert.deepEqual(aheadItems({ reminders: [], policies: [], leases: [], homes: [homeLease({ due_day: null })] }, today).map((i) => i.date), ["2026-11-01"]);
});

test("an agreement starting in a later month: its first rent is on its due day in the start's month, or the start", () => {
  const ahead = (over: Record<string, unknown>) => aheadItems({ reminders: [], policies: [], leases: [], homes: [homeLease(over)] }, today).map((i) => i.date);
  const rents = [{ valid_from: "2026-12-03", amount_cents: 1250000 }];
  assert.deepEqual(ahead({ start_date: "2026-12-03", due_day: 20, home_rent: rents }), ["2026-12-20"]); // not 03.12, nor anything in November
  assert.deepEqual(ahead({ start_date: "2026-12-03", due_day: 1, home_rent: rents }), ["2026-12-03"]); // the 1st is before the start
  assert.deepEqual(keys({ homes: [homeLease({ start_date: "2026-10-24", due_day: 1, home_rent: [{ valid_from: "2026-10-24", amount_cents: 1 }] })] }), ["h-h-2026-10-24"]); // starts in 4 days
});

// Rent is followed from November 2026 (rentTrackedFrom; or from the first month paid): a month whose day has passed unpaid stays, overdue, until it is
// marked paid; a paid month is gone and the next one shows.
test("a home's rent unpaid after its due day stays overdue from November 2026; a paid month is gone", () => {
  const dec = "2026-12-03";
  const ids = (over: Record<string, unknown>) => attentionItems({ reminders: [], policies: [], leases: [], homes: [homeLease(over)] }, dec).map((i) => i.key);
  // 03.12: November's (25.11) unpaid, so overdue; December's (25.12) next.
  assert.deepEqual(ids({}), ["h-h-2026-11-25", "h-h-2026-12-25"]);
  // November paid: only December's.
  assert.deepEqual(ids({ rent_payment: [{ month: "2026-11-01" }] }), ["h-h-2026-12-25"]);
  // December paid ahead too: January's (25.01), 53 days away, is outside the 30 days, so nothing; All upcoming has it.
  const both = [{ month: "2026-11-01" }, { month: "2026-12-01" }];
  assert.deepEqual(ids({ rent_payment: both }), []);
  assert.deepEqual(aheadItems({ reminders: [], policies: [], leases: [], homes: [homeLease({ rent_payment: both })] }, dec).map((i) => i.key), ["h-h-2027-01-25"]);
  // October (before rent was followed) is never overdue.
  assert.ok(!ids({}).includes("h-h-2026-10-25"));
  // Unless September was marked paid: then October is a gap, overdue too.
  assert.deepEqual(ids({ rent_payment: [{ month: "2026-09-01" }, { month: "2026-11-01" }] }), ["h-h-2026-10-25", "h-h-2026-12-25"]);
});

// A tenant's rent (Lease & rent): due on the lease's due day (empty: the 1st), "Rent from <tenants>", until received;
// overdue from November 2026 once its day has passed; the next one shows.
test("a tenant's rent: due on its day, overdue once passed (from November 2026), gone once received", () => {
  const dec = "2026-12-03";
  const rent = (over: Partial<Input["leases"][number]>) =>
    attentionItems({ reminders: [], policies: [], leases: [lease({ due_day: 5, ...over })] }, dec).filter((i) => i.kind === "tenantRent");
  // 03.12: November's (05.11) unpaid, so overdue; December's (05.12) next, with the tenants and the amount.
  const items = rent({});
  assert.deepEqual(items.map((i) => i.key), ["t-l-2026-11-05", "t-l-2026-12-05"]);
  assert.deepEqual(items[1], { kind: "tenantRent", key: "t-l-2026-12-05", date: "2026-12-05", propertyId: "p", amountCents: 60000, currency: "EUR", leaseId: "l", month: "2026-12-01", tenants: "Ana Horvat, Ivan Horvat" });
  // November received: only December's.
  assert.deepEqual(rent({ rent_payment: [{ month: "2026-11-01" }] }).map((i) => i.key), ["t-l-2026-12-05"]);
  // Ended in October: nothing.
  assert.deepEqual(rent({ end_date: "2026-10-31" }), []);
});

// Making a backup (Settings → Backup & Export): administrators only, 6 months after the last one, or now when none.
test("a backup is due 6 months after the last one, today when there is none, and only for administrators", () => {
  const due = (lastBackup?: string | null) => attentionItems({ reminders: [], policies: [], leases: [], lastBackup }, today).map((i) => `${i.kind} ${i.date}`);
  assert.deepEqual(due(undefined), []); // not an administrator
  assert.deepEqual(due(null), ["backupDue 2026-10-20"]); // never made one
  assert.deepEqual(due("2026-05-01"), []); // 5 months ago
  assert.deepEqual(due("2026-04-20"), ["backupDue 2026-10-20"]); // 6 months ago: today
  assert.deepEqual(due("2026-01-31"), ["backupDue 2026-07-31"]); // long ago: overdue since its day
});
