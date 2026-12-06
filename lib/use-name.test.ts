import { test } from "node:test";
import assert from "node:assert/strict";
import { en } from "./i18n/en.ts";
import { hr } from "./i18n/hr.ts";
import { nameOfUse, useHistoryText } from "./use-name.ts";

test("nameOfUse: land is leased out, a space or a berth rented out, a building keeps the general label", () => {
  assert.equal(nameOfUse(en.property, "long_term", "forest"), "Leased out");
  assert.equal(nameOfUse(en.property, "long_term", "garage"), "Rented out");
  assert.equal(nameOfUse(en.property, "long_term", "berth"), "Rented out");
  assert.equal(nameOfUse(en.property, "long_term", "apartment"), "Long-term rental");
  assert.equal(nameOfUse(hr.property, "long_term", "forest"), "U zakupu");
});

test("nameOfUse falls back to the general label", () => {
  assert.equal(nameOfUse(en.property, "long_term"), "Long-term rental");
  assert.equal(nameOfUse(en.property, "long_term", "land"), "Long-term rental");
  assert.equal(nameOfUse(en.property, "own_use", "berth"), "Our own use");
});

test("useHistoryText: each period in one line, the last one open", () => {
  const history = [
    { use: "primary_home" as const, valid_from: "2020-01-01" },
    { use: "long_term" as const, valid_from: "2024-03-15" },
  ];
  assert.equal(useHistoryText(en.property, "en", history, "apartment"), "Primary home Jan 2020 – Mar 2024 · Long-term rental since Mar 2024");
  assert.equal(useHistoryText(en.property, "en", [{ use: "long_term", valid_from: "2024-03-15" }], "garage"), "Rented out since Mar 2024");
  assert.equal(useHistoryText(en.property, "en", []), "");
});
