import { test } from "node:test";
import assert from "node:assert/strict";
import { editRows } from "./edit-rows.ts";
import { en } from "./i18n/en.ts";

const base = { street: "Lipa 7", postalCode: "10000", city: "Zagreb", country: "HR", currency: "EUR", ownership: "own" };
const today = "2026-11-26";

test("editRows: a section per row, the use history under What and the loan under How you got it", () => {
  const rows = editRows(
    en.property,
    "en",
    { ...base, type: "apartment", livingArea: "54", purchaseYear: "2019", purchasePrice: "128000", payment: "loan", loanAmount: "90000", loanPayment: "450", loanStart: "2020-03-01", loanEnd: "2045-03-01" },
    [{ use: "primary_home", valid_from: "2019-05-01" }, { use: "long_term", valid_from: "2024-03-15" }],
    today,
  );
  assert.deepEqual(rows.map((r) => r.section), ["what", "where", "details", "acquired", "landRegister"]);
  assert.equal(rows[0].value, "Apartment · Long-term rental");
  assert.equal(rows[0].more, "Primary home May 2019 – Mar 2024 · Long-term rental since Mar 2024");
  assert.equal(rows[3].value, "2019 · €128,000 · Loan");
  assert.equal(rows[3].more, "Loan: €90,000 · €450 a month · Mar 2020 – Mar 2045");
  assert.equal(rows[4].empty, true);
});

test("editRows: a berth has no land register; one rented by the owners has no loan and no land register", () => {
  const berth = editRows(en.property, "en", { ...base, type: "berth", payment: "cash" }, [{ use: "own_use", valid_from: "2024-01-01" }], today);
  assert.deepEqual(berth.map((r) => r.section), ["what", "where", "details", "acquired"]);
  assert.equal(berth[3].more, undefined);
  const rented = editRows(en.property, "en", { ...base, type: "house", ownership: "rent", payment: "loan", loanAmount: "1000" }, [{ use: "primary_home", valid_from: "2024-01-01" }], today);
  assert.deepEqual(rented.map((r) => r.section), ["what", "where", "details", "acquired"]);
  assert.equal(rented[3].value, "We rent it");
  assert.equal(rented[3].more, undefined);
});

test("editRows: nothing for an unknown type", () => {
  assert.deepEqual(editRows(en.property, "en", { ...base, type: "land" }, [], today), []);
});

test("editRows: an extra has its Name first, then details, how you got it and the land register; no What or Where", () => {
  const rows = editRows(en.property, "en", { ...base, type: "parking", name: "Parking 1", spaceNumber: "P-14", payment: "cash" }, [{ use: "not_in_use", valid_from: "2026-01-01" }], today, true);
  assert.deepEqual(rows.map((r) => r.section), ["name", "details", "acquired", "landRegister"]);
  assert.deepEqual(rows[0], { section: "name", label: "Name", value: "Parking 1", empty: false });
  const unnamed = editRows(en.property, "en", { ...base, type: "garage", name: "" }, [], today, true);
  assert.equal(unnamed[0].empty, true);
});
