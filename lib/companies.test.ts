import { test } from "node:test";
import assert from "node:assert/strict";
import { companyChoices, matchCompanies, matchParts, sameCompanyName, websiteLabel, withAdded } from "./companies.ts";

test("websiteLabel: the host as shown, without www.", () => {
  assert.equal(websiteLabel("https://www.hep.hr/kucanstvo"), "hep.hr");
  assert.equal(websiteLabel("https://example.org"), "example.org");
});

const companies = [
  { id: "a", name: "Čistoća d.o.o.", category: "bills" },
  { id: "b", name: "Elektra Grad", category: "bills" },
  { id: "c", name: "Đurić Instalacije", category: "maintenance" },
  { id: "d", name: "Vodovod Grad", category: "bills" },
];

test("companyChoices: one group, the ones used on this property first, plus the one already picked", () => {
  assert.deepEqual(
    companyChoices(companies, "bills", new Set(["d"])).map((c) => [c.id, c.used]),
    [["d", true], ["a", false], ["b", false]],
  );
  // A maintenance company picked on a bill before it was moved to the other group stays there.
  assert.deepEqual(companyChoices(companies, "bills", new Set(), "c").map((c) => c.id), ["a", "b", "c", "d"]);
});

test("matchCompanies: every word typed, upper and lower case and accents alike", () => {
  const choices = companyChoices(companies, "bills", new Set(), "c");
  assert.deepEqual(matchCompanies(choices, "grad").map((c) => c.id), ["b", "d"]);
  assert.deepEqual(matchCompanies(choices, "cistoca").map((c) => c.id), ["a"]);
  assert.deepEqual(matchCompanies(choices, "duric").map((c) => c.id), ["c"]);
  assert.deepEqual(matchCompanies(choices, "grad vodo").map((c) => c.id), ["d"]);
  assert.deepEqual(matchCompanies(choices, "  ").map((c) => c.id), ["a", "b", "c", "d"]);
  assert.deepEqual(matchCompanies(choices, "plin"), []);
});

test("sameCompanyName: the duplicate warning, upper and lower case alike, not the company being renamed", () => {
  assert.equal(sameCompanyName(companies, "  elektra GRAD ")?.id, "b");
  assert.equal(sameCompanyName(companies, "Elektra Grad 2"), undefined);
  assert.equal(sameCompanyName(companies, "Elektra grad", "b"), undefined); // renaming Elektra Grad itself
  assert.equal(sameCompanyName(companies, "elektra grad", "a")?.id, "b"); // renaming another to its name
});

test("withAdded: a company added from the picker can be selected and found at once, once the page has it too", () => {
  const choices = companyChoices(companies, "bills", new Set());
  const added = { id: "n", name: "Plin Novi" };
  const now = withAdded(choices, [added]);
  assert.deepEqual(now.at(-1), { id: "n", name: "Plin Novi", used: false });
  assert.deepEqual(matchCompanies(now, "plin").map((c) => c.id), ["n"]);
  // After the page refreshes with it, it is listed once.
  const refreshed = companyChoices([...companies, { ...added, category: "bills" }], "bills", new Set());
  assert.equal(withAdded(refreshed, [added]).filter((c) => c.id === "n").length, 1);
});

test("matchParts: the words typed marked, accents and case aside, the name's own letters kept", () => {
  assert.deepEqual(matchParts("HEP Elektra d.o.o.", "hep"), [{ text: "HEP", match: true }, { text: " Elektra d.o.o.", match: false }]);
  assert.deepEqual(matchParts("Čistoća Split", "cistoca"), [{ text: "Čistoća", match: true }, { text: " Split", match: false }]);
  assert.deepEqual(matchParts("Plin Plin", "lin"), [{ text: "P", match: false }, { text: "lin", match: true }, { text: " P", match: false }, { text: "lin", match: true }]);
  assert.deepEqual(matchParts("Vodovod Pula", "pula vod"), [{ text: "Vod", match: true }, { text: "o", match: false }, { text: "vod", match: true }, { text: " ", match: false }, { text: "Pula", match: true }]);
  assert.deepEqual(matchParts("Đurđevac", ""), [{ text: "Đurđevac", match: false }]);
});
