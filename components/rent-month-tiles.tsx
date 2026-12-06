"use client";

import { useActionState } from "react";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, formatMoney, intlLocale, monthNames, type Locale } from "@/lib/i18n/locale";
import type { RentMonth } from "@/lib/rent-payments";
import { monthTileClass } from "@/lib/ui";
import type { PaidDayError } from "@/lib/validate";

type T = Messages["housing"]["rentPaid"] | Messages["lease"]["rentReceived"];
type State = { done?: boolean; failed?: boolean; errors?: { paidOn?: PaidDayError }; values?: Record<string, string> };

// Short: monthNames, so English says "Sep" as everywhere else (en-GB alone gives "Sept").
const monthName = (locale: Locale, month: string, style: "long" | "short") =>
  style === "short"
    ? monthNames(locale)[Number(month.slice(5, 7)) - 1]
    : new Intl.DateTimeFormat(intlLocale[locale], { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T00:00:00Z`));
const dayMonth = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

// A year's months of rent as tiles (docs/ui.md, Rent months): each the month over its state (paid on dd.mm, Not paid,
// Due dd.mm, or "—"). For someone who may change them, a month up to 3 ahead opens its window: Paid on (today, or the
// day it was paid) and Save; a paid one also Remove payment, which asks first. save and remove: bound to the agreement.
export function RentMonthTiles({ months, t, locale, currency, today, canMark, save, remove }: {
  months: RentMonth[];
  t: T;
  locale: Locale;
  currency: string;
  today: string;
  canMark: boolean;
  save: (month: string, state: State, formData: FormData) => Promise<State>;
  remove: (month: string) => Promise<void>;
}) {
  // A year in two rows of six (three rows of four in a narrow card, a container query: the card can be half the page
  // beside a document), so every tile has room for "Due 25.11" on one line.
  return (
    <div className="@container">
      <ul className="grid grid-cols-4 gap-2 @md:grid-cols-6">
        {months.map((m) => {
          const status = m.paidOn ? dayMonth(m.paidOn) : m.state === "late" ? t.notPaid : m.state === "due" || m.state === "upcoming" ? t.due.replace("{date}", dayMonth(m.dueOn)) : "—";
          const label = (
            <>
              <span className="text-sm font-semibold capitalize">{monthName(locale, m.month, "short")}</span>
              <span className="whitespace-nowrap">{status}</span>
            </>
          );
          const long = monthName(locale, m.month, "long");
          const said = `${long}: ${m.paidOn ? t.paidOnDate.replace("{date}", formatDate(locale, m.paidOn)) : status}`;
          return (
            <li key={m.month}>
              {canMark && m.markable ? (
                <DialogButton
                  label={label}
                  ariaLabel={said}
                  buttonClassName={`press ${monthTileClass(m.state)}`}
                  title={t.monthTitle.replace("{month}", long)}
                  subtitle={[m.amountCents !== null && formatMoney(locale, m.amountCents, currency), t.dueOn.replace("{date}", formatDate(locale, m.dueOn))].filter(Boolean).join(" · ")}
                  width="max-w-md"
                  remove={m.paidOn ? { action: remove.bind(null, m.month), question: t.removeQuestion.replace("{month}", long), label: t.removePayment } : undefined}
                >
                  <PaidForm t={t} action={save.bind(null, m.month)} paidOn={m.paidOn ?? today} month={m.month} />
                </DialogButton>
              ) : (
                <span aria-label={said} className={monthTileClass(m.state)}>
                  {label}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PaidForm({ t, action, paidOn, month }: { t: T; action: (state: State, formData: FormData) => Promise<State>; paidOn: string; month: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  useCloseWhenDone(state);
  const error = state.errors?.paidOn;
  return (
    <form noValidate action={formAction} className="flex flex-col gap-5">
      <DateField id={`rent-paid-${month}`} name="paidOn" label={t.paidOn} required defaultValue={state.values?.paidOn ?? paidOn} hint={t.paidHint} error={error && t.errors[error]} inline />
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
