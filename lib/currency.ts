// A property's currency (docs/property-uses.md §8): every amount of the property is in it. The list is the same as the
// database's check on property.currency.
import { intlLocale, type Locale } from "./i18n/locale.ts";

export const CURRENCIES = ["EUR", "ALL", "BAM", "GBP", "CZK", "DKK", "HUF", "ISK", "MKD", "NOK", "PLN", "RON", "RSD", "SEK", "CHF"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const isCurrency = (value: unknown): value is Currency => CURRENCIES.some((c) => c === value);

// The drop-down: EUR first, then the others by their name in the viewer's language, each as "Swedish Krona (SEK)".
export function currencyOptions(locale: Locale): [Currency, string][] {
  const names = new Intl.DisplayNames([intlLocale[locale]], { type: "currency" });
  const option = (code: Currency): [Currency, string] => [code, `${names.of(code)} (${code})`];
  const [euro, ...rest] = CURRENCIES.map(option);
  return [euro, ...rest.sort((a, b) => a[1].localeCompare(b[1], intlLocale[locale]))];
}

// The symbol amounts show with ("kr", "€", "£"), for a field label; the code where there is none ("RSD").
export function currencySymbol(locale: Locale, currency: string): string {
  return (
    new Intl.NumberFormat(intlLocale[locale], { style: "currency", currency, currencyDisplay: "narrowSymbol" })
      .formatToParts(0)
      .find((part) => part.type === "currency")?.value ?? currency
  );
}
