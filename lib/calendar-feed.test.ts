import { test } from "node:test";
import assert from "node:assert/strict";
import type { CalendarItem } from "./calendar.ts";
import { feedEvents, shownProperties } from "./calendar-feed.ts";

const words = {
  rent: "Rent due · {property}",
  homeRent: "Pay rent · {property}",
  leaseStart: "Lease starts · {property}",
  leaseEnd: "Lease ends · {property}",
  rentChange: "Rent changes · {property}",
  insurance: "Insurance renews · {property}",
  checkIn: "Check-in · {property}",
  checkOut: "Check-out · {property}",
};
const name = (id: string | null) => (id === "p" ? "Ilica 12" : "");
const reminder = { id: "r", property_id: null, contract_id: null, title: "Read the gas meter", due_on: "2027-01-15", repeat: "none", notes: null, created_by: "u" };
const items: CalendarItem[] = [
  { kind: "tenantRent", key: "t-l-2027-01-05", date: "2027-01-05", propertyId: "p", amountCents: 80000, currency: "EUR", leaseId: "l", month: "2027-01-01", tenants: "Ana Horvat", done: false },
  { kind: "tenantRent", key: "t-l-2026-12-05", date: "2026-12-05", propertyId: "p", amountCents: 80000, currency: "EUR", leaseId: "l", month: "2026-12-01", tenants: "Ana Horvat", done: true },
  { kind: "reminder", key: "r-r", date: "2027-01-15", propertyId: null, reminder, done: false },
  { kind: "insurance", key: "i-c", date: "2027-04-14", propertyId: "p", insurer: "Croatia osiguranje", done: false },
];
const stays = [{ id: "b", property_id: "p", check_in: "2027-02-01", check_out: "2027-02-08" }];

test("feedEvents: open items of the picked kinds, titles without amounts or names, soonest first", () => {
  const events = feedEvents(items, stays, ["rent", "reminders", "insurance"], name, words);
  assert.deepEqual(
    events.map((e) => [e.date, e.title, e.uid]),
    [
      ["2027-01-05", "Rent due · Ilica 12", "t-l-2027-01-05@kunfin"], // the received December one is left out
      ["2027-01-15", "Read the gas meter", "r-r@kunfin"],
      ["2027-04-14", "Insurance renews · Ilica 12", "i-c@kunfin"],
    ],
  );
  assert.ok(!events.some((e) => /Ana|800|Croatia/.test(e.title)));
});

test("feedEvents: guests' stays only when picked, as check-in and check-out", () => {
  assert.equal(feedEvents([], stays, ["rent"], name, words).length, 0);
  assert.deepEqual(
    feedEvents([], stays, ["stays"], name, words).map((e) => e.title),
    ["Check-in · Ilica 12", "Check-out · Ilica 12"],
  );
});

test("shownProperties: unticked ones out; with Add new properties off, also ones added after the choice", () => {
  const properties = [
    { id: "a", created_at: "2026-01-01T00:00:00Z" },
    { id: "b", created_at: "2026-01-01T00:00:00Z" },
    { id: "new", created_at: "2026-12-10T00:00:00Z" },
  ];
  const chose = { kinds: [], skipped_property_ids: ["b"], choices_saved_at: "2026-12-06T00:00:00Z" };
  assert.deepEqual(shownProperties(properties, { ...chose, add_new: true }).map((p) => p.id), ["a", "new"]);
  assert.deepEqual(shownProperties(properties, { ...chose, add_new: false }).map((p) => p.id), ["a"]);
});
