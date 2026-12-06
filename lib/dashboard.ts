// The Dashboard's money rows (dashboard v2, 13.11.2026): properties added up in the viewer's currency ("Show amounts
// in", lib/rates.ts) from their years as yearResult counts them. Amounts are integer cents; a total is rounded once.
import { sumIn, type Rates } from "./rates.ts";
import { yearResult, type ResultInput } from "./result.ts";
import { inScope, propertyUseOn, type Use, type UseGroup } from "./uses.ts";

type Month = { rent: number; costs: number };

// One property's share of a group (long-term rentals, a home): its currency, this year's months and what is in so far
// (yearResult for the group), last year's months, whether it had the group's use on each of last year's 1sts, and what
// last year must have for a change to show (rule).
export type GroupPart = {
  currency: string;
  months: Month[];
  soFar: { rent: number; costs: number; result: number };
  before: Month[];
  beforeInUse: boolean[];
  rule: ChangeRule;
};

// A property's share of a group in `year` (the Dashboard: this year; a property's Overview: the year picked): the
// year as yearResult counts it for the group, the year before's months, and whether it had the group's use on each of
// that year's 1sts.
export function yearPart(input: ResultInput, currency: string, year: string, today: string, group: UseGroup | Use, rule: ChangeRule) {
  const before = String(Number(year) - 1);
  const now = yearResult(input, year, today, group);
  const beforeInUse = Array.from({ length: 12 }, (_, i) => inScope(propertyUseOn(input.uses ?? [], `${before}-${String(i + 1).padStart(2, "0")}-01`), group));
  const part: GroupPart = { currency, months: now.months, soFar: now.soFar, before: yearResult(input, before, today, group).months, beforeInUse, rule };
  return { now, part };
}

// What last year must have in every month from January to this month for a change to show (backlog 14.11.2026):
// "amount" any amount (a home's costs); "rent" rent coming in (long-term rentals, so a year rented only from autumn
// isn't compared); "use" the group's use (short-term rentals: their income is seasonal, so a property let short-term
// all those months is enough).
export type ChangeRule = "amount" | "rent" | "use";
const hadData: Record<ChangeRule, (part: GroupPart, i: number) => boolean> = {
  amount: (p, i) => p.before[i].rent !== 0 || p.before[i].costs !== 0,
  rent: (p, i) => p.before[i].rent !== 0,
  use: (p, i) => p.beforeInUse[i],
};

// A group's figures in `to`: what is in so far (each a sumIn: "≈" when converted, currencies without a rate left out),
// the 12 months (rent and costs, for the Dashboard's line chart), and the change against last year in whole percent for the result and the costs. A change compares the same months of
// both years, January to this month (lastMonth), and only when last year had what each property's rule asks in every
// one of them, for each property counted this year (else null, as when last year's total is 0). lastYear: last year's
// result over those months (the Total card's second bar), null when not compared.
export function groupFigures(parts: GroupPart[], to: string, rates: Rates, lastMonth: number) {
  const sum = (pick: (part: GroupPart) => number) => sumIn(parts.map((p) => ({ cents: pick(p), currency: p.currency })), to, rates);
  const upTo = (months: (part: GroupPart) => Month[], field: "costs" | "result") =>
    sumIn(
      parts.flatMap((p) => months(p).slice(0, lastMonth).map((m) => ({ cents: field === "result" ? m.rent - m.costs : m.costs, currency: p.currency }))),
      to,
      rates,
    ).cents;
  // Each property counted this year, on its own: one rented all of last year mustn't vouch for one rented from autumn.
  const counted = parts.filter((p) => p.months.slice(0, lastMonth).some((m) => m.rent !== 0 || m.costs !== 0));
  const complete = (p: GroupPart) => Array.from({ length: lastMonth }, (_, i) => hadData[p.rule](p, i)).every(Boolean);
  const comparable = lastMonth > 0 && counted.length > 0 && counted.every(complete);
  const change = (field: "costs" | "result") => {
    const before = comparable ? upTo((p) => p.before, field) : 0;
    return before === 0 ? null : Math.round(((upTo((p) => p.months, field) - before) / Math.abs(before)) * 100);
  };
  return {
    soFar: { rent: sum((p) => p.soFar.rent), costs: sum((p) => p.soFar.costs), result: sum((p) => p.soFar.result) },
    months: Array.from({ length: 12 }, (_, i) => ({ rent: sum((p) => p.months[i].rent).cents, costs: sum((p) => p.months[i].costs).cents })),
    change: { result: change("result"), costs: change("costs") },
    lastYear: comparable ? { result: upTo((p) => p.before, "result") } : null,
  };
}
