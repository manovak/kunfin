export type Locale = "en" | "hr";

// Language names are always shown in their own language.
export const languageNames: Record<Locale, string> = { en: "English", hr: "Hrvatski" };

// For Intl number formatting: "48.5" in English, "48,5" in Croatian.
export const intlLocale: Record<Locale, string> = { en: "en-GB", hr: "hr-HR" };

// The app's time zone: when "today" starts for reminders, leases and the calendar (Settings → Companies → Edit). Calendar dates
// are stored as plain YYYY-MM-DD. Europe/Stockholm until an owner picks another.
export const DEFAULT_TIME_ZONE = "Europe/Stockholm";
// shortcut: one value per app, kept here so todayIso() needs no argument; getMember() sets it on the server for each
// request and AppSettings in the browser. Fine while every request of a copy shares one time zone; pass it explicitly
// if the app ever gets several companies with their own.
let timeZone = DEFAULT_TIME_ZONE;

// An IANA time zone name the runtime knows ("Europe/Zagreb", "Asia/Tokyo").
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function setTimeZone(zone: string | null | undefined): void {
  timeZone = isTimeZone(zone) ? zone : DEFAULT_TIME_ZONE;
}

// Today's date in the app's time zone, as YYYY-MM-DD (en-CA formats that way).
export function todayIso(now: Date = new Date(), zone: string = timeZone): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(now);
}

// 20.12.2026 in both languages, as dates are written in Croatia (the owners' choice). locale kept for callers.
export function formatDate(locale: Locale, isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split("-");
  return `${day}.${month}.${year}`;
}

// What someone typed as 20.10.2026 (or 1.2.2026, with or without a last dot) as 2026-10-20; null if it isn't a real date.
export function parseDate(text: string): string | null {
  const m = /^(\d{1,2})\.\s*(\d{1,2})\.\s*([12]\d{3})\.?$/.exec(text.trim());
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

// Monday..Sunday, short ("Mon", "pon"), for the date calendar; weeks start on Monday, as in Croatia.
export function weekdayNames(locale: Locale): string[] {
  const format = new Intl.DateTimeFormat(intlLocale[locale], { weekday: "short", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, day) => format.format(new Date(Date.UTC(2024, 0, 1 + day)))); // 1 Jan 2024 was a Monday
}

// "Tuesday" / "utorak" for a date.
export function formatWeekday(locale: Locale, isoDate: string): string {
  return new Intl.DateTimeFormat(intlLocale[locale], { weekday: "long", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00Z`));
}

// The hour in the app's time zone (0-23), for the greeting on Home.
export function hourNow(now: Date = new Date(), zone: string = timeZone): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: zone }).format(now));
}

// The counted form of a phrase: English has one and other, Croatian also few (2-4, 22-24, but not 12-14). {n} is the number.
export function plural(locale: Locale, n: number, forms: { one: string; few: string; other: string }): string {
  const rule = new Intl.PluralRules(intlLocale[locale]).select(n);
  return (rule === "one" || rule === "few" ? forms[rule] : forms.other).replace("{n}", formatNumber(locale, n)); // 2,5 in Croatian
}

// "December 2026" / "prosinac 2026." for a 1st-of-month date.
export function formatMonth(locale: Locale, isoDate: string): string {
  return new Intl.DateTimeFormat(intlLocale[locale], { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00Z`));
}

// "Sep 2020": a date's month and year, short, for a use history.
export const formatShortMonth = (locale: Locale, isoDate: string) => `${monthNames(locale)[Number(isoDate.slice(5, 7)) - 1]} ${isoDate.slice(0, 4)}`;

// January..December, short ("Jan", "sij"), for the month picker. English ones are cut to three letters: en-GB gives
// "Sept" beside "Aug" and "Oct".
export function monthNames(locale: Locale): string[] {
  const format = new Intl.DateTimeFormat(intlLocale[locale], { month: "short", timeZone: "UTC" });
  const names = Array.from({ length: 12 }, (_, month) => format.format(new Date(Date.UTC(2000, month, 1))));
  return locale === "en" ? names.map((name) => name.slice(0, 3)) : names;
}

// An amount in its property's currency (lib/currency.ts), with the local symbol ("kr 12,000.00", "12.000,00 kr").
export function formatMoney(locale: Locale, cents: number, currency: string): string {
  return new Intl.NumberFormat(intlLocale[locale], { style: "currency", currency, currencyDisplay: "narrowSymbol" }).format(cents / 100);
}

// Whole units for summary figures ("€9,020"); the exact cents stay in the tabs.
export function formatMoneyWhole(locale: Locale, cents: number, currency: string): string {
  return new Intl.NumberFormat(intlLocale[locale], {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(Math.round(cents / 100));
}

// Cents as a form value ("650" or "650,50"), without thousands separators, so parseCents reads it back.
export function formatAmountInput(locale: Locale, cents: number): string {
  return new Intl.NumberFormat(intlLocale[locale], { minimumFractionDigits: cents % 100 ? 2 : 0, useGrouping: false }).format(cents / 100);
}

// A share (0.032) as a percentage with one decimal: "3.2%" in English, "3,2 %" in Croatian.
export function formatPercent(locale: Locale, ratio: number): string {
  return new Intl.NumberFormat(intlLocale[locale], { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ratio);
}

// A size in bytes, in KB, MB or GB (1000s, as hosts count): "620 MB", "1.2 GB"; one decimal below 10.
export function formatSize(locale: Locale, bytes: number): string {
  const [n, unit] = bytes >= 1e9 ? [bytes / 1e9, "GB"] : bytes >= 1e6 ? [bytes / 1e6, "MB"] : [bytes / 1e3, "KB"];
  return `${new Intl.NumberFormat(intlLocale[locale], { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n)} ${unit}`;
}

// No thousands separators, so the same text can go back into a form field.
export function formatNumber(locale: Locale, n: number): string {
  return new Intl.NumberFormat(intlLocale[locale], { maximumFractionDigits: 2, useGrouping: false }).format(n);
}

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "hr";
}

// Browsers list languages in order of preference; take the first one the app supports.
export function pickLocale(acceptLanguage: string | null): Locale {
  for (const part of (acceptLanguage ?? "").split(",")) {
    const primary = part.split(";")[0].trim().toLowerCase().split("-")[0];
    if (isLocale(primary)) return primary;
  }
  return "en";
}
