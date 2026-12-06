import { test } from "node:test";
import assert from "node:assert/strict";
import { asksOwnership, defaultUse, firstErrorView, mainChoices, missingOn, offersBelongs, partsFor, viewOfField, typesFor, usesOffered } from "./wizard.ts";
import { usesFor } from "./uses.ts";
import { en } from "./i18n/en.ts";

test("typesFor: each starting card offers its types", () => {
  assert.deepEqual(typesFor("rent_out"), ["apartment", "house"]);
  assert.deepEqual(typesFor("our_home"), ["apartment", "house"]);
  assert.deepEqual(typesFor("holiday_rental"), ["apartment", "house"]);
  assert.deepEqual(typesFor("holiday_home"), ["apartment", "house"]);
  assert.deepEqual(typesFor("land_or_forest"), ["agricultural_plot", "forest"]);
  assert.deepEqual(typesFor("garage_or_parking"), ["garage", "parking"]);
  assert.deepEqual(typesFor("business"), ["business"]);
  assert.deepEqual(typesFor("building_plot"), ["building_plot"]);
  assert.deepEqual(typesFor("storage"), ["storage"]);
  assert.deepEqual(typesFor("berth"), ["berth"]);
});

test("defaultUse: the use each card means, else own use", () => {
  assert.equal(defaultUse("rent_out"), "long_term");
  assert.equal(defaultUse("holiday_rental"), "short_term");
  assert.equal(defaultUse("our_home"), "primary_home");
  assert.equal(defaultUse("holiday_home"), "holiday_home");
  for (const start of ["business", "building_plot", "land_or_forest", "garage_or_parking", "storage", "berth"] as const) {
    assert.equal(defaultUse(start), "own_use");
  }
});

test("usesOffered: a card with a use offers only that use; other cards offer every use their type allows", () => {
  assert.deepEqual(usesOffered("rent_out", "house"), ["long_term"]);
  assert.deepEqual(usesOffered("holiday_rental", "apartment"), ["short_term"]);
  assert.deepEqual(usesOffered("our_home", "apartment"), ["primary_home"]);
  assert.deepEqual(usesOffered("holiday_home", "house"), ["holiday_home"]);
  assert.deepEqual(usesOffered("garage_or_parking", "garage"), usesFor("garage"));
  assert.deepEqual(usesOffered("business", "business"), usesFor("business"));
});

test("asksOwnership: homes, business and spaces ask; rentals and land do not", () => {
  assert.equal(asksOwnership("our_home"), true);
  assert.equal(asksOwnership("holiday_home"), true);
  assert.equal(asksOwnership("business"), true);
  assert.equal(asksOwnership("garage_or_parking"), true);
  assert.equal(asksOwnership("storage"), true);
  assert.equal(asksOwnership("berth"), true);
  assert.equal(asksOwnership("rent_out"), false);
  assert.equal(asksOwnership("holiday_rental"), false);
  assert.equal(asksOwnership("building_plot"), false);
  assert.equal(asksOwnership("land_or_forest"), false);
});

test("partsFor: the optional parts on Check and add; a main property's cards add its extras, one that belongs has none", () => {
  assert.deepEqual(partsFor(null), []);
  for (const start of ["our_home", "rent_out", "holiday_rental", "holiday_home", "business"] as const) {
    assert.deepEqual(partsFor(start), ["details", "acquired", "extras", "register"]);
  }
  assert.deepEqual(partsFor("berth"), ["details", "acquired", "register"]);
  assert.deepEqual(partsFor("storage"), ["details", "acquired", "register"]);
  assert.deepEqual(partsFor("garage_or_parking", true), []);
  assert.deepEqual(partsFor("rent_out", true), ["details", "acquired", "extras", "register"]); // only those two cards belong
});

test("offersBelongs: the garage or parking and storage cards", () => {
  assert.deepEqual((["our_home", "garage_or_parking", "storage", "berth"] as const).map(offersBelongs), [false, true, true, false]);
});

test("viewOfField: the address, kind, use and ownership are the second step's; the rest each part's", () => {
  for (const field of ["type", "use", "ownership", "street", "postalCode", "city", "country", "currency", "mainId"]) assert.equal(viewOfField(field), "where");
  for (const field of ["livingArea", "spaceNumber", "landRegister.lgh"]) assert.equal(viewOfField(field), "details"); // LGH: a building field
  for (const field of ["purchasePrice", "payment", "loanStart"]) assert.equal(viewOfField(field), "acquired");
  for (const field of ["cadastralOffice", "landRegister.reference"]) assert.equal(viewOfField(field), "register");
  for (const field of ["parkingCount", "garageRent", "storageSince"]) assert.equal(viewOfField(field), "extras");
});

test("firstErrorView: the first refused field's step or part, in the check's order, or none", () => {
  assert.equal(firstErrorView([]), null);
  assert.equal(firstErrorView(["purchasePrice"]), "acquired");
  assert.equal(firstErrorView(["purchasePrice", "street"]), "where");
  assert.equal(firstErrorView(["parkingRent", "purchasePrice"]), "acquired");
  assert.equal(firstErrorView(["parkingRent", "cadastralOffice"]), "extras");
  // One that belongs to a property asks its count and rent on the second step.
  assert.equal(firstErrorView(["garageRent"], partsFor("garage_or_parking", true)), "where");
});

test("missingOn: the kind, street and city; the first step (its card is the answer) and the others need nothing", () => {
  assert.deepEqual(missingOn("what", {}), []);
  assert.deepEqual(missingOn("where", { type: "house", street: "  ", city: "Split" }), ["street"]);
  assert.deepEqual(missingOn("where", {}), ["type", "street", "city"]);
  assert.deepEqual(missingOn("details", {}), []);
});

test("missingOn: a rented kind's rent and since; one that belongs needs its property, not an address", () => {
  assert.deepEqual(missingOn("extras", { parkingCount: "2", parkingOwnership: "rent", parkingSince: "2026-01-01", garageCount: "1" }), ["parkingRent"]);
  assert.deepEqual(missingOn("extras", { parkingCount: "0", parkingOwnership: "rent" }), []);
  assert.deepEqual(missingOn("where", { belongs: "main", type: "garage", garageCount: "1", garageOwnership: "rent" }), ["mainId", "garageRent", "garageSince"]);
  assert.deepEqual(missingOn("where", { belongs: "main", type: "storage", mainId: "x", storageCount: "1" }), []);
  assert.deepEqual(missingOn("where", { belongs: "main" }), ["type", "mainId"]);
});

test("mainChoices: the apartments, houses and business spaces not archived, by street", () => {
  const p = (id: string, street: string, type: string, archived_at: string | null = null) => ({ id, street, type, archived_at, currency: "EUR" });
  const all = [p("1", "Lipa 7", "house"), p("2", "Gajeva 2", "garage"), p("3", "Ilica 1", "business"), p("4", "Old 1", "apartment", "2026-01-01")];
  const e = (main_property_id: string, type: string, name: string) => ({ main_property_id, type, name });
  const extras = [e("1", "parking", "Parking 1"), e("1", "parking", "Parking 3"), e("1", "storage", "Storage"), e("9", "garage", "Garage")];
  // Each with the highest number of each kind it has (Parking 2 sold: the next is Parking 4).
  assert.deepEqual(mainChoices(all, extras, [en.property.extraNames]), [
    { id: "3", street: "Ilica 1", currency: "EUR", extras: { parking: 0, garage: 0, storage: 0 } },
    { id: "1", street: "Lipa 7", currency: "EUR", extras: { parking: 3, garage: 0, storage: 1 } },
  ]);
});
