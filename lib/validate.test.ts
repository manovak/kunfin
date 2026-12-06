import { test } from "node:test";
import assert from "node:assert/strict";
import { formatAmountInput } from "./i18n/locale.ts";
import {
  EXTRA_TYPES, PROPERTY_TYPES, kindOf, floorLabel, isLogoPath, isPhotoPath, isValidOib, parseCostReminder, parseOrganization, parseRenewal, parseMaintenanceReminder, parseCents, parseCompany, parseWebsite, parseCostAmount, parseCostDetails, parseDocumentEdit, parseDocumentMeta, parseExpense, parseInsurance, parseMaintenance, parseLease, parseReminder, parseDepositPaid, parseLeaseEnd, parsePassword, parsePreviousEnd, parseProperty, parseRentChange, parseHomeLease, parseLoan, parseMoveOut, parseBooking, bookingOverlap, parseCancelBooking, parseTenantBill, parseUseHistory, parseUtility, parseProvider, parseUnlink, parseSalePrice,
} from "./validate.ts";

// The property form's use history: one historyUse and one historyFrom per row, in the order shown.
const historyForm = (rows: [string, string][]) => ({
  getAll: (name: string) => rows.map(([use, from]) => (name === "historyUse" ? use : name === "historyFrom" ? from : "")),
});

test("parseUseHistory gives the rows by date", () => {
  assert.deepEqual(parseUseHistory(historyForm([["long_term", "2020-09-01"], ["primary_home", "2016-01-01"]])), {
    ok: true,
    value: [
      { use: "primary_home", valid_from: "2016-01-01" },
      { use: "long_term", valid_from: "2020-09-01" },
    ],
  });
});

test("parseUseHistory needs a real date on every row and a known use", () => {
  assert.deepEqual(parseUseHistory(historyForm([["long_term", ""], ["primary_home", "31.13.2020"], ["castle", "2021-01-01"]])), {
    ok: false,
    errors: { "history.0": "required", "history.1": "invalidDate", "history.2": "required" },
  });
});

test("parseUseHistory refuses two uses from the same day, and an empty history", () => {
  assert.deepEqual(parseUseHistory(historyForm([["long_term", "2020-09-01"], ["not_in_use", "2020-09-01"]])), {
    ok: false,
    errors: { "history.1": "sameDay" },
  });
  assert.deepEqual(parseUseHistory(historyForm([])), { ok: false, errors: { history: "needOne" } });
});

const companies = ["00000000-0000-0000-0000-00000000000c"];

test("parseCostDetails needs a type, a name for Other, a saved company if any; the last month only when editing", () => {
  assert.deepEqual(parseCostDetails(form({ kind: "hoa", name: " ", companyId: companies[0], customerNumber: " 12-345 " }), companies), {
    ok: true,
    value: { kind: "hoa", name: null, company_id: companies[0], customer_number: "12-345" },
  });
  assert.deepEqual(parseCostDetails(form({ kind: "other", name: "" }), companies), { ok: false, errors: { name: "required" } });
  assert.deepEqual(parseCostDetails(form({ kind: "rent", companyId: "someone-else" }), companies), { ok: false, errors: { kind: "required", companyId: "required" } });
  const lastMonths = ["2026-10-01", "2026-11-01"];
  assert.deepEqual(parseCostDetails(form({ kind: "tax", companyId: "", lastMonth: "" }), companies, lastMonths), {
    ok: true,
    value: { kind: "tax", name: null, company_id: null, customer_number: null, last_month: null },
  });
  assert.equal(parseCostDetails(form({ kind: "tax", lastMonth: "2026-11-01" }), companies, lastMonths).ok, true);
  assert.deepEqual(parseCostDetails(form({ kind: "tax", lastMonth: "2026-09-01" }), companies, lastMonths), { ok: false, errors: { lastMonth: "invalidMonth" } });
});

test("parseInsurance needs an insurer from the saved companies and a start date; the rest is optional", () => {
  assert.deepEqual(
    parseInsurance(form({ companyId: companies[0], startDate: "2025-06-16", policyNumber: " POL-1 ", coverage: " Fire, water ", renewalDate: "2026-10-30" }), companies),
    {
      ok: true,
      value: { kind: "insurance", company_id: companies[0], start_date: "2025-06-16", policy_number: "POL-1", coverage: "Fire, water", renewal_date: "2026-10-30" },
    },
  );
  assert.deepEqual(parseInsurance(form({ companyId: "", coverage: "x".repeat(501), renewalDate: "2026-02-30" }), companies), {
    ok: false,
    errors: { companyId: "required", startDate: "required", coverage: "tooLong", renewalDate: "invalidDate" },
  });
  assert.deepEqual(parseInsurance(form({ companyId: companies[0], startDate: "16.06.2025" }), companies), { ok: false, errors: { startDate: "invalidDate" } });
});

test("parseDocumentMeta accepts PDF and photos up to 5 MB, and keeps only the file name", () => {
  assert.deepEqual(parseDocumentMeta({ name: "C:\\fakepath\\Polica 2026.pdf", size: 250000, type: "application/pdf" }), {
    ok: true,
    value: { name: "Polica 2026.pdf", size_bytes: 250000, mime_type: "application/pdf", extension: "pdf" },
  });
  assert.equal(parseDocumentMeta({ name: "scan.jpg", size: 1, type: "image/jpeg" }).ok, true);
  assert.deepEqual(parseDocumentMeta({ name: "setup.exe", size: 100, type: "application/x-msdownload" }), { ok: false, error: "wrongType" });
  assert.equal(parseDocumentMeta({ name: "max.pdf", size: 5 * 1024 * 1024, type: "application/pdf" }).ok, true);
  assert.deepEqual(parseDocumentMeta({ name: "big.pdf", size: 5 * 1024 * 1024 + 1, type: "application/pdf" }), { ok: false, error: "tooBig" });
  assert.deepEqual(parseDocumentMeta({ name: "", size: 100, type: "application/pdf" }), { ok: false, error: "failed" });
});

test("parseUtility needs a type, a name for Other, a saved company if any", () => {
  assert.deepEqual(parseUtility(form({ kind: "electricity", name: "", companyId: companies[0], customerNumber: "C-1", meterNumber: " 0123456 " }), companies), {
    ok: true,
    value: { kind: "electricity", name: null, company_id: companies[0], customer_number: "C-1", meter_number: "0123456" },
  });
  assert.deepEqual(parseUtility(form({ kind: "other", name: "", companyId: "nope" }), companies), { ok: false, errors: { name: "required", companyId: "required" } });
  assert.deepEqual(parseUtility(form({ kind: "rent" }), companies), { ok: false, errors: { kind: "required" } });
});

test("parseProvider: a saved company if any, its customer number, and a new one's month from those allowed", () => {
  const months = ["2026-04-01", "2026-05-01"];
  assert.deepEqual(parseProvider(form({ companyId: companies[0], customerNumber: " C-9 ", validFrom: "2026-04-01" }), companies, months), {
    ok: true,
    value: { company_id: companies[0], customer_number: "C-9", valid_from: "2026-04-01", contract_ends_on: null, notice_days: null },
  });
  // A correction, or the first one: no month to pick.
  assert.deepEqual(parseProvider(form({ companyId: "", customerNumber: "" }), companies, null), {
    ok: true,
    value: { company_id: null, customer_number: null, valid_from: null, contract_ends_on: null, notice_days: null },
  });
  assert.deepEqual(parseProvider(form({ companyId: "nope", customerNumber: "x".repeat(101), validFrom: "2026-03-01" }), companies, months), {
    ok: false,
    errors: { companyId: "required", customerNumber: "tooLong", validFrom: "invalidMonth" },
  });
  // Its contract: an end date, and the notice in whole days (0–365), only with an end.
  const contract = parseProvider(form({ contractEndsOn: "2027-03-31", noticeDays: "30" }), companies, null);
  assert.deepEqual(contract.ok && [contract.value.contract_ends_on, contract.value.notice_days], ["2027-03-31", 30]);
  assert.deepEqual(parseProvider(form({ contractEndsOn: "31.3.2027", noticeDays: "400" }), companies, null), { ok: false, errors: { contractEndsOn: "invalidDate", noticeDays: "invalidDays" } });
  assert.deepEqual(parseProvider(form({ noticeDays: "30" }), companies, null), { ok: false, errors: { noticeDays: "needsEnd" } });
});

test("parseTenantBill needs an allowed month and an amount, 0 included", () => {
  const months = ["2026-09-01", "2026-10-01"];
  assert.deepEqual(parseTenantBill(form({ month: "2026-09-01", amount: "45,50" }), months), { ok: true, value: { month: "2026-09-01", amount_cents: 4550 } });
  assert.deepEqual(parseTenantBill(form({ month: "2026-11-01", amount: "45" }), months), { ok: false, errors: { month: "invalidMonth" } });
  // A month that cost nothing: typed as 0 (a new bill, or a bill's Edit changed to 0), or "No bill this month".
  assert.deepEqual(parseTenantBill(form({ month: "2026-10-01", amount: "0" }), months), { ok: true, value: { month: "2026-10-01", amount_cents: 0 } });
  assert.deepEqual(parseTenantBill(form({ month: "2026-10-01", amount: "0,00" }), months), { ok: true, value: { month: "2026-10-01", amount_cents: 0 } });
  assert.deepEqual(parseTenantBill(form({ month: "2026-10-01", amount: "", noBill: "1" }), months), { ok: true, value: { month: "2026-10-01", amount_cents: 0 } });
  // A 0 bill's Edit opens with its amount as typed in either language, and saves it unchanged.
  for (const locale of ["en", "hr"] as const) {
    assert.deepEqual(parseTenantBill(form({ month: "2026-10-01", amount: formatAmountInput(locale, 0) }), months), { ok: true, value: { month: "2026-10-01", amount_cents: 0 } });
  }
  // Still refused: an empty amount and a negative one.
  assert.deepEqual(parseTenantBill(form({ month: "2026-10-01", amount: "" }), months), { ok: false, errors: { amount: "required" } });
  assert.deepEqual(parseTenantBill(form({ month: "2026-10-01", amount: "-5" }), months), { ok: false, errors: { amount: "invalidAmount" } });
});

test("parseWebsite: a web address as typed, made https; anything else refused", () => {
  assert.equal(parseWebsite(""), null);
  assert.equal(parseWebsite(" hep.hr "), "https://hep.hr");
  assert.equal(parseWebsite("www.hep.hr/"), "https://www.hep.hr");
  assert.equal(parseWebsite("http://example.org/kucanstvo?x=1"), "http://example.org/kucanstvo?x=1");
  assert.equal(parseWebsite("HTTPS://Example.ORG"), "https://example.org");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "ftp://example.org", "localhost", "hep", "https://user:pw@example.org", "two words.hr", `${"a".repeat(200)}.hr`]) {
    assert.equal(parseWebsite(bad), "invalid", bad);
  }
});

test("parseCompany needs a name", () => {
  assert.deepEqual(parseCompany(form({ name: " Uzorak d.o.o. ", category: "bills" })), { ok: true, value: { name: "Uzorak d.o.o.", category: "bills", website: null } });
  assert.deepEqual(parseCompany(form({ name: "Uzorak", category: "bills", website: "uzorak.example" })), { ok: true, value: { name: "Uzorak", category: "bills", website: "https://uzorak.example" } });
  assert.deepEqual(parseCompany(form({ name: "Uzorak", category: "bills", website: "not a site" })), { ok: false, errors: { website: "invalidWebsite" } });
  assert.deepEqual(parseCompany(form({ name: "", category: "maintenance" })), { ok: false, errors: { name: "required" } });
  assert.deepEqual(parseCompany(form({ name: "x".repeat(201), category: "friends" })), { ok: false, errors: { name: "tooLong", category: "required" } });
});

test("parseMaintenance needs a date, what was done and who paid; company, cost and notes are optional", () => {
  assert.deepEqual(parseMaintenance(form({ doneOn: "2026-10-01", work: " Boiler repair ", companyId: companies[0], cost: "120,50", paidBy: "owners", notes: " 2 years warranty " }), companies), {
    ok: true,
    value: { done_on: "2026-10-01", work: "Boiler repair", company_id: companies[0], cost_cents: 12050, paid_by: "owners", notes: "2 years warranty" },
  });
  assert.deepEqual(parseMaintenance(form({ doneOn: "2026-10-01", work: "Window check", cost: "", paidBy: "tenant" }), companies), {
    ok: true,
    value: { done_on: "2026-10-01", work: "Window check", company_id: null, cost_cents: null, paid_by: "tenant", notes: null },
  });
  assert.deepEqual(parseMaintenance(form({ doneOn: "", work: "", companyId: "nope", cost: "0", paidBy: "landlord", notes: "x".repeat(2001) }), companies), {
    ok: false,
    errors: { doneOn: "required", work: "required", companyId: "required", cost: "invalidAmount", paidBy: "required", notes: "tooLong" },
  });
});

test("parseReminder needs what to do, a date and how it repeats; property (empty = all) and notes are optional", () => {
  const properties = ["11111111-1111-1111-1111-111111111111"];
  assert.deepEqual(parseReminder(form({ title: " Boiler service ", dueOn: "2026-11-30", propertyId: properties[0], repeat: "yearly", notes: "" }), properties), {
    ok: true,
    value: { title: "Boiler service", due_on: "2026-11-30", starts_on: "2026-11-30", property_id: properties[0], repeat: "yearly", notes: null },
  });
  assert.deepEqual(parseReminder(form({ title: "Tax form", dueOn: "2027-01-15", propertyId: "", repeat: "none" }), properties).ok, true);
  assert.deepEqual(parseReminder(form({ title: "", dueOn: "15.01.2027", propertyId: "other", repeat: "weekly", notes: "x".repeat(2001) }), properties), {
    ok: false,
    errors: { title: "required", dueOn: "invalidDate", propertyId: "required", repeat: "required", notes: "tooLong" },
  });
});

test("parseDocumentEdit: a note up to 200 characters; a type only for the property's own documents", () => {
  assert.deepEqual(parseDocumentEdit(form({ note: " Original in the folder ", category: "floor_plan" }), true), {
    ok: true,
    value: { note: "Original in the folder", category: "floor_plan" },
  });
  assert.deepEqual(parseDocumentEdit(form({ note: "", category: "floor_plan" }), false), { ok: true, value: { note: null } });
  assert.deepEqual(parseDocumentEdit(form({ note: "x".repeat(201), category: "recipe" }), true), { ok: false, errors: { note: "tooLong", category: "required" } });
});

test("parseCostAmount needs an allowed month, an amount above zero and how often", () => {
  const months = ["2026-01-01", "2026-02-01"];
  assert.deepEqual(parseCostAmount(form({ validFrom: "2026-02-01", amount: "120", frequency: "yearly" }), months), {
    ok: true,
    value: { valid_from: "2026-02-01", amount_cents: 12000, frequency: "yearly" },
  });
  assert.deepEqual(parseCostAmount(form({ validFrom: "2026-03-01", amount: "0", frequency: "weekly" }), months), {
    ok: false,
    errors: { validFrom: "invalidMonth", amount: "invalidAmount", frequency: "required" },
  });
});

test("parseExpense needs a date, a description and an amount; Paid to is optional", () => {
  assert.deepEqual(parseExpense(form({ spentOn: "2026-05-04", description: " New boiler ", amount: "450,90", companyId: "" }), companies), {
    ok: true,
    value: { spent_on: "2026-05-04", description: "New boiler", amount_cents: 45090, company_id: null },
  });
  assert.deepEqual(parseExpense(form({ spentOn: "2026-02-30", description: "", amount: "", companyId: "nope" }), companies), {
    ok: false,
    errors: { companyId: "required", spentOn: "invalidDate", description: "required", amount: "required" },
  });
});

const form = (fields: Record<string, string>) => new Map(Object.entries(fields));

// Like FormData: one value per field, plus the repeated tenant fields (one per tenant row).
function leaseForm(fields: Record<string, string>, tenants: Record<string, string>[] = []) {
  return { get: (name: string) => fields[name], getAll: (name: string) => tenants.map((t) => t[name] ?? "") };
}
const tenantRow = (firstName: string, lastName: string, phone = "", email = "", oib = "") => ({
  tenantFirstName: firstName, tenantLastName: lastName, tenantPhone: phone, tenantEmail: email, tenantOib: oib,
});

test("parseCents reads euro amounts exactly", () => {
  assert.equal(parseCents("1100"), 110000);
  assert.equal(parseCents("1100,5"), 110050);
  assert.equal(parseCents("1100.50"), 110050);
  assert.equal(parseCents("0,99"), 99);
  assert.equal(parseCents(""), null);
  assert.equal(parseCents("1.100,50"), "invalid");
  assert.equal(parseCents("12,345"), "invalid");
  assert.equal(parseCents("abc"), "invalid");
});

test("isValidOib checks the check digit", () => {
  assert.ok(isValidOib("12345678903"));
  assert.ok(!isValidOib("12345678904"));
  assert.ok(!isValidOib("1234567890"));
  assert.ok(!isValidOib("1234567890a"));
});

test("parseLease keeps a lease with two tenants and skips an empty extra row", () => {
  const rows = [tenantRow("Ana", "Horvat", "091 000 0000", "ana@example.com", "123 4567 8903"), tenantRow("Marko", "Horvat"), tenantRow("", "")];
  const result = parseLease(leaseForm({ startDate: "2026-01-01", endDate: "", noticeMonths: "3", deposit: "1100", rent: "1100,00" }, rows));
  assert.deepEqual(result, {
    ok: true,
    value: {
      start_date: "2026-01-01", end_date: null, notice_months: 3, due_day: null, deposit_cents: 110000, rent_cents: 110000,
      tenants: [
        { id: null, first_name: "Ana", last_name: "Horvat", phone: "091 000 0000", email: "ana@example.com", oib: "12345678903" },
        { id: null, first_name: "Marko", last_name: "Horvat", phone: null, email: null, oib: null },
      ],
    },
  });
});

test("parseLease reports each problem, per field and per tenant row", () => {
  const rows = [tenantRow("", "Horvat", "", "not-an-email", "12345678904")];
  const result = parseLease(leaseForm({ startDate: "2026-02-30", endDate: "2025-01-01", noticeMonths: "30", deposit: "1.100", rent: "" }, rows));
  assert.deepEqual(result, {
    ok: false,
    errors: {
      startDate: "invalidDate", noticeMonths: "invalidNumber", deposit: "invalidAmount", rent: "required",
      "tenant.0.firstName": "required", "tenant.0.email": "invalidEmail", "tenant.0.oib": "invalidOib",
    },
  });
});

test("parseLease keeps a saved tenant's id, and a saved tenant cannot be blanked out", () => {
  const id = "00000000-0000-0000-0000-000000000001";
  const ok = parseLease(leaseForm({ startDate: "2026-01-01", rent: "500" }, [{ tenantId: id, ...tenantRow("Ana", "Kovač") }]));
  assert.equal(ok.ok && ok.value.tenants[0].id, id);
  const blank = parseLease(leaseForm({ startDate: "2026-01-01", rent: "500" }, [{ tenantId: id, ...tenantRow("", "") }]));
  assert.deepEqual(blank, { ok: false, errors: { "tenant.0.firstName": "required", "tenant.0.lastName": "required" } });
});

test("parseLease needs a tenant, a rent above zero and an end date after the start", () => {
  const result = parseLease(leaseForm({ startDate: "2026-05-01", endDate: "2026-04-30", rent: "0" }));
  assert.deepEqual(result, { ok: false, errors: { endDate: "endBeforeStart", rent: "invalidAmount", tenants: "noTenant" } });
});

test("parseRentChange accepts any day in the lease's range without a rent yet, and an amount above zero", () => {
  const range = { from: "2026-01-02", until: "2027-03-31" };
  const taken = ["2026-01-01", "2027-01-01"];
  assert.deepEqual(parseRentChange(form({ validFrom: "2026-12-15", amount: "950,50" }), range, taken), { ok: true, value: { valid_from: "2026-12-15", amount_cents: 95050 } });
  assert.deepEqual(parseRentChange(form({ validFrom: "2027-04-01", amount: "" }), range, taken), { ok: false, errors: { validFrom: "rentDayOutside", amount: "required" } });
  assert.deepEqual(parseRentChange(form({ validFrom: "2027-01-01", amount: "700" }), range, taken), { ok: false, errors: { validFrom: "rentDayTaken" } });
  assert.deepEqual(parseRentChange(form({ validFrom: "15.12.2026", amount: "0" }), range, taken), { ok: false, errors: { validFrom: "invalidDate", amount: "invalidAmount" } });
  assert.deepEqual(parseRentChange(form({ validFrom: "", amount: "700" }), null, taken), { ok: false, errors: { validFrom: "required" } });
  assert.deepEqual(parseRentChange(form({ validFrom: "2026-12-15", amount: "700" }), null, taken), { ok: false, errors: { validFrom: "rentDayOutside" } });
});

test("parsePreviousEnd: the open lease's last day falls on or after its start and before the new lease", () => {
  const current = { start_date: "2024-03-01", rent_period: [{ valid_from: "2024-03-01" }, { valid_from: "2027-01-01" }] };
  assert.deepEqual(parsePreviousEnd("2027-03-31", current, "2027-04-01"), { ok: true, value: "2027-03-31" });
  assert.deepEqual(parsePreviousEnd("", current, "2027-04-01"), { ok: false, error: "required" });
  assert.deepEqual(parsePreviousEnd("31.03.2027", current, "2027-04-01"), { ok: false, error: "invalidDate" });
  assert.deepEqual(parsePreviousEnd("2024-02-29", current, "2027-04-01"), { ok: false, error: "endBeforeStart" });
  assert.deepEqual(parsePreviousEnd("2027-04-01", current, "2027-04-01"), { ok: false, error: "previousEndAfterStart" });
  assert.deepEqual(parsePreviousEnd("2026-12-31", current, "2027-02-01"), { ok: false, error: "rentChangeOutside" }); // the rent change of 1 January
});

test("parseDepositPaid needs a real date, not after today", () => {
  assert.deepEqual(parseDepositPaid("2026-10-23", "2026-10-23"), { ok: true, value: "2026-10-23" });
  assert.deepEqual(parseDepositPaid("", "2026-10-23"), { ok: false, error: "required" });
  assert.deepEqual(parseDepositPaid("2026-02-30", "2026-10-23"), { ok: false, error: "invalidDate" });
  assert.deepEqual(parseDepositPaid("2026-10-24", "2026-10-23"), { ok: false, error: "paidInFuture" });
});

test("parseLeaseEnd checks the end date, and that the deposit return is complete and not too much", () => {
  const lease = { start_date: "2026-01-01", deposit_cents: 100000, deposit_paid_on: null, rent_period: [{ valid_from: "2026-01-01" }, { valid_from: "2026-07-01" }] };
  const today = "2026-10-24";
  assert.deepEqual(parseLeaseEnd(form({ endDate: "2026-09-30", depositReturned: "", depositReturnedOn: "", depositReturnNote: "" }), lease, today), {
    ok: true,
    value: { end_date: "2026-09-30", deposit_returned_cents: null, deposit_returned_on: null, deposit_return_note: null },
  });
  assert.deepEqual(parseLeaseEnd(form({ endDate: "2026-09-30", depositReturned: "850", depositReturnedOn: "2026-10-05", depositReturnNote: " Damaged door " }), lease, today), {
    ok: true,
    value: { end_date: "2026-09-30", deposit_returned_cents: 85000, deposit_returned_on: "2026-10-05", deposit_return_note: "Damaged door" },
  });
  assert.deepEqual(parseLeaseEnd(form({ endDate: "2026-06-30", depositReturned: "1000,01", depositReturnedOn: "" }), lease, today), {
    ok: false,
    errors: { endDate: "rentChangeOutside", depositReturned: "moreThanDeposit", depositReturnedOn: "required" },
  });
  assert.deepEqual(parseLeaseEnd(form({ endDate: "", depositReturned: "", depositReturnedOn: "2026-10-05" }), lease, today), {
    ok: false,
    errors: { endDate: "required", depositReturned: "required" },
  });
});

test("parseLeaseEnd: Record it now needs both; the return date lies between the deposit paid (or the start) and today", () => {
  const lease = { start_date: "2026-01-01", deposit_cents: 100000, deposit_paid_on: null, rent_period: [{ valid_from: "2026-01-01" }] };
  const today = "2026-10-24";
  const end = { endDate: "2026-09-30" };
  assert.deepEqual(parseLeaseEnd(form({ ...end, depositWhen: "now", depositReturned: "", depositReturnedOn: "" }), lease, today), {
    ok: false,
    errors: { depositReturned: "required", depositReturnedOn: "required" },
  });
  // Later: nothing needed yet
  assert.equal(parseLeaseEnd(form({ ...end, depositWhen: "later" }), lease, today).ok, true);
  const on = (depositReturnedOn: string, paid: string | null = null) =>
    parseLeaseEnd(form({ ...end, depositReturned: "1000", depositReturnedOn }), { ...lease, deposit_paid_on: paid }, today);
  assert.deepEqual(on("2025-12-31"), { ok: false, errors: { depositReturnedOn: "returnTooEarly" } }); // before the start
  assert.deepEqual(on("2025-12-10", "2025-12-15"), { ok: false, errors: { depositReturnedOn: "returnTooEarly" } }); // before it was paid
  assert.equal(on("2025-12-20", "2025-12-15").ok, true);
  assert.deepEqual(on("2026-10-25"), { ok: false, errors: { depositReturnedOn: "paidInFuture" } });
  assert.equal(on(today).ok, true);
});

test("parseLeaseEnd depositOnly (an ended or cancelled lease): the return is needed, the end date is left alone", () => {
  const cancelled = { start_date: "2027-01-01", deposit_cents: 50000, deposit_paid_on: "2026-10-01", rent_period: [{ valid_from: "2027-01-01" }] };
  assert.deepEqual(parseLeaseEnd(form({ endDate: "not a date", depositReturned: "500", depositReturnedOn: "2026-10-20" }), cancelled, "2026-10-24", true), {
    ok: true,
    value: { deposit_returned_cents: 50000, deposit_returned_on: "2026-10-20", deposit_return_note: null },
  });
  assert.deepEqual(parseLeaseEnd(form({}), cancelled, "2026-10-24", true), { ok: false, errors: { depositReturned: "required", depositReturnedOn: "required" } });
});

test("parseProperty keeps a full property, accepting Croatian decimals", () => {
  const result = parseProperty(
    form({
      street: " Ulica Primjera 18 ", postalCode: "21000", city: "Split", type: "apartment", floor: "2", buildingFloors: "4", livingArea: "48,5", rooms: "1,5", yearBuilt: "1985",
      purchaseYear: "2019", purchasePrice: "120000,50", cadastralOffice: "Split", cadastralBranch: "", cadastralMunicipality: "Split", cadastralParcelNumber: "1234/5",
      country: "HR", payment: "cash",
    }),
  );
  assert.deepEqual(result, {
    ok: true,
    value: {
      street: "Ulica Primjera 18", postal_code: "21000", city: "Split", type: "apartment", floor: "2", building_floors: 4, living_area: 48.5, rooms: 1.5, year_built: 1985,
      purchase_year: 2019, purchase_price_cents: 12000050, cadastral_office: "Split", cadastral_branch: null, cadastral_municipality: "Split", cadastral_parcel_number: "1234/5",
      own_funds_cents: null, loan_amount_cents: null, loan_payment_cents: null, loan_start: null, loan_end: null,
      country: "HR", ownership: "own", payment: "cash", payment_note: null, land_register: {}, plot_area: null, space_number: null, berth_length: null, berth_width: null,
      photo_x: 50, photo_y: 50, photo_zoom: 100,
    },
  });
});

test("parseProperty: where the photo sits, the centre for none or one out of range", () => {
  const base = { street: "Ilica 1", city: "Zagreb", type: "apartment", country: "HR", payment: "cash" };
  const placed = parseProperty(form({ ...base, photoX: "20", photoY: "75", photoZoom: "140" }));
  assert.deepEqual(placed.ok && [placed.value.photo_x, placed.value.photo_y, placed.value.photo_zoom], [20, 75, 140]);
  const odd = parseProperty(form({ ...base, photoX: "120", photoY: "7.5", photoZoom: "140" }));
  assert.deepEqual(odd.ok && [odd.value.photo_x, odd.value.photo_y, odd.value.photo_zoom], [50, 50, 100]);
});

test("parseProperty: the country, whether we own or rent it, how it was paid, and another country's land register", () => {
  const base = { street: "Ilica 1", city: "Zagreb", type: "apartment", country: "HR", payment: "cash" };
  const hr = parseProperty(form(base));
  assert.deepEqual(hr.ok && [hr.value.country, hr.value.ownership, hr.value.payment, hr.value.payment_note, hr.value.land_register], ["HR", "own", "cash", null, {}]);
  const sweden = parseProperty(form({ ...base, country: "SE", payment: "other", paymentNote: " inherited ", "landRegister.reference": " Södermalm 1:23 " }));
  assert.deepEqual(sweden.ok && [sweden.value.country, sweden.value.payment, sweden.value.payment_note, sweden.value.land_register], ["SE", "other", "inherited", { reference: "Södermalm 1:23" }]);
  // A note only with Other; one we rent has no payment.
  const cashNote = parseProperty(form({ ...base, paymentNote: "x" }));
  assert.equal(cashNote.ok && cashNote.value.payment_note, null);
  const rented = parseProperty(form({ ...base, ownership: "rent", payment: "loan" }));
  assert.deepEqual(rented.ok && [rented.value.ownership, rented.value.payment], ["rent", null]);
  assert.deepEqual(parseProperty(form({ ...base, country: "US", payment: "" })), { ok: false, errors: { country: "required" } });
  // How it was paid is optional: none picked saves none.
  const unpaid = parseProperty(form({ ...base, payment: "" }));
  assert.equal(unpaid.ok && unpaid.value.payment, null);
  assert.deepEqual(parseProperty(form({ ...base, "landRegister.reference": "x".repeat(201) })), { ok: false, errors: { "landRegister.reference": "tooLong" } });
});

test("parseProperty: Sweden's apartment number (LGH) is exactly 4 digits, kept with the land register", () => {
  const base = { street: "Storgatan 5", city: "Stockholm", type: "apartment", country: "SE", payment: "cash" };
  const ok = parseProperty(form({ ...base, "landRegister.lgh": " 1203 " }));
  assert.deepEqual(ok.ok && ok.value.land_register, { lgh: "1203" });
  for (const wrong of ["123", "12345", "12a4", "-123"]) {
    assert.deepEqual(parseProperty(form({ ...base, "landRegister.lgh": wrong })), { ok: false, errors: { "landRegister.lgh": "invalidFormat" } });
  }
  const empty = parseProperty(form({ ...base, "landRegister.lgh": "" }));
  assert.deepEqual(empty.ok && empty.value.land_register, {});
  // A saved number stays when it no longer shows (another country or type: the form sends it hidden).
  const moved = parseProperty(form({ ...base, country: "HR", type: "house", "landRegister.lgh": "1203" }));
  assert.deepEqual(moved.ok && moved.value.land_register, { lgh: "1203" });
});

test("parseProperty takes a price and loan in the millions (a flat in kronor or forints)", () => {
  const base = { street: "Ilica 1", city: "Zagreb", type: "apartment", country: "HR", payment: "cash" };
  const big = parseProperty(form({ ...base, currency: "HUF", purchasePrice: "60000000", loanAmount: "45000000,50" }));
  assert.equal(big.ok, true);
  if (big.ok) assert.deepEqual([big.value.purchase_price_cents, big.value.loan_amount_cents], [6_000_000_000, 4_500_000_050]);
  assert.equal(parseCents("12000000"), "invalid"); // other amounts (a month's rent, a bill) stay below ten million
});

test("parseProperty takes a currency from the list, and keeps the saved one when the locked field sends none", () => {
  const base = { street: "Ilica 1", city: "Zagreb", type: "apartment", country: "HR", payment: "cash" };
  const sek = parseProperty(form({ ...base, currency: "SEK" }));
  assert.equal(sek.ok && sek.value.currency, "SEK");
  const locked = parseProperty(form(base));
  assert.equal(locked.ok && "currency" in locked.value, false);
  assert.deepEqual(parseProperty(form({ ...base, currency: "USD" })), { ok: false, errors: { currency: "required" } });
});

test("parseProperty keeps an optional loan: own money, the loan, its monthly payment and its dates", () => {
  const base = { street: "Ilica 1", city: "Zagreb", type: "apartment", country: "HR", payment: "cash" };
  const result = parseProperty(form({ ...base, ownFunds: "30000", loanAmount: "90000,00", loanPayment: "450,5", loanStart: "2020-03-31", loanEnd: "2040-03-31" }));
  assert.equal(result.ok, true);
  if (result.ok) {
    const { own_funds_cents, loan_amount_cents, loan_payment_cents, loan_start, loan_end } = result.value;
    assert.deepEqual([own_funds_cents, loan_amount_cents, loan_payment_cents, loan_start, loan_end], [3000000, 9000000, 45050, "2020-03-31", "2040-03-31"]);
  }
  // a monthly payment counts only with both dates; the end can't come before the start; amounts as for the price
  assert.deepEqual(parseProperty(form({ ...base, loanPayment: "450" })), { ok: false, errors: { loanStart: "required", loanEnd: "required" } });
  assert.deepEqual(parseProperty(form({ ...base, loanStart: "2030-01-01", loanEnd: "2020-01-01" })), { ok: false, errors: { loanEnd: "endBeforeStart" } });
  assert.deepEqual(parseProperty(form({ ...base, ownFunds: "abc", loanAmount: "-5", loanStart: "2020-02-30" })), {
    ok: false,
    errors: { ownFunds: "invalidAmount", loanAmount: "invalidAmount", loanStart: "invalidDate" },
  });
});

test("parseProperty needs only street, city, type, country and how it was paid; empty fields become null", () => {
  const result = parseProperty(form({ street: "Ilica 1", city: "Zagreb", type: "business", country: "HR", payment: "cash", livingArea: "", rooms: "" }));
  assert.equal(result.ok, true);
  if (result.ok) {
    const { living_area, rooms, year_built, floor, building_floors, purchase_year, purchase_price_cents } = result.value;
    assert.deepEqual([living_area, rooms, year_built, floor, building_floors, purchase_year, purchase_price_cents], [null, null, null, null, null, null, null]);
  }
});

test("parseProperty reports each invalid field", () => {
  const result = parseProperty(form({ street: "", city: "x".repeat(101), type: "castle", country: "HR", payment: "cash", livingArea: "-3", rooms: "abc", yearBuilt: "85", buildingFloors: "0", purchaseYear: "19", purchasePrice: "120.000" }));
  assert.deepEqual(result, {
    ok: false,
    errors: {
      street: "required", city: "tooLong", type: "required", livingArea: "invalidNumber", rooms: "invalidNumber", yearBuilt: "invalidYear", buildingFloors: "invalidFloors",
      purchaseYear: "invalidYear", purchasePrice: "invalidAmount",
    },
  });
});

test("parsePassword needs at least 8 characters, typed the same twice", () => {
  assert.deepEqual(parsePassword("12345678", "12345678"), { ok: true, password: "12345678" });
  assert.deepEqual(parsePassword("1234567", "1234567"), { ok: false, error: "passwordTooShort" });
  assert.deepEqual(parsePassword(null, null), { ok: false, error: "passwordTooShort" });
  assert.deepEqual(parsePassword("12345678", "12345679"), { ok: false, error: "passwordMismatch" });
});

test("floorLabel shows the floor with the building's floors, or the floor alone", () => {
  assert.equal(floorLabel("5", 8), "5/8");
  assert.equal(floorLabel("prizemlje", 3), "prizemlje/3");
  assert.equal(floorLabel("5", null), "5");
  assert.equal(floorLabel(null, 8), null);
});

test("isPhotoPath accepts only a photo path made for that property", () => {
  const id = "00000000-0000-0000-0000-00000000000a";
  const photo = "11111111-2222-3333-4444-555555555555";
  assert.equal(isPhotoPath(id, `property-photos/${id}/${photo}.jpg`), true);
  assert.equal(isPhotoPath(id, `property-photos/00000000-0000-0000-0000-00000000000b/${photo}.jpg`), false);
  assert.equal(isPhotoPath(id, `${id}/${photo}.pdf`), false);
  assert.equal(isPhotoPath(id, `property-photos/${id}/../x.jpg`), false);
  assert.equal(isPhotoPath("not-an-id", `property-photos/not-an-id/${photo}.jpg`), false);
});

test("parseCostReminder is off unless ticked, and then needs a real date", () => {
  assert.deepEqual(parseCostReminder(form({ remindOn: "2026-11-15" })), { ok: true, value: null });
  assert.deepEqual(parseCostReminder(form({ remind: "on", remindOn: "2026-11-15" })), { ok: true, value: { due_on: "2026-11-15" } });
  assert.deepEqual(parseCostReminder(form({ remind: "on", remindOn: "" })), { ok: false, errors: { remindOn: "required" } });
  assert.deepEqual(parseCostReminder(form({ remind: "on", remindOn: "2026-02-30" })), { ok: false, errors: { remindOn: "invalidDate" } });
});

test("parseOrganization trims the name (empty: the setting shows) and takes only a logo path made for it", () => {
  const logo = "organization/11111111-2222-3333-4444-555555555555.png";
  assert.deepEqual(parseOrganization(form({ name: " Example Organization ", logo })), { ok: true, name: "Example Organization", logo });
  assert.deepEqual(parseOrganization(form({ name: " ", logo: "" })), { ok: true, name: null, logo: "" });
  assert.deepEqual(parseOrganization(form({ name: "Example" })), { ok: true, name: "Example", logo: "keep" });
  assert.deepEqual(parseOrganization(form({ name: "x".repeat(101), logo: "keep" })), { ok: false, error: "tooLong" });
  assert.deepEqual(parseOrganization(form({ name: "Example", logo: "organization/../x.png" })), { ok: false, error: "saveFailed" });
  assert.equal(isLogoPath("organization/11111111-2222-3333-4444-555555555555.jpg"), true);
  assert.equal(isLogoPath("property-photos/11111111-2222-3333-4444-555555555555.png"), false);
  assert.equal(isLogoPath("organization/11111111-2222-3333-4444-555555555555.svg"), false);
});

// A home rented from someone (Housing).
test("parseHomeLease takes the agreement: who, dates, notice, due day, rent and deposit", () => {
  const ok = parseHomeLease(form({ landlord: " Anna Lindqvist ", startDate: "2025-03-01", endDate: "", noticeMonths: "3", dueDay: "25", rent: "12500", deposit: "25000", depositPaidOn: "2025-02-20" }));
  assert.deepEqual(ok, {
    ok: true,
    value: { landlord_name: "Anna Lindqvist", start_date: "2025-03-01", end_date: null, notice_months: 3, due_day: 25, deposit_cents: 2500000, deposit_paid_on: "2025-02-20", rent_cents: 1250000 },
  });
  assert.deepEqual(parseHomeLease(form({ landlord: "", startDate: "2025-03-01", endDate: "2025-01-01", dueDay: "32", rent: "", depositPaidOn: "2025-02-20" })), {
    ok: false,
    errors: { landlord: "required", endDate: "endBeforeStart", dueDay: "invalidDay", rent: "required", depositPaidOn: "needsDeposit" },
  });
});

test("parseHomeLease: its Edit sends no rent (changed in its Rent section), so none is needed", () => {
  const edited = parseHomeLease(form({ landlord: "Anna Lindqvist", startDate: "2025-03-01", dueDay: "31" }), false);
  assert.equal(edited.ok && edited.value.rent_cents, null);
  assert.equal(edited.ok && edited.value.due_day, 31); // Last day of the month
});

test("parseLoan: all optional; a monthly payment needs both dates, the end not before the start", () => {
  assert.deepEqual(parseLoan(form({ ownFunds: "", loanAmount: "90000", loanPayment: "450,5", loanStart: "2020-03-31", loanEnd: "2040-03-31" })), {
    errors: {},
    value: { own_funds_cents: null, loan_amount_cents: 9000000, loan_payment_cents: 45050, loan_start: "2020-03-31", loan_end: "2040-03-31" },
  });
  assert.deepEqual(parseLoan(form({ loanPayment: "450" })).errors, { loanStart: "required", loanEnd: "required" });
  assert.deepEqual(parseLoan(form({ loanStart: "2030-01-01", loanEnd: "2020-01-01", ownFunds: "x" })).errors, { loanEnd: "endBeforeStart", ownFunds: "invalidAmount" });
});

test("parseMoveOut: the last day, and the deposit back no more than was paid, with its date", () => {
  const lease = { start_date: "2025-03-01", deposit_cents: 2500000 };
  assert.deepEqual(parseMoveOut(form({ endDate: "2027-08-31", returned: "23000", returnedOn: "2027-09-15" }), lease), {
    ok: true,
    value: { end_date: "2027-08-31", deposit_returned_cents: 2300000, deposit_returned_on: "2027-09-15" },
  });
  assert.deepEqual(parseMoveOut(form({ endDate: "2027-08-31", returned: "", returnedOn: "" }), lease), { ok: true, value: { end_date: "2027-08-31", deposit_returned_cents: null, deposit_returned_on: null } });
  assert.deepEqual(parseMoveOut(form({ endDate: "2025-01-01", returned: "30000", returnedOn: "" }), lease), {
    ok: false,
    errors: { endDate: "endBeforeStart", returned: "tooMuchBack", returnedOn: "required" },
  });
  // The deposit can't come back before the agreement started.
  assert.deepEqual(parseMoveOut(form({ endDate: "2027-08-31", returned: "23000", returnedOn: "2025-02-01" }), lease), { ok: false, errors: { returnedOn: "beforeStart" } });
});

// A short-term rental's booking (increment 7).
const stay = { checkIn: "2026-07-12", checkOut: "2026-07-19", guestName: "Anna L.", guests: "4", source: "airbnb", payout: "1240", touristTax: "" };

test("parseBooking: dates, the guest, how many, the source, the payout and an optional tourist tax", () => {
  assert.deepEqual(parseBooking(form(stay)), {
    ok: true,
    value: { check_in: "2026-07-12", check_out: "2026-07-19", guest_name: "Anna L.", guests: 4, source: "airbnb", payout_cents: 124000, tourist_tax_cents: null },
  });
  assert.deepEqual(parseBooking(form({ ...stay, checkOut: "2026-07-12", guestName: " ", guests: "0", source: "vrbo", payout: "", touristTax: "x" })), {
    ok: false,
    errors: { checkOut: "checkOutAfterIn", guestName: "required", guests: "invalidGuests", source: "required", payout: "required", touristTax: "invalidAmount" },
  });
});

test("parseBooking: a booking whose name was removed keeps no name", () => {
  const parsed = parseBooking(form({ ...stay, guestName: "" }), { nameRemoved: true });
  assert.equal(parsed.ok && parsed.value.guest_name, null);
});

test("bookingOverlap: a check-in before another stay's check-out is taken; on its check-out day it is free", () => {
  const taken = [{ id: "a", check_in: "2026-10-25", check_out: "2026-10-30", cancelled_at: null }];
  assert.equal(bookingOverlap(taken, { check_in: "2026-10-29", check_out: "2026-11-02" })?.id, "a");
  assert.equal(bookingOverlap(taken, { check_in: "2026-10-30", check_out: "2026-11-02" }), undefined);
  assert.equal(bookingOverlap(taken, { check_in: "2026-10-20", check_out: "2026-10-25" }), undefined); // leaves as the next one arrives
  assert.equal(bookingOverlap(taken, { check_in: "2026-10-26", check_out: "2026-10-28" }, "a"), undefined); // itself, being edited
  assert.equal(bookingOverlap([{ ...taken[0], cancelled_at: "2026-10-01T10:00:00Z" }], { check_in: "2026-10-26", check_out: "2026-10-28" }), undefined);
});

test("parseCancelBooking: what was still paid out, nothing when left empty", () => {
  assert.deepEqual(parseCancelBooking(form({ payout: "300" })), { ok: true, value: { payout_cents: 30000 } });
  assert.deepEqual(parseCancelBooking(form({ payout: "" })), { ok: true, value: { payout_cents: 0 } });
  assert.deepEqual(parseCancelBooking(form({ payout: "-5" })), { ok: false, errors: { payout: "invalidAmount" } });
});

test("parseBooking: a stay that ended over 2 years ago needs no name (the nightly job would remove it at once)", () => {
  const old = { ...stay, checkIn: "2024-07-12", checkOut: "2024-07-19", guestName: "" };
  const parsed = parseBooking(form(old), { today: "2026-10-31" });
  assert.equal(parsed.ok && parsed.value.guest_name, null);
  assert.deepEqual(parseBooking(form({ ...old, checkOut: "2024-11-01" }), { today: "2026-10-31" }), { ok: false, errors: { guestName: "required" } });
});

test("parseBooking: its limits match the database's", () => {
  assert.equal(parseBooking(form({ ...stay, guests: "99", payout: "0" })).ok, true);
  assert.deepEqual(parseBooking(form({ ...stay, guests: "100", guestName: "x".repeat(201) })), { ok: false, errors: { guests: "invalidGuests", guestName: "tooLong" } });
});

test("parseProperty: a plot's size; the old type land is refused; kindOf groups the types", () => {
  const base = { street: "Ilica 1", city: "Zagreb", type: "building_plot", country: "HR", payment: "cash" };
  const plot = parseProperty(form({ ...base, plotArea: "812,5" }));
  assert.equal(plot.ok && plot.value.plot_area, 812.5);
  assert.deepEqual(parseProperty(form({ ...base, plotArea: "0" })), { ok: false, errors: { plotArea: "invalidNumber" } });
  assert.deepEqual(parseProperty(form({ ...base, type: "land" })), { ok: false, errors: { type: "required" } });
  assert.deepEqual(
    PROPERTY_TYPES.filter((type) => EXTRA_TYPES.includes(type)),
    ["garage", "parking", "storage"],
  );
  assert.deepEqual(
    (["business", "agricultural_plot", "parking", "berth"] as const).map(kindOf),
    ["building", "land", "space", "water"],
  );
});

test("parseRenewal: a renewal date after the one renewed, and the premium from then on", () => {
  const form = (values: Record<string, string>) => new Map(Object.entries(values));
  assert.deepEqual(parseRenewal(form({ renewalDate: "2027-11-21", amount: "60.50" }), "2026-11-21"), {
    ok: true,
    value: { renewal_date: "2027-11-21", amount_cents: 6050 },
  });
  assert.deepEqual(parseRenewal(form({ renewalDate: "2026-11-21", amount: "60" }), "2026-11-21"), { ok: false, errors: { renewalDate: "invalidDate" } });
  assert.deepEqual(parseRenewal(form({ renewalDate: "", amount: "" }), "2026-11-21"), { ok: false, errors: { renewalDate: "required", amount: "required" } });
});

test("parseMaintenanceReminder: next time in 6 months, a year, two years, or on a date; none when off", () => {
  const form = (values: Record<string, string>) => new Map(Object.entries(values));
  assert.deepEqual(parseMaintenanceReminder(form({ remindIn: "" }), "2026-03-31"), { ok: true, value: null });
  assert.deepEqual(parseMaintenanceReminder(form({ remindIn: "6" }), "2026-03-31"), { ok: true, value: { due_on: "2026-09-30" } });
  assert.deepEqual(parseMaintenanceReminder(form({ remindIn: "12" }), "2026-03-31"), { ok: true, value: { due_on: "2027-03-31" } });
  assert.deepEqual(parseMaintenanceReminder(form({ remindIn: "24" }), "2024-02-29"), { ok: true, value: { due_on: "2026-02-28" } });
  assert.deepEqual(parseMaintenanceReminder(form({ remindIn: "date", remindOn: "2027-01-15" }), "2026-03-31"), { ok: true, value: { due_on: "2027-01-15" } });
  assert.deepEqual(parseMaintenanceReminder(form({ remindIn: "date", remindOn: "" }), "2026-03-31"), { ok: false, errors: { remindOn: "required" } });
  assert.deepEqual(parseMaintenanceReminder(form({ remindIn: "7" }), "2026-03-31"), { ok: false, errors: { remindIn: "required" } });
});

test("parseLease: the rent's due day, 1 to 31 (31: a short month's last day), empty for the 1st", () => {
  const form = (dueDay: string) => parseLease(leaseForm({ startDate: "2026-01-01", endDate: "", noticeMonths: "", deposit: "", rent: "500", dueDay }, [tenantRow("Ana", "Horvat")]));
  const five = form("5");
  assert.ok(five.ok && five.value.due_day === 5);
  const none = form("");
  assert.ok(none.ok && none.value.due_day === null);
  assert.deepEqual(form("32"), { ok: false, errors: { dueDay: "invalidNumber" } });
  assert.deepEqual(form("x"), { ok: false, errors: { dueDay: "invalidNumber" } });
});

test("parseProperty: a space's number and a berth's size", () => {
  const base = { street: "Ilica 1", city: "Zagreb", country: "HR", payment: "cash" };
  const garage = parseProperty(form({ ...base, type: "garage", spaceNumber: " P-14 " }));
  assert.equal(garage.ok && garage.value.space_number, "P-14");
  const berth = parseProperty(form({ ...base, type: "berth", berthLength: "10", berthWidth: "3,5" }));
  assert.ok(berth.ok && berth.value.berth_length === 10 && berth.value.berth_width === 3.5);
  assert.deepEqual(parseProperty(form({ ...base, type: "berth", berthLength: "0" })), { ok: false, errors: { berthLength: "invalidNumber" } });
  assert.deepEqual(parseProperty(form({ ...base, type: "berth", berthWidth: "100,5" })), { ok: false, errors: { berthWidth: "invalidNumber" } });
  // The columns keep 2 decimals: 0,001 (0.00 there) and 3,555 are refused as the field's error; 0,01 is the least.
  assert.deepEqual(parseProperty(form({ ...base, type: "berth", berthLength: "0,001" })), { ok: false, errors: { berthLength: "invalidNumber" } });
  assert.deepEqual(parseProperty(form({ ...base, type: "berth", berthWidth: "3,555" })), { ok: false, errors: { berthWidth: "invalidNumber" } });
  const least = parseProperty(form({ ...base, type: "berth", berthLength: "0,01", berthWidth: "3,55" }));
  assert.ok(least.ok && least.value.berth_length === 0.01 && least.value.berth_width === 3.55);
  assert.deepEqual(parseProperty(form({ ...base, type: "garage", spaceNumber: "x".repeat(21) })), { ok: false, errors: { spaceNumber: "tooLong" } });
});

const fields = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

test("parseUnlink: its use from that day (one every kind of extra offers) and its own address", () => {
  assert.deepEqual(parseUnlink(fields({ use: "own_use", street: " Ilica 5 ", postalCode: "", city: "Zagreb", country: "HR" })), {
    ok: true,
    value: { use: "own_use", address: { street: "Ilica 5", postal_code: null, city: "Zagreb", country: "HR" } },
  });
  assert.deepEqual(parseUnlink(fields({ use: "short_term", street: "", postalCode: "1".repeat(21), city: "x".repeat(101), country: "XX" })), {
    ok: false,
    errors: { use: "required", street: "required", postalCode: "tooLong", city: "tooLong", country: "required" },
  });
});

test("parseSalePrice: optional, 0 too (given away), an amount as a property's price", () => {
  assert.deepEqual(parseSalePrice(""), { ok: true, value: null });
  assert.deepEqual(parseSalePrice("8000"), { ok: true, value: 800000 });
  assert.deepEqual(parseSalePrice("0"), { ok: true, value: 0 });
  assert.deepEqual(parseSalePrice("12345678901,50"), { ok: true, value: 1234567890150 });
  assert.deepEqual(parseSalePrice("-5"), { ok: false, error: "invalidAmount" });
  assert.deepEqual(parseSalePrice("8.000"), { ok: false, error: "invalidAmount" });
});
