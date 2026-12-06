import { websiteLabel } from "@/lib/companies";
import { mainContact, type Contractor } from "@/lib/contractor-data";
import { formatPhone, phoneParts } from "@/lib/contractor-form";
import { addressLine, byName, isPhoneCountry, isTrade } from "@/lib/contractors";
import { countryName, isCountry } from "@/lib/countries";
import type { Messages } from "@/lib/i18n/en";
import type { Locale } from "@/lib/i18n/locale";
import { companyPath } from "@/lib/organization";
import type { ContractorEdit } from "./contractor-dialog";
import type { ContractorCard } from "./contractor-list";

// A contractor's address on one line, its country in the user's language.
export const contractorAddress = (c: Contractor, locale: Locale) => addressLine(c, isCountry(c.country) ? countryName(locale, c.country) : null);

// A contact's phone and email as the pages show them (the phone grouped, with its tel: link).
export const contactView = (contact: { name: string; phone: string | null; email: string | null }) => ({
  name: contact.name,
  phone: contact.phone ? { href: `tel:${contact.phone}`, label: formatPhone(contact.phone) } : null,
  email: contact.email,
});

// The list's card for a contractor (lib's main contact on it), its page a company address.
export function toCard(c: Contractor, t: Messages["contractors"], locale: Locale, org: { slug: string }): ContractorCard {
  const main = mainContact(c.company_contact);
  const trades = c.trades.filter(isTrade);
  const address = contractorAddress(c, locale);
  return {
    id: c.id,
    href: companyPath(org, `/contractors/${c.id}`),
    name: c.name,
    trades,
    tradeNames: trades.map((trade) => t.trades[trade]),
    website: c.website ? { href: c.website, label: websiteLabel(c.website) } : null,
    address,
    contact: main ? contactView(main) : null,
    find: [c.name, address, ...c.company_contact.map((p) => p.name)].join(" "),
  };
}

// A new phone's prefix: the contractor's country when it is in the EU, else the country most properties are in.
export function phoneCountryFor(c: Contractor | null, propertyCountries: string[]): string {
  if (c && isPhoneCountry(c.country)) return c.country;
  const counts = new Map<string, number>();
  for (const country of propertyCountries.filter(isPhoneCountry)) counts.set(country, (counts.get(country) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "HR";
}

// What its Edit window starts with: the fields as text, its contacts alphabetically (the main one stays marked) with
// each phone split back into its country and local number.
export function toEdit(c: Contractor, locale: Locale, phoneCountry: string): ContractorEdit {
  return {
    id: c.id,
    name: c.name,
    trades: c.trades.filter(isTrade),
    website: c.website ?? "",
    street: c.street ?? "",
    postalCode: c.postal_code ?? "",
    city: c.city ?? "",
    country: c.country ?? "",
    notes: c.notes ?? "",
    contacts: byName(c.company_contact, locale).map((p) => {
      const phone = phoneParts(p.phone, phoneCountry);
      return { id: p.id, name: p.name, role: p.role ?? "", phoneCountry: phone.country, phone: phone.national, email: p.email ?? "", main: p.is_main };
    }),
  };
}
