// The Excel export's three sheets (Settings → Backup & Export → Export): Summary (a row per property, then a total per
// currency), Income and Costs (every amount, by date). The amounts are the ones the Dashboard counts (lib/result.ts),
// each named as "How is this calculated?" names it. Figures only: no tenant, guest or member names. Plain, so tested.
import { COST_PARTS, costPartOf, isIncome, type CostPart, type Item } from "./result.ts";
import type { Cell, Sheet } from "./xlsx.ts";

export type ExportProperty = { name: string; city: string; country: string; currency: string; items: (Item & { what: string })[] };
export type ExportTexts = {
  summary: string;
  income: string;
  costs: string;
  title: string; // "{company} · {year}"
  note: string;
  totalIn: string; // "Total in {currency}"
  columns: { property: string; city: string; country: string; currency: string; income: string; costs: string; result: string; date: string; what: string; kind: string; amount: string };
  parts: Record<CostPart, string>;
};

const sum = (items: Item[]) => items.reduce((total, item) => total + item.cents, 0);

export function exportSheets(company: string, year: string, note: string, properties: ExportProperty[], t: ExportTexts): Sheet[] {
  const c = t.columns;
  const figures = (items: Item[]): Cell[] => {
    const income = sum(items.filter(isIncome));
    const costs = items.filter((item) => !isIncome(item));
    const total = sum(costs);
    return [{ cents: income }, ...COST_PARTS.map((part) => ({ cents: sum(costs.filter((item) => costPartOf(item) === part)) })), { cents: total }, { cents: income - total }];
  };
  const currencies = [...new Set(properties.map((p) => p.currency))].sort();
  const summary: Sheet = {
    name: t.summary,
    widths: [32, 16, 14, 10, 14, ...COST_PARTS.map(() => 14), 14, 14],
    rows: [
      { cells: [t.title.replace("{company}", company).replace("{year}", year)], bold: true },
      { cells: [note] },
      { cells: [] },
      { cells: [c.property, c.city, c.country, c.currency, c.income, ...COST_PARTS.map((part) => t.parts[part]), c.costs, c.result], bold: true },
      ...properties.map((p) => ({ cells: [p.name, p.city, p.country, p.currency, ...figures(p.items)] })),
      { cells: [] },
      ...currencies.map((currency) => ({
        cells: [t.totalIn.replace("{currency}", currency), null, null, currency, ...figures(properties.filter((p) => p.currency === currency).flatMap((p) => p.items))],
        bold: true,
      })),
    ],
  };
  // Every amount of one side, by date, then property.
  const lines = (income: boolean) =>
    properties
      .flatMap((p) => p.items.filter((item) => isIncome(item) === income).map((item) => ({ ...item, property: p.name, currency: p.currency })))
      .sort((a, b) => a.date.localeCompare(b.date) || a.property.localeCompare(b.property));
  return [
    summary,
    {
      name: t.income,
      widths: [12, 32, 40, 14, 10],
      rows: [
        { cells: [c.date, c.property, c.what, c.amount, c.currency], bold: true },
        ...lines(true).map((item) => ({ cells: [{ date: item.date }, item.property, item.what, { cents: item.cents }, item.currency] })),
      ],
    },
    {
      name: t.costs,
      widths: [12, 32, 14, 40, 14, 10],
      rows: [
        { cells: [c.date, c.property, c.kind, c.what, c.amount, c.currency], bold: true },
        ...lines(false).map((item) => {
          const part = costPartOf(item);
          return { cells: [{ date: item.date }, item.property, part ? t.parts[part] : null, item.what, { cents: item.cents }, item.currency] };
        }),
      ],
    },
  ];
}
