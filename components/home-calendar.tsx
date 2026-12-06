import type { ReactNode } from "react";
import Link from "next/link";
import { AttentionRow, type AttentionContext } from "@/components/attention";
import { CalendarDays } from "@/components/calendar-days";
import { dayState, monthGrid, type CalendarItem } from "@/lib/calendar";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, formatMonth, formatWeekday, weekdayNames } from "@/lib/i18n/locale";
import { addMonths } from "@/lib/lease-rules";
import { iconButtonClass, sectionTitleClass } from "@/lib/ui";

type Labels = Messages["home"]["calendar"] & { previousMonth: string; nextMonth: string; close: string };

const DAY = {
  today: "bg-brand font-semibold text-on-brand",
  overdue: "bg-danger-soft font-semibold text-on-danger-soft",
  planned: "bg-planned-soft text-on-planned-soft",
  done: "bg-surface-2 text-muted",
  none: "text-ink hover:bg-surface-2",
};
// The legend's dots look like the days they explain: the same fill, ringed in that day's text colour, so a soft fill
// still shows on the card in light and dark.
const LEGEND = [
  ["needsYou", "bg-danger"],
  ["planned", "bg-planned-soft ring-2 ring-inset ring-on-planned-soft"],
  ["done", "bg-surface-2 ring-2 ring-inset ring-muted"],
] as const;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Dashboard, beside the homes (one-letter weekdays): one month with every dated item,
// each day coloured: red when something is
// overdue, blue when something is coming, grey when only done or past items; today in cobalt. Always six weeks tall.
// ‹ › are links (?month=2026-10, keeping the timeline's ?rentals= filter: keep); a day opens its items in a popup
// (CalendarDays).
export function HomeCalendar({ base, month, keep = "", items, c, labels, className }: {
  base: string; // the company's Home (/c/<slug>), whose ?month= this changes
  month: string;
  keep?: string;
  items: CalendarItem[];
  c: AttentionContext;
  labels: Labels;
  className: string;
}) {
  const { blanks, after, days } = monthGrid(month);
  const title = formatMonth(c.locale, `${month}-01`);
  const shift = (step: number) => addMonths(`${month}-01`, step).slice(0, 7);
  const rows: Record<string, ReactNode> = {};
  for (const date of days) {
    const on = items.filter((i) => i.date === date);
    if (on.length > 0)
      rows[date] = (
        <ul className="flex flex-col gap-2">
          {on.map((item) => (
            <AttentionRow key={item.key} item={item} c={c} done={item.done} flat />
          ))}
        </ul>
      );
  }
  return (
    <section aria-labelledby="calendar" className={`flex flex-col gap-3 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="calendar" className={sectionTitleClass}>
          {capital(title)}
        </h2>
        <div className="flex gap-1.5">
          <Link href={`${base}?month=${shift(-1)}${keep}`} scroll={false} aria-label={labels.previousMonth} className={iconButtonClass}>
            ‹
          </Link>
          <Link href={`${base}?month=${shift(1)}${keep}`} scroll={false} aria-label={labels.nextMonth} className={iconButtonClass}>
            ›
          </Link>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <div aria-hidden="true" className="grid grid-cols-7 text-center text-xs text-muted">
          {weekdayNames(c.locale).map((name, i) => (
            <span key={i}>{name.charAt(0).toUpperCase()}</span>
          ))}
        </div>
        <CalendarDays
          key={month}
          days={days.map((date) => {
            const state = dayState(items, date, c.today);
            const label = [formatDate(c.locale, date), date === c.today && c.t.today, state && labels[state === "overdue" ? "needsYou" : state]];
            return {
              date,
              title: `${capital(formatWeekday(c.locale, date))}, ${formatDate(c.locale, date)}`,
              label: label.filter(Boolean).join(", "),
              className: DAY[date === c.today ? "today" : (state ?? "none")],
              dot: date === c.today && state !== null,
            };
          })}
          blanks={blanks}
          after={after}
          rows={rows}
          t={c.t}
          properties={c.properties}
          labels={{ nothing: labels.nothingThisDay, close: labels.close }}
        />
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-brand" />
          {c.t.today}
        </span>
        {LEGEND.map(([key, swatch]) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`size-2.5 rounded-full ${swatch}`} />
            {labels[key]}
          </span>
        ))}
      </div>
    </section>
  );
}
