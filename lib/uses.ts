// How a property is used, kept as a history of "used as X from date Y" (public.property_use). Each entry runs until
// the next one; the first one also covers the time before its date. Dates are plain YYYY-MM-DD.
import { addDays } from "./lease-rules.ts";

export const USES = ["long_term", "short_term", "primary_home", "holiday_home", "own_use", "not_in_use"] as const;
export type Use = (typeof USES)[number];
export type UsePeriod = { use: Use; valid_from: string };
export type UseGroup = "rental" | "home" | "idle";
// What the form offers per type: an apartment or a house can be lived in or booked by the night; every other type is
// rented out, used by the owners themselves (Our own use) or not in use.
const HOME_USES: readonly Use[] = ["long_term", "short_term", "primary_home", "holiday_home", "not_in_use"];
const OTHER_USES: readonly Use[] = ["long_term", "own_use", "not_in_use"];
export const usesFor = (type: string): readonly Use[] => (type === "apartment" || type === "house" ? HOME_USES : OTHER_USES);
// Whether every use a property is given fits its type (checked when it is saved, as the form offers only these).
export const usesAllowed = (type: string, uses: Use[]) => uses.every((use) => usesFor(type).includes(use));

export const isUse = (value: unknown): value is Use => USES.some((use) => use === value);

const GROUPS: Record<Use, UseGroup> = { long_term: "rental", short_term: "rental", primary_home: "home", holiday_home: "home", own_use: "home", not_in_use: "idle" };
export const groupOf = (use: Use): UseGroup => GROUPS[use];
// Whether a use belongs to a group of uses, or is the one use asked for (the Dashboard counts long-term and short-term
// rentals, primary and holiday homes, each on its own).
export const inScope = (use: Use, scope: UseGroup | Use) => use === scope || groupOf(use) === scope;

const byDate = (history: UsePeriod[]) => [...history].sort((a, b) => a.valid_from.localeCompare(b.valid_from));

// The use on a day. No entry at all (a property restored by hand from a backup made before uses) counts as a
// long-term rental, as every property did then.
export function propertyUseOn(history: UsePeriod[], date: string): Use {
  const entries = byDate(history);
  return entries.findLast((entry) => entry.valid_from <= date)?.use ?? entries[0]?.use ?? "long_term";
}

// The history as periods: from each entry's date to the day before the next one's (null: still running).
export function historyPeriods(history: UsePeriod[]): { use: Use; from: string; to: string | null }[] {
  const entries = byDate(history);
  return entries.map((entry, i) => ({ use: entry.use, from: entry.valid_from, to: i + 1 < entries.length ? addDays(entries[i + 1].valid_from, -1) : null }));
}

type LeaseDates = { id: string; start_date: string; end_date: string | null; cancelled_at?: string | null };

// The leases that would fall outside long-term rental with this history (the database refuses those too), and what
// to do about each: "future", cancel the lease that starts later; "running", end the running lease before the new use
// starts (after today); "past", pick dates around the lease (a period up to today covers it). The first period
// reaches back without limit.
export function leaseConflicts(history: UsePeriod[], leases: LeaseDates[], today: string): { leaseId: string; when: "running" | "future" | "past" }[] {
  const periods = historyPeriods(history).map((period, i) => (i === 0 ? { ...period, from: null } : period));
  return leases.flatMap((lease) => {
    if (lease.cancelled_at) return [];
    const clash = periods.find(
      (p) => p.use !== "long_term" && (p.from === null || lease.end_date === null || p.from <= lease.end_date) && (p.to === null || lease.start_date <= p.to),
    );
    if (!clash) return [];
    const when = lease.start_date > today ? "future" : clash.from !== null && clash.from > today ? "running" : "past";
    return [{ leaseId: lease.id, when }];
  });
}

// Whether this history would put a home's rental agreement (Housing) in a rental: it belongs to a home or a property not
// in use. The first period reaches back without limit, as for leases.
export function homeLeaseConflict(history: UsePeriod[], agreement: { start_date: string; end_date: string | null }): boolean {
  return historyPeriods(history).some(
    (p, i) => groupOf(p.use) === "rental" && (i === 0 || agreement.end_date === null || p.from <= agreement.end_date) && (p.to === null || agreement.start_date <= p.to),
  );
}

// A home rented from someone: ownership "rent" while today's use has Housing (a home or a property not in use). It has
// no purchase, loan or cadastre: the property form hides them and its loan doesn't count. Once it is rented out
// (ownership stays as it was), its own loan counts again.
export const isRentedHome = (ownership: string, use: Use) => ownership === "rent" && groupOf(use) !== "rental";

// Whether its loan counts in results: paid with a loan (an older backup has no payment yet, so its loan data decides,
// as before) and not a home we rent. Switching away from Loan keeps the loan data but stops it counting.
export const loanCounts = (property: { ownership: string; payment: string | null }, use: Use) =>
  !isRentedHome(property.ownership, use) && (property.payment === "loan" || property.payment === null);

type BookingDates = { id: string; check_in: string; check_out: string; cancelled_at?: string | null };

// The bookings that would fall outside short-term rental with this history (the database refuses those too), and what
// to do about each: "future", cancel or remove the booking that starts later; "past", pick dates around it. Its
// check-out day is no night, so a new use can start on it. A cancelled booking has no nights. The first period reaches
// back without limit.
export function bookingConflicts(history: UsePeriod[], bookings: BookingDates[], today: string): { bookingId: string; when: "future" | "past" }[] {
  const periods = historyPeriods(history);
  return bookings.flatMap((booking) => {
    if (booking.cancelled_at) return [];
    const clash = periods.some((p, i) => p.use !== "short_term" && (i === 0 || p.from < booking.check_out) && (p.to === null || booking.check_in <= p.to));
    return clash ? [{ bookingId: booking.id, when: booking.check_in > today ? ("future" as const) : ("past" as const) }] : [];
  });
}

// The sidebar's dot: blue for a rental (a long-term one only while a lease runs), green for a home, grey otherwise.
export function sidebarStatus(use: Use, rented: boolean): "rented" | "home" | "empty" {
  if (use === "short_term" || (use === "long_term" && rented)) return "rented";
  return groupOf(use) === "home" ? "home" : "empty";
}

// A property's tabs after Overview, in groups, by today's use (docs/property-uses.md §2): a long-term rental keeps
// OWNER and TENANT (Bills, and the tenant's Tenant bills); any other use has only OWNER, where "bills" is Bills &
// utilities (backlog, 7.11.2026: the owners pay all of it, so its utilities, fixed and one-off costs are one tab; old
// Utilities links lead there). Each tab is a page folder under properties/[id]. Homes and properties not in use also
// have Housing, right after Overview; a short-term rental has GUESTS · Bookings.
// leaseAhead: a long-term rental starts later (longTermAhead), so TENANT · Lease & rent shows already, to sign its
// lease before the day; bookingsAhead: a short-term rental starts later (shortTermAhead), so GUESTS · Bookings shows
// already, for the bookings that come in before it. extras: an apartment, house or business space, which can have a
// garage, parking spot or storage (lib/wizard.ts isMainType), ends OWNER with Extras (28.11.2026), whether it has any.
export type TabKey = "bills" | "utilities" | "insurance" | "maintenance" | "documents" | "extras" | "housing" | "lease" | "tenant-bills" | "bookings";
export type TabGroup = "owner" | "tenant" | "guests";
export function tabsFor(use: Use, leaseAhead = false, bookingsAhead = false, extras = false): { group: TabGroup; tabs: TabKey[] }[] {
  const owner = (tabs: TabKey[]) => ({ group: "owner" as const, tabs: extras ? [...tabs, "extras" as const] : tabs });
  if (use === "long_term") {
    return [
      owner(["bills", "insurance", "maintenance", "documents"]),
      { group: "tenant", tabs: ["lease", "tenant-bills"] },
      ...(bookingsAhead ? [{ group: "guests" as const, tabs: ["bookings" as const] }] : []),
    ];
  }
  // Housing first for a home or a property not in use (how it is held), not for a short-term rental.
  const tabs: TabKey[] = [...(use === "short_term" ? [] : (["housing"] as const)), "bills", "insurance", "maintenance", "documents"];
  return [
    owner(tabs),
    ...(use === "short_term" || bookingsAhead ? [{ group: "guests" as const, tabs: ["bookings" as const] }] : []),
    ...(leaseAhead ? [{ group: "tenant" as const, tabs: ["lease" as const] }] : []),
  ];
}

// The day a long-term (or short-term) rental starts later than today, if the history has one (null: none ahead).
const ahead = (use: Use) => (history: UsePeriod[], today: string): string | null =>
  byDate(history).find((entry) => entry.use === use && entry.valid_from > today)?.valid_from ?? null;
export const longTermAhead = ahead("long_term");
export const shortTermAhead = ahead("short_term");

// Whether the history had this use on any day from `from` to `to` (the first use also covers the time before its date).
export const hadUse = (history: UsePeriod[], use: Use, from: string, to: string) =>
  historyPeriods(history).some((p, i) => p.use === use && (i === 0 || p.from <= to) && (p.to === null || p.to >= from));

// Who paid a year's utility bills, by the use on each month's 1st: the tenant in a long-term rental's months, the
// owners in any other use, or both in a year that changed (the Tenant bills / Utilities note).
export function utilityPayer(history: UsePeriod[], year: string): "tenant" | "owners" | "both" {
  const months = Array.from({ length: 12 }, (_, i) => propertyUseOn(history, `${year}-${String(i + 1).padStart(2, "0")}-01`) === "long_term");
  return months.every(Boolean) ? "tenant" : months.some(Boolean) ? "both" : "owners";
}
