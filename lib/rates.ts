// Exchange rates for the Dashboard's "Show amounts in" (backlog, 12.11.2026): amounts of properties in different
// currencies added up in one. A rate is what one euro is in a currency; every conversion goes through the euro. Amounts
// are integer cents; a converted total is rounded to whole cents once.

// EUR is 1 and the Bosnian mark is fixed to the euro by law; the others are fetched and stored (lib/exchange-rates.ts).
export const FIXED_RATES = { EUR: 1, BAM: 1.95583 } as const;
// The European Central Bank's reference rates (via Frankfurter), and the currencies it doesn't publish (currency-api).
export const ECB_CURRENCIES = ["GBP", "CZK", "DKK", "HUF", "ISK", "NOK", "PLN", "RON", "SEK", "CHF"] as const;
export const OTHER_CURRENCIES = ["ALL", "MKD", "RSD"] as const;

// Each currency's rate, by its code; none for a currency never fetched.
export type Rates = Record<string, number | undefined>;

const field = (json: unknown, name: string): unknown => (typeof json === "object" && json !== null && Object.hasOwn(json, name) ? (json as Record<string, unknown>)[name] : null);
// A source's answer is outside our control: only positive, finite numbers under the codes asked for are rates.
function pick(rates: unknown, codes: readonly string[], key: (code: string) => string): Rates {
  const picked: Rates = {};
  for (const code of codes) {
    const value = field(rates, key(code));
    if (typeof value === "number" && Number.isFinite(value) && value > 0) picked[code] = value;
  }
  return picked;
}

// Frankfurter's answer for base EUR ({ base: "EUR", rates: { SEK: 11.06, … } }): the ECB currencies with a usable rate.
export const parseFrankfurter = (json: unknown): Rates => (field(json, "base") === "EUR" ? pick(field(json, "rates"), ECB_CURRENCIES, (code) => code) : {});

// currency-api's answer for the euro ({ eur: { all: 90.6, … } }): ALL, MKD and RSD with a usable rate.
export const parseCurrencyApi = (json: unknown): Rates => pick(field(json, "eur"), OTHER_CURRENCIES, (code) => code.toLowerCase());

// An amount in another currency, in cents and not rounded (a total rounds once: sumIn); null without a rate for either.
export function convert(cents: number, from: string, to: string, rates: Rates): number | null {
  if (from === to) return cents;
  const [perEurFrom, perEurTo] = [rates[from], rates[to]];
  return perEurFrom && perEurTo ? (cents / perEurFrom) * perEurTo : null;
}

// Amounts of several currencies as one total in `to`, rounded to whole cents once. approx: some of it was converted
// (shown with "≈"); missing: the currencies without a rate, whose amounts are left out, never counted as if they were
// in `to`. An amount of nothing is neither.
export function sumIn(amounts: { cents: number; currency: string }[], to: string, rates: Rates): { cents: number; approx: boolean; missing: string[] } {
  let total = 0;
  let approx = false;
  const missing = new Set<string>();
  for (const { cents, currency } of amounts) {
    if (cents === 0) continue;
    const converted = convert(cents, currency, to, rates);
    if (converted === null) missing.add(currency);
    else {
      total += converted;
      approx ||= currency !== to;
    }
  }
  return { cents: Math.round(total), approx, missing: [...missing] };
}
