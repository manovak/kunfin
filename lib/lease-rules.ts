// Date rules for leases, rent and other amounts that change from a month (fixed costs),
// on plain YYYY-MM-DD strings (they compare correctly as text).
type Dated = { start_date: string; end_date: string | null };
type Cancellable = { cancelled_at?: string | null };
type Period = { valid_from: string };

// Current = running today; upcoming = not started yet (soonest first); previous = ended or cancelled (latest first).
// A cancelled lease (the tenant backed out before it started) never runs: it only shows among the previous ones.
export function splitLeases<L extends Dated & Cancellable>(leases: L[], today: string) {
  const sorted = [...leases].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const live = sorted.filter((l) => !l.cancelled_at);
  return {
    current: live.find((l) => l.start_date <= today && (l.end_date === null || l.end_date >= today)) ?? null,
    upcoming: live.filter((l) => l.start_date > today),
    previous: sorted.filter((l) => l.cancelled_at || (l.end_date !== null && l.end_date < today)).reverse(),
  };
}

// What owners may still change. An ended lease is kept as it was, except a deposit return not yet recorded
// (the move-out check often comes after the end date). A cancelled lease is kept as it was, except the refund of a
// deposit that was paid before the tenant backed out. Nothing changes on an archived property.
export function leaseAccess(
  lease: Dated & Cancellable & { deposit_cents: number | null; deposit_paid_on?: string | null; deposit_returned_on: string | null },
  today: string,
  archived: boolean,
): "open" | "deposit" | "closed" {
  if (archived) return "closed";
  if (lease.cancelled_at) return lease.deposit_cents !== null && lease.deposit_paid_on && lease.deposit_returned_on === null ? "deposit" : "closed";
  if (lease.end_date === null || lease.end_date >= today) return "open";
  return lease.deposit_cents !== null && lease.deposit_returned_on === null ? "deposit" : "closed";
}

// The amount in force today (rent or a fixed cost): the latest one already started, or the first if none has.
export function inForce<P extends Period>(periods: P[], today: string): P | undefined {
  const sorted = [...periods].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  return sorted.findLast((p) => p.valid_from <= today) ?? sorted[0];
}

export type RentKind = "scheduled" | "now" | "earlier" | "first" | "last";

// A lease's rents as its page lists them, newest first: what each one is today, and its last day (null: it runs on).
// Running: the rent in force is "now", later ones "scheduled", older ones "earlier". Not started yet: the first is the
// starting rent ("first"), later ones "scheduled". Ended: the newest is the "last" one, running to the lease's end.
// Cancelled: it never ran, so its first rent is the starting rent and any others are "earlier".
export function rentRows<P extends Period>(lease: Dated & Cancellable & { rent_period: P[] }, today: string) {
  const sorted = [...lease.rent_period].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  const cancelled = Boolean(lease.cancelled_at);
  const ended = !cancelled && lease.end_date !== null && lease.end_date < today;
  const started = !cancelled && lease.start_date <= today;
  const now = started && !ended ? inForce(sorted, today) : undefined;
  const kindOf = (period: P, i: number): RentKind => {
    if (ended) return i === sorted.length - 1 ? "last" : "earlier";
    if (cancelled) return i === 0 ? "first" : "earlier";
    if (!started) return i === 0 ? "first" : "scheduled";
    return period === now ? "now" : period.valid_from > today ? "scheduled" : "earlier";
  };
  return sorted
    .map((period, i) => {
      const next = sorted[i + 1];
      return { period, kind: kindOf(period, i), until: next ? addDays(next.valid_from, -1) : ended ? lease.end_date : null };
    })
    .reverse();
}

// The day `days` after isoDate (before it when negative).
export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

// The 1st of the month `months` after the month of isoDate.
export function addMonths(isoDate: string, months: number): string {
  const total = Number(isoDate.slice(0, 4)) * 12 + Number(isoDate.slice(5, 7)) - 1 + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01`;
}

// A month's day (from its 1st), the month's last day when it is shorter: 31 → 28.02, 30.04 (a rented home's due day).
export function onDay(month: string, day: number): string {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return `${month.slice(0, 8)}${String(Math.min(day, last)).padStart(2, "0")}`;
}

// The 1st of every month from the month of `from` while it is not after `until`.
export function monthRange(from: string, until: string): string[] {
  const months: string[] = [];
  for (let month = addMonths(from, 0); month <= until; month = addMonths(month, 1)) months.push(month);
  return months;
}

// New amounts start on the 1st of a month: from the month after `start` up to `until`
// (or two years ahead when there is no end), skipping months that already have one.
export function changeMonths(start: string, until: string | null, periods: Period[], today: string): string[] {
  const taken = new Set(periods.map((p) => p.valid_from));
  return monthRange(addMonths(start, 1), until ?? addMonths(today, 24)).filter((month) => !taken.has(month));
}

// Amount changes (rent or a fixed cost) that can still be removed: not started yet, and never the first amount.
export function removableChanges<P extends Period>(periods: P[], today: string): P[] {
  const first = periods.map((p) => p.valid_from).sort()[0];
  return periods.filter((p) => p.valid_from > today && p.valid_from !== first);
}

// A fixed cost's or premium's amounts that can be removed, for one added by mistake: every one but the first (it sets
// when the cost starts; removing the whole cost removes them all), started or not. The database checks the same.
export function removableAmounts<P extends Period>(periods: P[]): P[] {
  const first = periods.map((p) => p.valid_from).sort()[0];
  return periods.filter((p) => p.valid_from !== first);
}

// Fixed costs: a new one can start in any month from ten years back to two years ahead.
export function costStartMonths(today: string): string[] {
  return monthRange(addMonths(today, -120), addMonths(today, 24));
}

// The first year a property's year selectors go back to (backlog, 7.11.2026): the year it was bought or acquired, or
// for a home we rent the year its agreement started (from: that year or date); without one, ten years back. Never
// later than this year.
export function firstYear(from: string | null, today: string): string {
  const thisYear = Number(today.slice(0, 4));
  return String(from ? Math.min(Number(from.slice(0, 4)), thisYear) : thisYear - 10);
}

// Every year from `first` (firstYear) to `last` (this year, or a later one where entries can be added ahead: billAhead),
// with entries or not, so a past year's entries can still be added; plus any other year that has entries (a booking next
// year). A ?year= that isn't one of them shows this year.
export function pickYear(dates: string[], today: string, asked: string | string[] | undefined, first: string, last = today.slice(0, 4)) {
  const thisYear = Number(today.slice(0, 4));
  const from = Math.min(Number(first), thisYear);
  const range = Array.from({ length: Math.max(Number(last), thisYear) - from + 1 }, (_, i) => String(from + i));
  const years = [...new Set([...range, ...dates.map((d) => d.slice(0, 4))])].sort();
  const year = typeof asked === "string" && years.includes(asked) ? asked : today.slice(0, 4);
  return { years, year };
}

// The same day `months` later (or earlier); a day the target month doesn't have becomes its last day.
export function shiftDate(date: string, months: number): string {
  const total = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const day = Math.min(Number(date.slice(8, 10)), new Date(Date.UTC(year, month, 0)).getUTCDate());
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Today's day in the year shown (a new entry's date there; 29 February becomes 28 February).
export const sameDayIn = (today: string, year: string) => shiftDate(today, (Number(year) - Number(today.slice(0, 4))) * 12);

// An insurance renewed: the same day a year later (29 February becomes 28 February).
export const addYear = (date: string) => shiftDate(date, 12);

// "expired" once the renewal date has passed, "soon" from 30 days before it (time to mark it renewed; Needs attention
// shows it from the same day), else "ok".
export function renewalState(date: string, today: string): "ok" | "soon" | "expired" {
  if (date < today) return "expired";
  return date <= addDays(today, 30) ? "soon" : "ok";
}

// A year's costs against the year before, as a whole-percent change (the cost summary), month for month: only the
// months with an amount in both years count, so a year not over yet, or a cost started (a tenant moving in mid-year) or
// missing months, compares like with like; a month without a bill (0) is a bill like any other. This year only up to
// this month (a fixed cost's months ahead are scheduled, not paid). series: each cost's amounts by date (a utility's
// bills, a fixed cost's due amounts, the one-off costs together); one for its own change, all of them for the total.
// null when no month matches, or those months cost nothing the year before (no % of 0).
export function yearChange(series: { month: string; amount_cents: number }[][], year: string, today: string): number | null {
  const { now, before } = sameMonths(series, year, today);
  return before > 0 ? Math.round(((now - before) / before) * 100) : null;
}

// yearChange's two sums: this year's and last year's amounts on the months that count (lib/cost-summary.ts adds the
// utilities' to the other costs' year totals).
export function sameMonths(series: { month: string; amount_cents: number }[][], year: string, today: string): { now: number; before: number } {
  const previous = String(Number(year) - 1);
  const lastMonth = year < today.slice(0, 4) ? "12" : year === today.slice(0, 4) ? today.slice(5, 7) : "00";
  let now = 0;
  let before = 0;
  for (const bills of series) {
    const byMonth = (y: string) => {
      const months = new Map<string, number>();
      for (const bill of bills) if (bill.month.startsWith(y)) months.set(bill.month.slice(5, 7), (months.get(bill.month.slice(5, 7)) ?? 0) + bill.amount_cents);
      return months;
    };
    const then = byMonth(previous);
    for (const [month, cents] of byMonth(year)) {
      if (!then.has(month) || month > lastMonth) continue;
      now += cents;
      before += then.get(month) ?? 0;
    }
  }
  return { now, before };
}

// A year's bills added up, a month without a bill (0) like any other; null when there are none (shown as "—").
export function billsTotal(bills: { amount_cents: number }[]): number | null {
  return bills.length === 0 ? null : bills.reduce((sum, bill) => sum + bill.amount_cents, 0);
}

// The Utilities card's tiles (backlog, 7.11.2026): one per type, so all Electricity utilities are one tile (Water,
// Trash, Internet, Gas, Heating alike), and each Other on its own by its name; in the order given. A tile's total and its change
// against the year before are its utilities' together (yearChange, month for month). kindLabel: a type's name.
type TileUtility = { id: string; kind: string; label: string; tenant_bill: { month: string; amount_cents: number }[] };
export function utilityTiles(utilities: TileUtility[], year: string, today: string, kindLabel: (kind: string) => string) {
  // A kind with two utilities or more (two electricity meters) gets a tile each, by its own label (the cards under the
  // header no longer show their year total, 12.12.2026), numbered only when two would read the same.
  const several = (kind: string) => utilities.filter((u) => u.kind === kind).length > 1;
  const groups: { key: string; label: string; utilities: TileUtility[] }[] = [];
  for (const u of utilities) {
    const own = u.kind === "other" || several(u.kind);
    const key = own ? u.id : u.kind;
    const group = groups.find((g) => g.key === key);
    if (group) group.utilities.push(u);
    else groups.push({ key, label: own ? u.label : kindLabel(u.kind), utilities: [u] });
  }
  const count = new Map(groups.map((g) => [g.label, groups.filter((o) => o.label === g.label).length]));
  const seen = new Map<string, number>();
  for (const g of groups) {
    if ((count.get(g.label) ?? 0) < 2) continue;
    const n = (seen.get(g.label) ?? 0) + 1;
    seen.set(g.label, n);
    g.label = `${g.label} ${n}`;
  }
  return groups.map((g) => {
    const inYear = g.utilities.flatMap((u) => u.tenant_bill.filter((bill) => bill.month.startsWith(year)));
    return { key: g.key, label: g.label, total: billsTotal(inYear), change: yearChange(g.utilities.map((u) => u.tenant_bill), year, today) };
  });
}

// The last month a utility bill can be for: 24 months ahead, as fixed costs, since some bills come in advance.
export const billAhead = (today: string) => addMonths(today, 24);

// A utility bill can be for any month from January of its tab's first year (pickYear) to billAhead.
export function billMonths(today: string, first: string): string[] {
  return monthRange(`${first}-01-01`, billAhead(today));
}

// Its last month can be any month from its latest amount on; a new amount can start up to that last month.
export function costLastMonths(amounts: Period[], today: string): string[] {
  const latest = amounts.map((a) => a.valid_from).sort().at(-1) ?? today;
  return monthRange(latest, addMonths(today, 24));
}

// A fixed cost's last day: the end of its last month (null while it runs on). Its reminder stops after it.
export const costEndsOn = (lastMonth: string | null) => (lastMonth ? addDays(addMonths(lastMonth, 1), -1) : null);

// A fixed cost has ended once its last month is over (Bills lists it under Ended).
export function costEnded(cost: { last_month: string | null }, today: string) {
  const endsOn = costEndsOn(cost.last_month);
  return endsOn !== null && endsOn < today;
}

const TIMES_A_YEAR: Record<string, number> = { monthly: 12, quarterly: 4, yearly: 1 };

// What the running fixed costs come to today, from each one's amount in force: a year, and a month as its twelfth
// (Bills' header). A cost that hasn't started yet, or has ended, counts nothing.
export function fixedTotals(costs: { last_month: string | null; contract_amount: (Period & { amount_cents: number; frequency: string })[] }[], today: string) {
  let year = 0;
  for (const cost of costs) {
    const now = inForce(cost.contract_amount, today);
    if (!now || now.valid_from > today || costEnded(cost, today)) continue;
    year += now.amount_cents * (TIMES_A_YEAR[now.frequency] ?? 0);
  }
  return { month: Math.round(year / 12), year };
}

export function costChangeMonths(cost: { last_month: string | null; contract_amount: Period[] }, today: string): string[] {
  const first = cost.contract_amount.map((a) => a.valid_from).sort()[0];
  return first ? changeMonths(first, cost.last_month, cost.contract_amount, today) : [];
}

// A new rent can start on any day after the lease's first (earlier days too, to fill in the history of a lease added
// late), up to its last day, or two years ahead when it runs until further notice. A day that already has a rent is
// refused when saving. null when no day is left (a one-day lease).
export function rentChangeRange(lease: Dated, today: string): { from: string; until: string } | null {
  const from = addDays(lease.start_date, 1);
  const until = lease.end_date ?? shiftDate(today, 24);
  return from <= until ? { from, until } : null;
}

// Rent changes must stay inside the lease. The first rent is left out: it starts with the lease and moves with it.
export function rentOutsideLease(start: string, end: string | null, periods: Period[]): "start" | "end" | null {
  const changes = periods.map((p) => p.valid_from).sort().slice(1);
  if (changes.some((from) => from <= start)) return "start";
  if (end !== null && changes.some((from) => from > end)) return "end";
  return null;
}
