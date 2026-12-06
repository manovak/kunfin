// The owners' result: rent minus owner costs. Every amount counts in full on its due date, never split by days:
// - rent on the 1st of every month a lease covers (its first month on its start date), at the rent in force that day;
//   a cancelled lease never ran;
// - a fixed cost on the 1st of every month from its first month to its last (every 3rd or 12th month for quarterly
//   and yearly ones), at the amount in force;
// - insurance: its yearly premium on its start date and every year on that day while it runs (no start date stored:
//   the 1st of its first premium's month);
// - one-off costs and maintenance the owners paid, on their date;
// - a loan payment every month on the loan start's day (the last day in shorter months), up to the loan's end.
// - a utility bill on its month's 1st, except in a long-term rental's months (the tenant pays it then);
// - a rented home's rent on its due day every month of the agreement (its start in the first month, the month's last
//   day when shorter), at the rent in force, and the part of its deposit kept back on the day the rest came back;
// - a short-term booking's payout as income on its check-in (a cancelled one's too: what was still paid out), and its
//   tourist tax as a cost on that day.
// Tenants' deposits never count. Each amount belongs to the property's use on its date. Dates are plain YYYY-MM-DD; amounts are
// integer cents.
import { addDays, costEndsOn, inForce, monthRange, onDay, shiftDate } from "./lease-rules.ts";
import { historyPeriods, inScope, propertyUseOn, type Use, type UseGroup, type UsePeriod } from "./uses.ts";

type Period = { valid_from: string; amount_cents: number };
type LeaseInput = { start_date: string; end_date: string | null; cancelled_at?: string | null; rent_period: Period[] };
// extra_id: the property's extra a cost is for (lib/extras.ts); its amounts carry it as extraId, for their names.
type CostInput = { id: string; kind?: string; start_date?: string | null; last_month: string | null; contract_amount: (Period & { frequency: string })[]; extra_id?: string | null };
type ExpenseInput = { spent_on: string; amount_cents: number; label?: string; maintenance?: boolean; extra_id?: string | null };
type LoanInput = { payment_cents: number; start: string; end: string };
// A home rented from someone (Housing): its rent on its due day each month (empty: the 1st), and its deposit.
type HomeInput = {
  start_date: string;
  end_date: string | null;
  due_day: number | null;
  rents: Period[];
  deposit_cents: number | null;
  deposit_returned_cents: number | null;
  deposit_returned_on: string | null;
};
// uses: the property's use history. Each amount belongs to the use on its due date, and a card counts only its own
// group's (Result & return the rental months). No history: every day a long-term rental, as before uses existed.
// bills: the utilities' bills (Tenant bills), each on its month's 1st: the tenant's in a long-term rental, the owners'
// cost in any other use.
type BillInput = { id: string; month: string; amount_cents: number };
// A short-term rental's booking (Bookings).
type BookingInput = { check_in: string; check_out: string; payout_cents: number; tourist_tax_cents: number | null; cancelled_at: string | null };
export type ResultInput = {
  leases: LeaseInput[];
  costs: CostInput[];
  expenses: ExpenseInput[];
  loan?: LoanInput | null;
  uses?: UsePeriod[];
  bills?: BillInput[];
  home?: HomeInput | null;
  // A rented extra's agreement (docs/property-types-extras.md §4), counted as the home's, marked with its extra.
  extraHomes?: (HomeInput & { extra_id: string })[];
  bookings?: BookingInput[];
};

// One amount counted: income (rent, a booking's payout), or a cost of one of the kinds (id: the fixed cost or insurance; label: what a one-off cost
// or the maintenance was).
export type Item = { date: string; cents: number; type: "rent" | "cost" | "insurance" | "oneOff" | "maintenance" | "loan" | "utility" | "homeRent" | "homeDeposit" | "booking" | "touristTax"; id?: string; label?: string; extraId?: string };
export const isIncome = (item: Item) => item.type === "rent" || item.type === "booking";
export type Totals = { rent: number; costs: number; result: number };

const PER_MONTH: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };
const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
const firstMonth = (cost: CostInput) => cost.contract_amount.map((a) => a.valid_from).sort()[0];

// Every amount due from `from` to `to` (both included), soonest first.
export function dueItems(input: ResultInput, from: string, to: string): Item[] {
  const items: Item[] = [];
  const add = (item: Item) => item.date >= from && item.date <= to && items.push(item);
  for (const lease of input.leases) {
    if (lease.cancelled_at) continue;
    const until = lease.end_date !== null && lease.end_date < to ? lease.end_date : to;
    for (const month of monthRange(lease.start_date, until)) {
      const date = month < lease.start_date ? lease.start_date : month;
      const rent = inForce(lease.rent_period, date);
      if (rent && date <= until) add({ date, cents: rent.amount_cents, type: "rent" });
    }
  }
  for (const cost of input.costs) {
    const extra = cost.extra_id ? { extraId: cost.extra_id } : {};
    const first = firstMonth(cost);
    if (!first) continue;
    const ends = costEndsOn(cost.last_month);
    const until = ends !== null && ends < to ? ends : to;
    if (cost.kind === "insurance") {
      const start = cost.start_date ?? first;
      for (let year = 0, date = start; date <= until; date = shiftDate(start, 12 * ++year)) {
        const premium = inForce(cost.contract_amount, date);
        if (premium) add({ date, cents: premium.amount_cents, type: "insurance", id: cost.id, ...extra });
      }
    } else {
      for (const month of monthRange(first, until)) {
        const amount = inForce(cost.contract_amount, month);
        if (amount && (monthIndex(month) - monthIndex(first)) % (PER_MONTH[amount.frequency] ?? 1) === 0) {
          add({ date: month, cents: amount.amount_cents, type: "cost", id: cost.id, ...extra });
        }
      }
    }
  }
  for (const expense of input.expenses) {
    const type = expense.maintenance ? "maintenance" : "oneOff";
    add({ date: expense.spent_on, cents: expense.amount_cents, type, ...(expense.label ? { label: expense.label } : {}), ...(expense.extra_id ? { extraId: expense.extra_id } : {}) });
  }
  for (const bill of input.bills ?? []) add({ date: bill.month, cents: bill.amount_cents, type: "utility", id: bill.id });
  // shortcut: a cancelled booking's payout counts on its check-in even when the use has since changed there (cancelled
  // stays aren't held to the short-term rental), so it can fall outside Result & return; revisit if that happens.
  for (const booking of input.bookings ?? []) {
    if (booking.payout_cents > 0) add({ date: booking.check_in, cents: booking.payout_cents, type: "booking" });
    if (!booking.cancelled_at && booking.tourist_tax_cents) add({ date: booking.check_in, cents: booking.tourist_tax_cents, type: "touristTax" });
  }
  // A rented home's rent: in full on its due day each month (the month's last day when shorter; the agreement's start in
  // its first month when the due day comes before it), at the rent in force, up to its end; and the part of its
  // deposit that doesn't come back, on the day it is settled. The deposit paid itself is no cost. A rented extra's the
  // same, marked with it (so it counts as Extras).
  const homes: (HomeInput & { extra_id?: string })[] = [...(input.home ? [input.home] : []), ...(input.extraHomes ?? [])];
  for (const home of homes) {
    const extra = home.extra_id ? { extraId: home.extra_id } : {};
    const until = home.end_date !== null && home.end_date < to ? home.end_date : to;
    for (const month of monthRange(home.start_date, until)) {
      const due = onDay(month, home.due_day ?? 1);
      const date = due < home.start_date ? home.start_date : due;
      const amount = inForce(home.rents, date);
      if (amount && date <= until) add({ date, cents: amount.amount_cents, type: "homeRent", ...extra });
    }
    const kept = (home.deposit_cents ?? 0) - (home.deposit_returned_cents ?? 0);
    if (home.deposit_returned_on && kept > 0) add({ date: home.deposit_returned_on, cents: kept, type: "homeDeposit", ...extra });
  }
  const loan = input.loan;
  if (loan && loan.payment_cents > 0) {
    for (let month = 0, date = loan.start; date <= loan.end && date <= to; date = shiftDate(loan.start, ++month)) {
      add({ date, cents: loan.payment_cents, type: "loan" });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

function totals(items: Item[]): Totals {
  const rent = items.reduce((sum, item) => (isIncome(item) ? sum + item.cents : sum), 0);
  const costs = items.reduce((sum, item) => (isIncome(item) ? sum : sum + item.cents), 0);
  return { rent, costs, result: rent - costs };
}

// Whether an amount counts in a card of this group of uses: its due day's use is in the group, and a utility bill
// never in a long-term rental's months (the tenant pays it; kept for statistics only).
const inGroup = (input: ResultInput, group: UseGroup | Use) => (item: Item) => {
  const use = propertyUseOn(input.uses ?? [], item.date);
  return inScope(use, group) && !(item.type === "utility" && use === "long_term");
};

// The parts of a year the property had a use of the group (inGroup), and the ones it had another use, cut to the year
// (otherPeriods, for the card's note). The first use also covers the time before its date.
function yearUses(input: ResultInput, year: string, group: UseGroup | Use) {
  const [from, to] = [`${year}-01-01`, `${year}-12-31`];
  const periods = historyPeriods(input.uses?.length ? input.uses : [{ use: "long_term", valid_from: from }])
    .map((p, i) => ({ ...p, from: i === 0 ? from : p.from }))
    .filter((p) => p.from <= to && (p.to === null || p.to >= from))
    .map((p) => ({ use: p.use, from: p.from < from ? from : p.from, to: p.to === null || p.to > to ? to : p.to }));
  return {
    inGroup: periods.some((p) => inScope(p.use, group)),
    otherPeriods: periods.filter((p) => !inScope(p.use, group)),
  };
}

// One property's year, for one group of uses (Result & return: the rentals): every amount due in its months (marked
// so far: due up to and including today), the 12 months (rent, costs, the insurance, one-off costs and maintenance to
// name, and the result to date), what is in so far and what is expected for the whole year. A past year is all so far;
// a future one has nothing so far. inGroup: the year had any day of the group; otherPeriods: its days of other uses.
// group: a group of uses, or one use (the Dashboard's long-term and short-term rentals, primary and holiday homes).
export function yearResult(input: ResultInput, year: string, today: string, group: UseGroup | Use = "rental") {
  const items = dueItems(input, `${year}-01-01`, `${year}-12-31`)
    .filter(inGroup(input, group))
    .map((item) => ({ ...item, soFar: item.date <= today }));
  const status: "past" | "current" | "future" = year < today.slice(0, 4) ? "past" : year > today.slice(0, 4) ? "future" : "current";
  let toDate = 0;
  const months = Array.from({ length: 12 }, (_, i) => {
    const inMonth = items.filter((item) => Number(item.date.slice(5, 7)) === i + 1);
    const { rent, costs, result } = totals(inMonth);
    toDate += result;
    return { rent, costs, events: inMonth.filter((item) => item.type === "insurance" || item.type === "oneOff" || item.type === "maintenance"), toDate };
  });
  // The months the property had the group's use on their 1st, up to this month in the current year: what the home
  // card's average a month divides by.
  const lastMonth = status === "current" ? Number(today.slice(5, 7)) : 12;
  const monthsInGroup = Array.from({ length: lastMonth }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`).filter(
    (first) => inScope(propertyUseOn(input.uses ?? [], first), group),
  ).length;
  const soFar = totals(items.filter((item) => item.soFar));
  const expected = totals(items);
  // The home card's "about … a month": the costs so far (expected, for a year that hasn't started) over those months.
  const costPerMonth = monthsInGroup > 0 ? Math.round((status === "future" ? expected.costs : soFar.costs) / monthsInGroup) : 0;
  return { status, items, months, soFar, expected, monthsInGroup, costPerMonth, ...yearUses(input, year, group) };
}

// The years a property's cards offer: from the purchase year (else the year it was first rented: its first lease or
// booking) to next year. asked (?year=) picks one, else this year. firstRental: that first lease's start or booking's
// check-in.
export function cardYears(property: { purchase_year: number | null }, input: ResultInput, today: string, asked: string | string[] | undefined) {
  const thisYear = Number(today.slice(0, 4));
  const firstRental = [...input.leases.filter((l) => !l.cancelled_at).map((l) => l.start_date), ...(input.bookings ?? []).filter((b) => !b.cancelled_at || b.payout_cents > 0).map((b) => b.check_in)].sort()[0];
  const fromYear = Math.min(property.purchase_year ?? (firstRental ? Number(firstRental.slice(0, 4)) : thisYear), thisYear);
  const years = Array.from({ length: thisYear + 2 - fromYear }, (_, i) => String(fromYear + i));
  const year = typeof asked === "string" && years.includes(asked) ? asked : String(thisYear);
  return { firstRental, fromYear, years, year };
}

// Occupancy (Result & return of a short-term rental): of the nights that have passed in the year while the property was
// a short-term rental, how many were booked. A night is its evening's date: a stay's nights run from its check-in to the
// day before its check-out, and today's hasn't passed yet. A cancelled stay has none. null: no such night has passed
// (a future year, or before the short-term rental starts). A first use reaches back before its date for results, but
// not here: a property first used as a short-term rental counts from that date, or its first booking if earlier.
export function occupancy(bookings: { check_in: string; check_out: string; cancelled_at: string | null }[], uses: UsePeriod[], year: string, today: string) {
  const stays = bookings.filter((b) => !b.cancelled_at);
  const first = historyPeriods(uses)[0];
  const from = first?.use === "short_term" ? [first.from, ...stays.map((b) => b.check_in)].sort()[0] : "";
  let booked = 0;
  let passed = 0;
  for (let night = `${year}-01-01`; night <= `${year}-12-31` && night < today; night = addDays(night, 1)) {
    if (night < from || propertyUseOn(uses, night) !== "short_term") continue;
    passed++;
    if (stays.some((b) => b.check_in <= night && night < b.check_out)) booked++;
  }
  return passed === 0 ? null : { booked, passed };
}

// A year's costs by kind, for the home card's bar: housing (the loan; the rent of a rented home later), bills (fixed
// and one-off costs), utilities, insurance, maintenance; and extras: whatever is marked with one of the property's
// garages, parking spots or storage (its rent or fees, one-off costs, insurance, maintenance), whatever its type.
export const COST_PARTS = ["housing", "bills", "utilities", "insurance", "maintenance", "extras"] as const; // the bar's fixed order
export type CostPart = (typeof COST_PARTS)[number];
const PART: Record<Exclude<Item["type"], "rent" | "booking">, Exclude<CostPart, "extras">> = {
  loan: "housing",
  touristTax: "bills",
  cost: "bills",
  oneOff: "bills",
  utility: "utilities",
  homeRent: "housing",
  homeDeposit: "housing",
  insurance: "insurance",
  maintenance: "maintenance",
};
// The kinds the money cards show (dashboard v2, 14.11.2026): housing (the loan, a rented home's rent), bills &
// utilities (with fixed and one-off costs and maintenance), insurance and extras (28.11.2026), in this order.
export const KINDS = ["housing", "bills", "insurance", "extras"] as const;
export type Kind = (typeof KINDS)[number];
export const kindsOf = (parts: Record<CostPart, number>): Record<Kind, number> => ({
  housing: parts.housing,
  bills: parts.bills + parts.utilities + parts.maintenance,
  insurance: parts.insurance,
  extras: parts.extras,
});
export const costPartOf = (item: Item): CostPart | null => (item.type === "rent" || item.type === "booking" ? null : item.extraId ? "extras" : PART[item.type]);
export function costParts(items: Item[]): Record<CostPart, number> {
  const parts: Record<CostPart, number> = { housing: 0, bills: 0, utilities: 0, insurance: 0, maintenance: 0, extras: 0 };
  for (const item of items) {
    const part = costPartOf(item);
    if (part) parts[part] += item.cents;
  }
  return parts;
}

// What one fixed cost or insurance has counted up to today and from which day, for the warning before removing it
// (that takes it out of past results too). null: nothing counted yet.
export function countedSoFar(cost: CostInput, today: string): { cents: number; since: string } | null {
  const items = dueItems({ leases: [], costs: [cost], expenses: [] }, "0001-01-01", today);
  return items.length > 0 ? { cents: items.reduce((sum, item) => sum + item.cents, 0), since: items[0].date } : null;
}

// How much the results up to today move when one of a cost's amounts (the one from validFrom) goes: what the cost
// counted with it minus what it counts without it, so a positive number means the results go up. 0 when the months it
// covered cost the same either way, or it hasn't started.
export function removalChange(cost: CostInput, validFrom: string, today: string): number {
  const counted = (c: CostInput) => countedSoFar(c, today)?.cents ?? 0;
  return counted(cost) - counted({ ...cost, contract_amount: cost.contract_amount.filter((a) => a.valid_from !== validFrom) });
}

// Several properties' totals added up (the Dashboard).
export function sumResults(results: Totals[]): Totals {
  return results.reduce((sum, r) => ({ rent: sum.rent + r.rent, costs: sum.costs + r.costs, result: sum.result + r.result }), { rent: 0, costs: 0, result: 0 });
}
