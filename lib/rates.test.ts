import assert from "node:assert/strict";
import test from "node:test";
import { convert, FIXED_RATES, parseCurrencyApi, parseFrankfurter, sumIn, type Rates } from "./rates.ts";

const rates: Rates = { ...FIXED_RATES, SEK: 11, GBP: 0.8 };

test("parseFrankfurter: the ECB currencies with a usable rate, nothing else", () => {
  const answer = { amount: 1.0, base: "EUR", date: "2026-11-12", rates: { SEK: 11.0628, GBP: 0.83595, USD: 1.16, CZK: 0, DKK: -7.4, HUF: "364.98", NOK: null } };
  assert.deepEqual(parseFrankfurter(answer), { GBP: 0.83595, SEK: 11.0628 }); // not ours (USD), zero, negative, text and null are dropped
  assert.deepEqual(parseFrankfurter({ base: "USD", rates: { SEK: 9.5 } }), {}); // rates of another base aren't per euro
  for (const broken of [null, "down for maintenance", [], { base: "EUR" }, { base: "EUR", rates: "none" }]) assert.deepEqual(parseFrankfurter(broken), {});
});

test("parseCurrencyApi: ALL, MKD and RSD per euro, from its lower-case codes", () => {
  const answer = { date: "2026-11-12", eur: { all: 90.61626026, mkd: 61.54834485, rsd: 117.59168655, sek: 11.06, btc: 0.00001 } };
  assert.deepEqual(parseCurrencyApi(answer), { ALL: 90.61626026, MKD: 61.54834485, RSD: 117.59168655 }); // SEK comes from the ECB
  assert.deepEqual(parseCurrencyApi({ eur: { all: Infinity, mkd: NaN } }), {});
  assert.deepEqual(parseCurrencyApi({ usd: { rsd: 100 } }), {});
});

test("convert: through the euro, not rounded; the same currency untouched; null without a rate", () => {
  assert.equal(convert(110000, "SEK", "EUR", rates), 10000); // kr 1,100 is €100
  assert.equal(convert(10000, "EUR", "SEK", rates), 110000);
  assert.equal(convert(110000, "SEK", "GBP", rates), 8000); // kr 1,100 → €100 → £80
  assert.equal(convert(195583, "BAM", "EUR", rates), 100000); // the mark's fixed rate
  assert.equal(convert(12345, "RSD", "RSD", {}), 12345); // nothing to convert, no rate needed
  assert.equal(convert(100, "SEK", "EUR", rates), 100 / 11); // a total rounds, not each amount
  assert.equal(convert(100, "RSD", "EUR", rates), null);
  assert.equal(convert(100, "EUR", "RSD", rates), null);
});

test("sumIn: one total rounded once; ≈ only when something was converted", () => {
  const amounts = [
    { cents: 100000, currency: "EUR" },
    { cents: 5, currency: "SEK" }, // 0.4545… cents each: rounded one by one they would vanish
    { cents: 5, currency: "SEK" },
    { cents: 5, currency: "SEK" },
  ];
  assert.deepEqual(sumIn(amounts, "EUR", rates), { cents: 100001, approx: true, missing: [] });
  assert.deepEqual(sumIn([{ cents: 100000, currency: "EUR" }], "EUR", rates), { cents: 100000, approx: false, missing: [] });
  assert.deepEqual(sumIn([{ cents: 100000, currency: "EUR" }, { cents: 0, currency: "SEK" }], "EUR", rates), { cents: 100000, approx: false, missing: [] });
  assert.deepEqual(sumIn([{ cents: -110000, currency: "SEK" }, { cents: 2500, currency: "EUR" }], "EUR", rates), { cents: -7500, approx: true, missing: [] }); // a loss
});

test("sumIn: a currency without a rate is left out and named, never counted as the target currency", () => {
  const amounts = [
    { cents: 100000, currency: "EUR" },
    { cents: 5000000, currency: "RSD" },
    { cents: 30000, currency: "RSD" },
    { cents: 0, currency: "MKD" }, // nothing to leave out
  ];
  assert.deepEqual(sumIn(amounts, "EUR", rates), { cents: 100000, approx: false, missing: ["RSD"] });
  // Showing amounts in a currency without a rate: only amounts already in it count.
  assert.deepEqual(sumIn(amounts, "RSD", rates), { cents: 5030000, approx: false, missing: ["EUR"] });
});
