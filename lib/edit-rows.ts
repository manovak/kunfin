// A property's Edit is an overview: one row per section of its type, each with its answer as the wizard's Check and add
// shows it, and under What the use history, under How you got it the loan. Each row's Change opens that section.
import type { Messages } from "./i18n/en.ts";
import { formatMoneyWhole, formatShortMonth, type Locale } from "./i18n/locale.ts";
import { sectionsFor, type Section } from "./property-sections.ts";
import { useHistoryText } from "./use-name.ts";
import { groupOf, propertyUseOn, type UsePeriod } from "./uses.ts";
import { parseCents, PROPERTY_TYPES } from "./validate.ts";
import { checkRows } from "./wizard-check.ts";

export type EditRow = { section: Section; label: string; value: string; empty: boolean; more?: string };

// values: the property as its form's fields (propertyFormValues); history: its use history; today: for the use now.
// extra: it belongs to a main property, so its Name comes first and it has no What or Where (sectionsFor).
export function editRows(tp: Messages["property"], locale: Locale, values: Record<string, string>, history: UsePeriod[], today: string, extra = false): EditRow[] {
  const type = PROPERTY_TYPES.find((t) => t === values.type);
  if (!type) return [];
  const sections = sectionsFor(type, extra);
  const name: EditRow[] = extra ? [{ section: "name", label: tp.extras.name, value: values.name || tp.wizard.notAdded, empty: !values.name }] : [];
  const use = propertyUseOn(history, today);
  const rows = checkRows(tp, locale, { ...values, use });
  // The loan only for one the owners own (a rental always is) and paid with a loan, as How you got it asks it.
  const loan = (groupOf(use) === "rental" || values.ownership !== "rent") && values.payment === "loan";
  return [...name, ...rows.flatMap((row): EditRow[] => {
    // The wizard's "Comes with it" is its answers; a saved property's extras are their own rows (lib/extras.ts).
    if (row.key === "extras") return [];
    const section: Section = row.key === "register" ? "landRegister" : row.key;
    if (!sections.includes(section)) return [];
    const more = section === "what" ? useHistoryText(tp, locale, history, type) : section === "acquired" && loan ? loanText(tp, locale, values) : "";
    return [{ section, label: row.label, value: row.value, empty: row.empty, ...(more ? { more } : {}) }];
  })];
}

// "Loan: €90,000 · €450 a month · Mar 2020 – Mar 2045", from what is given; empty for a loan with nothing filled in.
function loanText(tp: Messages["property"], locale: Locale, values: Record<string, string>): string {
  const currency = values.currency || "EUR";
  const money = (name: string) => {
    const cents = parseCents(values[name], 11);
    return typeof cents === "number" && cents > 0 ? formatMoneyWhole(locale, cents, currency) : "";
  };
  const month = (name: string) => (values[name] ? formatShortMonth(locale, values[name]) : "");
  const parts = [money("loanAmount"), money("loanPayment") && tp.overview.aMonth.replace("{amount}", money("loanPayment")), [month("loanStart"), month("loanEnd")].filter(Boolean).join(" – ")];
  const text = parts.filter(Boolean).join(" · ");
  return text && `${tp.loan}: ${text}`;
}
