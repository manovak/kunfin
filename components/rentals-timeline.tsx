import type { ReactNode } from "react";
import Link from "next/link";
import { MonthLine, type ChartMonth } from "@/app/(app)/properties/[id]/charts";
import { Flows } from "@/components/dashboard-cards";
import { YearChange } from "@/components/year-change";
import type { StretchKind } from "@/lib/timeline";
import { cardClass, disclosureClass, filterChipClass, sectionTitleClass, tagClass } from "@/lib/ui";

// The Dashboard's rentals (dashboard v2, 14.11.2026; docs/ui.md, Dashboard): All · Long-term · Short-term chips top
// right while both kinds show (the whole card for one kind: money-rows.tsx); each rental's year on one line (its
// leases, stays and the days it stood empty, its to-dos as ◆, today as a line), the ones that need you first and at
// most SHOWN of them, the rest one click away; under them the rentals' money: the result so far with ↑ ↓ and the change
// against last year, each kind's result, and the year's months as a line (MonthLine, as on a property's Overview),
// under the same months as the bars. Figures come formatted, in the viewer's currency (money-rows.tsx).

const SHOWN = 8;
// A lease solid, a stay striped (stay-stripes, app/globals.css), an empty stretch pale red with an outline: each its
// own pattern, so the bars read without colour too.
const PART: Record<StretchKind, string> = { lease: "bg-income", booking: "stay-stripes", empty: "bg-danger-soft ring-1 ring-danger-mark/40 ring-inset" };
const TONE = { empty: "font-semibold text-danger", ending: "font-semibold text-brand", plain: "text-muted" };

export type TimelineRow = {
  id: string;
  street: string;
  status: string;
  tone: keyof typeof TONE;
  parts: { grow: number; kind: StretchKind | null }[];
  marks: { at: number; title: string }[];
};
export type TimelineKind = { use: "long_term" | "short_term"; label: string; href: string; result: string; loss: boolean; change: number | null; note: string | null };
export type TimelineView = {
  title: string;
  summary: string;
  months: string[];
  today: number;
  rows: TimelineRow[];
  result: string;
  loss: boolean;
  flow: { income: string; costs: string };
  change: number | null;
  vs: string;
  // Filtered to one kind: its note (short-term's nights) under the change, and no kinds under it.
  note: string | null;
  kinds: TimelineKind[];
  filter: { label: string; chips: { label: string; href: string; picked: boolean }[] } | null;
  chart: { months: ChartMonth[]; lastSolid: number; label: string };
};
type Labels = {
  resultSoFarIn: string;
  income: string;
  expenses: string;
  changeUp: string;
  changeDown: string;
  showAll: string;
  noComparison: string;
  legend: { lease: string; booking: string; empty: string; toDo: string; today: string };
};

// Something at a place on the bar (a ◆, the today line), in whole percent of the year: a zero-wide spot between two
// spaces that grow by their shares, so no inline style is needed.
function Pin({ at, children }: { at: number; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex">
      <span className={`basis-0 grow-${at}`} />
      <span className="relative w-0">{children}</span>
      <span className={`basis-0 grow-${100 - at}`} />
    </div>
  );
}

// On a phone (backlog, 14.11.2026: Phone A) a compact row: the street and its status on one line, a thin bar under them,
// a hairline between rows; from sm the name column beside a full-height bar.
function Row({ row, today }: { row: TimelineRow; today: number }) {
  return (
    <li className="flex flex-col gap-2 border-t border-rule pt-3 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:gap-4 sm:border-t-0 sm:pt-0">
      <Link href={`/properties/${row.id}`} className="flex min-w-0 items-baseline justify-between gap-3 sm:block sm:w-56 sm:shrink-0">
        <span className="min-w-0 truncate text-sm font-semibold underline-offset-2 hover:underline sm:block">{row.street}</span>
        <span className={`text-right text-xs sm:block sm:truncate sm:text-left ${TONE[row.tone]}`}>{row.status}</span>
      </Link>
      <div className="relative h-2.5 min-w-0 rounded-full bg-surface-2 sm:h-7 sm:flex-1 sm:rounded-lg">
        <div aria-hidden="true" className="absolute inset-0 flex sm:inset-y-1">
          {row.parts.map((part, i) => (
            <span key={i} className={`basis-0 grow-${part.grow} rounded-full sm:rounded-md ${part.kind ? PART[part.kind] : ""}`} />
          ))}
        </div>
        {row.marks.map((mark) => (
          <Pin key={`${mark.at}-${mark.title}`} at={mark.at}>
            <span title={mark.title} className="pointer-events-auto absolute top-1/2 left-0 -translate-1/2 text-xs leading-none text-ink sm:text-sm">
              <span aria-hidden="true">◆</span>
              <span className="sr-only">{mark.title}</span>
            </span>
          </Pin>
        ))}
        <Pin at={today}>
          <span aria-hidden="true" className="absolute -inset-y-1.5 left-0 w-0.5 -translate-x-1/2 rounded-full bg-ink" />
        </Pin>
      </div>
    </li>
  );
}

export function RentalsTimeline({ view, labels, className }: { view: TimelineView; labels: Labels; className: string }) {
  const rest = view.rows.slice(SHOWN);
  const swatch = (tone: string) => <span aria-hidden="true" className={`inline-block size-2.5 rounded-sm ${tone}`} />;
  return (
    <section aria-labelledby="rentals-timeline" className={`${cardClass} min-w-0 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 id="rentals-timeline" className={sectionTitleClass}>
            {view.title}
          </h2>
          <p className="text-sm text-muted">{view.summary}</p>
        </div>
        {view.filter && (
          <nav aria-label={view.filter.label} className="flex flex-wrap gap-2">
            {view.filter.chips.map((chip) => (
              <Link key={chip.href} href={chip.href} scroll={false} aria-current={chip.picked ? "page" : undefined} className={filterChipClass(chip.picked)}>
                {chip.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <div aria-hidden="true" className="flex gap-4">
          <span className="hidden w-56 shrink-0 sm:block" />
          <div className="grid flex-1 grid-cols-12 text-center text-xs text-muted">
            {/* On a phone only Jan, Apr, Jul, Oct and Dec, in their places. */}
            {view.months.map((name, i) => (
              <span key={name} className={i % 3 === 0 || i === 11 ? "" : "invisible sm:visible"}>
                {name}
              </span>
            ))}
          </div>
        </div>
        <ul className="flex flex-col gap-3 sm:gap-2">
          {view.rows.slice(0, SHOWN).map((row) => (
            <Row key={row.id} row={row} today={view.today} />
          ))}
        </ul>
        {rest.length > 0 && (
          <details className="group">
            <summary className={`${disclosureClass} sm:ml-60`}>
              <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-90">
                ›
              </span>
              {labels.showAll.replace("{n}", String(view.rows.length))}
            </summary>
            <ul className="mt-3 flex flex-col gap-3 sm:mt-2 sm:gap-2">
              {rest.map((row) => (
                <Row key={row.id} row={row} today={view.today} />
              ))}
            </ul>
          </details>
        )}
        <p aria-hidden="true" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted sm:ml-60">
          <span className="inline-flex items-center gap-1.5">{swatch(PART.lease)}{labels.legend.lease}</span>
          <span className="inline-flex items-center gap-1.5">{swatch(PART.booking)}{labels.legend.booking}</span>
          <span className="inline-flex items-center gap-1.5">{swatch(PART.empty)}{labels.legend.empty}</span>
          <span>◆ {labels.legend.toDo}</span>
          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-0.5 rounded-full bg-ink" />{labels.legend.today}</span>
        </p>
      </div>
      <div className="flex flex-col gap-4 border-t border-rule pt-4 sm:flex-row">
        <div className="flex flex-col gap-1 sm:w-56 sm:shrink-0">
          <p className="text-sm text-muted">{labels.resultSoFarIn}</p>
          <p className={`text-4xl font-bold tabular-nums ${view.loss ? "text-danger" : "text-brand"}`}>{view.result}</p>
          <Flows flow={view.flow} words={labels} className="text-sm" />
          <p className="mt-1 text-sm">
            {view.change !== null ? <YearChange percent={view.change} vs={view.vs} labels={labels} goodUp chip /> : <span className={tagClass}>{labels.noComparison}</span>}
          </p>
          {view.note && <p className="text-xs text-muted">{view.note}</p>}
          {view.kinds.length > 0 && (
            <dl className="mt-3 flex flex-col gap-3 border-t border-rule pt-3">
              {view.kinds.map((kind) => (
                <div key={kind.href} className="flex flex-col gap-0.5">
                  <dt>
                    <Link href={kind.href} className="text-sm text-muted underline-offset-2 hover:text-ink hover:underline">
                      {kind.label}
                    </Link>
                  </dt>
                  <dd className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className={`text-3xl font-bold tabular-nums ${kind.loss ? "text-danger" : "text-brand"}`}>{kind.result}</span>
                    <span className="text-sm">
                      {/* "No comparison yet" once, on the total above. */}
                      <YearChange percent={kind.change} labels={labels} goodUp chip />
                    </span>
                  </dd>
                  {kind.note && <dd className="text-xs text-muted">{kind.note}</dd>}
                </div>
              ))}
            </dl>
          )}
        </div>
        <MonthLine {...view.chart} />
      </div>
    </section>
  );
}
