import type { ReactNode } from "react";
import { DetailList } from "@/components/details";
import type { SectionDocument } from "@/components/documents-section";
import { RentMonthTiles } from "@/components/rent-month-tiles";
import { YearNav } from "@/components/year-nav";
import type { Member } from "@/lib/auth";
import { agreementRuns, type HomeLease } from "@/lib/housing";
import { messages } from "@/lib/i18n";
import { formatAmountInput, formatDate, formatMoney, plural } from "@/lib/i18n/locale";
import { addMonths, inForce, pickYear, rentChangeRange, rentRows } from "@/lib/lease-rules";
import { MONTHS_AHEAD, rentMonths } from "@/lib/rent-payments";
import { cardHeaderClass, sectionTitleClass, smallButtonClass } from "@/lib/ui";
import { RentHistory, UpdateRentDialog } from "../lease/lease-dialogs";
import { changeHomeRent, correctHomeRent, removeHomeRent, removeRentPaid, saveHomeLease, saveRentPaid } from "./actions";
import { HomeLeaseDialog } from "./forms";

// A rental agreement's parts, the same wherever it shows (docs/property-uses.md §4): a rented home's on Housing, and a
// rented extra's on the Extras tab and in its Edit (docs/property-types-extras.md §4). propertyId: the property it is
// on (an extra's main property); extraId: the extra's, null for the property's own; currency: the property's. here: the
// tab, for the year picked (year: its ?year=, one for the whole tab).
export type Agreement = {
  lease: HomeLease;
  propertyId: string;
  extraId: string | null;
  currency: string;
  member: Member;
  today: string;
  here: string;
  year: string | string[] | undefined;
};

// Its facts as tiles: start and end, the rent now, its due day, notice and deposit (and what came back), then any rent
// change ahead and what was kept of the deposit.
export function AgreementFacts({ a }: { a: Agreement }) {
  const { housing: t, lease: tl, property: tp } = messages(a.member.locale);
  const { lease, today } = a;
  const money = (cents: number) => formatMoney(a.member.locale, cents, a.currency);
  const date = (iso: string) => formatDate(a.member.locale, iso);
  const rents = lease.home_rent;
  const rentNow = inForce(rents, agreementRuns(lease, today) ? today : (lease.end_date ?? today));
  const ahead = rents.filter((r) => r.valid_from > today && r !== rentNow);
  const kept = lease.deposit_cents !== null && lease.deposit_returned_cents !== null ? lease.deposit_cents - lease.deposit_returned_cents : 0;
  const deposit =
    lease.deposit_cents === null
      ? t.noDeposit
      : [money(lease.deposit_cents), lease.deposit_paid_on && t.depositPaid.replace("{date}", date(lease.deposit_paid_on))].filter(Boolean).join(" · ");
  return (
    <>
      <DetailList
        rows={[
          [t.fields.startDate, date(lease.start_date)],
          [t.fields.endDate, lease.end_date ? date(lease.end_date) : t.untilFurtherNotice],
          // Worded as on Lease & rent and the Overview: "€800 a month · due on day 25", "Notice period · 3 months".
          [t.rents, rentNow ? `${t.perMonth.replace("{amount}", money(rentNow.amount_cents))} · ${lease.due_day === 31 ? tl.rentDueLast : tl.rentDue.replace("{day}", String(lease.due_day ?? 1))}` : null],
          [tp.overview.notice, lease.notice_months === null ? null : plural(a.member.locale, lease.notice_months, tp.overview.months)],
          [t.deposit, deposit],
          ...(lease.deposit_returned_cents !== null && lease.deposit_returned_on
            ? [[t.fields.returned, t.depositBack.replace("{amount}", money(lease.deposit_returned_cents)).replace("{date}", date(lease.deposit_returned_on))] as [string, string]]
            : []),
        ]}
      />
      {ahead.map((r) => (
        <p key={r.id} className="text-sm text-muted tabular-nums">
          {t.fromDate.replace("{date}", date(r.valid_from))} · {t.perMonth.replace("{amount}", money(r.amount_cents))}
        </p>
      ))}
      {kept > 0 && <p className="text-sm text-muted">{t.depositKept.replace("{amount}", money(kept))}</p>}
    </>
  );
}

// Rent paid (docs/ui.md, Rent months): a year's months as tiles, from the agreement's first year to 3 months ahead; a
// tap on one marks it paid (or corrects or removes its payment) for owners and editors (canMark).
export function AgreementRentPaid({ a, canMark, headingClass = sectionTitleClass }: { a: Agreement; canMark: boolean; headingClass?: string }) {
  const { housing: t, common } = messages(a.member.locale);
  const { lease, today } = a;
  const { years, year } = pickYear([], today, a.year, lease.start_date.slice(0, 4), addMonths(today, MONTHS_AHEAD).slice(0, 4));
  const paid = new Map(lease.rent_payment.map((p) => [p.month, p.paid_on]));
  return (
    <div className="flex flex-col gap-3">
      <div className={cardHeaderClass}>
        <h3 className={headingClass}>{t.rentPaid.title}</h3>
        <YearNav years={years} year={year} href={a.here} label={t.rentPaid.title} labels={common} />
      </div>
      <RentMonthTiles
        months={rentMonths({ ...lease, rents: lease.home_rent }, paid, year, today)}
        t={t.rentPaid}
        locale={a.member.locale}
        currency={lease.currency}
        today={today}
        canMark={canMark}
        save={saveRentPaid.bind(null, a.propertyId, a.extraId)}
        remove={removeRentPaid.bind(null, a.propertyId, a.extraId)}
      />
    </div>
  );
}

// Its Edit: its terms, its Rent section (New rent from… while it runs, and every rent, newest first; each one opens to
// correct it, and any but the starting rent to remove it, as on Lease & rent) and its documents. footerStart: what goes
// bottom left (Housing's End agreement…).
export function AgreementEdit({ a, label, ariaLabel, buttonClassName, subtitle, documents, footerStart }: {
  a: Agreement;
  label: ReactNode;
  ariaLabel?: string;
  buttonClassName: string;
  subtitle?: string;
  documents: SectionDocument[];
  footerStart?: ReactNode;
}) {
  const { housing: t, documents: td } = messages(a.member.locale);
  const { lease, today } = a;
  const money = (cents: number) => formatMoney(a.member.locale, cents, a.currency);
  const date = (iso: string) => formatDate(a.member.locale, iso);
  const amount = (cents: number | null) => (cents === null ? "" : formatAmountInput(a.member.locale, cents));
  const rents = lease.home_rent;
  const runs = agreementRuns(lease, today);
  const rentNow = inForce(rents, runs ? today : (lease.end_date ?? today));
  const ahead = rents.filter((r) => r.valid_from > today && r !== rentNow);
  const range = runs ? rentChangeRange(lease, today) : null;
  const nextChange = rentNow ? (rents.map((r) => r.valid_from).filter((d) => d > rentNow.valid_from).sort()[0] ?? null) : null;
  const rh = t.rentHistory;
  const rentSection = rents.length > 0 && (
    <RentHistory
      t={rh}
      subtitle={lease.landlord_name}
      newRent={
        range && (
          <UpdateRentDialog
            t={rh}
            locale={a.member.locale}
            idPrefix={`home-rent-${lease.id}`}
            subtitle={lease.landlord_name}
            buttonClassName={smallButtonClass}
            label={rh.newRent}
            action={changeHomeRent.bind(null, a.propertyId, a.extraId)}
            rentNow={rentNow ? { cents: rentNow.amount_cents, since: rentNow.valid_from } : null}
            nextChange={nextChange}
            scheduled={ahead.map((r) => ({ cents: r.amount_cents, from: r.valid_from }))}
            today={today}
          />
        )
      }
      rows={rentRows({ ...lease, rent_period: rents }, today).map(({ period, kind, until }) => ({
        id: period.id,
        label: `${rh.rentKinds[kind]} · ${until ? `${date(period.valid_from)} – ${date(until)}` : rh.rentFrom.replace("{date}", date(period.valid_from))}`,
        value: money(period.amount_cents),
        amount: amount(period.amount_cents),
        first: false,
        counted: period.valid_from <= today,
        correct: correctHomeRent.bind(null, a.propertyId, a.extraId, period.id),
        remove: period.id !== rents[0].id ? removeHomeRent.bind(null, a.propertyId, a.extraId, period.id) : undefined,
      }))}
    />
  );
  return (
    <HomeLeaseDialog
      label={label}
      ariaLabel={ariaLabel}
      buttonClassName={buttonClassName}
      t={t}
      files={td}
      propertyId={a.propertyId}
      extraId={a.extraId ?? undefined}
      subtitle={subtitle}
      action={saveHomeLease.bind(null, a.propertyId, a.extraId)}
      editing
      withRent={rents.length === 0}
      rents={rentSection}
      documents={documents}
      initial={{
        landlord: lease.landlord_name,
        startDate: lease.start_date,
        endDate: lease.end_date ?? "",
        noticeMonths: lease.notice_months === null ? "" : String(lease.notice_months),
        dueDay: lease.due_day === null ? "" : String(lease.due_day),
        deposit: amount(lease.deposit_cents),
        depositPaidOn: lease.deposit_paid_on ?? "",
      }}
      footerStart={footerStart}
    />
  );
}
