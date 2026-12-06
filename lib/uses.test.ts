import { test } from "node:test";
import assert from "node:assert/strict";
import { bookingConflicts, groupOf, hadUse, inScope, historyPeriods, homeLeaseConflict, isRentedHome, loanCounts, sidebarStatus, leaseConflicts, longTermAhead, propertyUseOn, shortTermAhead, tabsFor, usesAllowed, usesFor, utilityPayer, type UsePeriod } from "./uses.ts";

// Cedrova 7's shape: a home first, rented out since September 2020.
const H: UsePeriod[] = [
  { use: "primary_home", valid_from: "2016-01-01" },
  { use: "long_term", valid_from: "2020-09-01" },
];
const today = "2026-10-30";
const rented: UsePeriod[] = [{ use: "long_term", valid_from: "2020-09-01" }];
const lease = (id: string, start_date: string, end_date: string | null, cancelled_at: string | null = null) => ({ id, start_date, end_date, cancelled_at });

test("propertyUseOn: the entry in force on the day; the first one also covers earlier days", () => {
  assert.equal(propertyUseOn(H, "2020-08-31"), "primary_home");
  assert.equal(propertyUseOn(H, "2020-09-01"), "long_term");
  assert.equal(propertyUseOn(H, "2015-06-01"), "primary_home");
  assert.equal(propertyUseOn([...H].reverse(), "2020-09-01"), "long_term"); // any order
});

test("propertyUseOn: no entry at all counts as a long-term rental", () => {
  assert.equal(propertyUseOn([], today), "long_term");
});

test("groupOf: rentals, homes and not in use", () => {
  assert.equal(groupOf("long_term"), "rental");
  assert.equal(groupOf("short_term"), "rental");
  assert.equal(groupOf("primary_home"), "home");
  assert.equal(groupOf("holiday_home"), "home");
  assert.equal(groupOf("not_in_use"), "idle");
});

test("historyPeriods: each entry runs to the day before the next one", () => {
  assert.deepEqual(historyPeriods([...H].reverse()), [
    { use: "primary_home", from: "2016-01-01", to: "2020-08-31" },
    { use: "long_term", from: "2020-09-01", to: null },
  ]);
});

test("leaseConflicts: a running lease blocks leaving long-term rental", () => {
  const next: UsePeriod[] = [...rented, { use: "primary_home", valid_from: "2026-11-01" }];
  assert.deepEqual(leaseConflicts(next, [lease("a", "2020-09-01", null)], today), [{ leaseId: "a", when: "running" }]);
});

test("leaseConflicts: a future lease blocks it too", () => {
  const next: UsePeriod[] = [...rented, { use: "primary_home", valid_from: "2026-11-01" }];
  assert.deepEqual(leaseConflicts(next, [lease("b", "2027-01-01", null)], today), [{ leaseId: "b", when: "future" }]);
});

test("leaseConflicts: a lease that ends the day before the change is fine; one ending on that day is not", () => {
  const ending = [lease("a", "2020-09-01", "2026-10-31")];
  assert.deepEqual(leaseConflicts([...rented, { use: "not_in_use", valid_from: "2026-11-01" }], ending, today), []);
  assert.deepEqual(leaseConflicts([...rented, { use: "not_in_use", valid_from: "2026-10-31" }], ending, today), [{ leaseId: "a", when: "running" }]);
});

test("leaseConflicts: a cancelled lease never ran", () => {
  const next: UsePeriod[] = [...rented, { use: "primary_home", valid_from: "2026-11-01" }];
  assert.deepEqual(leaseConflicts(next, [lease("c", "2027-01-01", null, "2026-10-01T10:00:00Z")], today), []);
});

test("leaseConflicts: moving a rental's start past its lease's start covers an ended lease", () => {
  const moved: UsePeriod[] = [H[0], { use: "long_term", valid_from: "2020-10-01" }];
  assert.deepEqual(leaseConflicts(moved, [lease("d", "2020-09-01", "2021-08-31")], today), [{ leaseId: "d", when: "past" }]);
});

test("leaseConflicts: moving a rental's start past a running lease's start asks for other dates, not to end the lease", () => {
  const moved: UsePeriod[] = [H[0], { use: "long_term", valid_from: "2020-10-01" }];
  assert.deepEqual(leaseConflicts(moved, [lease("e", "2020-09-01", null)], today), [{ leaseId: "e", when: "past" }]);
});

test("leaseConflicts: a lease that starts on the rental's own first day is fine", () => {
  assert.deepEqual(leaseConflicts(H, [lease("f", "2020-09-01", null)], today), []);
});

test("leaseConflicts: the first use reaches back, so a lease before a home's first date conflicts", () => {
  assert.deepEqual(leaseConflicts(H, [lease("g", "2015-01-01", "2015-12-31")], today), [{ leaseId: "g", when: "past" }]);
});

test("leaseConflicts: a later use after the last lease ends is fine, and today stays a rental", () => {
  const later: UsePeriod[] = [...rented, { use: "not_in_use", valid_from: "2027-01-01" }];
  assert.deepEqual(leaseConflicts(later, [lease("a", "2020-09-01", "2026-12-31")], today), []);
  assert.equal(propertyUseOn(later, today), "long_term");
});

test("sidebarStatus: rented, home or empty", () => {
  assert.equal(sidebarStatus("long_term", true), "rented");
  assert.equal(sidebarStatus("long_term", false), "empty");
  assert.equal(sidebarStatus("short_term", false), "rented");
  assert.equal(sidebarStatus("primary_home", false), "home");
  assert.equal(sidebarStatus("holiday_home", true), "home");
  assert.equal(sidebarStatus("not_in_use", false), "empty");
});

test("tabsFor: a long-term rental keeps its tabs; any other use only the owner's, Housing first, utilities in Bills & utilities", () => {
  assert.deepEqual(tabsFor("long_term"), [
    { group: "owner", tabs: ["bills", "insurance", "maintenance", "documents"] },
    { group: "tenant", tabs: ["lease", "tenant-bills"] },
  ]);
  const owners = [{ group: "owner", tabs: ["housing", "bills", "insurance", "maintenance", "documents"] }];
  assert.deepEqual(tabsFor("primary_home"), owners);
  assert.deepEqual(tabsFor("holiday_home"), owners);
  assert.deepEqual(tabsFor("not_in_use"), owners);
  // A short-term rental has no Housing; its guests' bookings are a group of their own.
  assert.deepEqual(tabsFor("short_term"), [
    { group: "owner", tabs: ["bills", "insurance", "maintenance", "documents"] },
    { group: "guests", tabs: ["bookings"] },
  ]);
});

test("tabsFor: an apartment, house or business space ends OWNER with Extras, in every use", () => {
  assert.deepEqual(tabsFor("primary_home", false, false, true), [{ group: "owner", tabs: ["housing", "bills", "insurance", "maintenance", "documents", "extras"] }]);
  assert.deepEqual(tabsFor("long_term", false, false, true), [
    { group: "owner", tabs: ["bills", "insurance", "maintenance", "documents", "extras"] },
    { group: "tenant", tabs: ["lease", "tenant-bills"] },
  ]);
});

test("longTermAhead: a home whose history has a long-term rental starting later", () => {
  const homeThenLet: UsePeriod[] = [{ use: "primary_home", valid_from: "2016-01-01" }, { use: "long_term", valid_from: "2026-12-01" }];
  assert.equal(longTermAhead(homeThenLet, today), "2026-12-01");
  assert.equal(longTermAhead(H, today), null); // the rental is today's use, nothing ahead
  assert.equal(longTermAhead([{ use: "primary_home", valid_from: "2016-01-01" }], today), null);
});

test("tabsFor: a home with a long-term rental ahead also shows TENANT · Lease & rent, to sign its lease early", () => {
  assert.deepEqual(tabsFor("primary_home", true), [
    { group: "owner", tabs: ["housing", "bills", "insurance", "maintenance", "documents"] },
    { group: "tenant", tabs: ["lease"] },
  ]);
});

test("homeLeaseConflict: a home's rental agreement can't fall in a rental (a home or not in use only)", () => {
  const home: UsePeriod[] = [{ use: "primary_home", valid_from: "2016-01-01" }];
  const open = { start_date: "2025-03-01", end_date: null };
  assert.equal(homeLeaseConflict(home, open), false);
  assert.equal(homeLeaseConflict([...home, { use: "not_in_use", valid_from: "2027-01-01" }], open), false);
  const letLater: UsePeriod[] = [...home, { use: "long_term", valid_from: "2027-01-01" }];
  assert.equal(homeLeaseConflict(letLater, open), true); // it runs on into the rental
  assert.equal(homeLeaseConflict(letLater, { start_date: "2025-03-01", end_date: "2026-12-31" }), false); // ends the day before
  assert.equal(homeLeaseConflict(letLater, { start_date: "2025-03-01", end_date: "2027-01-01" }), true);
  // The first use reaches back: a rental first, a home from 2025, an agreement from 2024 is inside the rental.
  const homeLater: UsePeriod[] = [{ use: "long_term", valid_from: "2020-09-01" }, { use: "holiday_home", valid_from: "2025-01-01" }];
  assert.equal(homeLeaseConflict(homeLater, { start_date: "2024-06-01", end_date: null }), true);
  assert.equal(homeLeaseConflict(homeLater, { start_date: "2025-01-01", end_date: null }), false);
});

test("isRentedHome: one we rent, while today's use has Housing (a home or not in use)", () => {
  assert.equal(isRentedHome("rent", "primary_home"), true);
  assert.equal(isRentedHome("rent", "not_in_use"), true); // a plot we rent
  assert.equal(isRentedHome("rent", "long_term"), false); // rented out since: its own loan counts again
  assert.equal(isRentedHome("own", "holiday_home"), false);
});

test("loanCounts: a loan counts when it was paid with one (or not recorded yet) and isn't a home we rent", () => {
  const own = (payment: string | null) => ({ ownership: "own", payment });
  assert.equal(loanCounts(own("loan"), "long_term"), true);
  assert.equal(loanCounts(own(null), "primary_home"), true); // an older backup: its loan data decides, as before
  assert.equal(loanCounts(own("cash"), "long_term"), false); // switched away from Loan: past results change
  assert.equal(loanCounts(own("other"), "primary_home"), false);
  assert.equal(loanCounts({ ownership: "rent", payment: null }, "primary_home"), false);
});

test("bookingConflicts: a booking stays in its short-term rental; its check-out day is no night", () => {
  const letShort: UsePeriod[] = [{ use: "short_term", valid_from: "2026-01-01" }];
  const homeLater: UsePeriod[] = [...letShort, { use: "primary_home", valid_from: "2026-11-01" }];
  const booking = (id: string, check_in: string, check_out: string, cancelled_at: string | null = null) => ({ id, check_in, check_out, cancelled_at });
  assert.deepEqual(bookingConflicts(homeLater, [booking("a", "2026-11-05", "2026-11-08")], today), [{ bookingId: "a", when: "future" }]);
  assert.deepEqual(bookingConflicts(homeLater, [booking("b", "2026-10-28", "2026-11-01")], today), []); // leaves on the 1st
  assert.deepEqual(bookingConflicts(homeLater, [booking("c", "2026-10-29", "2026-11-02")], today), [{ bookingId: "c", when: "past" }]);
  assert.deepEqual(bookingConflicts(homeLater, [booking("d", "2026-11-05", "2026-11-08", "2026-10-01T10:00:00Z")], today), []); // cancelled
  // The first use reaches back: a short-term rental first covers earlier stays, a home first doesn't.
  assert.deepEqual(bookingConflicts(letShort, [booking("e", "2025-12-20", "2025-12-27")], today), []);
  const homeFirst: UsePeriod[] = [{ use: "primary_home", valid_from: "2020-01-01" }, ...letShort];
  assert.deepEqual(bookingConflicts(homeFirst, [booking("e", "2025-12-20", "2025-12-27")], today), [{ bookingId: "e", when: "past" }]);
});

test("bookingConflicts: a stay running today, and one arriving on the new use's first day", () => {
  const homeLater: UsePeriod[] = [{ use: "short_term", valid_from: "2026-01-01" }, { use: "primary_home", valid_from: "2026-11-01" }];
  const stay = (check_in: string, check_out: string) => [{ id: "s", check_in, check_out, cancelled_at: null }];
  assert.deepEqual(bookingConflicts(homeLater, stay("2026-10-30", "2026-11-03"), today), [{ bookingId: "s", when: "past" }]); // today is 30.10
  assert.deepEqual(bookingConflicts(homeLater, stay("2026-11-01", "2026-11-03"), today), [{ bookingId: "s", when: "future" }]);
});

test("shortTermAhead: a short-term rental starting later, so its bookings can come in early", () => {
  const letLater: UsePeriod[] = [{ use: "primary_home", valid_from: "2016-01-01" }, { use: "short_term", valid_from: "2026-12-01" }];
  assert.equal(shortTermAhead(letLater, today), "2026-12-01");
  assert.equal(shortTermAhead([{ use: "short_term", valid_from: "2026-01-01" }], today), null); // today's use, nothing ahead
  // A long-term rental whose tenant leaves before a short-term rental starts: its first bookings come in meanwhile.
  assert.deepEqual(tabsFor("long_term", false, true), [
    { group: "owner", tabs: ["bills", "insurance", "maintenance", "documents"] },
    { group: "tenant", tabs: ["lease", "tenant-bills"] },
    { group: "guests", tabs: ["bookings"] },
  ]);
  assert.deepEqual(tabsFor("primary_home", false, true), [
    { group: "owner", tabs: ["housing", "bills", "insurance", "maintenance", "documents"] },
    { group: "guests", tabs: ["bookings"] },
  ]);
});

test("hadUse: whether a use ran on any day of a span; the first one also before its date", () => {
  const homeThenLet: UsePeriod[] = [{ use: "primary_home", valid_from: "2016-01-01" }, { use: "short_term", valid_from: "2026-12-15" }];
  assert.equal(hadUse(homeThenLet, "short_term", "2026-01-01", "2026-12-31"), true); // from mid-December
  assert.equal(hadUse(homeThenLet, "short_term", "2025-01-01", "2025-12-31"), false);
  assert.equal(hadUse(homeThenLet, "primary_home", "2010-01-01", "2010-12-31"), true);
});

test("utilityPayer: who paid a year's utility bills, by its months' uses", () => {
  assert.equal(utilityPayer(H, "2021"), "tenant");
  assert.equal(utilityPayer(H, "2019"), "owners");
  assert.equal(utilityPayer(H, "2020"), "both");
});

test("usesFor: apartments and houses can be anything; every other type is rented, our own use or not in use", () => {
  assert.deepEqual(usesFor("apartment"), ["long_term", "short_term", "primary_home", "holiday_home", "not_in_use"]);
  assert.deepEqual(usesFor("house"), usesFor("apartment"));
  for (const type of ["garage", "forest", "business", "berth"]) assert.deepEqual(usesFor(type), ["long_term", "own_use", "not_in_use"]);
  assert.equal(groupOf("own_use"), "home");
  assert.equal(usesAllowed("garage", ["own_use", "long_term"]), true);
  assert.equal(usesAllowed("garage", ["primary_home"]), false);
  assert.equal(usesAllowed("house", ["primary_home", "short_term"]), true);
});

test("inScope: a use is in its group, and is itself", () => {
  assert.equal(inScope("long_term", "rental"), true);
  assert.equal(inScope("long_term", "long_term"), true);
  assert.equal(inScope("long_term", "short_term"), false);
  assert.equal(inScope("holiday_home", "home"), true);
  assert.equal(inScope("not_in_use", "home"), false);
});
