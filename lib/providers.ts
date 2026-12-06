// A utility's or a fixed cost's providers over time (public.provider): each from the 1st of its month until the next
// one starts; the first one also covers the time before it (like the use history). Months are YYYY-MM-01.
import { addDays, addMonths, monthRange } from "./lease-rules.ts";

type Period = { valid_from: string };

const byMonth = <P extends Period>(periods: P[]) => [...periods].sort((a, b) => a.valid_from.localeCompare(b.valid_from));

// Each period with its last month: the month before the next one starts (null: still running).
export function providerSpans<P extends Period>(periods: P[]): (P & { until: string | null })[] {
  const sorted = byMonth(periods);
  return sorted.map((p, i) => ({ ...p, until: i + 1 < sorted.length ? addMonths(sorted[i + 1].valid_from, -1) : null }));
}

// The provider on a day: the last one started by then; before the first one starts, the first.
export function providerOn<P extends Period>(periods: P[], date: string): P | null {
  const sorted = byMonth(periods);
  return sorted.findLast((p) => p.valid_from <= date) ?? sorted[0] ?? null;
}

// The providers during a year, in order, with their last month (the first one also for the months before it).
export function providersInYear<P extends Period>(periods: P[], year: string) {
  return providerSpans(periods).filter((p, i) => (i === 0 || p.valid_from <= `${year}-12-01`) && (p.until === null || p.until >= `${year}-01-01`));
}

// A year's providers as one line: "HEP Opskrba" alone, or "HEP Opskrba until Mar · E.ON from Apr" when it changed that
// year ("Elektra Apr–Jun" for one in between). name: a period's company (null: none, shown as "—"); month: a month's
// short name; t: "{name} until {month}", "{name} from {month}", "{name} {from}–{to}". null: no provider at all.
export function yearProviderLine<P extends Period>(
  periods: P[],
  year: string,
  name: (period: P) => string | null,
  month: (iso: string) => string,
  t: { until: string; from: string; between: string },
): string | null {
  const spans = providersInYear(periods, year);
  if (spans.length <= 1) return spans[0] ? name(spans[0]) : null;
  return spans
    .map((p, i) => {
      const who = name(p) ?? "—";
      const starts = i > 0 && p.valid_from >= `${year}-01-01`;
      const ends = p.until !== null && p.until <= `${year}-12-01`;
      if (starts && ends && p.until) return t.between.replace("{name}", who).replace("{from}", month(p.valid_from)).replace("{to}", month(p.until));
      if (ends && p.until) return t.until.replace("{name}", who).replace("{month}", month(p.until));
      return starts ? t.from.replace("{name}", who).replace("{month}", month(p.valid_from)) : who;
    })
    .join(" · ");
}

// A fixed cost's provider today, and the next one when a change is ahead: "HEP Opskrba · E.ON from Apr 2027".
export function currentProviderLine<P extends Period>(periods: P[], today: string, name: (period: P) => string | null, month: (iso: string) => string, from: string): string | null {
  const now = providerOn(periods, today);
  const next = byMonth(periods).find((p) => p.valid_from > today && p !== now);
  const parts = [now && name(now), next && from.replace("{name}", name(next) ?? "—").replace("{month}", month(next.valid_from))];
  return parts.filter(Boolean).join(" · ") || null;
}

// The periods as the Provider section's rows (components/provider-history.tsx), oldest first: the company (noCompany
// when none), when it ran ("Jan 2020 – Mar 2026", "from Apr 2026"), its fields to correct, and whether it is the first.
export function providerRows<
  P extends Period & { id: string; company_id: string | null; customer_number: string | null; contract_ends_on: string | null; notice_days: number | null; company: { name: string } | null },
>(
  periods: P[],
  month: (iso: string) => string,
  t: { noCompany: string; since: string; range: string },
) {
  return providerSpans(periods).map((p, i) => ({
    id: p.id,
    name: p.company?.name ?? t.noCompany,
    when: p.until ? t.range.replace("{from}", month(p.valid_from)).replace("{to}", month(p.until)) : t.since.replace("{month}", month(p.valid_from)),
    initial: {
      companyId: p.company_id ?? "",
      customerNumber: p.customer_number ?? "",
      contractEndsOn: p.contract_ends_on ?? "",
      noticeDays: p.notice_days === null ? "" : String(p.notice_days),
    },
    first: i === 0,
  }));
}

// The contract reminder a utility or fixed cost asks for: its latest provider's contract end, the notice before it
// (the reminder's date). None once it stops (stopped: its last month is set), without an end date, or for an earlier
// provider's contract (a new provider ends it).
export function contractReminder<P extends Period & { contract_ends_on: string | null; notice_days: number | null }>(periods: P[], stopped: boolean): { provider: P; dueOn: string } | null {
  const latest = byMonth(periods).at(-1);
  if (stopped || !latest?.contract_ends_on) return null;
  return { provider: latest, dueOn: addDays(latest.contract_ends_on, -(latest.notice_days ?? 0)) };
}

// The months a new provider can start in: after the first one's month (none yet: from ten years back), up to the last
// month tracked or two years ahead, none already taken.
export function providerMonths(periods: Period[], today: string, lastMonth: string | null): string[] {
  const first = byMonth(periods)[0]?.valid_from;
  const taken = new Set(periods.map((p) => p.valid_from));
  return monthRange(first ? addMonths(first, 1) : addMonths(today, -120), lastMonth ?? addMonths(today, 24)).filter((month) => !taken.has(month));
}
