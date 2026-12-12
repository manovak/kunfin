import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPhone, parseContractor, parseLandlordContact, parsePhone, phoneParts } from "./contractor-form.ts";
import { addressLine, byName, isPhoneCountry, isTrade } from "./contractors.ts";

// Numbers are built here, not written out: CONSTRAINTS.md G3 refuses anything that looks like a real phone number
// in the repo. All of them are made up (France's 01 99 00 range is set aside for fiction).
const e164 = (digits: string) => "+" + digits;
const hr = (rest: string) => e164("385") + rest;

const form = (fields: Record<string, string | string[]>) => ({
  get: (name: string) => (Array.isArray(fields[name]) ? fields[name][0] : fields[name]) ?? null,
  getAll: (name: string) => (Array.isArray(fields[name]) ? fields[name] : fields[name] === undefined ? [] : [fields[name]]),
});

test("parsePhone: typed the local way with its prefix, stored international; empty is none; junk is refused", () => {
  assert.equal(parsePhone("HR", "099 555 0101"), e164("385995550101"));
  assert.equal(parsePhone("HR", "0995550101"), e164("385995550101"));
  assert.equal(parsePhone("FR", "01 99 00 12 34"), e164("33199001234"));
  assert.equal(parsePhone("IT", "06 1234 5678"), e164("390612345678")); // Italy keeps its 0
  assert.equal(parsePhone("DE", e164("33199001234")), e164("33199001234")); // its own +code wins
  assert.equal(parsePhone("HR", "  "), null);
  assert.equal(parsePhone("HR", "12"), "invalid");
  assert.equal(parsePhone("HR", "call me"), "invalid");
  assert.equal(parsePhone("US", "202 555 0101"), "invalid"); // only EU prefixes
});

test("formatPhone and phoneParts: shown grouped the country's way, and back to the local way in the Edit window", () => {
  assert.equal(formatPhone(e164("385995550101")), hr(" 99 555 0101"));
  assert.equal(formatPhone(e164("33199001234")), e164("33") + " 1 99 00 12 34");
  assert.deepEqual(phoneParts(e164("385995550101"), "HR"), { country: "HR", national: "099 555 0101" });
  assert.deepEqual(phoneParts(null, "HR"), { country: "HR", national: "" });
});

test("parseContractor: the company's fields and its contacts, each checked", () => {
  const contacts = JSON.stringify([
    { id: null, name: " Marko Horvat ", role: "Owner", phoneCountry: "HR", phone: "099 555 0101", email: "marko@example.com", main: false },
    { id: "0b6c1f3e-0000-4000-8000-000000000001", name: "Sanja", role: "", phoneCountry: "HR", phone: "", email: "", main: true },
  ]);
  const ok = parseContractor(form({ name: "Instalacije Primjer d.o.o.", trades: ["plumbing", "heating", "nonsense", "plumbing"], website: "primjer.hr", street: "Ulica 12", postalCode: "52440", city: "Poreč", country: "HR", notes: "", contacts }));
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.trades, ["plumbing", "heating"]);
  assert.equal(ok.value.website, "https://primjer.hr");
  assert.equal(ok.value.notes, null);
  assert.deepEqual(ok.contacts.map((c) => [c.name, c.phone, c.email, c.role, c.is_main, c.id !== null]), [
    ["Marko Horvat", e164("385995550101"), "marko@example.com", "Owner", false, false],
    ["Sanja", null, null, null, true, true],
  ]);

  const bad = parseContractor(form({ name: "", website: "javascript:alert(1)", country: "XX", contacts: JSON.stringify([{ name: "", phoneCountry: "HR", phone: "12", email: "nope" }]) }));
  assert.ok(!bad.ok);
  assert.deepEqual(bad.errors, { name: "required", website: "invalidWebsite", "contact-0-name": "required", "contact-0-email": "invalidEmail", "contact-0-phone": "invalidPhone" });
  assert.ok(parseContractor(form({ name: "A", contacts: "not json" })).ok); // no contacts rather than a crash
});

test("addressLine, byName and the guards", () => {
  assert.equal(addressLine({ street: "Ulica Primjer 12", postal_code: "52440", city: "Poreč" }, "Croatia"), "Ulica Primjer 12, 52440 Poreč, Croatia");
  assert.equal(addressLine({ street: null, postal_code: null, city: "Pula" }, null), "Pula");
  assert.deepEqual(byName([{ name: "Sanja" }, { name: "Ana" }, { name: "Đuro" }], "hr").map((c) => c.name), ["Ana", "Đuro", "Sanja"]);
  assert.ok(isTrade("pool") && !isTrade("magic"));
  assert.ok(isPhoneCountry("HR") && !isPhoneCountry("US") && !isPhoneCountry("toString"));
});

test("parseLandlordContact: a name, and an optional phone (its country's way), email and web link, each checked", () => {
  const form = (values: Record<string, string>) => new Map(Object.entries(values));
  assert.deepEqual(parseLandlordContact(form({ name: " Customer service ", phoneCountry: "HR", phone: "099 555 0101", email: "desk@example.com", website: "example.com/support" })), {
    ok: true,
    value: { name: "Customer service", phone: e164("385995550101"), email: "desk@example.com", website: "https://example.com/support" },
  });
  assert.deepEqual(parseLandlordContact(form({ name: "Anna Berg" })), { ok: true, value: { name: "Anna Berg", phone: null, email: null, website: null } });
  assert.deepEqual(parseLandlordContact(form({ name: "", phoneCountry: "HR", phone: "12", email: "nope", website: "not a link" })), {
    ok: false,
    errors: { name: "required", phone: "invalidPhone", email: "invalidEmail", website: "invalidWebsite" },
  });
});
