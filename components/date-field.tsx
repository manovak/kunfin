"use client";

import { useRef, useState } from "react";
import { useAppSettings } from "@/components/app-settings";
import { RequiredMark } from "@/components/form-parts";
import { CalendarIcon } from "@/components/icons";
import { formatDate, formatMonth, parseDate, todayIso, weekdayNames } from "@/lib/i18n/locale";
import { errorTextClass, iconButtonClass, inputClass } from "@/lib/ui";

// A date written as in Croatia (20.10.2026) in both languages: typed, or picked in a month calendar (weeks start on
// Monday). The browser's own date field would follow the device's language instead (10/20/2026).
// The form gets YYYY-MM-DD from a hidden field; text that isn't a date is sent as typed, so the server's check reports it.
// The button opens the calendar as a popover (date-calendar in globals.css): over a dialog's edges, not inside its
// scroll area; a click elsewhere or Esc closes it. inline: the calendar always shows under the field (no button), as in
// the Update rent dialog.
// onValue: told the date (YYYY-MM-DD, or null while it isn't one) whenever it changes.
export function DateField({ id, name, label, defaultValue, required, hint, error, inline = false, onValue }: {
  id: string;
  name: string;
  label: string;
  defaultValue: string;
  required?: boolean;
  hint?: string;
  error?: string;
  inline?: boolean;
  onValue?: (iso: string | null) => void;
}) {
  const { locale, common: labels } = useAppSettings(); // the viewer's language, set once in app/layout.tsx
  const [text, setText] = useState(/^\d{4}-\d{2}-\d{2}$/.test(defaultValue) ? formatDate(locale, defaultValue) : defaultValue);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(() => (parseDate(text) ?? todayIso()).slice(0, 7)); // the month on screen, "2026-10"
  const calendar = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const picked = parseDate(text);
  const update = (next: string) => {
    setText(next);
    onValue?.(parseDate(next));
  };

  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  const move = (step: number) => {
    const [year, month] = shown.split("-").map(Number);
    setShown(new Date(Date.UTC(year, month - 1 + step, 1)).toISOString().slice(0, 7));
  };
  const pick = (iso: string) => {
    update(formatDate(locale, iso));
    if (inline) return;
    calendar.current?.hidePopover();
    button.current?.focus();
  };

  const [year, month] = shown.split("-").map(Number);
  const blanks = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // days before the 1st in a Monday-first week
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const today = todayIso();

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {required && <RequiredMark />}
      </label>
      <div className={`flex gap-2 ${open ? "date-anchor" : ""}`}>
        <input
          id={id}
          value={text}
          onChange={(event) => update(event.target.value)}
          placeholder={labels.datePlaceholder}
          required={required}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={`${inputClass} min-w-0 flex-1`}
        />
        {!inline && (
          <button
            ref={button}
            type="button"
            aria-label={labels.openCalendar}
            aria-expanded={open}
            aria-controls={`${id}-calendar`}
            popoverTarget={`${id}-calendar`}
            onClick={() => setShown((picked ?? todayIso()).slice(0, 7))}
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-control bg-surface-2 text-muted hover:text-ink"
          >
            <CalendarIcon />
          </button>
        )}
      </div>
      <input type="hidden" name={name} value={picked ?? text.trim()} />
      {hint && (
        <span id={`${id}-hint`} className="text-xs font-normal text-muted">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className={errorTextClass}>
          {error}
        </span>
      )}
      <div
        ref={calendar}
        id={`${id}-calendar`}
        role={inline ? "group" : "dialog"}
        aria-label={label}
        popover={inline ? undefined : "auto"}
        onToggle={(event) => setOpen(event.newState === "open")}
        className={
          inline
            ? "mt-1 rounded-3xl border border-line bg-surface p-4"
            : "date-calendar w-80 max-w-[calc(100vw-2rem)] rounded-3xl border border-line bg-surface p-4 text-ink shadow-card"
        }
      >
        {/* The layout inside: a popover's own display must stay the browser's, which hides it while closed. */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <button type="button" aria-label={labels.previousMonth} onClick={() => move(-1)} className={iconButtonClass}>
              ‹
            </button>
            <span aria-live="polite" className="font-semibold">
              {formatMonth(locale, `${shown}-01`)}
            </span>
            <button type="button" aria-label={labels.nextMonth} onClick={() => move(1)} className={iconButtonClass}>
              ›
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {weekdayNames(locale).map((day) => (
              <span key={day} aria-hidden="true" className="text-xs font-medium text-muted">
                {day}
              </span>
            ))}
            {Array.from({ length: blanks }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const iso = `${shown}-${String(i + 1).padStart(2, "0")}`;
              const style = iso === picked ? "bg-brand text-on-brand" : iso === today ? "border-2 border-brand" : "hover:bg-surface-2";
              return (
                <button
                  key={iso}
                  type="button"
                  aria-label={formatDate(locale, iso)}
                  aria-pressed={iso === picked}
                  onClick={() => pick(iso)}
                  className={`flex items-center justify-center rounded-full text-sm font-medium tabular-nums ${inline ? "h-10" : "aspect-square"} ${style}`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
