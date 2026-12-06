import { test } from "node:test";
import assert from "node:assert/strict";
import { currentMain, endedLines, endKind, EXTRA_KINDS, extraInView, linkCandidates, linkChoices, linkDateError, extraItems, extraLine, extraName, extraNames, extraNumbers, extraParts, extraRent, extrasOf, extrasToSave, extraTag, forChips, forOptions, forShown, insuranceChoices, MAX_EXTRAS, parseExtraId, parseExtras, movingDocuments, extraDocumentPath, documentsStayedText, undoableEnd, withExtraName, withExtras } from "./extras.ts";
import { en } from "./i18n/en.ts";
import { hr } from "./i18n/hr.ts";

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";

test("currentMain: the latest entry on or before the date, in any order; null before the first", () => {
  const links = [
    { main_property_id: B, valid_from: "2025-06-01" },
    { main_property_id: A, valid_from: "2021-03-01" },
  ];
  assert.equal(currentMain(links, "2021-02-28"), null); // not linked yet
  assert.equal(currentMain(links, "2021-03-01"), A);
  assert.equal(currentMain(links, "2025-05-31"), A);
  assert.equal(currentMain(links, "2025-06-01"), B);
  assert.equal(currentMain([], "2026-01-01"), null);
});

test("currentMain: null once the latest entry has no main (unlinked)", () => {
  const links = [
    { main_property_id: A, valid_from: "2021-03-01" },
    { main_property_id: null, valid_from: "2024-01-01" },
  ];
  assert.equal(currentMain(links, "2023-12-31"), A);
  assert.equal(currentMain(links, "2024-01-01"), null);
});

test("extrasOf: the properties linked to that main property now", () => {
  const properties = [
    { id: "1", main_property_id: null },
    { id: "2", main_property_id: A },
    { id: "3", main_property_id: B },
    { id: "4", main_property_id: A },
  ];
  assert.deepEqual(extrasOf(properties, A).map((p) => p.id), ["2", "4"]);
  assert.deepEqual(extrasOf(properties, "1"), []);
});

test("extraNames: numbered when there are several of a kind, garage first, then parking, then storage", () => {
  const t = en.property.extraNames;
  assert.deepEqual(extraNames({ parking: 2, garage: 1, storage: 1 }, t), ["Garage", "Parking 1", "Parking 2", "Storage"]);
  assert.deepEqual(extraNames({ parking: 0, garage: 2, storage: 0 }, t), ["Garage 1", "Garage 2"]);
  assert.deepEqual(extraNames({ parking: 1, garage: 0, storage: 0 }, t), ["Parking"]);
  assert.deepEqual(extraNames({ parking: 0, garage: 0, storage: 0 }, t), []);
});

test("extraNames: after the extras a property already has, always numbered on from them", () => {
  const t = en.property.extraNames;
  assert.deepEqual(extraNames({ parking: 0, garage: 1, storage: 0 }, t, { parking: 0, garage: 1, storage: 0 }), ["Garage 2"]);
  assert.deepEqual(extraNames({ parking: 2, garage: 0, storage: 1 }, t, { parking: 2, garage: 0, storage: 0 }), ["Parking 3", "Parking 4", "Storage"]);
});

test("extraNames: in Croatian", () => {
  assert.deepEqual(extraNames({ parking: 2, garage: 1, storage: 1 }, hr.property.extraNames), ["Garaža", "Parkirno mjesto 1", "Parkirno mjesto 2", "Spremište"]);
});

test("extraNumbers: the highest number of each kind, in any language; a custom name doesn't count", () => {
  const words = [en.property.extraNames, hr.property.extraNames];
  const e = (type: string, name: string | null) => ({ type, name });
  assert.deepEqual(extraNumbers([e("parking", "Parking 1"), e("parking", "Parking 3")], words), { parking: 3, garage: 0, storage: 0 });
  assert.deepEqual(extraNumbers([e("garage", "Garage"), e("storage", "Spremište 4"), e("parking", "Parkirno mjesto 2")], words), { parking: 2, garage: 1, storage: 4 });
  // Renamed, or another kind's word: not counted.
  assert.deepEqual(extraNumbers([e("parking", "Spot 7"), e("parking", "Parking 1b"), e("garage", "Parking 5")], words), { parking: 0, garage: 0, storage: 0 });
  // None (one linked with Link one you have goes by its type's name): its kind's first, so the next is "Garage 2".
  assert.deepEqual(extraNumbers([e("garage", null)], words), { parking: 0, garage: 1, storage: 0 });
  // Parking 1 and Parking 3 (Parking 2 sold): the next is Parking 4.
  assert.deepEqual(extraNames({ parking: 1, garage: 0, storage: 0 }, en.property.extraNames, extraNumbers([e("parking", "Parking 1"), e("parking", "Parking 3")], words)), ["Parking 4"]);
});

const answers = (values: Record<string, string>) => (name: string) => values[name];

test("parseExtras: each kind with a count above 0, owned or rented with its rent and month", () => {
  const { value, errors } = parseExtras(answers({ parkingCount: "2", parkingOwnership: "rent", parkingRent: "60", parkingSince: "2026-03-15", storageCount: "1", garageCount: "0" }), EXTRA_KINDS);
  assert.deepEqual(errors, {});
  assert.deepEqual(value, [
    { kind: "parking", count: 2, ownership: "rent", rentCents: 6000, since: "2026-03-15" },
    { kind: "storage", count: 1, ownership: "own", rentCents: null, since: null },
  ]);
});

test("parseExtras: a rented kind needs its rent and since; a count must be a whole number up to the most", () => {
  assert.deepEqual(parseExtras(answers({ garageCount: "1", garageOwnership: "rent" }), EXTRA_KINDS).errors, { garageRent: "required", garageSince: "required" });
  assert.deepEqual(parseExtras(answers({ garageCount: "1", garageOwnership: "rent", garageRent: "0", garageSince: "15.3.2026" }), EXTRA_KINDS).errors, { garageRent: "invalidAmount", garageSince: "invalidDate" });
  assert.deepEqual(parseExtras(answers({ storageCount: "1.5", parkingCount: String(MAX_EXTRAS + 1) }), EXTRA_KINDS).errors, { parkingCount: "invalidNumber", storageCount: "invalidNumber" });
  // Only the kinds asked: a rented garage is not read when only storage is.
  assert.deepEqual(parseExtras(answers({ garageCount: "1", garageOwnership: "rent", storageCount: "1" }), ["storage"]), { value: [{ kind: "storage", count: 1, ownership: "own", rentCents: null, since: null }], errors: {} });
});

test("extrasToSave: named as added, a rented one with its rent and since when", () => {
  const t = en.property.extraNames;
  const saved = extrasToSave([
    { kind: "parking", count: 2, ownership: "rent", rentCents: 6000, since: "2026-03-15" },
    { kind: "storage", count: 1, ownership: "own", rentCents: null, since: null },
  ], t);
  assert.deepEqual(saved, [
    { type: "parking", name: "Parking 1", ownership: "rent", rent_cents: 6000, since: "2026-03-15" },
    { type: "parking", name: "Parking 2", ownership: "rent", rent_cents: 6000, since: "2026-03-15" },
    { type: "storage", name: "Storage", ownership: "own", rent_cents: null, since: null },
  ]);
  const hrSaved = extrasToSave([{ kind: "garage", count: 1, ownership: "rent", rentCents: 5000, since: "2026-01-01" }], hr.property.extraNames);
  assert.equal(hrSaved[0].name, "Garaža");
  // Added to a property that has a garage already: the next number.
  const later = extrasToSave([{ kind: "garage", count: 1, ownership: "own", rentCents: null, since: null }], t, { parking: 0, garage: 1, storage: 0 });
  assert.equal(later[0].name, "Garage 2");
});

test("extrasOf: by name, numbers in order", () => {
  const properties = [
    { id: "1", main_property_id: A, name: "Parking 10" },
    { id: "2", main_property_id: A, name: "Garage" },
    { id: "3", main_property_id: A, name: "Parking 2" },
  ];
  assert.deepEqual(extrasOf(properties, A).map((p) => p.name), ["Garage", "Parking 2", "Parking 10"]);
});

test("extrasOf: garages, then parking spots, then storage, each kind by name", () => {
  const properties = [
    { id: "1", main_property_id: A, name: "Parking 2", type: "parking" },
    { id: "2", main_property_id: A, name: "Storage", type: "storage" },
    { id: "3", main_property_id: A, name: "Garage 2", type: "garage" },
    { id: "4", main_property_id: A, name: "Parking 1", type: "parking" },
    { id: "5", main_property_id: A, name: "Garage 1", type: "garage" },
  ];
  assert.deepEqual(extrasOf(properties, A).map((p) => p.name), ["Garage 1", "Garage 2", "Parking 1", "Parking 2", "Storage"]);
});

test("extraName: its own name, else its type's", () => {
  assert.equal(extraName({ name: "Parking 1", type: "parking" }, en.property.types), "Parking 1");
  assert.equal(extraName({ name: null, type: "garage" }, en.property.types), "Garage");
});

test("withExtras: one line of the names, none without extras", () => {
  assert.equal(withExtras(["Parking 1", "Parking 2"], en.lease.withExtras), "With Parking 1, Parking 2");
  assert.equal(withExtras(["Garaža"], hr.lease.withExtras), "Uključeno: Garaža");
  assert.equal(withExtras([], en.lease.withExtras), null);
});

const amount = (valid_from: string, amount_cents: number, frequency = "monthly") => ({ valid_from, amount_cents, frequency, currency: "EUR" });

const rent = (valid_from: string, amount_cents: number) => ({ valid_from, amount_cents });
test("extraRent: the extra's running rental agreement, its rent in force, monthly; none once it has ended", () => {
  const agreements = [
    { extra_id: null, end_date: null, currency: "EUR", home_rent: [rent("2024-01-01", 1000)] },
    { extra_id: "x", end_date: null, currency: "SEK", home_rent: [rent("2025-01-01", 5000), rent("2026-01-01", 6000), rent("2027-01-01", 7000)] },
    { extra_id: "z", end_date: "2026-10-31", currency: "EUR", home_rent: [rent("2024-01-01", 3000)] },
  ];
  assert.deepEqual(extraRent(agreements, "x", "2026-11-27"), { valid_from: "2026-01-01", amount_cents: 6000, frequency: "monthly", currency: "SEK" });
  assert.equal(extraRent(agreements, "y", "2026-11-27"), null);
  assert.equal(extraRent(agreements, "z", "2026-11-27"), null);
});

test("extraLine: its type and how the owners have it, in English and Croatian", () => {
  const per = en.costs.per;
  const own = { type: "parking", ownership: "own", purchase_year: 2021 };
  assert.equal(extraLine(en.property, "en", own, null, per), "Parking spot · owned since 2021");
  assert.equal(extraLine(en.property, "en", { ...own, purchase_year: null }, null, per), "Parking spot · owned");
  const rented = { type: "garage", ownership: "rent", purchase_year: null };
  assert.equal(extraLine(en.property, "en", rented, amount("2025-01-01", 6000), per), "Garage · rented, €60 a month");
  assert.equal(extraLine(en.property, "en", rented, amount("2025-01-01", 18000, "quarterly"), per), "Garage · rented, €180 / 3 months");
  assert.equal(extraLine(en.property, "en", rented, null, per), "Garage · rented");
  assert.equal(extraLine(hr.property, "hr", { ...own, type: "storage" }, null, hr.costs.per), "Spremište · u vlasništvu od 2021.");
});

test("extraItems: the main property's extras not archived, by name, each with its uses and line", () => {
  const extra = (id: string, name: string, more: Partial<{ main_property_id: string; ownership: string; archived_at: string }> = {}) => ({
    id, name, type: "parking", ownership: "own", purchase_year: null, main_property_id: A, archived_at: null, ...more,
  });
  const extras = [extra("p2", "Parking 2", { ownership: "rent" }), extra("p1", "Parking 1"), extra("old", "Parking 3", { archived_at: "2026-01-01" }), extra("b", "Parking 1", { main_property_id: B })];
  const uses = new Map([["p1", [{ use: "not_in_use" as const, valid_from: "2026-01-01" }]]]);
  const agreements = [{ extra_id: "p2", end_date: null, currency: "EUR", home_rent: [rent("2026-01-01", 6000)] }];
  const items = extraItems(extras, A, uses, agreements, { property: en.property, per: en.costs.per }, "en", "2026-11-27");
  assert.deepEqual(items.map((i) => [i.property.id, i.line, i.uses.length]), [["p1", "Parking spot · owned", 1], ["p2", "Parking spot · rented, €60 a month", 0]]);
});

const P1 = "c0000000-0000-4000-8000-000000000003";
const P2 = "d0000000-0000-4000-8000-000000000004";
const OLD = "e0000000-0000-4000-8000-000000000005";
const types = en.property.types;
const companyExtras = [
  { id: P2, main_property_id: A, name: "Parking 2", type: "parking", archived_at: null },
  { id: P1, main_property_id: A, name: "Parking 1", type: "parking", archived_at: null },
  { id: OLD, main_property_id: A, name: "Storage", type: "storage", archived_at: "2026-01-01T00:00:00Z" },
  { id: "x", main_property_id: B, name: "Garage", type: "garage", archived_at: null },
];

test("extraParts: this property's extras now, by name; every company property's name, archived or unlinked too", () => {
  const unlinked = { id: "u", main_property_id: null, name: "Parking 3", type: "parking", archived_at: null };
  const parts = extraParts([...companyExtras, unlinked], A, types);
  assert.deepEqual(parts.current, [[P1, "Parking 1"], [P2, "Parking 2"]]);
  assert.equal(parts.names.get(OLD), "Storage"); // archived
  assert.equal(parts.names.get("u"), "Parking 3"); // unlinked since: a property of its own, its name kept
  assert.equal(extraTag(parts, "u", "Extra"), "Parking 3");
  assert.deepEqual(extraParts(companyExtras, "none", types).current, []);
});

test("extraTag and forOptions: a row's extra by name, kept in its Edit when no longer current", () => {
  const parts = extraParts(companyExtras, A, types);
  assert.equal(extraTag(parts, null, "Extra"), null);
  assert.equal(extraTag(parts, P1, "Extra"), "Parking 1");
  assert.equal(extraTag(parts, "gone", "Extra"), "Extra");
  assert.deepEqual(forOptions(parts, null, "Extra"), parts.current);
  assert.deepEqual(forOptions(parts, P2, "Extra"), parts.current);
  assert.deepEqual(forOptions(parts, OLD, "Extra"), [...parts.current, [OLD, "Storage"]]);
  assert.deepEqual(forOptions(extraParts([], A, types), OLD, "Extra"), [[OLD, "Extra"]]); // the select still shows it
});

test("forChips: the property, its extras, and any other its rows are marked with; none without extras", () => {
  const parts = extraParts(companyExtras, A, types);
  assert.deepEqual(forChips(parts, "Apartment", [null, P1, OLD, OLD], "Extra"), [["", "Apartment"], [P1, "Parking 1"], [P2, "Parking 2"], [OLD, "Storage"]]);
  assert.deepEqual(forChips(extraParts([], A, types), "Apartment", [null, null], "Extra"), []);
  assert.deepEqual(forChips(extraParts([], A, types), "Apartment", [OLD], "Extra"), [["", "Apartment"], [OLD, "Extra"]]);
});

test("forShown: All shows every row, the property its own, an extra its", () => {
  assert.equal(forShown(null, P1), true);
  assert.equal(forShown("", null), true);
  assert.equal(forShown("", P1), false);
  assert.equal(forShown(P1, P1), true);
  assert.equal(forShown(P1, null), false);
});

test("parseExtraId: kept without the field, the property when empty, else one of allowed", () => {
  const form = (fields: Record<string, string>) => ({ get: (name: string) => fields[name] ?? null, has: (name: string) => name in fields });
  assert.deepEqual(parseExtraId(form({}), [P1]), { ok: true, value: undefined });
  assert.deepEqual(parseExtraId(form({ extraId: "" }), [P1]), { ok: true, value: null });
  assert.deepEqual(parseExtraId(form({ extraId: P1 }), [P1, null]), { ok: true, value: P1 });
  assert.deepEqual(parseExtraId(form({ extraId: P2 }), [P1, null]), { ok: false });
  assert.deepEqual(parseExtraId(form({ extraId: "not-a-uuid" }), [P1]), { ok: false });
});

test("withExtraName: an amount's name with its extra's, once", () => {
  assert.equal(withExtraName("Insurance · Allianz", "Parking 1"), "Insurance · Allianz · Parking 1");
  assert.equal(withExtraName("Parking 1 rent", "Parking 1"), "Parking 1 rent");
  assert.equal(withExtraName("Parking 10 rent", "Parking 1"), "Parking 10 rent · Parking 1"); // a whole name only
  assert.equal(withExtraName("Rent (Parking 1)", "Parking 1"), "Rent (Parking 1)");
  assert.equal(withExtraName("Insurance", null), "Insurance");
});

test("insuranceChoices: the parts without a running policy, and a policy's own part in its Edit", () => {
  const parts = extraParts(companyExtras, A, types);
  // A property without extras: only itself, as today.
  assert.deepEqual(insuranceChoices(extraParts([], A, types), [], undefined, "Extra"), { property: true, options: [] });
  assert.deepEqual(insuranceChoices(parts, [null], undefined, "Extra"), { property: false, options: [[P1, "Parking 1"], [P2, "Parking 2"]] });
  assert.deepEqual(insuranceChoices(parts, [null, P1], undefined, "Extra"), { property: false, options: [[P2, "Parking 2"]] });
  assert.deepEqual(insuranceChoices(parts, [null, P1], P1, "Extra"), { property: false, options: [[P1, "Parking 1"], [P2, "Parking 2"]] });
  assert.deepEqual(insuranceChoices(parts, [null, P1], null, "Extra"), { property: true, options: [[P2, "Parking 2"]] });
});

test("undoableEnd: the latest ended policy of its part, while none runs for that part", () => {
  const policy = (id: string, extra_id: string | null, last_month: string | null) => ({ id, extra_id, last_month });
  const policies = [
    policy("old", null, "2025-12-01"),
    policy("latest", null, "2026-06-01"),
    policy("p1", P1, "2026-03-01"),
    policy("p1-running", P1, null),
  ];
  assert.equal(undoableEnd(policies, "latest"), true);
  assert.equal(undoableEnd(policies, "old"), false); // not the latest of its part
  assert.equal(undoableEnd(policies, "p1"), false); // one runs for Parking 1
  assert.equal(undoableEnd(policies, "p1-running"), false);
  assert.equal(undoableEnd([...policies, policy("now", null, null)], "latest"), false); // the property has one running again
  assert.equal(undoableEnd(policies, "gone"), false);
});

test("movingDocuments: on the main, marked with the extra, tied to nothing", () => {
  const none = { contract_id: null, maintenance_id: null, lease_id: null, expense_id: null, utility_id: null };
  const doc = (id: string, over: Partial<typeof none & { property_id: string; extra_id: string | null }> = {}) => ({ id, property_id: A, extra_id: P1, ...none, ...over });
  const documents = [
    doc("own"),
    doc("other extra", { extra_id: P2 }),
    doc("the main's", { extra_id: null }),
    doc("elsewhere", { property_id: P2 }),
    ...(["contract_id", "maintenance_id", "lease_id", "expense_id", "utility_id"] as const).map((tie) => doc(tie, { [tie]: "x" })),
  ];
  assert.deepEqual(movingDocuments(documents, A, P1).map((d) => d.id), ["own"]);
});

test("extraDocumentPath: the same file name in the extra's folder", () => {
  assert.equal(extraDocumentPath(`${A}/f1.pdf`, P1), `${P1}/f1.pdf`);
  assert.equal(extraDocumentPath(`${A}/sub/f1.pdf`, P1), `${P1}/sub/f1.pdf`); // the rest of the path kept
  assert.equal(extraDocumentPath("f1.pdf", P1), null);
});

test("documentsStayedText: counted from the address, Some when it isn't a count", () => {
  const texts = en.property.extras.documentsStayed;
  assert.equal(documentsStayedText(texts, "en", "1", "Ilica 5"), "1 document stayed on Ilica 5: it could not be moved with the extra.");
  assert.equal(documentsStayedText(texts, "en", "3", "Ilica 5"), "3 documents stayed on Ilica 5: they could not be moved with the extra.");
  assert.equal(documentsStayedText(hr.property.extras.documentsStayed, "hr", "3", "Ilica 5"), "3 dokumenta ostala su na nekretnini Ilica 5: nije ih bilo moguće premjestiti s pripadajućim prostorom.");
  for (const n of [undefined, "", "x", "0", ["2"]]) assert.ok(documentsStayedText(texts, "en", n, "Ilica 5").startsWith("Some documents"));
});

test("parseExtras: a rent's since within the months a fixed cost can start in (ten years back, two ahead)", () => {
  const since = (date: string) => parseExtras(answers({ garageCount: "1", garageOwnership: "rent", garageRent: "60", garageSince: date }), EXTRA_KINDS, "2026-11-27").errors;
  assert.deepEqual(since("2016-11-01"), {});
  assert.deepEqual(since("2028-11-30"), {});
  assert.deepEqual(since("2016-10-31"), { garageSince: "invalidDate" });
  assert.deepEqual(since("2028-12-01"), { garageSince: "invalidDate" });
  assert.deepEqual(since("1926-03-15"), { garageSince: "invalidDate" });
});

test("extraInView: an archived property keeps the extras archived with it in view, not one archived before", () => {
  const at = "2026-11-01T10:00:00Z";
  assert.equal(extraInView({ archived_at: null }, null), true);
  assert.equal(extraInView({ archived_at: at }, null), false);
  assert.equal(extraInView({ archived_at: at }, at), true);
  assert.equal(extraInView({ archived_at: "2026-01-01T00:00:00Z" }, at), false);
  const withMain = companyExtras.map((e) => (e.id === P1 ? { ...e, archived_at: at } : e));
  assert.deepEqual(extraParts(withMain, A, types, at).current, [[P1, "Parking 1"], [P2, "Parking 2"]]); // Storage, archived before, stays out
});

test("linkDateError: a day after the extra's latest link entry, today at the latest", () => {
  const links = [
    { main_property_id: A, valid_from: "2024-03-01" },
    { main_property_id: null, valid_from: "2025-06-01" },
  ];
  const today = "2026-11-27";
  assert.equal(linkDateError(links, "2026-11-28", today), "inFuture");
  // Both wrong: after today first, as the database checks (KU010 before KU008).
  assert.equal(linkDateError([{ main_property_id: A, valid_from: "2026-12-31" }], "2026-12-01", today), "inFuture");
  assert.equal(linkDateError(links, "2025-06-01", today), "notAfterLink"); // the same day as the latest
  assert.equal(linkDateError(links, "2024-12-31", today), "notAfterLink"); // before it
  assert.equal(linkDateError(links, "2025-06-02", today), null);
  assert.equal(linkDateError(links, today, today), null);
  assert.equal(linkDateError([], "2001-01-01", today), null); // never linked: any day up to today
  assert.equal(linkDateError(links, "", today), "required");
  assert.equal(linkDateError(links, "27.11.2026", today), "invalidDate");
});

test("linkCandidates: the company's garages, parking spots and storage, each offered or left out with why", () => {
  const today = "2026-11-27";
  const space = (id: string, more: Partial<{ type: string; organization_id: string; main_property_id: string | null; archived_at: string | null }> = {}) => ({
    id, type: "garage", organization_id: "org", main_property_id: null, archived_at: null, ...more,
  });
  const properties = [
    space(A, { type: "apartment" }),
    space("house", { type: "house" }), // not a kind of extra
    space("free", { type: "parking" }),
    space("linked", { main_property_id: B }),
    space("archived", { archived_at: "2026-01-01T00:00:00Z" }),
    space("other", { organization_id: "org2" }),
    space("running"),
    space("endsToday"),
    space("future"),
    space("ended", { type: "storage" }),
    space("rentedHome"), // rented with its own agreement on Housing (listLeaseEnds returns those too)
  ];
  const lease = (property_id: string, start_date: string, end_date: string | null, cancelled_at: string | null = null) => ({ property_id, start_date, end_date, cancelled_at });
  const leases = [
    lease("running", "2025-01-01", null),
    lease("endsToday", "2025-01-01", today),
    lease("future", "2027-01-01", "2027-12-31"),
    lease("ended", "2024-01-01", "2025-12-31"),
    lease("free", "2026-01-01", null, "2026-01-02T10:00:00Z"), // cancelled: never ran
    { property_id: "rentedHome", end_date: null, cancelled_at: null },
  ];
  assert.deepEqual(
    linkCandidates(properties, leases, A, today).map(({ property, reason }) => [property.id, reason]),
    [["free", null], ["linked", "linked"], ["archived", "archived"], ["other", "otherCompany"], ["running", "lease"], ["endsToday", "lease"], ["future", "lease"], ["ended", null], ["rentedHome", "lease"]],
  );
});

test("endKind: an extra owned is Sold, one rented Stopped renting", () => {
  assert.equal(endKind({ ownership: "own" }), "sold");
  assert.equal(endKind({ ownership: null }), "sold"); // owned unless rented, as its line says
  assert.equal(endKind({ ownership: "rent" }), "stoppedRenting");
});

test("extraItems: deletable only when nothing is recorded with it (not in used); without used, none is", () => {
  const extra = (id: string) => ({ id, name: id, type: "parking", ownership: "own", purchase_year: null, main_property_id: A, archived_at: null });
  const items = (used?: Set<string>) =>
    extraItems([extra("p1"), extra("p2")], A, new Map(), [], { property: en.property, per: en.costs.per }, "en", "2026-11-27", null, used);
  assert.deepEqual(items(new Set(["p2"])).map((i) => [i.property.id, i.deletable]), [["p1", true], ["p2", false]]);
  assert.deepEqual(items().map((i) => i.deletable), [false, false]);
});

test("endedLines: the main property's sold or no longer rented extras, by name, with the day and price", () => {
  const ended = (id: string, name: string, more: Partial<{ ownership: string; sold_on: string | null; sale_price_cents: number | null; main_property_id: string }> = {}) => ({
    id, name, type: "parking", ownership: "own", currency: "EUR", main_property_id: A, sold_on: "2026-03-12", sale_price_cents: null, ...more,
  });
  const extras = [
    ended("p2", "Parking 2", { sale_price_cents: 800000 }),
    ended("g", "Garage", { ownership: "rent", sale_price_cents: 5000 }), // a rented one has no price
    ended("p1", "Parking 1", { sold_on: null }), // still its extra
    ended("p3", "Parking 3"),
    ended("b", "Parking 9", { main_property_id: B }),
  ];
  assert.deepEqual(endedLines(extras, A, en.property, "en"), [
    ["g", "Garage · Stopped renting on 12.03.2026"],
    ["p2", "Parking 2 · Sold on 12.03.2026 for €8,000"],
    ["p3", "Parking 3 · Sold on 12.03.2026"],
  ]);
  assert.deepEqual(endedLines([ended("p", "Parking 1", { sale_price_cents: 0 })], A, hr.property, "hr"), [["p", "Parking 1 · Prodano 12.03.2026 za 0 €"]]); // Intl's no-break space
});

test("linkChoices: only ones on their own, those it can link first, then a leased one muted with why", () => {
  const space = (id: string, more: Partial<{ type: string; name: string | null; street: string; main_property_id: string | null; archived_at: string | null }> = {}) => ({
    id, type: "garage", name: null, street: "Vukovarska 10", organization_id: "org", main_property_id: null, archived_at: null, ...more,
  });
  const properties = [
    space(A, { type: "apartment", street: "Ilica 5" }),
    space(B, { type: "house", street: "Savska 1" }),
    space("mine", { name: "Parking 1", main_property_id: A }), // this property's own: left out
    space("theirs", { name: "Parking 2", main_property_id: B }), // another's extra: left out
    space("archived", { type: "parking", archived_at: "2026-01-01T00:00:00Z" }), // left out
    space("leased", { type: "storage" }),
    space("free"),
  ];
  const leases = [{ property_id: "leased", end_date: null, cancelled_at: null }];
  assert.deepEqual(linkChoices(properties, leases, A, "2026-11-27", en.property), [
    { id: "free", name: "Garage", line: "Vukovarska 10", offered: true },
    { id: "leased", name: "Storage", line: "Has a lease running now or later", offered: false },
  ]);
});
