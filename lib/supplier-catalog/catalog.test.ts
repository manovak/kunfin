import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWebsite } from "../validate.ts";
import { filterRows, suggestions } from "../supplier-directory.ts";
import { CATALOG_KINDS, CATALOGS, directoryRows, findCatalogEntry, linkedEntry, linkOptions, pickList, yourRegions } from "./index.ts";

test("every list: keys and names once each, known kinds and regions, websites as a supplier's own would be saved", () => {
  for (const [country, catalog] of Object.entries(CATALOGS)) {
    const keys = catalog.entries.map((e) => e.key);
    assert.equal(new Set(keys).size, keys.length, `${country}: a key twice`);
    const names = catalog.entries.map((e) => e.name.toLocaleLowerCase());
    assert.equal(new Set(names).size, names.length, `${country}: a name twice`);
    for (const e of catalog.entries) {
      assert.match(e.key, /^[a-z0-9-]{1,80}$/, e.key);
      assert.ok(e.name.length <= 100, e.key);
      assert.ok(e.kinds.length > 0 && e.kinds.every((k) => CATALOG_KINDS.includes(k)), e.key);
      assert.ok(e.regions.every((r) => r in catalog.regions), e.key);
      if (e.website) assert.equal(parseWebsite(e.website), e.website, e.key);
    }
  }
});

test("findCatalogEntry: only a key that is in a list", () => {
  assert.equal(findCatalogEntry("HR:hep-elektra")?.entry.name, "HEP Elektra d.o.o.");
  assert.equal(findCatalogEntry("HR:nobody"), null);
  assert.equal(findCatalogEntry("SE:hep-elektra"), null); // no Swedish list yet
  assert.equal(findCatalogEntry("XX:hep-elektra"), null);
  assert.equal(findCatalogEntry("HR:hep-elektra:x"), null);
  assert.equal(findCatalogEntry("hep-elektra"), null);
});

test("yourRegions: Croatian counties from postal codes (10… is Zagreb city and county), else from the town", () => {
  const hr = CATALOGS.HR!;
  const at = (postal_code: string | null, city: string | null = null) => ({ postal_code, city });
  assert.deepEqual(yourRegions(hr, [at("52440"), at("10000"), at(null), at("52100"), at("99999")]), ["18", "21", "01"]);
  assert.deepEqual(yourRegions(hr, [at("HR-21000")]), ["17"]);
  assert.deepEqual(yourRegions(hr, [at(null, "Zagreb"), at("", " Poreč "), at(null, "DJAKOVO"), at(null, "Đakovo"), at(null, "Kukci")]), ["21", "18", "14"]);
  assert.deepEqual(yourRegions(hr, [at("31000", "Split")]), ["14"]); // the postal code first
});

test("directoryRows and filterRows: alphabetical, yours by key or name; a region keeps the nationwide ones", () => {
  const rows = directoryRows("HR", [{ name: "hep elektra d.o.o. ", catalog_key: null }, { name: "Mine", catalog_key: "HR:unikom" }], "Nationwide");
  const names = rows.map((r) => r.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "hr")));
  assert.ok(rows.find((r) => r.catalogKey === "HR:hep-elektra")?.yours);
  assert.ok(rows.find((r) => r.catalogKey === "HR:unikom")?.yours);
  assert.ok(!rows.find((r) => r.catalogKey === "HR:a1")?.yours);
  assert.equal(rows.find((r) => r.catalogKey === "HR:a1")?.regionNames, "Nationwide");
  const istria = filterRows(rows, "water", "18", "");
  assert.ok(istria.some((r) => r.name === "Istarski vodovod d.o.o. Buzet"));
  assert.ok(istria.every((r) => r.kinds.includes("water") && (r.regions.length === 0 || r.regions.includes("18"))));
  assert.deepEqual(filterRows(rows, "", "", "cistoca split").map((r) => r.name), ["Čistoća d.o.o. Split"]);
});

test("pickList and suggestions: yours left out; the bill's kind in the property's county, else nationwide; none without a kind", () => {
  const kinds = { electricity: "Electricity", gas: "Gas", water: "Water", trash: "Waste", heating: "Heating", internet: "Internet", insurance: "Insurance", hoa: "Building manager", tax: "Taxes" };
  const list = pickList("HR", { postal_code: "52440", city: null }, [{ name: "Vodovod Pula d.o.o.", catalog_key: null }], { nationwide: "Nationwide", kinds, country: "Croatia" });
  assert.ok(list);
  assert.deepEqual(list.regions, ["18"]);
  assert.ok(!list.rows.some((r) => r.name === "Vodovod Pula d.o.o."));
  assert.equal(list.rows.find((r) => r.name === "Istarski vodovod d.o.o. Buzet")?.note, "Water · Istarska");
  const water = suggestions(list, "water").map((r) => r.name);
  assert.ok(water.includes("Istarski vodovod d.o.o. Buzet") && water.length <= 5);
  assert.ok(suggestions(list, "water").every((r) => r.regions.includes("18")));
  assert.ok(suggestions(list, "electricity").every((r) => r.regions.length === 0 && r.kinds.includes("electricity")));
  assert.deepEqual(suggestions(list, null), []);
  assert.equal(pickList("SE", { postal_code: null, city: null }, [], { nationwide: "", kinds, country: "Sweden" }), null);
});

test("linkedEntry: by catalog key, else by the same name; linkOptions: every entry once, alphabetically", () => {
  assert.equal(linkedEntry({ name: "Porezna Uprava - Poreč", catalog_key: "HR:porezna-uprava" })?.entry.name, "Porezna uprava");
  assert.equal(linkedEntry({ name: " allianz hrvatska d.d.", catalog_key: null })?.catalogKey, "HR:allianz");
  assert.equal(linkedEntry({ name: "Grad Poreč", catalog_key: null }), null);
  assert.equal(linkedEntry({ name: "Grad Poreč", catalog_key: "HR:gone" }), null); // an entry since removed from the list
  const options = linkOptions();
  assert.equal(options.length, CATALOGS.HR!.entries.length);
  assert.ok(options.some(([key, name]) => key === "HR:porezna-uprava" && name === "Porezna uprava"));
  assert.deepEqual(options.map(([, name]) => name), [...options.map(([, name]) => name)].sort((a, b) => a.localeCompare(b, "hr")));
});
