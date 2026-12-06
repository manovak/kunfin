import type { Messages } from "./i18n/en.ts";
import { formatShortMonth, type Locale } from "./i18n/locale.ts";
import { historyPeriods, type Use, type UsePeriod } from "./uses.ts";
import { kindOfType } from "./validate.ts";

// A use's name for a property's type: land is "Leased out", a space or a berth "Rented out"; a building, an unknown or no type keeps the general name.
export function nameOfUse(tp: Messages["property"], use: Use, type?: string | null): string {
  const kind = type ? kindOfType(type) : null;
  const byKind: Partial<Record<Use, string>> | undefined = kind && kind !== "building" ? tp.useByKind[kind] : undefined;
  return byKind?.[use] ?? tp.uses[use];
}

// A use history in one line: "Primary home Jan 2020 – Mar 2024 · Long-term rental since Mar 2024" (empty for none).
export function useHistoryText(tp: Messages["property"], locale: Locale, history: UsePeriod[], type?: string | null): string {
  const month = (iso: string) => formatShortMonth(locale, iso);
  return historyPeriods(history)
    .map((p) => (p.to ? tp.period.replace("{to}", month(p.to)) : tp.since).replace("{use}", nameOfUse(tp, p.use, type)).replace("{from}", month(p.from)))
    .join(" · ");
}
