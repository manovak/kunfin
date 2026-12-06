import { test } from "node:test";
import assert from "node:assert/strict";
import { SECTION_COLUMNS, parseSection, sameKindTypes, sectionsFor } from "./property-sections.ts";

const make = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};

test("sameKindTypes: a type changes only within its kind", () => {
  assert.deepEqual(sameKindTypes("house"), ["apartment", "house"]);
  assert.deepEqual(sameKindTypes("forest"), ["agricultural_plot", "forest"]);
  assert.deepEqual(sameKindTypes("parking"), ["garage", "parking"]);
  assert.deepEqual(sameKindTypes("business"), ["business"]);
  assert.deepEqual(sameKindTypes("berth"), ["berth"]);
});

test("sectionsFor: no land register for a berth", () => {
  assert.ok(!sectionsFor("berth").includes("landRegister"));
  assert.ok(sectionsFor("house").includes("landRegister"));
});

test("sectionsFor: an extra has its name and no What or Where; no one else has a name", () => {
  assert.deepEqual(sectionsFor("parking", true), ["name", "details", "acquired", "landRegister"]);
  assert.deepEqual(sectionsFor("parking"), ["what", "where", "details", "acquired", "landRegister"]);
  assert.ok(!sectionsFor("house").includes("name"));
});

test("name: trimmed, needed, at most 100 characters, and nothing else written", () => {
  const ok = parseSection("name", make({ name: "  Parking 1 ", street: "", type: "house" }));
  assert.deepEqual(ok, { value: { name: "Parking 1" }, errors: {} });
  assert.deepEqual(Object.keys(ok.value), [...SECTION_COLUMNS.name]);
  assert.equal(parseSection("name", make({ name: " " })).errors.name, "required");
  assert.equal(parseSection("name", make({ name: "x".repeat(101) })).errors.name, "tooLong");
  assert.deepEqual(parseSection("name", make({ name: "x".repeat(100) })).errors, {});
});

test("where: only the where columns, and a street is needed", () => {
  const ok = parseSection("where", make({ street: "Main 1", city: "Split", country: "HR", type: "garage", livingArea: "50" }));
  assert.deepEqual(Object.keys(ok.value).sort(), ["city", "country", "postal_code", "street"]);
  assert.deepEqual(ok.errors, {});
  assert.ok(!("currency" in ok.value));
  const bad = parseSection("where", make({ street: "", city: "Split", country: "HR" }));
  assert.equal(bad.errors.street, "required");
});

test("details: a berth's length, and 0,001 is refused", () => {
  const ok = parseSection("details", make({ berthLength: "10" }));
  assert.equal(ok.value.berth_length, 10);
  assert.deepEqual(ok.errors, {});
  assert.equal(parseSection("details", make({ spaceNumber: "P-14", type: "garage" })).value.space_number, "P-14");
  assert.equal(parseSection("details", make({ berthLength: "0,001" })).errors.berthLength, "invalidNumber");
});

test("details: Sweden's LGH writes the land register, and none sent leaves it alone", () => {
  const lgh = parseSection("details", make({ livingArea: "50", "landRegister.lgh": "1203", "landRegister.reference": "A 1" }));
  assert.deepEqual(lgh.errors, {});
  assert.deepEqual(lgh.value.land_register, { lgh: "1203", reference: "A 1" });
  assert.equal(parseSection("details", make({ "landRegister.lgh": "12" })).errors["landRegister.lgh"], "invalidFormat");
  assert.ok(!("land_register" in parseSection("details", make({ livingArea: "50" })).value));
});

test("land register keys: each section changes only the keys it sent", () => {
  const saved = { lgh: "1203", reference: "A 1" };
  assert.deepEqual(parseSection("details", make({ "landRegister.lgh": "4501" }), saved).value.land_register, { lgh: "4501", reference: "A 1" });
  assert.deepEqual(parseSection("landRegister", make({ "landRegister.reference": "B 2" }), saved).value.land_register, { lgh: "1203", reference: "B 2" });
  assert.deepEqual(parseSection("landRegister", make({ "landRegister.reference": "" }), saved).value.land_register, { lgh: "1203" });
  assert.ok(!("land_register" in parseSection("landRegister", make({ cadastralOffice: "Split" }), saved).value));
});

test("acquired: a loan, and rent clears the payment, keeps the purchase", () => {
  const loan = parseSection("acquired", make({ ownership: "own", payment: "loan", loanAmount: "1000", purchasePrice: "5000" }));
  assert.deepEqual(loan.errors, {});
  assert.equal(loan.value.loan_amount_cents, 100000);
  assert.equal(loan.value.payment, "loan");
  assert.deepEqual(Object.keys(loan.value).sort(), [...SECTION_COLUMNS.acquired].sort());
  const rent = parseSection("acquired", make({ ownership: "rent", payment: "cash", purchasePrice: "5000" }));
  assert.equal(rent.value.payment, null);
  assert.equal(rent.value.purchase_price_cents, 500000);
  // How it was paid is optional: none picked saves none.
  const unpaid = parseSection("acquired", make({ ownership: "own" }));
  assert.deepEqual([unpaid.errors, unpaid.value.payment], [{}, null]);
});

test("landRegister: cadastral columns and other countries' keys", () => {
  const r = parseSection("landRegister", make({ cadastralOffice: "Split", "landRegister.lgh": "1234" }));
  assert.deepEqual(r.errors, {});
  assert.equal(r.value.cadastral_office, "Split");
  assert.deepEqual(r.value.land_register, { lgh: "1234" });
  assert.equal(parseSection("landRegister", make({ "landRegister.lgh": "12" })).errors["landRegister.lgh"], "invalidFormat");
  assert.deepEqual(Object.keys(r.value).sort(), [...SECTION_COLUMNS.landRegister].sort());
});

test("what: the type stays within its kind", () => {
  assert.deepEqual(parseSection("what", make({ type: "house", savedType: "apartment" })), { value: { type: "house" }, errors: {} });
  assert.equal(parseSection("what", make({ type: "garage", savedType: "apartment" })).errors.type, "required");
  assert.equal(parseSection("what", make({ type: "nonsense", savedType: "apartment" })).errors.type, "required");
});
