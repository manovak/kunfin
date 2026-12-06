import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTRIES, countryCurrency, countryName, countryOptions, groupByCountry, isCountry } from "./countries.ts";
import { isCurrency } from "./currency.ts";
import { buildingFields, landRegisterFields, landRegisterKey, streetTags } from "./land-register.ts";

test("COUNTRIES: the EU, the EEA, Switzerland, the UK and the Western Balkans, as in the database's check", () => {
  assert.equal(COUNTRIES.length, 38);
  assert.ok(["HR", "SE", "IS", "LI", "NO", "CH", "GB", "AL", "BA", "XK", "ME", "MK", "RS"].every((c) => isCountry(c)));
  assert.equal(isCountry("US"), false);
});

test("countryOptions: sorted by name in the viewer's language, with names in English and Croatian", () => {
  const en = countryOptions("en");
  const hr = countryOptions("hr");
  assert.equal(en.length, 38);
  assert.deepEqual(en.slice(0, 3).map(([, name]) => name), ["Albania", "Austria", "Belgium"]);
  assert.deepEqual(hr.slice(0, 3).map(([, name]) => name), ["Albanija", "Austrija", "Belgija"]);
  assert.equal(countryName("en", "BA"), "Bosnia and Herzegovina");
  assert.equal(countryName("hr", "HR"), "Hrvatska");
  assert.equal(countryName("hr", "XK"), "Kosovo");
  // Croatian sorting puts Č after C and Š after S.
  const hrNames = hr.map(([, name]) => name);
  assert.ok(hrNames.indexOf("Češka") > hrNames.indexOf("Crna Gora") && hrNames.indexOf("Švedska") > hrNames.indexOf("Srbija"));
});

test("landRegisterFields: Croatia's cadastre fields (its own columns), one reference field everywhere else", () => {
  assert.deepEqual(landRegisterFields("HR").map((f) => f.name), ["cadastralOffice", "cadastralBranch", "cadastralMunicipality", "cadastralParcelNumber"]);
  assert.deepEqual(landRegisterFields("SE").map((f) => [f.name, f.labels.en, f.labels.hr]), [["landRegister.reference", "Land register reference", "Zemljišnoknjižna oznaka"]]);
  assert.ok(landRegisterFields("HR").every((f) => f.labels.en && f.labels.hr));
});

test("landRegisterKey: only the keys of the fields defined there; Croatia's columns and anything else sent are not kept", () => {
  assert.equal(landRegisterKey("landRegister.reference"), "reference");
  assert.equal(landRegisterKey("landRegister.anything"), null);
  assert.equal(landRegisterKey("cadastralOffice"), null);
});

test("buildingFields: Sweden's LGH shows for an apartment or a home we rent, nowhere else", () => {
  assert.deepEqual(buildingFields("HR"), []);
  const [lgh] = buildingFields("SE");
  assert.equal(lgh.name, "landRegister.lgh");
  assert.deepEqual(
    [lgh.shows("apartment", "own"), lgh.shows("apartment", "rent"), lgh.shows("house", "rent"), lgh.shows("house", "own"), lgh.shows("garage", "own")],
    [true, true, true, false, false],
  );
  assert.ok(lgh.labels.en && lgh.labels.hr && lgh.invalid.en && lgh.invalid.hr);
  assert.equal(landRegisterKey("landRegister.lgh"), "lgh"); // saved with the land register
});

test("streetTags: LGH 1203 beside the street while its field applies and is filled in", () => {
  assert.deepEqual(streetTags("SE", "apartment", "own", { lgh: "1203", reference: "Södermalm 1:23" }), ["LGH 1203"]);
  assert.deepEqual(streetTags("SE", "house", "rent", { lgh: "1203" }), ["LGH 1203"]);
  assert.deepEqual(streetTags("SE", "house", "own", { lgh: "1203" }), []); // kept, but hidden
  assert.deepEqual(streetTags("HR", "apartment", "own", { lgh: "1203" }), []);
  assert.deepEqual(streetTags("SE", "apartment", "own", {}), []);
});

test("countryCurrency: each country's own currency, one of the currency list (the euro where it is used)", () => {
  assert.ok(COUNTRIES.every((country) => isCurrency(countryCurrency(country))));
  assert.deepEqual(["HR", "BG", "ME", "XK", "SE", "LI", "CH", "GB", "BA", "RS"].map((c) => countryCurrency(c as never)), [
    "EUR", "EUR", "EUR", "EUR", "SEK", "CHF", "CHF", "GBP", "BAM", "RSD",
  ]);
});

test("groupByCountry: countries A–Z in the viewer's language, items in the order given", () => {
  const items = [
    { street: "Storgatan 12", country: "SE" },
    { street: "Ilica 120", country: "HR" },
    { street: "Prešernova 5", country: "SI" },
    { street: "Trg Slobode 3", country: "HR" },
  ];
  const en = groupByCountry(items, "en");
  assert.deepEqual(en.map((g) => g.name), ["Croatia", "Slovenia", "Sweden"]);
  assert.deepEqual(en[0].items.map((i) => i.street), ["Ilica 120", "Trg Slobode 3"]);
  // Croatian: Š after S, so Švedska comes last.
  assert.deepEqual(groupByCountry(items, "hr").map((g) => g.name), ["Hrvatska", "Slovenija", "Švedska"]);
});
