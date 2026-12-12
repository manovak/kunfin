import type { ReactNode } from "react";
import { DocumentTiles } from "@/components/document-list";
import { Fact, RentHero } from "@/components/rent-hero";
import type { DocumentRow } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { formatDate, formatMoney, plural, type Locale } from "@/lib/i18n/locale";
import type { Property } from "@/lib/properties";
import { cardClass, sectionTitleClass } from "@/lib/ui";

// Whole months from one day to another (never below 0).
const monthsBetween = (from: string, to: string) =>
  Math.max(0, (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)));

// A home the owners own with a loan (Housing, docs/ui.md, The rent header; 12.12.2026, as a rented home): the header
// (We own it · Loan, the monthly payment, when it is paid off and how long to go; on the right one bar filled for the
// time gone, its dates and years under it, and what was paid so far, counted from its start and payment), then the loan's facts with its Edit beside its documents. edit: the
// loan's Edit (LoanDialog), for owners and editors.
export function LoanHome({ property, locale, today, shown, edit }: { property: Property; locale: Locale; today: string; shown: DocumentRow[]; edit: ReactNode }) {
  const { housing: t, lease: tl, documents: td } = messages(locale);
  const money = (cents: number | null) => (cents === null ? "—" : formatMoney(locale, cents, property.currency));
  const date = (d: string | null) => (d ? formatDate(locale, d) : "—");
  const { loan_start: start, loan_end: end } = property;
  const paidOff = end !== null && end < today;
  const left = end && !paidOff ? monthsBetween(today, end) : 0;
  const time = [Math.floor(left / 12) && plural(locale, Math.floor(left / 12), t.loanHero.years), left % 12 && plural(locale, left % 12, t.loanHero.months)].filter(Boolean).join(" ");
  const status = paidOff
    ? { text: t.paidOff.replace("{date}", date(end)), tone: "text-good" }
    : end
      ? { text: t.loanHero.toGo.replace("{date}", date(end)).replace("{time}", time), tone: "text-brand" }
      : null;
  const years = start && end ? Math.round(monthsBetween(start, end) / 12) : 0;
  const gone = start ? Math.min(years, Math.floor(monthsBetween(start, today) / 12)) : 0;
  const soFar = t.loanHero.ofYears.replace("{done}", String(gone)).replace("{total}", String(years));
  const total = start && end ? monthsBetween(start, end) : 0;
  const payments = start ? Math.min(total, monthsBetween(start, today)) : 0;
  const share = total > 0 ? Math.round((100 * payments) / total) : 0;
  const paid =
    property.loan_payment_cents !== null && payments > 0
      ? t.loanHero.paid.replace("{amount}", money(payments * property.loan_payment_cents)).replace("{payments}", plural(locale, payments, t.loanHero.payments))
      : null;

  return (
    <div className="flex flex-col gap-4">
      <RentHero
        id="housing-loan"
        lead={
          <>
            {t.loanHero.lead}
            <span className="font-semibold text-ink">{t.loan}</span>
          </>
        }
        amount={money(property.loan_payment_cents)}
        perMonth={tl.hero.perMonth}
        status={status}
        actions={null}
        months={
          years > 0 && (
            <>
              <h3 className="font-semibold">{t.loanHero.soFar}</h3>
              {/* One bar, its filled part in whole percent (grow-1 … grow-100, generated in globals.css). */}
              <div role="img" aria-label={`${t.loanHero.soFar}: ${soFar}`} className="flex h-4 overflow-hidden rounded-full bg-line">
                {share > 0 && <span className={`basis-0 rounded-full bg-brand grow-${share}`} />}
                {share < 100 && <span className={`basis-0 grow-${100 - share}`} />}
              </div>
              <p className="flex justify-between gap-2 text-sm text-muted tabular-nums">
                <span>{date(start)}</span>
                <span>{soFar}</span>
                <span>{date(end)}</span>
              </p>
              {paid && <p className="text-sm text-muted tabular-nums">{paid}</p>}
            </>
          )
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section aria-labelledby="housing-loan-facts" className={cardClass}>
          <h2 id="housing-loan-facts" className={`${sectionTitleClass} flex min-h-10 items-center`}>
            {t.loanHero.title}
          </h2>
          {property.loan_amount_cents === null && property.loan_payment_cents === null ? (
            <p className="text-muted">{t.noLoan}</p>
          ) : (
            <dl className="-mt-2 flex flex-col">
              <Fact label={t.loanTiles.amount}>{money(property.loan_amount_cents)}</Fact>
              <Fact label={t.loanTiles.own}>{money(property.own_funds_cents)}</Fact>
              <Fact label={t.loanTiles.payment}>{money(property.loan_payment_cents)}</Fact>
              <Fact label={tl.fields.startDate}>{date(start)}</Fact>
              <Fact label={tl.fields.endDate}>{date(end)}</Fact>
            </dl>
          )}
          {edit && <div className="flex justify-end">{edit}</div>}
        </section>
        <section aria-labelledby="housing-loan-documents" className={cardClass}>
          <h2 id="housing-loan-documents" className={`${sectionTitleClass} flex min-h-10 items-center gap-2`}>
            {td.title} <span className="font-normal text-muted tabular-nums">{shown.length}</span>
          </h2>
          <DocumentTiles documents={shown} locale={locale} canRemove={() => false} labels={td} preview={td} />
        </section>
      </div>
    </div>
  );
}
