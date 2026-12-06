// The Dashboard's rentals timeline (dashboard v2, 14.11.2026): each rental's year as stretches (leases, bookings, the
// days a long-term rental stood empty), its status today, and the order its rows show in. Dates are plain YYYY-MM-DD;
// a stretch is in days from the year's 1 January, its end not included.
import { addDays } from "./lease-rules.ts";
import { propertyUseOn, type UsePeriod } from "./uses.ts";

type LeaseIn = { start_date: string; end_date: string | null; cancelled_at?: string | null };
type BookingIn = { check_in: string; check_out: string; cancelled_at: string | null };
export type TimelineIn = { leases: LeaseIn[]; bookings: BookingIn[]; uses: UsePeriod[] };

export type StretchKind = "lease" | "booking" | "empty";
export type Stretch = { from: number; to: number; kind: StretchKind };

const DAY = 86_400_000;
const utc = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
// A day's place in the year: days since its 1 January (negative before, past the year's length after).
export const dayOfYear = (date: string, year: string) => (utc(date) - utc(`${year}-01-01`)) / DAY;
export const daysInYear = (year: string) => dayOfYear(`${Number(year) + 1}-01-01`, year);

// A rental's year: its leases (a cancelled one never ran; one without an end runs on), its stays (not cancelled), and
// the days up to today it was a long-term rental without a lease: empty. Cut to the year, soonest first.
export function rentalStretches(input: TimelineIn, year: string, today: string): Stretch[] {
  const length = daysInYear(year);
  const stretches: Stretch[] = [];
  const add = (from: number, to: number, kind: StretchKind) => {
    const [a, b] = [Math.max(0, from), Math.min(length, to)];
    if (b > a) stretches.push({ from: a, to: b, kind });
  };
  for (const lease of input.leases) {
    if (!lease.cancelled_at) add(dayOfYear(lease.start_date, year), lease.end_date ? dayOfYear(lease.end_date, year) + 1 : length, "lease");
  }
  for (const stay of input.bookings) {
    if (!stay.cancelled_at) add(dayOfYear(stay.check_in, year), dayOfYear(stay.check_out, year), "booking");
  }
  const leased = stretches.filter((s) => s.kind === "lease");
  const end = Math.min(length, dayOfYear(today, year) + 1);
  let start: number | null = null;
  for (let day = 0; day < end; day++) {
    const empty = propertyUseOn(input.uses, addDays(`${year}-01-01`, day)) === "long_term" && !leased.some((s) => s.from <= day && day < s.to);
    if (empty && start === null) start = day;
    if (!empty && start !== null) {
      add(start, day, "empty");
      start = null;
    }
  }
  if (start !== null) add(start, end, "empty");
  return stretches.sort((a, b) => a.from - b.from);
}

// A rental's status today: a short-term rental's booked nights; a long-term one rented (until its lease's end, or
// on), with a lease ending within 90 days, or empty (since the day after its last lease ended, if it had one).
export type RentalStatus =
  | { kind: "short"; nights: number }
  | { kind: "rented"; until: string | null }
  | { kind: "ending"; until: string }
  | { kind: "empty"; since: string | null };
export function rentalStatus(input: TimelineIn, today: string, nights: number): RentalStatus {
  if (propertyUseOn(input.uses, today) === "short_term") return { kind: "short", nights };
  const leases = input.leases.filter((l) => !l.cancelled_at);
  const running = leases.find((l) => l.start_date <= today && (l.end_date === null || l.end_date >= today));
  if (running) return running.end_date && running.end_date <= addDays(today, 90) ? { kind: "ending", until: running.end_date } : { kind: "rented", until: running.end_date };
  const ended = leases.flatMap((l) => (l.end_date && l.end_date < today ? [l.end_date] : [])).sort();
  return { kind: "empty", since: ended.length > 0 ? addDays(ended[ended.length - 1], 1) : null };
}

// The order of the rows: empty first, then a lease ending soon, then one with something to do on it, then the rest.
export const rowRank = (status: RentalStatus, hasToDo: boolean) => (status.kind === "empty" ? 0 : status.kind === "ending" ? 1 : hasToDo ? 2 : 3);

// A stretch, a day or a gap as a share of the year in whole percent, for the grow-1..100 classes; never 0 for
// something that has a length, so a short stay still shows.
export const share = (days: number, year: string) => (days <= 0 ? 0 : Math.max(1, Math.round((100 * days) / daysInYear(year))));

// A row's bar as pieces in order, the gaps between stretches included (kind null), each as a share of the year; a
// stretch overlapping the one before starts where that one ends.
export function stretchParts(stretches: Stretch[], year: string): { grow: number; kind: StretchKind | null }[] {
  const parts: { grow: number; kind: StretchKind | null }[] = [];
  let at = 0;
  for (const s of stretches) {
    const from = Math.max(s.from, at);
    if (s.to <= from) continue;
    if (from > at) parts.push({ grow: share(from - at, year), kind: null });
    parts.push({ grow: share(s.to - from, year), kind: s.kind });
    at = s.to;
  }
  if (daysInYear(year) > at) parts.push({ grow: share(daysInYear(year) - at, year), kind: null });
  return parts;
}

// Where a day sits on the bar, in whole percent of the year, kept 1 to 99 so it always has a space either side.
export const placeOf = (date: string, year: string) => Math.min(99, Math.max(1, Math.round((100 * (dayOfYear(date, year) + 0.5)) / daysInYear(year))));
