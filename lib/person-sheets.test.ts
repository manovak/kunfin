import { test } from "node:test";
import assert from "node:assert/strict";
import { personSheets, type PersonTexts } from "./person-sheets.ts";

const columns = { field: "Field", value: "Value", firstName: "First name", lastName: "Last name", phone: "Phone", email: "Email", oib: "OIB", added: "Added", cleared: "Cleared", property: "Property", city: "City", from: "From", to: "To", rent: "Rent", currency: "Currency", month: "Month", receivedOn: "Received on", utility: "Utility", amount: "Amount", name: "Name" };
const t: PersonTexts = { title: "About {name}, on {date}", note: "", details: "Details", leases: "Leases", rent: "Rent", bills: "Tenant bills", documents: "Documents", columns };
const person = {
  name: "Marija Kovač", firstName: "Marija", lastName: "Kovač", phone: null, email: "marija@example.com", oib: "12345678903", added: "2022-05-14", cleared: null,
  leases: [{ property: "Gundulićeva 12", city: "Split", from: "2024-09-01", to: null, current: true, rentCents: 72000, currency: "EUR", payments: [{ month: "2024-09-01", paidOn: "2024-09-03" }] }],
  bills: [{ property: "Gundulićeva 12", utility: "Water", month: "2024-10-01", cents: 2150, currency: "EUR" }],
  documents: [{ name: "Lease contract 2024.pdf", property: "Gundulićeva 12", added: "2024-08-30" }],
};

test("personSheets: details, leases, rent, tenant bills and documents; dates and money as values, empty fields left empty", () => {
  const sheets = personSheets(person, "23.11.2026", t);
  assert.deepEqual(sheets.map((s) => s.name), ["Details", "Leases", "Rent", "Tenant bills", "Documents"]);
  const details = sheets[0].rows.map((r) => r.cells);
  assert.deepEqual(details[0], ["About Marija Kovač, on 23.11.2026"]);
  assert.deepEqual(details.slice(4), [["First name", "Marija"], ["Last name", "Kovač"], ["Phone", null], ["Email", "marija@example.com"], ["OIB", "12345678903"], ["Added", { date: "2022-05-14" }]]); // not cleared: no row
  assert.deepEqual(sheets[1].rows[1].cells, ["Gundulićeva 12", "Split", { date: "2024-09-01" }, null, { cents: 72000 }, "EUR"]);
  assert.deepEqual(sheets[2].rows[1].cells, ["Gundulićeva 12", { date: "2024-09-01" }, { date: "2024-09-03" }]);
  assert.deepEqual(sheets[3].rows[1].cells, ["Gundulićeva 12", "Water", { date: "2024-10-01" }, { cents: 2150 }, "EUR"]);
  const cleared = personSheets({ ...person, cleared: "2026-01-10" }, "23.11.2026", t)[0].rows.at(-1)?.cells;
  assert.deepEqual(cleared, ["Cleared", { date: "2026-01-10" }]);
});
