import { test } from "node:test";
import assert from "node:assert/strict";
import { contractReminder, currentProviderLine, providerMonths, providerOn, providerRows, providerSpans, providersInYear, yearProviderLine } from "./providers.ts";

// HEP from January 2020, E.ON from April 2026 (as the backlog's example).
const hep = { id: "1", valid_from: "2020-01-01", name: "HEP Opskrba" };
const eon = { id: "2", valid_from: "2026-04-01", name: "E.ON" };
const periods = [eon, hep]; // any order
const name = (p: { name: string | null }) => p.name;
const month = (iso: string) => ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(iso.slice(5, 7)) - 1];
const t = { until: "{name} until {month}", from: "{name} from {month}", between: "{name} {from}–{to}" };

test("providerSpans: each period until the month before the next one, the last one running on", () => {
  assert.deepEqual(
    providerSpans(periods).map((p) => [p.id, p.valid_from, p.until]),
    [["1", "2020-01-01", "2026-03-01"], ["2", "2026-04-01", null]],
  );
});

test("providerOn: the one started by then; the first also covers the time before it", () => {
  assert.equal(providerOn(periods, "2026-03-31")?.id, "1");
  assert.equal(providerOn(periods, "2026-04-01")?.id, "2");
  assert.equal(providerOn(periods, "2015-06-01")?.id, "1");
  assert.equal(providerOn([], "2026-04-01"), null);
});

test("providersInYear and the year's line: one name, or both when it changed that year", () => {
  assert.deepEqual(providersInYear(periods, "2025").map((p) => p.id), ["1"]);
  assert.deepEqual(providersInYear(periods, "2026").map((p) => p.id), ["1", "2"]);
  assert.deepEqual(providersInYear(periods, "2027").map((p) => p.id), ["2"]);
  assert.deepEqual(providersInYear(periods, "2010").map((p) => p.id), ["1"]); // before the first: the first
  assert.equal(yearProviderLine(periods, "2025", name, month, t), "HEP Opskrba");
  assert.equal(yearProviderLine(periods, "2026", name, month, t), "HEP Opskrba until Mar · E.ON from Apr");
  assert.equal(yearProviderLine(periods, "2027", name, month, t), "E.ON");
  // One in between, and one without a company.
  const three = [hep, { id: "3", valid_from: "2026-04-01", name: null }, { id: "4", valid_from: "2026-07-01", name: "Elektra" }];
  assert.equal(yearProviderLine(three, "2026", name, month, t), "HEP Opskrba until Mar · — Apr–Jun · Elektra from Jul");
  assert.equal(yearProviderLine([], "2026", name, month, t), null);
});

test("currentProviderLine: today's provider, and the next one when a change is ahead", () => {
  assert.equal(currentProviderLine(periods, "2026-02-10", name, (iso) => `${month(iso)} ${iso.slice(0, 4)}`, t.from), "HEP Opskrba · E.ON from Apr 2026");
  assert.equal(currentProviderLine(periods, "2026-05-10", name, month, t.from), "E.ON");
  assert.equal(currentProviderLine([], "2026-05-10", name, month, t.from), null);
});

test("providerRows: the Provider section's rows, with when each ran and its fields to correct", () => {
  const rows = providerRows(
    [
      { id: "2", valid_from: "2026-04-01", company_id: null, customer_number: "77", contract_ends_on: "2027-03-31", notice_days: 30, company: null },
      { id: "1", valid_from: "2020-01-01", company_id: "c1", customer_number: null, contract_ends_on: null, notice_days: null, company: { name: "HEP Opskrba" } },
    ],
    (iso) => `${month(iso)} ${iso.slice(0, 4)}`,
    { noCompany: "Not set", since: "from {month}", range: "{from} – {to}" },
  );
  assert.deepEqual(rows, [
    { id: "1", name: "HEP Opskrba", when: "Jan 2020 – Mar 2026", initial: { companyId: "c1", customerNumber: "", contractEndsOn: "", noticeDays: "" }, first: true },
    { id: "2", name: "Not set", when: "from Apr 2026", initial: { companyId: "", customerNumber: "77", contractEndsOn: "2027-03-31", noticeDays: "30" }, first: false },
  ]);
});

test("contractReminder: the latest provider's contract end minus its notice; none once stopped, cleared or replaced", () => {
  const ending = { id: "2", valid_from: "2026-04-01", contract_ends_on: "2027-03-31", notice_days: 30 };
  const first = { id: "1", valid_from: "2020-01-01", contract_ends_on: "2026-03-31", notice_days: 60 };
  assert.deepEqual(contractReminder([ending, first], false), { provider: ending, dueOn: "2027-03-01" });
  assert.equal(contractReminder([first, { ...ending, notice_days: null }], false)?.dueOn, "2027-03-31"); // no notice: the end itself
  assert.equal(contractReminder([first, ending], true), null); // stopped tracking, or the cost's last month set
  assert.equal(contractReminder([first, { ...ending, contract_ends_on: null, notice_days: null }], false), null); // cleared
  // A new provider without a contract: the earlier one's contract no longer reminds.
  assert.equal(contractReminder([first, { id: "3", valid_from: "2026-04-01", contract_ends_on: null, notice_days: null }], false), null);
  assert.equal(contractReminder([], false), null);
});

test("providerMonths: after the first one's month, up to the last month tracked or two years ahead, none taken", () => {
  const months = providerMonths(periods, "2026-11-07", null);
  assert.deepEqual([months[0], months.at(-1)], ["2020-02-01", "2028-11-01"]);
  assert.ok(!months.includes("2026-04-01")); // E.ON's month is taken
  assert.equal(providerMonths(periods, "2026-11-07", "2026-12-01").at(-1), "2026-12-01"); // stopped tracking
  assert.equal(providerMonths([], "2026-11-07", null)[0], "2016-11-01"); // none yet: from ten years back
});
