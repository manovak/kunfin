import type { ReactNode } from "react";
import type { SectionDocument } from "@/components/documents-section";
import { LockIcon } from "@/components/icons";
import { RentMonthTiles } from "@/components/rent-month-tiles";
import { YearNav } from "@/components/year-nav";
import { tenantNames } from "@/lib/attention";
import { formatPhone } from "@/lib/contractor-form";
import type { Messages } from "@/lib/i18n/en";
import { formatAmountInput, formatDate, formatMoney, plural, todayIso, type Locale } from "@/lib/i18n/locale";
import { addMonths, inForce, leaseAccess, pickYear, removableChanges, rentChangeRange, rentRows, type RentKind } from "@/lib/lease-rules";
import { leaseHref, type Lease } from "@/lib/leases";
import { MONTHS_AHEAD, rentMonths } from "@/lib/rent-payments";
import { cardClass, cardHeaderClass, secondaryButtonClass, sectionTitleClass, smallButtonClass, tagClass } from "@/lib/ui";
import { cancelLease, changeRent, correctRent, endLease, leaseEditValues, recordDepositPaid, removeRentChange, removeRentReceived, saveRentReceived } from "./actions";
import { CancelLeaseDialog, CloseLeaseDialog, DepositPaidDialog, RentHistory, UpdateRentDialog } from "./lease-dialogs";
import { LeaseDialog } from "./lease-form";
import { OibField } from "./oib-field";
// Phone and email wrap (a long email breaks anywhere) rather than push the card past a phone's edge.
const contactClass = "min-w-0 wrap-anywhere underline decoration-line underline-offset-4 hover:decoration-ink";
const columnTitle = "font-semibold";
const RENT_TONE: Record<RentKind, string> = { scheduled: "bg-planned-soft text-on-planned-soft", now: "bg-surface-2", first: "bg-surface-2", last: "bg-surface-2", earlier: "" };

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3 py-0.5">
      <dt className="w-16 shrink-0 text-muted">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2">{children}</dd>
    </div>
  );
}

const dash = <span className="text-muted">—</span>;

// One lease as one card: its dates (headerAction top right: Add new lease), then tenants | rent | deposit, then its
// documents, and its one Edit at the bottom right. Owners get what leaseAccess allows: Edit on a running lease (with
// its Rent section, Close lease and its documents inside) or on one that hasn't started (with Cancel lease inside),
// only the deposit return on an ended one still waiting for it, nothing on an archived property. Where an owner has
// Edit, a co-owner has Documents (add, remove their own). editDocuments: its documents for those two, files: their texts.
// An ended or cancelled lease is marked read-only. note: a line under the dates (the future lease's changeover).
// nextStart: when the future lease starts (the move-out can't be later); currentEndsOn: the current lease's end, shown
// when cancelling the future one. extras: "With Parking 1, Parking 2" under the dates (lib/extras.ts withExtras), for
// a current or future lease of a property with extras.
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
  const terms = [
    `${date(lease.start_date)} – ${lease.end_date ? date(lease.end_date) : t.openEnded}`,
    lease.notice_months === null ? null : plural(locale, lease.notice_months, t.noticePeriod),
  ]
    .filter(Boolean)
    .join(" · ");

  const names = tenantNames(lease);
  const received = pickYear([], today, askedYear, lease.start_date.slice(0, 4), addMonths(today, MONTHS_AHEAD).slice(0, 4));
  const shared = { t, locale, idPrefix: lease.id, buttonClassName: smallButtonClass, subtitle: `${names} · ${t.since.replace("{date}", date(lease.start_date))}` };
  const rentNow = started && !locked ? inForce(lease.rent_period, today) : undefined;
  const nextChange = rentNow ? (lease.rent_period.map((p) => p.valid_from).filter((d) => d > rentNow.valid_from).sort()[0] ?? null) : null;
  const closeButton = (deposit: boolean) => (
    <CloseLeaseDialog
      {...shared}
      action={endLease.bind(null, propertyId, lease.id)}
      label={deposit ? t.depositReturn : t.end}
      buttonClassName={deposit ? `${smallButtonClass} mt-1` : secondaryButtonClass}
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
  const paidLine = !hasDeposit ? null : lease.deposit_paid_on ? t.depositPaidOn.replace("{date}", date(lease.deposit_paid_on)) : started ? t.depositPaymentUnknown : t.depositNotPaid;
  const returned = lease.deposit_returned_on !== null;
  const keptBack = (lease.deposit_cents ?? 0) - (lease.deposit_returned_cents ?? 0);
  const depositNote = returned
    ? lease.deposit_return_note
    : lease.deposit_cents === null
      ? t.depositNone
      : lease.cancelled_at
        ? lease.deposit_paid_on && t.depositPending
        : ended
          ? t.depositPending
          : started
            ? t.depositHeld
            : null;

  return (
    <section aria-labelledby={`lease-${lease.id}`} className={cardClass}>
      <div className={`${cardHeaderClass} flex-wrap`}>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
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
          <p className="text-sm text-muted tabular-nums">{terms}</p>
          {extras && <p className="text-sm wrap-anywhere text-muted">{extras}</p>}
        </div>
        {headerAction}
      </div>
      {note}

      <div className="grid grid-cols-1 border-t border-rule xl:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-3 pt-4 xl:col-span-5 xl:pr-5">
          <h3 className={columnTitle}>{lease.tenant.length > 1 ? t.tenants : t.tenantOne}</h3>
          <ul className="flex flex-col divide-y divide-rule">
            {lease.tenant.map((person, i) => {
              const name = `${person.first_name} ${person.last_name}`;
              return (
                <li key={person.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 text-lg font-semibold wrap-anywhere">{name}</span>
                    {i > 0 && <span className={tagClass}>{t.coTenant}</span>}
                  </p>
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
        </div>

        <div className="mt-4 flex min-w-0 flex-col gap-3 border-t border-rule pt-4 xl:col-span-4 xl:mt-0 xl:border-t-0 xl:border-l xl:px-5">
          <h3 className={columnTitle}>
            {t.rent}
            <span className="font-normal text-muted"> · {lease.due_day === 31 ? t.rentDueLast : t.rentDue.replace("{day}", String(lease.due_day ?? 1))}</span>
          </h3>
          <ol className="flex flex-col gap-1.5">
            {rentRows(lease, today).map(({ period, kind, until }) => (
              <li key={period.id} className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 ${RENT_TONE[kind]}`}>
                <div className="flex min-w-0 flex-col">
                  <span className={`text-sm ${kind === "earlier" ? "text-muted" : "font-semibold"}`}>{t.rentKinds[kind]}</span>
                  <span className={`text-sm tabular-nums ${kind === "scheduled" ? "" : "text-muted"}`}>
                    {until ? `${date(period.valid_from)} – ${date(until)}` : t.rentFrom.replace("{date}", date(period.valid_from))}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`tabular-nums ${kind === "earlier" ? "text-muted" : "font-semibold"}`}>{money(period.amount_cents)}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-4 flex min-w-0 flex-col gap-2 border-t border-rule pt-4 xl:col-span-3 xl:mt-0 xl:border-t-0 xl:border-l xl:pl-5">
          <h3 className={`${columnTitle} pb-1`}>{t.fields.deposit}</h3>
          <p className="text-2xl font-semibold tabular-nums">{lease.deposit_cents === null ? "—" : money(lease.deposit_cents)}</p>
          {paidLine && <p className={`text-sm tabular-nums ${lease.deposit_paid_on ? "" : "text-muted"}`}>{paidLine}</p>}
          {returned && (
            <dl className="flex flex-col text-sm tabular-nums">
              <div className="flex justify-between gap-3 border-t border-rule py-1.5">
                <dt className="text-muted">{t.returnedOn.replace("{date}", date(lease.deposit_returned_on ?? ""))}</dt>
                <dd className="font-semibold">{money(lease.deposit_returned_cents ?? 0)}</dd>
              </div>
              {keptBack > 0 && (
                <div className="flex justify-between gap-3 border-t border-rule py-1.5">
                  <dt className="text-muted">{t.keptBack}</dt>
                  <dd className="font-semibold">{money(keptBack)}</dd>
                </div>
              )}
            </dl>
          )}
          {depositNote && <p className="text-sm break-words text-muted">{depositNote}</p>}
          {open && hasDeposit && !lease.deposit_paid_on && lease.deposit_cents !== null && (
            <DepositPaidDialog
              {...shared}
              subtitle={`${names} · ${money(lease.deposit_cents)}`}
              action={recordDepositPaid.bind(null, propertyId, lease.id)}
              buttonClassName={`${smallButtonClass} mt-1`}
              defaultDay={started ? lease.start_date : today}
            />
          )}
          {access === "deposit" && closeButton(true)}
        </div>
      </div>
      {/* Rent received (docs/ui.md, Rent months): its months from the lease's first year to 3 months ahead; owners and
          editors mark, correct or remove a month (an ended lease's too). Not on a cancelled lease. */}
      {lease.cancelled_at === null && (
        <div className="flex flex-col gap-3 border-t border-rule pt-4">
          <div className={cardHeaderClass}>
            <h3 className={columnTitle}>{t.rentReceived.title}</h3>
            <YearNav years={received.years} year={received.year} href={leaseHref(propertyId, lease)} label={t.rentReceived.title} labels={common} />
          </div>
          <RentMonthTiles
            months={rentMonths({ ...lease, rents: lease.rent_period }, new Map(lease.rent_payment.map((p) => [p.month, p.paid_on])), received.year, today)}
            t={t.rentReceived}
            locale={locale}
            currency={lease.currency}
            today={today}
            canMark={owner && !archived}
            save={saveRentReceived.bind(null, propertyId, lease.id)}
            remove={removeRentReceived.bind(null, propertyId, lease.id)}
          />
        </div>
      )}
      {documents}
      {open && (
        <div className="flex justify-end">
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
    </section>
  );
}
