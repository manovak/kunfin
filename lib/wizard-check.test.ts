import { test } from "node:test";
import assert from "node:assert/strict";
import { en } from "./i18n/en.ts";
import { hr } from "./i18n/hr.ts";
import { checkRows } from "./wizard-check.ts";

const base = { street: "Lipa 7", postalCode: "10000", city: "Zagreb", country: "HR", currency: "EUR" };

test("checkRows: an apartment rented out, with its details, purchase and an empty cadastre", () => {
  const rows = checkRows(en.property, "en", {
    ...base, type: "apartment", use: "long_term", livingArea: "54", rooms: "2", floor: "3", buildingFloors: "5",
    purchaseYear: "2019", purchasePrice: "128000", payment: "cash",
  });
  assert.deepEqual(rows.map((r) => [r.key, r.step, r.label, r.value, r.empty]), [
    ["what", "what", "What", "Apartment · Long-term rental", false],
    ["where", "where", "Where", "Lipa 7, 10000 Zagreb, Croatia · €", false],
    ["details", "details", "Apartment details", "54 m² · 2 rooms · floor 3 of 5", false],
    ["acquired", "acquired", "How you got it", "2019 · €128,000 · Cash", false],
    ["extras", "extras", "Extras", "Not added", true], // named and placed as the Edit's row
    ["register", "register", "Cadastre", "Not added", true],
  ]);
});

test("checkRows: what comes with it, by the names they get, a rented kind with its rent", () => {
  const extrasOf = (rows: ReturnType<typeof checkRows>) => rows.find((r) => r.key === "extras")?.value;
  const owned = { ...base, type: "apartment", use: "long_term", parkingCount: "2", storageCount: "1", garageCount: "0" };
  assert.equal(extrasOf(checkRows(en.property, "en", owned)), "Parking 1, Parking 2, Storage");
  const rented = { ...owned, parkingOwnership: "rent", parkingRent: "60", parkingSince: "2026-01-01", storageCount: "0", garageCount: "1", garageOwnership: "rent", garageRent: "90" };
  assert.equal(extrasOf(checkRows(en.property, "en", rented)), "Garage (rented, €90 a month), Parking 1, Parking 2 (rented, €60 a month each)");
  const nbsp = String.fromCharCode(160); // Croatian puts a no-break space before the €
  assert.equal(extrasOf(checkRows(hr.property, "hr", rented)), `Garaža (u najmu, 90${nbsp}€ mjesečno), Parkirno mjesto 1, Parkirno mjesto 2 (u najmu, 60${nbsp}€ mjesečno po komadu)`);
  // Not for one that can't have extras.
  assert.equal(checkRows(en.property, "en", { ...owned, type: "berth", use: "own_use" }).some((r) => r.key === "extras"), false);
});

test("checkRows: one that belongs to a property: its kind, the property and the names it gets, all on the second step", () => {
  const mains = [{ id: "m1", street: "Lipa 7", currency: "EUR", extras: { parking: 1, garage: 0, storage: 0 } }];
  const rows = checkRows(en.property, "en", { belongs: "main", mainId: "m1", type: "parking", use: "own_use", parkingCount: "2", parkingOwnership: "rent", parkingRent: "60" }, mains);
  assert.deepEqual(rows.map((r) => [r.key, r.step, r.label, r.value]), [
    ["what", "where", "What", "Parking spot"],
    ["where", "where", "Where", "Belongs to Lipa 7"],
    ["extras", "where", "Added as", "Parking 2, Parking 3 (rented, €60 a month each)"], // Lipa 7 has a parking spot already
  ]);
});

test("checkRows: our home rented has no purchase and no land register", () => {
  const rows = checkRows(en.property, "en", { ...base, type: "house", use: "primary_home", ownership: "rent", rooms: "1" });
  assert.deepEqual(rows.map((r) => r.key), ["what", "where", "details", "acquired", "extras"]);
  assert.equal(rows[2].value, "1 room");
  assert.equal(rows[3].value, "We rent it");
});

test("checkRows: a rental is owned even when rent was picked before its use changed", () => {
  const rows = checkRows(en.property, "en", { ...base, type: "garage", use: "long_term", ownership: "rent", livingArea: "18", spaceNumber: "P-14", payment: "loan" });
  assert.equal(rows[0].value, "Garage · Rented out");
  assert.equal(rows[2].value, "18 m² · P-14");
  assert.equal(rows[3].value, "Loan");
});

test("checkRows: a berth's number and size, and no land register; Other hides the price and shows its note", () => {
  const rows = checkRows(en.property, "en", {
    ...base, country: "SE", currency: "SEK", type: "berth", use: "own_use", spaceNumber: "B-3", berthLength: "10", berthWidth: "3,5",
    purchasePrice: "5000", payment: "other", paymentNote: "inherited", "landRegister.reference": "Lot 4",
  });
  assert.equal(rows[2].value, "B-3 · 10 × 3,5 m");
  assert.equal(rows[3].value, "Other · inherited");
  assert.equal(rows.length, 4); // a berth has a concession, not a land register
});

test("checkRows: another country's register", () => {
  const rows = checkRows(en.property, "en", { ...base, country: "SE", currency: "SEK", type: "storage", use: "own_use", payment: "cash", "landRegister.reference": "Lot 4" });
  assert.deepEqual([rows[4].label, rows[4].value], ["Land register", "Lot 4"]);
});

test("checkRows: rooms in the viewer's format", () => {
  const answers = { ...base, type: "apartment", use: "long_term", rooms: "2,5", payment: "cash" };
  assert.equal(checkRows(hr.property, "hr", answers)[2].value, "2,5 soba");
  assert.equal(checkRows(en.property, "en", answers)[2].value, "2.5 rooms");
});

test("checkRows: nothing before a type is picked; empty details read Not added", () => {
  assert.deepEqual(checkRows(en.property, "en", base), []);
  const rows = checkRows(en.property, "en", { ...base, type: "forest", use: "not_in_use" });
  assert.deepEqual([rows[2].value, rows[2].empty], ["Not added", true]);
  // How you got it with nothing typed and no payment picked (the wizard picks none for you); a price alone without one.
  assert.deepEqual([rows[3].value, rows[3].empty], ["Not added", true]);
  assert.equal(checkRows(en.property, "en", { ...base, type: "forest", use: "not_in_use", purchaseYear: "2019", purchasePrice: "5000" })[3].value, "2019 · €5,000");
});

test("checkRows: a berth with only its length names it", () => {
  const rows = checkRows(en.property, "en", { ...base, type: "berth", use: "own_use", berthLength: "12" });
  assert.equal(rows[2].value, "Length (m): 12");
});

test("checkRows: Sweden's LGH with an apartment's details", () => {
  const rows = checkRows(en.property, "en", { ...base, country: "SE", currency: "SEK", type: "apartment", use: "long_term", livingArea: "54", "landRegister.lgh": "1203" });
  assert.equal(rows[2].value, "54 m² · LGH 1203");
  const house = checkRows(en.property, "en", { ...base, country: "SE", type: "house", use: "primary_home", ownership: "own", "landRegister.lgh": "1203" });
  assert.equal(house[2].value, "Not added");
  const business = checkRows(en.property, "en", { ...base, country: "SE", type: "business", use: "own_use", ownership: "rent", livingArea: "80", "landRegister.lgh": "1203" });
  assert.equal(business[2].value, "80 m² · LGH 1203"); // a business space the owners rent
});
