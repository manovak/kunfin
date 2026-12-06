// The cost summary's figures (components/cost-summary.tsx; backlog 8.11.2026): the change against last year, last
// year's part when it was tracked only from some month, and the average per month. Amounts by date
// (YYYY-MM-DD, any day of its month), in integer cents.
import { sameMonths } from "./lease-rules.ts";

export type Amount = { month: string; amount_cents: number };

const monthOf = (amount: Amount) => Number(amount.month.slice(5, 7));
const inYear = (amounts: Amount[], year: string) => amounts.filter((a) => a.month.startsWith(year));
const sum = (amounts: Amount[]) => amounts.reduce((total, a) => total + a.amount_cents, 0);
const percent = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
// The last month counted in a year: this month in this year, December in a past one, none in one ahead.
const lastCounted = (year: string, today: string) => (year < today.slice(0, 4) ? 12 : year === today.slice(0, 4) ? Number(today.slice(5, 7)) : 0);

// The year before the one shown, for the whole page: "complete" when it has a cost in every month (any kind), else
// "partial" from its first month with one (its total, for "2025: €285.10 (from Aug)"), or "none".
export type LastYear = { kind: "complete" } | { kind: "partial"; from: string; cents: number } | { kind: "none" };
export function lastYear(amounts: Amount[], year: string): LastYear {
  const before = inYear(amounts, String(Number(year) - 1));
  if (before.length === 0) return { kind: "none" };
  const months = new Set(before.map(monthOf));
  if (months.size === 12) return { kind: "complete" };
  const first = Math.min(...months);
  return { kind: "partial", from: `${Number(year) - 1}-${String(first).padStart(2, "0")}-01`, cents: sum(before) };
}

// The changes against last year in whole percent (null: nothing to compare). Utilities month for month (sameMonths:
// only months with a bill in both years, this year up to this month), since their total grows as bills come in. Fixed
// costs (this year's as scheduled) and one-off costs (so far) as year totals, but only when last year is complete. The
// total adds each part by its rule, so it doesn't drop just because this year's bills aren't all in yet.
// utilities: each utility's bills; fixed: every fixed cost's due amounts; oneOff: the one-off costs.
export function costChanges(parts: { utilities: Amount[][]; fixed: Amount[]; oneOff: Amount[] }, year: string, today: string) {
  const previous = String(Number(year) - 1);
  const last = lastYear([...parts.utilities.flat(), ...parts.fixed, ...parts.oneOff], year);
  const bills = sameMonths(parts.utilities, year, today);
  if (last.kind !== "complete") return { lastYear: last, total: null, fixed: null, oneOff: null };
  const [fixedNow, fixedBefore] = [sum(inYear(parts.fixed, year)), sum(inYear(parts.fixed, previous))];
  const [oneOffNow, oneOffBefore] = [sum(inYear(parts.oneOff, year)), sum(inYear(parts.oneOff, previous))];
  return {
    lastYear: last,
    total: percent(bills.now + fixedNow + oneOffNow, bills.before + fixedBefore + oneOffBefore),
    fixed: percent(fixedNow, fixedBefore),
    oneOff: percent(oneOffNow, oneOffBefore),
  };
}

// The average per month so far: the year's costs up to its last month counted (this month in this year; fixed costs
// scheduled ahead not yet), over the months from its first with a cost to that one. null with no cost to average.
export function monthlyAverage(amounts: Amount[], year: string, today: string): number | null {
  const last = lastCounted(year, today);
  const counted = inYear(amounts, year).filter((a) => monthOf(a) <= last);
  if (counted.length === 0) return null;
  const first = Math.min(...counted.map(monthOf));
  return Math.round(sum(counted) / (last - first + 1));
}
