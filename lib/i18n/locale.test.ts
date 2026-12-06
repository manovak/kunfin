import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCents } from "../validate.ts";
import { formatAmountInput, formatDate, formatMoney, formatMoneyWhole, formatPercent, formatShortMonth, formatSize, formatWeekday, hourNow, isLocale, isTimeZone, monthNames, parseDate, pickLocale, plural, setTimeZone, todayIso, weekdayNames } from "./locale.ts";

test("formatShortMonth: a date's month and year, short", () => {
  assert.equal(formatShortMonth("en", "2020-09-15"), "Sep 2020");
  assert.equal(formatShortMonth("hr", "2020-09-15"), `${monthNames("hr")[8]} 2020`);
});

test("monthNames: English short months are three letters, Croatian as Intl gives them", () => {
  const en = monthNames("en");
  assert.equal(en[8], "Sep");
  assert.ok(en.every((name) => name.length === 3));
  assert.equal(monthNames("hr").length, 12);
});

test("formatAmountInput gives a form value that parseCents reads back", () => {
  assert.equal(formatAmountInput("hr", 65050), "650,50");
  assert.equal(formatAmountInput("en", 110000), "1100");
  for (const cents of [1, 99, 65005, 110000, 1234567]) {
    assert.equal(parseCents(formatAmountInput("hr", cents)), cents);
    assert.equal(parseCents(formatAmountInput("en", cents)), cents);
  }
});

test("todayIso uses the owners' time zone, not UTC", () => {
  assert.equal(todayIso(new Date("2026-10-18T23:30:00Z")), "2026-10-19"); // 01:30 in Sweden/Croatia
  assert.equal(todayIso(new Date("2026-01-15T12:00:00Z")), "2026-01-15");
});

test("todayIso and hourNow follow the app's time zone once an owner picks one", () => {
  const evening = new Date("2026-03-01T16:30:00Z"); // 17:30 in Stockholm, 01:30 the next day in Tokyo
  assert.equal(todayIso(evening, "Asia/Tokyo"), "2026-03-02");
  assert.equal(todayIso(evening, "America/Los_Angeles"), "2026-03-01");
  assert.equal(hourNow(evening, "Asia/Tokyo"), 1);
  setTimeZone("Asia/Tokyo");
  assert.equal(todayIso(evening), "2026-03-02");
  setTimeZone("Not/AZone"); // anything unknown goes back to the default
  assert.equal(todayIso(evening), "2026-03-01");
  assert.equal(isTimeZone("Europe/Zagreb"), true);
  assert.equal(isTimeZone(""), false);
});

test("formatPercent shows one decimal in each language's style", () => {
  assert.equal(formatPercent("en", 0.0321), "3.2%");
  assert.equal(formatPercent("hr", 0.0321).replace(/\s/g, " "), "3,2 %");
  assert.equal(formatPercent("en", -0.005), "-0.5%");
});

test("formatMoneyWhole rounds to whole euros", () => {
  assert.equal(formatMoneyWhole("en", 902049, "EUR"), "€9,020");
  assert.equal(formatMoneyWhole("en", 902050, "EUR"), "€9,021");
  assert.match(formatMoneyWhole("hr", -988156, "EUR"), /^[-−]9\.882\s€$/); // Croatian uses a real minus sign
});

test("formatDate and formatMoney follow the language", () => {
  assert.equal(formatDate("en", "2026-06-01"), "01.06.2026");
  assert.equal(formatDate("hr", "2026-12-20"), "20.12.2026");
  assert.match(formatMoney("hr", 110050, "EUR"), /^1\.100,50\s€$/);
  assert.equal(formatMoney("en", 110050, "EUR"), "€1,100.50");
});

test("parseDate reads dates written as in Croatia and refuses ones that don't exist", () => {
  assert.equal(parseDate("20.10.2026"), "2026-10-20");
  assert.equal(parseDate(" 1.2.2026. "), "2026-02-01");
  assert.equal(parseDate("29.02.2028"), "2028-02-29");
  for (const text of ["", "29.02.2027", "31.04.2026", "2026-10-20", "10/20/2026", "20.10.26", "0.1.2026"]) assert.equal(parseDate(text), null);
  assert.equal(parseDate(formatDate("en", "2026-12-20")), "2026-12-20");
});

test("weekdayNames start on Monday", () => {
  assert.equal(weekdayNames("en")[0], "Mon");
  assert.equal(weekdayNames("hr").length, 7);
});

test("plural picks the counted form for each language", () => {
  const forms = { one: "{n} stvar", few: "{n} stvari (few)", other: "{n} stvari" };
  assert.deepEqual([1, 3, 5, 12, 21, 22].map((n) => plural("hr", n, forms)), ["1 stvar", "3 stvari (few)", "5 stvari", "12 stvari", "21 stvar", "22 stvari (few)"]);
  assert.deepEqual([1, 2].map((n) => plural("en", n, forms)), ["1 stvar", "2 stvari"]);
});

test("formatWeekday and hourNow", () => {
  assert.equal(formatWeekday("en", "2026-10-20"), "Tuesday");
  assert.equal(formatWeekday("hr", "2026-10-20"), "utorak");
  assert.equal(hourNow(new Date("2026-07-01T10:30:00Z")), 12); // summer time in Stockholm
  assert.equal(hourNow(new Date("2026-12-01T23:30:00Z")), 0);
});

test("pickLocale takes the first supported browser language", () => {
  assert.equal(pickLocale("hr-HR,hr;q=0.9,en-US;q=0.8"), "hr");
  assert.equal(pickLocale("de-DE,en;q=0.7,hr;q=0.5"), "en");
  assert.equal(pickLocale("fr"), "en");
  assert.equal(pickLocale(""), "en");
  assert.equal(pickLocale(null), "en");
});

test("isLocale accepts only en and hr", () => {
  assert.ok(isLocale("hr"));
  assert.ok(isLocale("en"));
  assert.ok(!isLocale("HR"));
  assert.ok(!isLocale(undefined));
});

test("formatSize: KB, MB or GB, one decimal below 10", () => {
  assert.equal(formatSize("en", 620_400_000), "620 MB");
  assert.equal(formatSize("en", 1_240_000_000), "1.2 GB");
  assert.equal(formatSize("hr", 1_240_000_000), "1,2 GB");
  assert.equal(formatSize("en", 38_000_000), "38 MB");
  assert.equal(formatSize("en", 4_500), "4.5 KB");
  assert.equal(formatSize("en", 0), "0 KB");
});
