import type { ReactNode } from "react";
import { daysUntil } from "@/lib/attention";
import { formatDate, intlLocale, plural, type Locale } from "@/lib/i18n/locale";
import type { RentMonth } from "@/lib/rent-payments";
import { figureClass, heroCardClass } from "@/lib/ui";

// The words of a rent header's one line (Lease & rent's: received; Housing's: paid). {month}, {days}, {date}.
export type RentHeroText = {
  late: string;
  dueIn: string;
  dueToday: string;
  done: string;
  starts: string;
  ended: string;
  days: { one: string; few: string; other: string };
};

// The rent header's line (docs/ui.md, The rent header): before the agreement starts when it does, once ended when it
// did, else on the month that needs you (headerMonth): late in red, due in blue, received or paid in green; nothing for
// a month outside the agreement.
export function rentStatus({ head, startDate, endDate, today, locale, t }: {
  head: RentMonth | null;
  startDate: string;
  endDate: string | null;
  today: string;
  locale: Locale;
  t: RentHeroText;
}): { text: string; tone: string } | null {
  const date = (d: string) => formatDate(locale, d);
  const month = (m: string) => new Intl.DateTimeFormat(intlLocale[locale], { month: "long", timeZone: "UTC" }).format(new Date(`${m}T00:00:00Z`));
  const days = (n: number) => plural(locale, n, t.days);
  if (endDate !== null && endDate < today) return { text: t.ended.replace("{date}", date(endDate)), tone: "text-muted" };
  if (startDate > today) return { text: t.starts.replace("{date}", date(startDate)), tone: "text-brand" };
  if (head?.state === "late") return { text: t.late.replace("{month}", month(head.month)).replace("{days}", days(-daysUntil(head.dueOn, today))).replace("{date}", date(head.dueOn)), tone: "text-danger" };
  if (head?.state === "due")
    return {
      text: head.dueOn === today ? t.dueToday.replace("{month}", month(head.month)) : t.dueIn.replace("{month}", month(head.month)).replace("{date}", date(head.dueOn)).replace("{days}", days(daysUntil(head.dueOn, today))),
      tone: "text-brand",
    };
  if (head?.state === "paid" && head.paidOn) return { text: t.done.replace("{month}", month(head.month)).replace("{date}", date(head.paidOn)), tone: "text-good" };
  return null;
}

// A row of an agreement's card under the header (a lease, a rented home): its label left, its value right, a hairline
// above; inside a <dl>.
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-rule py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center justify-end gap-2 text-right tabular-nums">{children}</dd>
    </div>
  );
}

// The rent header (heroCardClass): who (lead, the heading), the rent and "/ month", its line, its buttons; months: the
// year's Rent received or Rent paid on its right from lg (416 px, wider when its content needs it: a cost summary's
// tiles three or more across), under it before.
export function RentHero({ id, lead, amount, perMonth, status, actions, months }: {
  id: string;
  lead: ReactNode;
  amount: string;
  perMonth: string;
  status: { text: ReactNode; tone: string } | null;
  actions: ReactNode;
  months: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={heroCardClass}>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-3">
        <h2 id={id} className="text-sm wrap-anywhere text-muted md:text-base">
          {lead}
        </h2>
        <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
          <span className={figureClass()}>{amount}</span>
          <span className="text-lg font-medium text-muted">{perMonth}</span>
        </p>
        {status && <p className={`tabular-nums ${status.tone}`}>{status.text}</p>}
        {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
      </div>
      {months && <div className="flex flex-col gap-3 border-t border-line pt-5 lg:w-auto lg:min-w-104 lg:shrink-0 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">{months}</div>}
    </section>
  );
}
