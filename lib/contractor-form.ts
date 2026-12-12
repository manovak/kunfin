// A contractor's Edit window, read and checked on the server (app/(app)/contractors/actions.ts), and its phone numbers:
// typed the local way with a country prefix, stored international (E.164) and shown grouped the country's way. Uses
// libphonenumber-js (Google's phone rules; its small "min" data) so every EU country's numbering is right.
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";
import { isCountry } from "./countries.ts";
import { isPhoneCountry, isTrade, type ContactInput, type Trade } from "./contractors.ts";
import { parseWebsite } from "./validate.ts";

export type ContractorError = "required" | "tooLong" | "invalidWebsite" | "invalidPhone" | "invalidEmail";
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// A phone typed in its country's way ("099 555 0101" with HR): its international form (E.164: a +, the code, the digits), null when
// empty, "invalid" when it isn't a phone number there. A number typed with its own +code keeps that code.
export function parsePhone(country: string, input: string): string | null | "invalid" {
  const typed = input.trim();
  if (!typed) return null;
  if (!isPhoneCountry(country) && !typed.startsWith("+")) return "invalid";
  const phone = parsePhoneNumberFromString(typed, isPhoneCountry(country) ? (country as CountryCode) : undefined);
  return phone?.isValid() ? phone.number : "invalid";
}

// A stored number as shown: the +code, then the number grouped the way its country does.
export const formatPhone = (e164: string): string => parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;

// A stored number back in the Edit window: its country and the number the local way ("HR", "099 555 0101").
export function phoneParts(e164: string | null, fallback: string): { country: string; national: string } {
  const phone = e164 ? parsePhoneNumberFromString(e164) : undefined;
  return phone ? { country: phone.country ?? fallback, national: phone.formatNational() } : { country: fallback, national: "" };
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const optional = (value: unknown) => text(value) || null;

// The contacts sent as JSON (the Edit window's list), each checked; errors keyed "contact-<n>-<field>".
function parseContacts(raw: unknown, errors: Record<string, ContractorError>) {
  let list: unknown;
  try {
    list = JSON.parse(typeof raw === "string" && raw ? raw : "[]");
  } catch {
    list = [];
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 20).map((item: Partial<Record<keyof ContactInput, unknown>>, i) => {
    const name = text(item.name);
    const role = text(item.role);
    const email = text(item.email);
    const phone = parsePhone(text(item.phoneCountry), text(item.phone));
    if (!name) errors[`contact-${i}-name`] = "required";
    else if (name.length > 200) errors[`contact-${i}-name`] = "tooLong";
    if (role.length > 200) errors[`contact-${i}-role`] = "tooLong";
    if (email && (email.length > 254 || !EMAIL.test(email))) errors[`contact-${i}-email`] = "invalidEmail";
    if (phone === "invalid") errors[`contact-${i}-phone`] = "invalidPhone";
    const id = typeof item.id === "string" && /^[0-9a-f-]{36}$/i.test(item.id) ? item.id : null;
    return { id, name, role: role || null, phone: phone === "invalid" ? null : phone, email: email || null, is_main: item.main === true };
  });
}

// Everything the Edit window sends: the company's own fields and its contacts, or what is wrong (per field).
export function parseContractor(form: { get(name: string): unknown; getAll(name: string): unknown[] }) {
  const errors: Record<string, ContractorError> = {};
  const name = text(form.get("name"));
  if (!name) errors.name = "required";
  else if (name.length > 200) errors.name = "tooLong";
  const website = parseWebsite(form.get("website"));
  if (website === "invalid") errors.website = "invalidWebsite";
  const street = optional(form.get("street"));
  const postal_code = optional(form.get("postalCode"));
  const city = optional(form.get("city"));
  const notes = optional(form.get("notes"));
  for (const [key, value, max] of [["street", street, 200], ["postalCode", postal_code, 20], ["city", city, 100], ["notes", notes, 2000]] as const) {
    if (value && value.length > max) errors[key] = "tooLong";
  }
  const country = form.get("country");
  const trades = [...new Set(form.getAll("trades").filter(isTrade))] as Trade[];
  const contacts = parseContacts(form.get("contacts"), errors);
  if (Object.keys(errors).length > 0 || website === "invalid") return { ok: false, errors } as const;
  return {
    ok: true,
    value: { name, website, street, postal_code, city, country: isCountry(country) ? country : null, notes, trades },
    contacts,
  } as const;
}

// A landlord's contact on a rented home (Housing, 12.12.2026): a contractor contact's fields and checks, with a web link
// (a support page) in place of a role. phoneCountry: the prefix picked beside the phone.
export function parseLandlordContact(form: { get(name: string): unknown }):
  | { ok: true; value: { name: string; phone: string | null; email: string | null; website: string | null } }
  | { ok: false; errors: Partial<Record<"name" | "phone" | "email" | "website", ContractorError>> } {
  const errors: Partial<Record<"name" | "phone" | "email" | "website", ContractorError>> = {};
  const name = text(form.get("name"));
  if (!name) errors.name = "required";
  else if (name.length > 200) errors.name = "tooLong";
  const phone = parsePhone(text(form.get("phoneCountry")), text(form.get("phone")));
  if (phone === "invalid") errors.phone = "invalidPhone";
  const email = optional(form.get("email"));
  if (email && (email.length > 254 || !EMAIL.test(email))) errors.email = "invalidEmail";
  const website = parseWebsite(form.get("website"));
  if (website === "invalid") errors.website = "invalidWebsite";
  if (Object.keys(errors).length > 0 || phone === "invalid" || website === "invalid") return { ok: false, errors };
  return { ok: true, value: { name, phone, email, website } };
}
