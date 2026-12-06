import assert from "node:assert/strict";
import test from "node:test";
import { byName, companyPath, isBareCompanyPage, isSettingsPage, isSlug, readAddress } from "./addresses.ts";

test("readAddress: a company's pages, a property's, and anything else", () => {
  assert.deepEqual(readAddress("/c/example-estate"), { slug: "example-estate", page: "/" });
  assert.deepEqual(readAddress("/c/example-estate/settings/members"), { slug: "example-estate", page: "/settings/members" });
  assert.deepEqual(readAddress("/properties/0b6f2a54-8c1e-4d1a-9c55-3f0e2d9a7b11/bills"), { propertyId: "0b6f2a54-8c1e-4d1a-9c55-3f0e2d9a7b11" });
  assert.equal(readAddress("/properties"), null);
  assert.equal(readAddress("/help"), null);
  assert.equal(readAddress("/c/Example Estate"), null); // a slug is lower case letters, digits and dashes
  assert.equal(readAddress("/company/example-estate"), null);
});

test("companyPath: Home is the bare address, other pages go under it", () => {
  assert.equal(companyPath({ slug: "example-estate" }), "/c/example-estate");
  assert.equal(companyPath({ slug: "example-estate" }, "/settings/members"), "/c/example-estate/settings/members");
});

test("isBareCompanyPage: a company's pages asked for without the company; not sign-in, a property or a file", () => {
  for (const page of ["/", "/help", "/properties", "/reminders/done", "/contractors", "/contractors/0b6f2a54-8c1e-4d1a-9c55-3f0e2d9a7b11", "/help/leases/add-lease"]) assert.equal(isBareCompanyPage(page), true, page);
  for (const other of ["/login", "/join/abc", "/no-access", "/properties/0b6f2a54-8c1e-4d1a-9c55-3f0e2d9a7b11", "/documents/1", "/logo", "/c/example-estate", "/settings", "/settings/companies"]) assert.equal(isBareCompanyPage(other), false, other);
});

test("isSettingsPage: Settings and its pages, one address for every company", () => {
  for (const page of ["/settings", "/settings/properties", "/settings/data/export"]) assert.equal(isSettingsPage(page), true, page);
  for (const other of ["/", "/settingsx", "/properties", "/c/example-estate/settings"]) assert.equal(isSettingsPage(other), false, other);
});

test("isSlug: a company's web name only", () => {
  assert.equal(isSlug("example-estate"), true);
  for (const other of [undefined, null, "", "Example Estate", "../x", "a".repeat(61)]) assert.equal(isSlug(other), false, String(other));
});

test("byName: alphabetically, a company without a name by the fallback, then by id", () => {
  const rows = [{ id: "2", name: "Example Estate" }, { id: "1", name: "Coastal Rentals" }, { id: "3", name: null }];
  assert.deepEqual([...rows].sort(byName("Adriatic")).map((r) => r.id), ["3", "1", "2"]);
});
