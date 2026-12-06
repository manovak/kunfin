// Contractors (the main menu): who does the work on your properties, shared by all your companies. They are the
// maintenance companies (company.category "maintenance") with trades, an address, notes and contact people. This file
// is safe in the browser; reading a form and formatting phone numbers is lib/contractor-form.ts (server only).

// Everything a house or flat may need; "other" for anything missed. Stored as these keys, shown in the user's language.
export const TRADES = [
  "plumbing",
  "electrical",
  "heating",
  "appliances",
  "chimney",
  "roofing",
  "windows",
  "carpentry",
  "painting",
  "flooring",
  "building",
  "locksmith",
  "cleaning",
  "garden",
  "pool",
  "pest",
  "handyman",
  "other",
] as const;
export type Trade = (typeof TRADES)[number];
export const isTrade = (value: unknown): value is Trade => TRADES.some((t) => t === value);

// The countries a contact's phone can be from (the EU), each with its calling code: the phone field's prefix.
export const PHONE_COUNTRIES = {
  AT: "43", BE: "32", BG: "359", HR: "385", CY: "357", CZ: "420", DK: "45", EE: "372", FI: "358", FR: "33", DE: "49",
  GR: "30", HU: "36", IE: "353", IT: "39", LV: "371", LT: "370", LU: "352", MT: "356", NL: "31", PL: "48", PT: "351",
  RO: "40", SK: "421", SI: "386", ES: "34", SE: "46",
} as const;
export type PhoneCountry = keyof typeof PHONE_COUNTRIES;
export const isPhoneCountry = (value: unknown): value is PhoneCountry => typeof value === "string" && Object.hasOwn(PHONE_COUNTRIES, value);

// A contact as the Edit window holds it: id null for a new one; phone as typed with its country (the prefix picker).
export type ContactInput = { id: string | null; name: string; role: string; phoneCountry: string; phone: string; email: string; main: boolean };

// An address on one line: "Ulica Primjer 12, 52440 Poreč, Croatia" (the parts there are).
export function addressLine(parts: { street: string | null; postal_code: string | null; city: string | null }, country: string | null): string {
  const town = [parts.postal_code, parts.city].filter(Boolean).join(" ");
  return [parts.street, town, country].filter(Boolean).join(", ");
}

// The contacts as shown on a contractor's page: alphabetically (the main one is tagged, not moved).
export const byName = <C extends { name: string }>(contacts: C[], locale: string): C[] =>
  [...contacts].sort((a, b) => a.name.localeCompare(b.name, locale));
