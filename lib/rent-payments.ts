// Rent paid a month at a time (docs/ui.md, Rent months): a rented home's rent on Housing, later a tenant's on Lease &
// rent. A month is its 1st (YYYY-MM-01); a payment is all or nothing, with the day it was paid.
import { addMonths, inForce, onDay } from "./lease-rules.ts";

// Rent is followed from this month on: an earlier month without a payment is never "not paid" (it came before kunfin
// asked), though it can still be marked paid.
export const RENT_TRACKED_FROM = "2026-11-01";
// An agreement's rent is followed from RENT_TRACKED_FROM, or from the first month marked paid when that is earlier: a
// gap after it is not paid, while the months before it, never entered, stay unknown (12.12.2026).
export const rentTrackedFrom = (paidMonths: Iterable<string>) => [RENT_TRACKED_FROM, ...paidMonths].sort()[0];
// A month can be marked paid up to this many months ahead (rent paid in advance).
export const MONTHS_AHEAD = 3;

type Agreement = { start_date: string; end_date: string | null; due_day: number | null; rents: { valid_from: string; amount_cents: number }[] };
export type RentMonthState = "paid" | "late" | "due" | "upcoming" | "none";
export type RentMonth = { month: string; dueOn: string; amountCents: number | null; paidOn: string | null; state: RentMonthState; markable: boolean };

// A month's due day (empty: the 1st; a short month's last day), not before the agreement starts.
export function rentDueOn(month: string, agreement: Pick<Agreement, "start_date" | "due_day">): string {
  const due = onDay(month, agreement.due_day ?? 1);
  return due < agreement.start_date ? agreement.start_date : due;
}

// A month that can be marked paid: a month's 1st, at most MONTHS_AHEAD months from now (any month before, also outside
// the agreement).
export const isMarkableMonth = (month: unknown, today: string): month is string =>
  typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(month) && month <= addMonths(today, MONTHS_AHEAD);

// A year's 12 months, for the tiles: paid (on its day); late, once its due day has passed unpaid (from rentTrackedFrom,
// inside the agreement); due, this month's while its day is ahead; upcoming, a later month of the agreement; none
// otherwise (outside the agreement, or before rent was followed). paid: the day each paid month was paid, by month.
export function rentMonths(agreement: Agreement, paid: Map<string, string>, year: string, today: string): RentMonth[] {
  return Array.from({ length: 12 }, (_, i) => rentMonth(agreement, paid, `${year}-${String(i + 1).padStart(2, "0")}-01`, today));
}

function rentMonth(agreement: Agreement, paid: Map<string, string>, month: string, today: string): RentMonth {
  const dueOn = rentDueOn(month, agreement);
  const inside = month >= addMonths(agreement.start_date, 0) && (agreement.end_date === null || dueOn <= agreement.end_date);
  const paidOn = paid.get(month) ?? null;
  const state: RentMonthState = paidOn
    ? "paid"
    : !inside
      ? "none"
      : dueOn < today
        ? month >= rentTrackedFrom(paid.keys())
          ? "late"
          : "none"
        : month === addMonths(today, 0)
          ? "due"
          : "upcoming";
  return { month, dueOn, amountCents: inside ? (inForce(agreement.rents, dueOn)?.amount_cents ?? null) : null, paidOn, state, markable: isMarkableMonth(month, today) };
}

// The month the rent header speaks of: the oldest one late (from rentTrackedFrom), else this month, whatever its
// state (due, paid, or none outside the agreement).
export function headerMonth(agreement: Agreement, paid: Map<string, string>, today: string): RentMonth {
  const thisMonth = addMonths(today, 0);
  for (let month = rentTrackedFrom(paid.keys()); month < thisMonth; month = addMonths(month, 1)) {
    const m = rentMonth(agreement, paid, month, today);
    if (m.state === "late") return m;
  }
  return rentMonth(agreement, paid, thisMonth, today);
}
