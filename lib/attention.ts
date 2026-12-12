// What needs the owners' attention, everything from 30 days before its date (red once it has passed): their own
// reminders (the calendar shows them all, and after Done the next time waits for its own 30 days), plus items worked out
// from stored dates (not stored twice): an insurance renewal, a lease start, a lease end (from its notice period before
// when that is longer: 2 months without one), a rent change, a deposit not recorded as paid (before the lease starts),
// an ended lease's deposit return from the end until it is recorded (and a cancelled lease's, when its deposit was
// paid, from the day it was cancelled), and a rented home's rent before its due day. attentionTone says how each
// stands out: late, due within 7 days, or later.
// Plain YYYY-MM-DD strings, as in lease-rules.
import { addDays, addMonths, inForce, monthRange, shiftDate } from "./lease-rules.ts";
import { rentDueOn, rentTrackedFrom } from "./rent-payments.ts";

// contract_id: a fixed cost's own reminder, changed on Bills (with the cost) rather than in the reminder dialog;
// maintenance_id: a maintenance entry's own (Remind me next time), changed in the entry's dialog on Maintenance;
// provider_id: a utility's or fixed cost's contract end (provider: its utility, if one), changed with that contract.
// until: the last day of a cost that ends (its reminder stops after it).
type ReminderIn = {
  id: string;
  property_id: string | null;
  contract_id: string | null;
  maintenance_id?: string | null;
  provider_id?: string | null;
  provider?: { utility_id: string | null } | null;
  title: string;
  due_on: string;
  repeat: string;
  notes: string | null;
  created_by: string;
  until?: string | null;
  extra_id?: string | null; // the property's extra it is for (lib/extras.ts)
};

const WINDOW_DAYS = 30; // everything shows this many days before its date
const SOON_DAYS = 7; // and stands out (blue) from this many days before, today included
type PolicyIn = { id: string; property_id: string; renewal_date: string | null; company: { name: string } | null };
type LeaseIn = {
  id: string;
  property_id: string;
  start_date: string;
  end_date: string | null;
  notice_months: number | null;
  deposit_cents: number | null;
  deposit_paid_on: string | null;
  deposit_returned_on: string | null;
  rent_period: { valid_from: string; amount_cents: number }[];
  tenant: { first_name: string; last_name: string }[];
  currency: string; // the lease's, which is its property's
  // The rent's due day (empty: the 1st) and the months received (Rent received); left out where they don't matter.
  due_day?: number | null;
  rent_payment?: { month: string }[];
};

// A lease cancelled after its deposit was paid, with the refund not recorded yet; cancelled_on: the day, owners' time.
type CancelledIn = { id: string; property_id: string; cancelled_on: string; deposit_cents: number | null; tenant: { first_name: string; last_name: string }[] };

// "Ana Horvat, Ivan Horvat"
export const tenantNames = (lease: Pick<LeaseIn, "tenant">) => lease.tenant.map((p) => `${p.first_name} ${p.last_name}`).join(", ");

// What a tenant's rent days need of a lease (the calendar passes less than Needs attention).
type RentLease = Pick<LeaseIn, "id" | "property_id" | "start_date" | "end_date" | "rent_period" | "tenant" | "currency" | "due_day" | "rent_payment">;

type Base = { key: string; date: string };
export type AttentionItem =
  | (Base & { kind: "reminder"; propertyId: string | null; reminder: ReminderIn })
  | (Base & { kind: "insurance"; propertyId: string; insurer: string | null })
  | (Base & { kind: "leaseStart"; propertyId: string; tenants: string })
  | (Base & { kind: "leaseEnd"; propertyId: string; tenants: string })
  | (Base & { kind: "rentChange"; propertyId: string; amountCents: number; currency: string })
  | (Base & { kind: "depositReturn"; propertyId: string; leaseId: string; tenants: string })
  | (Base & { kind: "depositUnpaid"; propertyId: string; tenants: string })
  | (Base & { kind: "homeRentDue"; propertyId: string; amountCents: number; currency: string; homeLeaseId: string; month: string; extraId: string | null })
  | (Base & { kind: "tenantRent"; propertyId: string; amountCents: number; currency: string; leaseId: string; month: string; tenants: string })
  | (Base & { kind: "backupDue"; propertyId: null })
  | (Base & { kind: "tenantReview"; propertyId: string; tenantId: string; tenantName: string; left: string });

// Administrators only: a former tenant's contact details or lease documents to review (lib/tenant-review.ts), from 30 days before.
type TenantReviewIn = { id: string; name: string; propertyId: string; left: string; reviewOn: string };

const BACKUP_EVERY_MONTHS = 6; // the owner's choice (11.12.2026)
// Administrators only (lastBackup undefined for the others): a backup is due 6 months after the last one (YYYY-MM-DD), or
// today when there has been none, and shows from that day until one is made.
const backupDue = (lastBackup: string | null | undefined, today: string): AttentionItem[] => {
  if (lastBackup === undefined) return [];
  const date = lastBackup === null ? today : shiftDate(lastBackup, BACKUP_EVERY_MONTHS);
  return date <= today ? [{ kind: "backupDue", key: "backup", date, propertyId: null }] : [];
};

// A home rented from someone (Housing): its agreement, its due day (empty: the 1st), its rent over time and the months
// paid (lib/rent-payments.ts). extra_id: a rented extra's, on its main property (the Extras tab).
type HomeLeaseIn = {
  id: string;
  property_id: string;
  extra_id?: string | null;
  start_date: string;
  end_date: string | null;
  due_day: number | null;
  currency: string;
  home_rent: { valid_from: string; amount_cents: number }[];
  rent_payment: { month: string }[];
};

// The "Deposit paid" button came on this day; leases that started earlier are not asked about their deposit.
export const DEPOSIT_PAID_FROM = "2026-10-23";

const DEFAULT_NOTICE_MONTHS = 2;

// The items each source brings, before any window: Needs attention and All upcoming build them the same way.
// A fixed cost's reminder whose cost has ended before its date brings none.
const reminderItems = (reminders: ReminderIn[]): AttentionItem[] =>
  reminders
    .filter((r) => !(r.until && r.due_on > r.until))
    .map((r) => ({ kind: "reminder", key: `r-${r.id}`, date: r.due_on, propertyId: r.property_id, reminder: r }));
const renewal = (p: PolicyIn, date: string): AttentionItem => ({ kind: "insurance", key: `i-${p.id}`, date, propertyId: p.property_id, insurer: p.company?.name ?? null });
const leaseStart = (l: LeaseIn): AttentionItem => ({ kind: "leaseStart", key: `s-${l.id}`, date: l.start_date, propertyId: l.property_id, tenants: tenantNames(l) });
const leaseEnd = (l: LeaseIn, date: string): AttentionItem => ({ kind: "leaseEnd", key: `e-${l.id}`, date, propertyId: l.property_id, tenants: tenantNames(l) });
// A lease's later rents (its first rent is its start, not a change).
const rentChanges = (l: LeaseIn): AttentionItem[] =>
  l.rent_period
    .filter((p) => p.valid_from !== l.start_date)
    .map((p) => ({ kind: "rentChange", key: `c-${l.id}-${p.valid_from}`, date: p.valid_from, propertyId: l.property_id, amountCents: p.amount_cents, currency: l.currency }));
// An agreement's rent not yet marked paid (a rented home's, or a tenant's lease), at the rent in force on its due day (a
// due day before the start becomes the start), while it runs: each month whose day has passed since rent is followed
// (rentTrackedFrom: overdue, until marked), and the next one from today on (this month's or the next).
function unpaidRents(
  a: { start_date: string; end_date: string | null; due_day?: number | null; rents: { valid_from: string; amount_cents: number }[]; paid?: { month: string }[] },
  today: string,
): { month: string; date: string; amountCents: number }[] {
  const paid = new Set((a.paid ?? []).map((p) => p.month));
  const tracked = rentTrackedFrom(paid);
  const firstMonth = addMonths(a.start_date, 0);
  const from = [firstMonth, [tracked, addMonths(today, 0)].sort()[0]].sort()[1];
  const rents: { month: string; date: string; amountCents: number }[] = [];
  // Up to the month after this one, or after the agreement's first month when it starts later.
  for (const month of monthRange(from, addMonths([addMonths(today, 0), firstMonth].sort()[1], 1))) {
    const date = rentDueOn(month, { start_date: a.start_date, due_day: a.due_day ?? null });
    const rent = inForce(a.rents, date);
    if (paid.has(month) || !rent || (a.end_date !== null && date > a.end_date) || (date < today && month < tracked)) continue;
    rents.push({ month, date, amountCents: rent.amount_cents });
    if (date >= today) break;
  }
  return rents;
}
// Every rent due day in [from, to] while the agreement runs, paid or not, from the month rent is followed
// (rentTrackedFrom: earlier months were never marked): the calendar's.
function rentDays(
  a: { start_date: string; end_date: string | null; due_day?: number | null; rents: { valid_from: string; amount_cents: number }[]; paid?: { month: string }[] },
  from: string,
  to: string,
): { month: string; date: string; amountCents: number; paid: boolean }[] {
  const paid = new Set((a.paid ?? []).map((p) => p.month));
  const first = [addMonths(a.start_date, 0), addMonths(from, 0), rentTrackedFrom(paid)].sort()[2];
  if (first > to) return [];
  return monthRange(first, addMonths(to, 0)).flatMap((month) => {
    const date = rentDueOn(month, { start_date: a.start_date, due_day: a.due_day ?? null });
    const rent = inForce(a.rents, date);
    return !rent || date < from || date > to || (a.end_date !== null && date > a.end_date) ? [] : [{ month, date, amountCents: rent.amount_cents, paid: paid.has(month) }];
  });
}
// A rented home's (Housing) or extra's (the Extras tab): "Rent due", Done marks its month paid.
const homeRentItem = (h: HomeLeaseIn, r: { month: string; date: string; amountCents: number }): AttentionItem => ({
  kind: "homeRentDue",
  key: `h-${h.id}-${r.date}`,
  date: r.date,
  propertyId: h.property_id,
  amountCents: r.amountCents,
  currency: h.currency,
  homeLeaseId: h.id,
  month: r.month,
  extraId: h.extra_id ?? null,
});
const homeRentDue = (h: HomeLeaseIn, today: string): AttentionItem[] => unpaidRents({ ...h, rents: h.home_rent, paid: h.rent_payment }, today).map((r) => homeRentItem(h, r));
// A tenant's (Lease & rent): "Rent from …", Done marks its month received.
const tenantRentItem = (l: RentLease, r: { month: string; date: string; amountCents: number }): AttentionItem => ({
  kind: "tenantRent",
  key: `t-${l.id}-${r.date}`,
  date: r.date,
  propertyId: l.property_id,
  amountCents: r.amountCents,
  currency: l.currency,
  leaseId: l.id,
  month: r.month,
  tenants: tenantNames(l),
});
const tenantRent = (l: LeaseIn, today: string): AttentionItem[] => unpaidRents({ ...l, rents: l.rent_period, paid: l.rent_payment }, today).map((r) => tenantRentItem(l, r));

// The calendar's rent: every due day in [from, to] of tenants' leases and rented homes, paid: marked received or paid.
export const rentDueItems = (input: { leases: RentLease[]; homes?: HomeLeaseIn[] }, from: string, to: string): (AttentionItem & { paid: boolean })[] => [
  ...input.leases.flatMap((l) => rentDays({ ...l, rents: l.rent_period, paid: l.rent_payment }, from, to).map((r) => ({ ...tenantRentItem(l, r), paid: r.paid }))),
  ...(input.homes ?? []).flatMap((h) => rentDays({ ...h, rents: h.home_rent, paid: h.rent_payment }, from, to).map((r) => ({ ...homeRentItem(h, r), paid: r.paid }))),
];
export const soonestFirst = (a: AttentionItem, b: AttentionItem) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key);

// Every date however far off, soonest first (All upcoming, under a property's Coming up): each open reminder (a late
// one too), each running policy's renewal, and leases' starts, ends and rent changes from today on. Deposits stay in
// Needs attention only: they are something to record, not a date ahead.
export function aheadItems(input: { reminders: ReminderIn[]; policies: PolicyIn[]; leases: LeaseIn[]; homes?: HomeLeaseIn[] }, today: string): AttentionItem[] {
  return [
    ...reminderItems(input.reminders),
    ...input.policies.flatMap((p) => (p.renewal_date ? [renewal(p, p.renewal_date)] : [])),
    ...input.leases.flatMap((l) => (l.start_date >= today ? [leaseStart(l)] : [])),
    ...input.leases.flatMap((l) => (l.end_date && l.end_date >= today ? [leaseEnd(l, l.end_date)] : [])),
    ...input.leases.flatMap((l) => rentChanges(l).filter((c) => c.date > today)),
    ...(input.homes ?? []).flatMap((h) => homeRentDue(h, today)),
    ...input.leases.flatMap((l) => tenantRent(l, today)),
  ].sort(soonestFirst);
}

// Every item, soonest first, each only inside its window.
export function attentionItems(
  input: { reminders: ReminderIn[]; policies: PolicyIn[]; leases: LeaseIn[]; cancelled?: CancelledIn[]; homes?: HomeLeaseIn[]; lastBackup?: string | null; tenantReviews?: TenantReviewIn[] },
  today: string,
): AttentionItem[] {
  const window = addDays(today, WINDOW_DAYS);
  const items: AttentionItem[] = [
    ...reminderItems(input.reminders).filter((item) => item.date <= window),
    ...input.policies.flatMap((p) => (p.renewal_date && p.renewal_date <= window ? [renewal(p, p.renewal_date)] : [])),
    ...input.leases.flatMap((l) => (l.start_date >= today && l.start_date <= window ? [leaseStart(l)] : [])),
    // A lease end from its notice period before, so notice can be given in time, or 30 days when that is earlier.
    ...input.leases.flatMap((l) =>
      l.end_date && l.end_date >= today && (l.end_date <= window || today >= shiftDate(l.end_date, -(l.notice_months ?? DEFAULT_NOTICE_MONTHS)))
        ? [leaseEnd(l, l.end_date)]
        : [],
    ),
    ...input.leases.flatMap((l) => rentChanges(l).filter((c) => c.date > today && c.date <= window)),
    // Until it is recorded, while the lease runs (an ended one can no longer record it).
    ...input.leases.flatMap((l) =>
      (l.deposit_cents ?? 0) > 0 &&
      l.deposit_paid_on === null &&
      l.start_date >= DEPOSIT_PAID_FROM &&
      l.start_date <= window &&
      (l.end_date === null || l.end_date >= today)
        ? [{ kind: "depositUnpaid" as const, key: `u-${l.id}`, date: l.start_date, propertyId: l.property_id, tenants: tenantNames(l) }]
        : [],
    ),
    ...input.leases.flatMap((l) =>
      l.end_date && l.end_date < today && (l.deposit_cents ?? 0) > 0 && l.deposit_returned_on === null
        ? [{ kind: "depositReturn" as const, key: `p-${l.id}`, date: l.end_date, propertyId: l.property_id, leaseId: l.id, tenants: tenantNames(l) }]
        : [],
    ),
    // A rented home's rent before its due day, like a reminder.
    ...(input.homes ?? []).flatMap((h) => homeRentDue(h, today).filter((item) => item.date <= window)),
    // A tenant's rent the same way, until it is marked received.
    ...input.leases.flatMap((l) => tenantRent(l, today).filter((item) => item.date <= window)),
    ...(input.cancelled ?? []).flatMap((l) =>
      (l.deposit_cents ?? 0) > 0
        ? [{ kind: "depositReturn" as const, key: `p-${l.id}`, date: l.cancelled_on, propertyId: l.property_id, leaseId: l.id, tenants: tenantNames(l) }]
        : [],
    ),
    ...backupDue(input.lastBackup, today),
    ...(input.tenantReviews ?? [])
      .filter((r) => r.reviewOn <= window)
      .map((r) => ({ kind: "tenantReview" as const, key: `tr-${r.id}`, date: r.reviewOn, propertyId: r.propertyId, tenantId: r.id, tenantName: r.name, left: r.left })),
  ];
  return items.sort(soonestFirst);
}

// Overdue (before today), the next 30 days and later (a lease end shown from its longer notice period).
export function groupAttention<I extends { date: string }>(items: I[], today: string) {
  const window = addDays(today, WINDOW_DAYS);
  return {
    overdue: items.filter((i) => i.date < today),
    nextMonth: items.filter((i) => i.date >= today && i.date <= window),
    later: items.filter((i) => i.date > window),
  };
}

// How a line stands out, the same everywhere: red once late, blue when due within 7 days (today too), plain after that.
export function attentionTone(date: string, today: string): "late" | "soon" | "plain" {
  if (date < today) return "late";
  return date <= addDays(today, SOON_DAYS) ? "soon" : "plain";
}

// Days from today to date: 0 today, 1 tomorrow, negative when past.
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}
