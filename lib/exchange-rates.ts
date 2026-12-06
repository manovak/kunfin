import { todayIso } from "@/lib/i18n/locale";
import { ECB_CURRENCIES, FIXED_RATES, OTHER_CURRENCIES, parseCurrencyApi, parseFrankfurter, type Rates } from "@/lib/rates";
import { createClient } from "@/lib/supabase/server";

// The European Central Bank's reference rates, per euro (Frankfurter: free, no key).
const FRANKFURTER = `https://api.frankfurter.dev/v1/latest?base=EUR&symbols=${ECB_CURRENCIES.join(",")}`;
// ALL, MKD and RSD, which the ECB doesn't publish: currency-api (free, no key; not a central bank's rates), from
// jsDelivr, else its own mirror.
const CURRENCY_API = [
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.min.json",
  "https://latest.currency-api.pages.dev/v1/currencies/eur.min.json",
];

// A source's answer as JSON; null when it doesn't answer within 3 s or answers with an error. Nothing about the app or
// its users is sent. Not cached by Next.js: the database keeps each day's rates.
// shortcut: a source that is down is asked again on every Dashboard visit that day (up to 3 s each); remember a failed
// try for some minutes if that ever gets slow.
async function ask(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null; // the last stored rates are used (asOf says from when)
  }
}

// The rates to show amounts of these currencies in one of them (lib/rates.ts sumIn). A currency of theirs with no rate
// stored for today is fetched from its source and stored (the first visit of a day; the Dashboard is the only caller,
// and no scheduled job is needed); when the source fails, its last stored rate stands. A currency that never had one
// is missing from the rates. asOf: the day of the oldest fetched rate among them (null: only fixed ones were needed).
export async function getRates(currencies: string[]): Promise<{ rates: Rates; asOf: string | null }> {
  const fetched: string[] = [...ECB_CURRENCIES, ...OTHER_CURRENCIES].filter((code) => currencies.includes(code));
  if (fetched.length === 0) return { rates: FIXED_RATES, asOf: null };
  const supabase = await createClient();
  const today = todayIso();
  const { data, error: readError } = await supabase.from("latest_rate").select("currency, day, per_eur");
  if (readError) throw readError;
  let stored = data;
  const stale = (codes: readonly string[]) => codes.some((code) => fetched.includes(code) && !stored.some((r) => r.currency === code && r.day === today));
  const [ecb, other] = await Promise.all([
    stale(ECB_CURRENCIES) ? ask(FRANKFURTER).then(parseFrankfurter) : {},
    stale(OTHER_CURRENCIES) ? ask(CURRENCY_API[0]).then(async (json) => parseCurrencyApi(json ?? (await ask(CURRENCY_API[1])))) : {},
  ]);
  const rowsOf = (fresh: Rates, source: string) => Object.entries(fresh).flatMap(([currency, per_eur]) => (per_eur ? [{ currency, day: today, per_eur, source }] : []));
  const rows = [...rowsOf(ecb, "ecb"), ...rowsOf(other, "currency-api")];
  if (rows.length > 0) {
    // Another visit may have stored today's meanwhile: a stored rate stays as it is.
    const { error } = await supabase.from("exchange_rate").upsert(rows, { ignoreDuplicates: true });
    if (error) throw error;
    // The fresh rates replace the older ones here, not by reading again: within one page render Next.js answers a
    // repeated identical read from memory, so a second read would still show the rates from before.
    stored = [...stored.filter((r) => !rows.some((fresh) => fresh.currency === r.currency)), ...rows];
  }
  const rates: Rates = { ...FIXED_RATES };
  for (const r of stored) if (r.currency && r.per_eur) rates[r.currency] = r.per_eur;
  const days = stored.flatMap((r) => (r.currency && r.day && fetched.includes(r.currency) ? [r.day] : []));
  return { rates, asOf: days.sort()[0] ?? null };
}
