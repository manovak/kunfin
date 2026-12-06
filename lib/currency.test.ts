import { test } from "node:test";
import assert from "node:assert/strict";
import { CURRENCIES, currencyOptions, currencySymbol, isCurrency } from "./currency.ts";
import { formatMoney, formatMoneyWhole } from "./i18n/locale.ts";

test("the currencies: EUR first, then the rest of the EU, EEA, Switzerland, the UK and the Western Balkans", () => {
  assert.deepEqual(CURRENCIES, ["EUR", "ALL", "BAM", "GBP", "CZK", "DKK", "HUF", "ISK", "MKD", "NOK", "PLN", "RON", "RSD", "SEK", "CHF"]);
  assert.equal(isCurrency("SEK"), true);
  assert.equal(isCurrency("USD"), false);
  assert.equal(isCurrency(undefined), false);
});

test("currencyOptions: EUR first, then by the name shown in the viewer's language", () => {
  const en = currencyOptions("en");
  assert.equal(en.length, 15);
  assert.deepEqual(en[0], ["EUR", "Euro (EUR)"]);
  const names = en.slice(1).map(([, label]) => label);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en")));
  assert.ok(en.some(([code, label]) => code === "SEK" && label === "Swedish Krona (SEK)"));
  assert.equal(currencyOptions("hr")[0][0], "EUR");
});

test("currencySymbol: the local symbol, or the code where there is none", () => {
  assert.equal(currencySymbol("en", "EUR"), "€");
  assert.equal(currencySymbol("hr", "SEK"), "kr");
  assert.equal(currencySymbol("en", "GBP"), "£");
  assert.equal(currencySymbol("en", "RSD"), "RSD");
  assert.equal(currencySymbol("hr", "ALL"), "ALL");
  assert.equal(currencySymbol("en", "MKD"), "MKD");
});

test("money shows in the property's currency with its local symbol, in the app language's format", () => {
  assert.match(formatMoney("en", 1200000, "SEK"), /^kr\s12,000\.00$/); // a no-break space after the symbol
  assert.match(formatMoney("hr", 1200000, "SEK"), /^12\.000,00\skr$/);
  assert.equal(formatMoney("en", 50000, "EUR"), "€500.00");
  assert.equal(formatMoneyWhole("en", 95000, "GBP"), "£950");
});
