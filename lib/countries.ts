// A property's country (backlog, 31.10.2026): the same countries as the currencies cover, the same list as the
// database's check on property.country (ISO 3166 codes; Kosovo XK). Names in English and Croatian.
import { intlLocale, type Locale } from "./i18n/locale.ts";
import type { Currency } from "./currency.ts";

const NAMES = {
  AT: ["Austria", "Austrija"],
  BE: ["Belgium", "Belgija"],
  BG: ["Bulgaria", "Bugarska"],
  HR: ["Croatia", "Hrvatska"],
  CY: ["Cyprus", "Cipar"],
  CZ: ["Czechia", "Češka"],
  DK: ["Denmark", "Danska"],
  EE: ["Estonia", "Estonija"],
  FI: ["Finland", "Finska"],
  FR: ["France", "Francuska"],
  DE: ["Germany", "Njemačka"],
  GR: ["Greece", "Grčka"],
  HU: ["Hungary", "Mađarska"],
  IE: ["Ireland", "Irska"],
  IT: ["Italy", "Italija"],
  LV: ["Latvia", "Latvija"],
  LT: ["Lithuania", "Litva"],
  LU: ["Luxembourg", "Luksemburg"],
  MT: ["Malta", "Malta"],
  NL: ["Netherlands", "Nizozemska"],
  PL: ["Poland", "Poljska"],
  PT: ["Portugal", "Portugal"],
  RO: ["Romania", "Rumunjska"],
  SK: ["Slovakia", "Slovačka"],
  SI: ["Slovenia", "Slovenija"],
  ES: ["Spain", "Španjolska"],
  SE: ["Sweden", "Švedska"],
  IS: ["Iceland", "Island"],
  LI: ["Liechtenstein", "Lihtenštajn"],
  NO: ["Norway", "Norveška"],
  CH: ["Switzerland", "Švicarska"],
  GB: ["United Kingdom", "Ujedinjeno Kraljevstvo"],
  AL: ["Albania", "Albanija"],
  BA: ["Bosnia and Herzegovina", "Bosna i Hercegovina"],
  XK: ["Kosovo", "Kosovo"],
  ME: ["Montenegro", "Crna Gora"],
  MK: ["North Macedonia", "Sjeverna Makedonija"],
  RS: ["Serbia", "Srbija"],
} as const;

export type Country = keyof typeof NAMES;
export const COUNTRIES = Object.keys(NAMES) as Country[];
export const DEFAULT_COUNTRY: Country = "HR";

export const isCountry = (value: unknown): value is Country => COUNTRIES.some((c) => c === value);
// The currency a country uses, picked for a property when its country is chosen (still changeable): the euro unless
// listed here (Bulgaria since 2026, Kosovo and Montenegro too), Liechtenstein the Swiss franc.
const OWN_CURRENCY: Partial<Record<Country, Currency>> = {
  CZ: "CZK", DK: "DKK", HU: "HUF", PL: "PLN", RO: "RON", SE: "SEK", IS: "ISK", LI: "CHF", NO: "NOK", CH: "CHF", GB: "GBP",
  AL: "ALL", BA: "BAM", MK: "MKD", RS: "RSD",
};
export const countryCurrency = (country: Country): Currency => OWN_CURRENCY[country] ?? "EUR";
// A saved country (the database checks it is one of these), or Croatia.
export const countryOf = (value: unknown): Country => (isCountry(value) ? value : DEFAULT_COUNTRY);

export const countryName = (locale: Locale, country: Country): string => NAMES[country][locale === "hr" ? 1 : 0];

// The drop-down: every country by its name in the viewer's language.
export function countryOptions(locale: Locale): [Country, string][] {
  const collator = new Intl.Collator(intlLocale[locale]);
  return COUNTRIES.map((c): [Country, string] => [c, countryName(locale, c)]).sort((a, b) => collator.compare(a[1], b[1]));
}

// A list by country (the sidebar, the Properties page): countries A–Z by their name in the viewer's language, each
// keeping the items in the order given (by street, from the database).
export function groupByCountry<T extends { country: string | null }>(items: T[], locale: Locale): { country: Country; name: string; items: T[] }[] {
  const groups = new Map<Country, T[]>();
  for (const item of items) {
    const country = countryOf(item.country);
    groups.set(country, [...(groups.get(country) ?? []), item]);
  }
  const collator = new Intl.Collator(intlLocale[locale]);
  return [...groups]
    .map(([country, items]) => ({ country, name: countryName(locale, country), items }))
    .sort((a, b) => collator.compare(a.name, b.name));
}

// The sidebar's folded countries, in this browser (docs/ui.md, Sidebar): their codes joined by dots.
export const FOLDED_COUNTRIES_COOKIE = "folded-countries";
