import { test } from "node:test";
import assert from "node:assert/strict";
import { propertyFormValues, type Property } from "./property-values.ts";
import { parseProperty } from "./validate.ts";

// A saved property with nothing optional filled (fake data).
const saved: Property = {
  id: "00000000-0000-4000-8000-000000000001", organization_id: "00000000-0000-4000-8000-000000000002", created_at: "2026-11-25T10:00:00Z",
  archived_at: null, street: "Ilica 1", postal_code: null, city: "Zagreb", country: "HR", currency: "EUR", type: "garage", ownership: "own",
  payment: "cash", payment_note: null, housing: null, land_register: {}, floor: null, building_floors: null, living_area: null,
  rooms: null, year_built: null, plot_area: null, space_number: null, berth_length: null, berth_width: null, setup_hidden_at: null,
  name: null, main_property_id: null, sold_on: null, sale_price_cents: null,
  purchase_year: null, purchase_price_cents: null, own_funds_cents: null, loan_amount_cents: null, loan_payment_cents: null, loan_start: null,
  loan_end: null, cadastral_office: null, cadastral_branch: null, cadastral_municipality: null, cadastral_parcel_number: null, photo_path: null,
  photo_x: null, photo_y: null, photo_zoom: null,
};

// Edit sends back what it was given: a space's number and area, a berth's number and size, in either language's format.
const roundTrip = (property: Property, locale: "en" | "hr") => {
  const parsed = parseProperty(new Map(Object.entries(propertyFormValues(property, locale))));
  assert.ok(parsed.ok, JSON.stringify(parsed));
  return parsed.value;
};

test("propertyFormValues → parseProperty: a garage keeps its number and area", () => {
  for (const locale of ["en", "hr"] as const) {
    const value = roundTrip({ ...saved, space_number: "P-14", living_area: 18.5 }, locale);
    assert.equal(value.space_number, "P-14");
    assert.equal(value.living_area, 18.5);
  }
});

test("propertyFormValues → parseProperty: a berth keeps its number, length and width", () => {
  for (const locale of ["en", "hr"] as const) {
    const value = roundTrip({ ...saved, type: "berth", space_number: "B-3", berth_length: 10, berth_width: 3.55 }, locale);
    assert.deepEqual([value.space_number, value.berth_length, value.berth_width], ["B-3", 10, 3.55]);
  }
});
