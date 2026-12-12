import type { ReactNode } from "react";
import type { SectionDocument } from "@/components/documents-section";
import { SubmitButton } from "@/components/form-parts";
import { LockIcon } from "@/components/icons";
import { Fact, RentHero, rentStatus } from "@/components/rent-hero";
import { RentMonthTiles } from "@/components/rent-month-tiles";
import { YearNav } from "@/components/year-nav";
import { tenantNames } from "@/lib/attention";
import { formatPhone } from "@/lib/contractor-form";
import type { Messages } from "@/lib/i18n/en";
import { formatAmountInput, formatDate, formatMoney, plural, todayIso, type Locale } from "@/lib/i18n/locale";
import { addMonths, inForce, leaseAccess, pickYear, removableChanges, rentChangeRange, rentRows } from "@/lib/lease-rules";
import { leaseHref, type Lease } from "@/lib/leases";
import { headerMonth, MONTHS_AHEAD, rentMonths } from "@/lib/rent-payments";
import { buttonClass, cardClass, cardHeaderClass, rowClass, secondaryButtonClass, sectionTitleClass, smallButtonClass, tagClass } from "@/lib/ui";
import { cancelLease, changeRent, correctRent, endLease, leaseEditValues, markRentReceived, recordDepositPaid, removeRentChange, removeRentReceived, saveRentReceived } from "./actions";
import { CancelLeaseDialog, CloseLeaseDialog, DepositPaidDialog, RentHistory, UpdateRentDialog } from "./lease-dialogs";
import { LeaseDialog } from "./lease-form";
import { OibField } from "./oib-field";
// Phone and email wrap (a long email breaks anywhere) rather than push the card past a phone's edge.
const contactClass = "min-w-0 wrap-anywhere underline decoration-line underline-offset-4 hover:decoration-ink";

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3 py-0.5">
      <dt className="w-16 shrink-0 text-muted">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2">{children}</dd>
    </div>
  );
}

const dash = <span className="text-muted">—</span>;

// One lease (docs/ui.md, Rent header and A lease's card): the rent header (who pays, the rent, the month that needs
// you with Mark this month received, headerAction beside it: Add new lease; the year's months on the right), then the
// lease card (its facts one per row, its documents, footerStart bottom left: Previous leases, and its one Edit bottom
// right) beside the tenants. Owners get what leaseAccess allows: Edit on a running lease (with its Rent section, Close
// lease and its documents inside) or on one that hasn't started (with Cancel lease inside), only the deposit return on
// an ended one still waiting for it, nothing on an archived property. Where an owner has Edit, a co-owner has
// Documents (add, remove their own). editDocuments: its documents for those two, files: their texts. An ended or
// cancelled lease is marked read-only. note: a line under the header (the future lease's changeover). nextStart: when
// the future lease starts (the move-out can't be later); currentEndsOn: the current lease's end, shown when cancelling
// the future one. extras: "With Parking 1, Parking 2" under the card's title (lib/extras.ts withExtras).
export function LeaseView({
  lease,
  title,
  note,
  locale,
  owner,
  archived,
  propertyId,
  today,
  t,
  documents,
  editDocuments,
  files,
  headerAction,
  footerStart,
  bare = false,
  extras,
  nextStart = null,
  currentEndsOn = null,
  askedYear,
  common,
}: {
  lease: Lease;
  title: string;
  note?: ReactNode;
  locale: Locale;
  owner: boolean;
  archived: boolean;
  propertyId: string;
  today: string;
  t: Messages["lease"];
  documents: ReactNode;
  editDocuments: SectionDocument[];
  files: Messages["documents"];
  headerAction?: ReactNode;
  footerStart?: ReactNode;
  // Only the lease card and the tenants, stacked and without card frames: the next lease in its Review window.
  bare?: boolean;
  extras?: string | null;
  nextStart?: string | null;
  currentEndsOn?: string | null;
  // The year Rent received shows (the page's ?year=), and the year selector's labels.
  askedYear?: string | string[];
  common: Messages["common"];
}) {
  const access = owner ? leaseAccess(lease, today, archived) : "closed";
  const open = access === "open";
  const started = lease.start_date <= today;
  const ended = lease.end_date !== null && lease.end_date < today;
  const locked = lease.cancelled_at !== null || ended;
  const date = (d: string) => formatDate(locale, d);
  const money = (cents: number) => formatMoney(locale, cents, lease.currency);
  const removable = new Set(open ? removableChanges(lease.rent_period, today).map((p) => p.id) : []);

  const names = tenantNames(lease);
  // An ended lease opens on its last year (its months up to its end); others on this year, up to 3 months ahead.
  const yearDay = ended && lease.end_date ? lease.end_date : today;
  const received = pickYear([], yearDay, askedYear, lease.start_date.slice(0, 4), (ended ? yearDay : addMonths(today, MONTHS_AHEAD)).slice(0, 4));
  const shared = { t, locale, idPrefix: lease.id, buttonClassName: smallButtonClass, subtitle: `${names} · ${t.since.replace("{date}", date(lease.start_date))}` };
  const rentNow = started && !locked ? inForce(lease.rent_period, today) : undefined;
  const nextChange = rentNow ? (lease.rent_period.map((p) => p.valid_from).filter((d) => d > rentNow.valid_from).sort()[0] ?? null) : null;
  const closeButton = (deposit: boolean) => (
    <CloseLeaseDialog
      {...shared}
      action={endLease.bind(null, propertyId, lease.id)}
      label={deposit ? t.depositReturn : t.end}
      buttonClassName={deposit ? smallButtonClass : secondaryButtonClass}
      depositCents={lease.deposit_cents}
      depositOnly={deposit}
      endedOn={deposit && !lease.cancelled_at ? lease.end_date : null}
      nextStart={nextStart}
      today={today}
      defaults={{
        endDate: lease.end_date ?? "",
        returned: lease.deposit_returned_cents === null ? "" : formatAmountInput(locale, lease.deposit_returned_cents),
        returnedOn: lease.deposit_returned_on ?? "",
        note: lease.deposit_return_note ?? "",
      }}
    />
  );

  // Edit's Rent section: New rent from… (while a day is left for one) and every rent, newest first; each one but the
  // first can be corrected, and a change that hasn't started removed.
  const range = open && started ? rentChangeRange(lease, today) : null;
  const rents = open && started && (
    <RentHistory
      t={t}
      subtitle={shared.subtitle}
      newRent={
        range && (
          <UpdateRentDialog
            {...shared}
            label={t.newRent}
            action={changeRent.bind(null, propertyId, lease.id)}
            rentNow={rentNow ? { cents: rentNow.amount_cents, since: rentNow.valid_from } : null}
            nextChange={nextChange}
            scheduled={lease.rent_period
              .filter((p) => p.valid_from > today)
              .sort((a, b) => a.valid_from.localeCompare(b.valid_from))
              .map((p) => ({ cents: p.amount_cents, from: p.valid_from }))}
            today={today}
          />
        )
      }
      rows={rentRows(lease, today).map(({ period, kind, until }) => ({
        id: period.id,
        label: `${t.rentKinds[kind]} · ${until ? `${date(period.valid_from)} – ${date(until)}` : t.rentFrom.replace("{date}", date(period.valid_from))}`,
        value: money(period.amount_cents),
        amount: formatAmountInput(locale, period.amount_cents),
        first: period.valid_from === lease.start_date,
        counted: period.valid_from <= today,
        correct: correctRent.bind(null, propertyId, lease.id, period.id),
        remove: removable.has(period.id) ? removeRentChange.bind(null, propertyId, lease.id, period.id) : undefined,
      }))}
    />
  );

  // The deposit: when it was paid (or that it isn't recorded yet), then its return. A cancelled lease shows it only when
  // it was paid before the tenant backed out (its refund is then still to record).
  const hasDeposit = lease.deposit_cents !== null && (lease.cancelled_at === null || lease.deposit_paid_on !== null);
  const returned = lease.deposit_returned_on !== null;
  const keptBack = (lease.deposit_cents ?? 0) - (lease.deposit_returned_cents ?? 0);

  // The header: the rent of the lease's day (today, its first day before it starts, its last once ended), and the month
  // that needs you (headerMonth: the oldest one late, else this month) while it runs; otherwise when it starts or ended.
  const rentDay = !started ? lease.start_date : ended && lease.end_date ? lease.end_date : today;
  const rentShown = inForce(lease.rent_period, rentDay);
  const paid = new Map(lease.rent_payment.map((p) => [p.month, p.paid_on]));
  const head = started && !locked ? headerMonth({ ...lease, rents: lease.rent_period }, paid, today) : null;
  const status = lease.cancelled_at
    ? { text: t.hero.cancelled, tone: "text-muted" }
    : rentStatus({ head, startDate: lease.start_date, endDate: lease.end_date, today, locale, t: { ...t.hero, done: t.hero.received } });
  const mark = owner && !archived && head && (head.state === "late" || head.state === "due") && (
    <form action={markRentReceived.bind(null, lease.id, head.month)}>
      <SubmitButton className={`${buttonClass} whitespace-nowrap`}>{head.month === addMonths(today, 0) ? t.hero.markThisMonth : t.hero.markEarlier}</SubmitButton>
    </form>
  );

  const box = bare ? "flex flex-col gap-4" : cardClass;
  return (
    <div className="flex flex-col gap-4">
      {!bare && (
        <>
      <RentHero
        id={`rent-${lease.id}`}
        lead={
          <>
            {t.hero.from.replace("{names}", "")}
            <span className="font-semibold text-ink">{names}</span>
          </>
        }
        amount={rentShown ? money(rentShown.amount_cents) : "—"}
        perMonth={t.hero.perMonth}
        status={status}
        actions={(mark || headerAction) && (
          <>
            {mark}
            {headerAction}
          </>
        )}
        // Rent received (docs/ui.md, Rent months): its months from the lease's first year to 3 months ahead; owners and
        // editors mark, correct or remove a month (an ended lease's too). Not on a cancelled lease.
        months={lease.cancelled_at === null && (
          <>
            <div className={cardHeaderClass}>
              <h3 className="font-semibold">{t.rentReceived.title}</h3>
              <YearNav years={received.years} year={received.year} href={leaseHref(propertyId, lease)} label={t.rentReceived.title} labels={common} />
            </div>
            <RentMonthTiles
              months={rentMonths({ ...lease, rents: lease.rent_period }, paid, received.year, today)}
              t={t.rentReceived}
              locale={locale}
              currency={lease.currency}
              today={today}
              canMark={owner && !archived}
              save={saveRentReceived.bind(null, propertyId, lease.id)}
              remove={removeRentReceived.bind(null, propertyId, lease.id)}
            />
          </>
        )}
      />
      {note}
        </>
      )}

      <div className={bare ? "flex flex-col gap-6" : "grid items-start gap-4 lg:grid-cols-2"}>
        <section aria-labelledby={`lease-${lease.id}`} className={box}>
          {/* In its Review window the window's title names it, so this one is for screen readers only. */}
          <div className={bare ? "sr-only" : "flex min-w-0 flex-col gap-1"}>
            <div className="flex min-h-10 flex-wrap items-center gap-2">
              <h2 id={`lease-${lease.id}`} className={sectionTitleClass}>
                {title}
              </h2>
              {locked && (
                <span className={tagClass}>
                  <span aria-hidden="true" className="*:size-4">
                    <LockIcon />
                  </span>
                  {t.readOnly}
                </span>
              )}
            </div>
            {extras && <p className="text-sm wrap-anywhere text-muted">{extras}</p>}
          </div>
          <dl className="-mt-2 flex flex-col">
            <Fact label={t.fields.startDate}>{date(lease.start_date)}</Fact>
            {lease.end_date && <Fact label={t.fields.endDate}>{date(lease.end_date)}</Fact>}
            {lease.notice_months !== null && <Fact label={t.facts.notice}>{plural(locale, lease.notice_months, t.facts.noticeValue)}</Fact>}
            <Fact label={t.rent}>{rentShown ? t.facts.rentValue.replace("{amount}", money(rentShown.amount_cents)) : dash}</Fact>
            {!locked &&
              lease.rent_period
                .filter((p) => p.valid_from > rentDay)
                .sort((a, b) => a.valid_from.localeCompare(b.valid_from))
                .map((p) => (
                  <Fact key={p.id} label={t.facts.newRentFrom.replace("{date}", date(p.valid_from))}>
                    {t.facts.rentValue.replace("{amount}", money(p.amount_cents))}
                  </Fact>
                ))}
            <Fact label={t.facts.dueDate}>{lease.due_day === 31 ? t.facts.dueLast : t.facts.dueDay.replace("{day}", String(lease.due_day ?? 1))}</Fact>
            <Fact label={t.fields.deposit}>{lease.deposit_cents === null ? t.facts.depositNone : money(lease.deposit_cents)}</Fact>
            {hasDeposit && (
              <Fact label={t.depositPaid}>
                {lease.deposit_paid_on ? date(lease.deposit_paid_on) : <span className="text-muted">{t.facts.notRecorded}</span>}
                {open && !lease.deposit_paid_on && lease.deposit_cents !== null && (
                  <DepositPaidDialog
                    {...shared}
                    subtitle={`${names} · ${money(lease.deposit_cents)}`}
                    action={recordDepositPaid.bind(null, propertyId, lease.id)}
                    buttonClassName={smallButtonClass}
                    defaultDay={started ? lease.start_date : today}
                  />
                )}
              </Fact>
            )}
            {returned ? (
              <>
                <Fact label={t.fields.depositReturned}>{`${money(lease.deposit_returned_cents ?? 0)} · ${date(lease.deposit_returned_on ?? "")}`}</Fact>
                {keptBack > 0 && <Fact label={t.keptBack}>{money(keptBack)}</Fact>}
              </>
            ) : (
              access === "deposit" && (
                <Fact label={t.fields.depositReturned}>
                  <span className="text-muted">{t.facts.notRecorded}</span>
                  {closeButton(true)}
                </Fact>
              )
            )}
          </dl>
          {returned && lease.deposit_return_note && <p className="-mt-2 text-sm break-words text-muted">{lease.deposit_return_note}</p>}
          {documents}
          {(footerStart || open) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {footerStart}
              {open && (
                <div className="ml-auto">
                  <LeaseDialog
                    label={t.edit}
                    buttonClassName={secondaryButtonClass}
                    t={t}
                    files={files}
                    propertyId={propertyId}
                    leaseId={lease.id}
                    load={leaseEditValues.bind(null, propertyId, lease.id)}
                    rentLabel={t.fields.startingRent}
                    depositPaid
                    rents={started && rents}
                    documents={editDocuments}
                    footerStart={
                      started ? (
                        closeButton(false)
                      ) : (
                        <CancelLeaseDialog
                          {...shared}
                          buttonClassName={secondaryButtonClass}
                          subtitle={`${names} · ${t.fromDay.replace("{date}", date(lease.start_date))}`}
                          action={cancelLease.bind(null, propertyId, lease.id)}
                          currentEndsOn={currentEndsOn}
                        />
                      )
                    }
                  />
                </div>
              )}
            </div>
          )}
        </section>

        <section aria-labelledby={`tenants-${lease.id}`} className={`${box} ${bare ? "order-first" : ""}`}>
          <h2 id={`tenants-${lease.id}`} className={`${sectionTitleClass} flex min-h-10 items-center`}>
            {lease.tenant.length > 1 ? t.tenants : t.tenantOne}
          </h2>
          <ul className="flex flex-col gap-3">
            {lease.tenant.map((person) => {
              const name = `${person.first_name} ${person.last_name}`;
              return (
                <li key={person.id} className={`${rowClass} flex flex-col gap-2 py-3.5`}>
                  <p className="font-semibold wrap-anywhere">{name}</p>
                  {/* Cleared 3 years after they left (Settings → Backup & Export → Former tenants): say so, not three dashes. */}
                  {person.contact_cleared_at ? (
                    <p className="text-sm text-muted">{t.contactCleared.replace("{date}", date(todayIso(new Date(person.contact_cleared_at))))}</p>
                  ) : (
                    <dl className="flex flex-col text-sm">
                      <Detail label={t.fields.phone}>
                        {person.phone ? (
                          <a href={`tel:${person.phone.replace(/[^\d+]/g, "")}`} className={contactClass}>
                            {formatPhone(person.phone)}
                          </a>
                        ) : (
                          dash
                        )}
                      </Detail>
                      <Detail label={t.fields.email}>
                        {person.email ? (
                          <a href={`mailto:${person.email}`} className={contactClass}>
                            {person.email}
                          </a>
                        ) : (
                          dash
                        )}
                      </Detail>
                      <Detail label={t.fields.oib}>
                        {person.oib ? (
                          <OibField
                            tenantId={person.id}
                            lastFour={person.oib.slice(-4)}
                            labels={{ show: t.showOib, hide: t.hideOib, showFor: t.showOibFor.replace("{name}", name) }}
                          />
                        ) : (
                          dash
                        )}
                      </Detail>
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
