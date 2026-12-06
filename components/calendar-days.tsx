"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ReminderDialog, type ReminderProperty } from "@/app/(app)/reminders/reminder-form";
import { PlusIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass, roundButtonClass } from "@/lib/ui";

export type CalendarDay = { date: string; title: string; label: string; className: string; dot: boolean };

// The calendar's days (components/home-calendar.tsx): six weeks of buttons. A day opens one popup (the browser's
// popover: day-popover in globals.css) next to it, a sheet from the bottom on a phone, with that day's items (rows,
// made on the server: their Review and Done work as in Needs attention) and + Add reminder for that day. ×, Esc or a
// click outside close it.
export function CalendarDays({ days, blanks, after, rows, t, properties, labels }: {
  days: CalendarDay[];
  blanks: number;
  after: number;
  rows: Record<string, ReactNode>;
  t: Messages["reminders"];
  properties: ReminderProperty[];
  labels: { nothing: string; close: string };
}) {
  const [picked, setPicked] = useState<CalendarDay | null>(null);
  const [open, setOpen] = useState(false);
  const popover = useRef<HTMLDivElement>(null);
  const id = useId();
  const show = (day: CalendarDay) => {
    setPicked(day);
    if (!popover.current?.matches(":popover-open")) popover.current?.showPopover();
  };
  return (
    <>
      <div className="grid grid-cols-7 gap-1 text-sm tabular-nums">
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} aria-hidden="true" />
        ))}
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            onClick={() => show(day)}
            aria-label={day.label}
            aria-haspopup="dialog"
            aria-expanded={open && picked?.date === day.date}
            className={`press relative flex h-10 items-center justify-center rounded-full ${day.className} ${picked?.date === day.date ? `day-anchor ${open ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}` : ""}`}
          >
            {Number(day.date.slice(8))}
            {/* Today is cobalt whatever it holds; a dot shows it has something. */}
            {day.dot && <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-on-brand" />}
          </button>
        ))}
        {/* The weeks a month doesn't reach keep their height. */}
        {Array.from({ length: after }, (_, i) => (
          <span key={`after-${i}`} aria-hidden="true" className="h-10" />
        ))}
      </div>
      <div
        ref={popover}
        popover="auto"
        role="dialog"
        aria-labelledby={`${id}-title`}
        onToggle={(event) => setOpen(event.newState === "open")}
        className="day-popover overflow-hidden rounded-3xl border border-line bg-surface text-ink shadow-card open:flex open:flex-col"
      >
        {/* Its frame stays still and its inside scrolls, so the scrollbar stays inside the rounded box. */}
        {picked && (
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 id={`${id}-title`} className="pt-2 font-semibold">
                {picked.title}
              </h3>
              <button
                type="button"
                onClick={() => popover.current?.hidePopover()}
                aria-label={labels.close}
                className={`${roundButtonClass} -mt-1 -mr-1 bg-surface-2 text-ink hover:opacity-80`}
              >
                <span aria-hidden="true" className="text-xl">
                  ×
                </span>
              </button>
            </div>
            {rows[picked.date] ?? <p className="text-sm text-muted">{labels.nothing}</p>}
            <ReminderDialog
              label={
                <>
                  <PlusIcon />
                  {t.addPlain}
                </>
              }
              buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
              t={t}
              properties={properties}
              defaults={{ dueOn: picked.date }}
            />
          </div>
        )}
      </div>
    </>
  );
}
