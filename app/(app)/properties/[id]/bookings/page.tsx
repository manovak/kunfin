import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { CalendarIcon, LockIcon, PlusIcon } from "@/components/icons";
import { YearNav } from "@/components/year-nav";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { getBookings, nights } from "@/lib/bookings";
import { messages } from "@/lib/i18n";
import { formatAmountInput, formatDate, formatMoney, plural, todayIso } from "@/lib/i18n/locale";
import { pickYear, sameDayIn } from "@/lib/lease-rules";
import { getFirstYear, getProperty, getPropertyUses } from "@/lib/properties";
import { buttonClass, cardClass, cardHeaderClass, rowClass, rowTagClass, secondaryButtonClass, sectionTitleClass, smallButtonClass, tileClass } from "@/lib/ui";
import { propertyUseOn, shortTermAhead } from "@/lib/uses";
import { nameOfUse } from "@/lib/use-name";
import { BOOKING_SOURCES } from "@/lib/validate";
import { addBooking, cancelBooking, removeBooking, updateBooking } from "./actions";
import { BookingDialog, CancelBookingDialog } from "./forms";
import { canEdit } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.bookings);

// GUESTS > Bookings, for a short-term rental (docs/property-uses.md §3): one year at a time, its totals as tiles (the
// bookings and nights of the stays, the payout including what cancelled ones still paid, the tourist tax), then each
// booking, newest check-in first. Owners add, change, cancel and remove them in dialogs over the tab. Once the property
// has another use its bookings stay readable here (from Earlier uses), with a note; without any, the tab goes to the
// Overview. One that becomes a short-term rental later takes its bookings already. An archived property stays as it was.
export default async function BookingsPage({ params, searchParams }: PageProps<"/properties/[id]/bookings">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const today = todayIso();
  const base = `/properties/${property.id}`;
  const [uses, bookings] = await Promise.all([getPropertyUses(property.id), getBookings(property.id)]);
  const use = propertyUseOn(uses, today);
  const ahead = use === "short_term" ? null : shortTermAhead(uses, today);
  if (use !== "short_term" && ahead === null && bookings.length === 0) redirect(base);
  const { common, bookings: t, property: tp } = messages(member.locale);
  const canChange = (use === "short_term" || ahead !== null) && property.archived_at === null && canEdit(member);
  const { years, year } = pickYear(bookings.map((b) => b.check_in), today, query.year, await getFirstYear(property, today));
  const shown = bookings.filter((b) => b.check_in.startsWith(year));
  const stays = shown.filter((b) => !b.cancelled_at);
  const money = (cents: number) => formatMoney(member.locale, cents, property.currency);
  const date = (iso: string) => formatDate(member.locale, iso);
  const amount = (cents: number | null) => (cents === null ? "" : formatAmountInput(member.locale, cents));
  const totals: [string, string][] = [
    [t.totals.bookings, String(stays.length)],
    [t.totals.nights, String(stays.reduce((sum, b) => sum + nights(b), 0))],
    [t.totals.payout, money(shown.reduce((sum, b) => sum + b.payout_cents, 0))],
    [t.totals.touristTax, money(stays.reduce((sum, b) => sum + (b.tourist_tax_cents ?? 0), 0))],
  ];

  return (
    <div className="flex flex-col gap-4">
      {use !== "short_term" && (
        <p className={`flex items-center gap-2 text-sm ${rowClass}`}>
          <span aria-hidden="true" className="shrink-0 text-muted *:size-4">
            {ahead ? <CalendarIcon /> : <LockIcon />}
          </span>
          {ahead ? t.ahead.replace("{date}", date(ahead)) : t.notShortTerm.replace("{use}", nameOfUse(tp, use, property.type))}
        </p>
      )}
      {/* @container: the totals go one, two or four a row by the card's width, so no amount is cut. */}
      <section aria-labelledby="bookings" className={`${cardClass} @container`}>
        <div className={`${cardHeaderClass} flex-wrap`}>
          <h2 id="bookings" className={sectionTitleClass}>
            {t.title.replace("{year}", year)}
          </h2>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {canChange && (
              <BookingDialog
                label={
                  <>
                    <PlusIcon />
                    {t.add}
                  </>
                }
                buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2`}
                t={t}
                action={addBooking.bind(null, property.id)}
                initial={year === today.slice(0, 4) ? {} : { checkIn: sameDayIn(today, year) }}
                editing={false}
              />
            )}
            <YearNav years={years} year={year} href={`${base}/bookings`} label={tp.tabs.bookings} labels={common} />
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-3 @2xs:grid-cols-2 @xl:grid-cols-4">
          {totals.map(([label, value]) => (
            <div key={label} className={`flex min-w-0 flex-col gap-1 ${tileClass}`}>
              <dt className="text-sm leading-tight text-muted">{label}</dt>
              <dd className="text-lg leading-tight font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {shown.length === 0 ? (
          <EmptyState text={t.none.replace("{year}", year)} help={await emptyHowTo("booking")} />
        ) : (
          <ul className="flex flex-col gap-2">
            {shown.map((b) => {
              const source = BOOKING_SOURCES.find((s) => s === b.source);
              const who = [b.guest_name ?? t.nameRemoved, plural(member.locale, b.guests, t.guests), source ? t.sources[source] : b.source].join(" · ");
              return (
                <li key={b.id} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${rowClass}`}>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold tabular-nums">
                      <span>
                        {date(b.check_in)} – {date(b.check_out)} · {plural(member.locale, nights(b), t.nights)}
                      </span>
                      {b.cancelled_at && <span className={rowTagClass}>{t.cancelled}</span>}
                    </p>
                    <p className="text-sm break-words text-muted">{who}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="font-semibold tabular-nums">{money(b.payout_cents)}</p>
                    {canChange && (
                      <BookingDialog
                          label={t.edit}
                          buttonClassName={smallButtonClass}
                          t={t}
                          action={updateBooking.bind(null, property.id, b.id)}
                          editing
                          nameRemoved={b.name_removed_at !== null}
                          cancelled={b.cancelled_at !== null}
                          remove={removeBooking.bind(null, property.id, b.id)}
                          footerStart={
                            !b.cancelled_at && (
                              <CancelBookingDialog
                                t={t}
                                subtitle={`${date(b.check_in)} – ${date(b.check_out)}`}
                                buttonClassName={secondaryButtonClass}
                                action={cancelBooking.bind(null, property.id, b.id)}
                              />
                            )
                          }
                          initial={{
                            checkIn: b.check_in,
                            checkOut: b.check_out,
                            guestName: b.guest_name ?? "",
                            guests: String(b.guests),
                            source: b.source,
                            payout: amount(b.payout_cents),
                            touristTax: amount(b.tourist_tax_cents),
                          }}
                        />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
