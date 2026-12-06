// The month calendar on Home: everything with a date, not only what is inside the Needs attention windows.
// Plain YYYY-MM-DD strings, as in lease-rules.
import { rentDueItems, tenantNames, type AttentionItem } from "./attention.ts";
import { shiftDate } from "./lease-rules.ts";

// until: the last day of a cost that ends (its reminder's repeats stop there).
type ReminderIn = {
  id: string;
  property_id: string | null;
  contract_id: string | null;
  title: string;
  due_on: string;
  starts_on: string;
  repeat: string;
  notes: string | null;
  created_by: string;
  until?: string | null;
};
type PolicyIn = { id: string; property_id: string; renewal_date: string | null; company: { name: string } | null };
type LeaseIn = {
  id: string;
  property_id: string;
  start_date: string;
  end_date: string | null;
  rent_period: { valid_from: string; amount_cents: number }[];
  tenant: { first_name: string; last_name: string }[];
  currency: string;
  due_day?: number | null;
  rent_payment?: { month: string }[];
};

// done: a done reminder, rent marked received or paid, or a lease start, lease end or rent change already past (kept
// as history, shown grey).
export type CalendarItem = AttentionItem & { done: boolean };

const STEP: Partial<Record<string, number>> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };
const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

// The days in [from, to] a reminder falls on: its date and, when it repeats, every later date counted from starts_on
// (as the database's reminder_next does, so one on the 31st stays on the month's last day).
export function reminderDates(r: Pick<ReminderIn, "due_on" | "starts_on" | "repeat">, from: string, to: string): string[] {
  const step = STEP[r.repeat];
  if (!step) return r.due_on >= from && r.due_on <= to ? [r.due_on] : [];
  const dates: string[] = [];
  for (let n = Math.max(0, Math.floor(monthsBetween(r.starts_on, from > r.due_on ? from : r.due_on) / step)); ; n++) {
    const date = shiftDate(r.starts_on, n * step);
    if (date > to) break;
    if (date >= from && date >= r.due_on) dates.push(date);
  }
  return dates;
}

// Everything with a date in [from, to], soonest first. An insurance renewal that has passed stays open (red) until
// it is renewed, and so does rent not marked received or paid, as in Needs attention.
export function calendarItems(
  input: { open: ReminderIn[]; done: ReminderIn[]; policies: PolicyIn[]; leases: LeaseIn[]; homes?: Parameters<typeof rentDueItems>[0]["homes"] },
  from: string,
  to: string,
  today: string,
): CalendarItem[] {
  const inRange = (date: string) => date >= from && date <= to;
  const items: CalendarItem[] = [
    ...input.open.flatMap((r) =>
      reminderDates(r, from, r.until && r.until < to ? r.until : to).map((date) => ({ kind: "reminder" as const, key: `r-${r.id}-${date}`, date, propertyId: r.property_id, reminder: r, done: false })),
    ),
    ...input.done
      .filter((r) => inRange(r.due_on))
      .map((r) => ({ kind: "reminder" as const, key: `d-${r.id}`, date: r.due_on, propertyId: r.property_id, reminder: r, done: true })),
    ...input.policies.flatMap((p) =>
      p.renewal_date && inRange(p.renewal_date)
        ? [{ kind: "insurance" as const, key: `i-${p.id}`, date: p.renewal_date, propertyId: p.property_id, insurer: p.company?.name ?? null, done: false }]
        : [],
    ),
    ...input.leases.flatMap((l) =>
      inRange(l.start_date)
        ? [{ kind: "leaseStart" as const, key: `s-${l.id}`, date: l.start_date, propertyId: l.property_id, tenants: tenantNames(l), done: l.start_date < today }]
        : [],
    ),
    ...input.leases.flatMap((l) =>
      l.end_date && inRange(l.end_date)
        ? [{ kind: "leaseEnd" as const, key: `e-${l.id}`, date: l.end_date, propertyId: l.property_id, tenants: tenantNames(l), done: l.end_date < today }]
        : [],
    ),
    // A lease's first rent is its start, not a change.
    ...input.leases.flatMap((l) =>
      l.rent_period
        .filter((p) => p.valid_from !== l.start_date && inRange(p.valid_from))
        .map((p) => ({
          kind: "rentChange" as const,
          key: `c-${l.id}-${p.valid_from}`,
          date: p.valid_from,
          propertyId: l.property_id,
          amountCents: p.amount_cents,
          currency: l.currency,
          done: p.valid_from < today,
        })),
    ),
    ...rentDueItems(input, from, to).map(({ paid, ...item }) => ({ ...item, done: paid })),
  ];
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

// A day's colour: overdue (something open whose date has passed), planned (something open still to come),
// done (only done or past items), or none.
export function dayState(items: CalendarItem[], date: string, today: string): "overdue" | "planned" | "done" | null {
  const day = items.filter((i) => i.date === date);
  if (day.some((i) => !i.done)) return date < today ? "overdue" : "planned";
  return day.length > 0 ? "done" : null;
}

// The days of a month ("2026-10") and how many blanks come before the 1st in a Monday-first week, and after the last
// day: every month fills six weeks (42 cells), so the calendar's height never changes from month to month.
export function monthGrid(month: string) {
  const [year, m] = month.split("-").map(Number);
  const blanks = (new Date(Date.UTC(year, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { blanks, after: 42 - blanks - count, days: Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`) };
}
