import Link from "next/link";
import { tenantNames } from "@/lib/attention";
import { getBookings } from "@/lib/bookings";
import { getHomeLease } from "@/lib/housing";
import { messages } from "@/lib/i18n";
import { formatDate, formatMoneyWhole, plural, type Locale } from "@/lib/i18n/locale";
import { addMonths, inForce, onDay } from "@/lib/lease-rules";
import { getLeases } from "@/lib/leases";
import type { Property } from "@/lib/properties";
import { occupancy, type ResultInput } from "@/lib/result";
import { cardClass, cardHeaderClass, secondaryButtonClass, sectionTitleClass } from "@/lib/ui";
import { PAYMENTS } from "@/lib/validate";

// The Overview's second row beside the details (property Overview v2, 14.11.2026; docs/ui.md, Property Overview): what
// the property is to you today, read without opening a tab. A long-term rental its lease, a short-term rental its stays,
// a home rented from someone its agreement, any other property its ownership (with the loan, when paid with one).
type Fact = [label: string, value: string];
type Shared = { property: Property; locale: Locale; today: string; className: string };
type T = ReturnType<typeof messages>["property"]["overview"];

// A card of facts: its title with a link to the tab that holds them, a line in bold with one under it, and the facts as
// rows (label left, value right), as the costs by kind are.
function FactsCard({ id, title, link, lead, sub, facts, className }: {
  id: string;
  title: string;
  link: { href: string; label: string } | null;
  lead: string;
  sub?: string;
  facts: Fact[];
  className: string;
}) {
  return (
    <section aria-labelledby={id} className={`${cardClass} ${className}`}>
      <div className={cardHeaderClass}>
        <h2 id={id} className={sectionTitleClass}>
          {title}
        </h2>
        {link && (
          <Link href={link.href} className={`${secondaryButtonClass} inline-flex shrink-0 items-center`}>
            {link.label}
          </Link>
        )}
      </div>
      {(lead || sub) && (
        <div className="flex min-w-0 flex-col">
          {lead && <p className="font-semibold break-words">{lead}</p>}
          {sub && <p className="text-sm text-muted">{sub}</p>}
        </div>
      )}
      {facts.length > 0 && (
        <dl className="flex flex-col">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-t border-rule py-2.5 first:border-t-0">
              <dt className="text-muted">{label}</dt>
              <dd className="text-right font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

const moneyOf = (locale: Locale, currency: string) => (cents: number) => formatMoneyWhole(locale, cents, currency);
const deposit = (t: T, money: (cents: number) => string, date: (iso: string) => string, cents: number | null, paidOn: string | null): Fact[] =>
  cents === null ? [] : [[t.deposit, paidOn ? t.paidOn.replace("{amount}", money(cents)).replace("{date}", date(paidOn)) : t.notPaid.replace("{amount}", money(cents))]];
const notice = (t: T, locale: Locale, months: number | null): Fact[] => (months === null ? [] : [[t.notice, plural(locale, months, t.months)]]);
const when = (t: T, date: (iso: string) => string, start: string, end: string | null, today: string) =>
  `${(start > today ? t.starts : t.since).replace("{date}", date(start))} · ${end ? t.until.replace("{date}", date(end)) : t.untilNotice}`;

// A long-term rental: the current lease (else the next one): its tenants, from and until, the rent now and its next
// change, the deposit and the notice.
export async function LeaseCard({ property, locale, today, className }: Shared) {
  const { overview: t, tabs } = messages(locale).property;
  const { current, upcoming } = await getLeases(property.id);
  const lease = current ?? upcoming[0] ?? null;
  const money = moneyOf(locale, property.currency);
  const date = (iso: string) => formatDate(locale, iso);
  const link = { href: `/properties/${property.id}/lease`, label: tabs.lease };
  if (!lease) return <FactsCard id="overview-lease" title={t.lease} link={link} lead={t.noLease} facts={[]} className={className} />;
  const rent = inForce(lease.rent_period, today);
  const next = lease.rent_period.filter((p) => p.valid_from > today).sort((a, b) => a.valid_from.localeCompare(b.valid_from))[0];
  const facts: Fact[] = [
    ...(rent ? ([[t.rent, t.aMonth.replace("{amount}", money(rent.amount_cents))]] satisfies Fact[]) : []),
    ...(next && next !== rent ? ([[t.nextChange, t.fromDate.replace("{amount}", money(next.amount_cents)).replace("{date}", date(next.valid_from))]] satisfies Fact[]) : []),
    ...deposit(t, money, date, lease.deposit_cents, lease.deposit_paid_on),
    ...notice(t, locale, lease.notice_months),
  ];
  return (
    <FactsCard
      id="overview-lease"
      title={t.lease}
      link={link}
      lead={tenantNames(lease) || t.noTenants}
      sub={when(t, date, lease.start_date, lease.end_date, today)}
      facts={facts}
      className={className}
    />
  );
}

// A short-term rental: the stay going on, else the next one (its dates, nights and guest), its payout, how many stays
// are booked ahead and the nights booked this year.
export async function StaysCard({ property, locale, today, input, className }: Shared & { input: ResultInput }) {
  const { overview: t, tabs } = messages(locale).property;
  const live = (await getBookings(property.id)).filter((b) => !b.cancelled_at).sort((a, b) => a.check_in.localeCompare(b.check_in));
  const now = live.find((b) => b.check_in <= today && today < b.check_out);
  const ahead = live.filter((b) => b.check_in > today);
  const stay = now ?? ahead[0];
  const money = moneyOf(locale, property.currency);
  const date = (iso: string) => formatDate(locale, iso);
  const year = today.slice(0, 4);
  const booked = occupancy(input.bookings ?? [], input.uses ?? [], year, `${Number(year) + 1}-01-01`)?.booked ?? 0;
  const nights = (b: { check_in: string; check_out: string }) => Math.round((Date.parse(b.check_out) - Date.parse(b.check_in)) / 86_400_000);
  const facts: Fact[] = [
    ...(stay ? ([[t.payout, money(stay.payout_cents)]] satisfies Fact[]) : []),
    [t.ahead, String(ahead.length)],
    [t.bookedIn.replace("{year}", year), plural(locale, booked, t.nights)],
  ];
  return (
    <FactsCard
      id="overview-stays"
      title={t.stays}
      link={{ href: `/properties/${property.id}/bookings`, label: tabs.bookings }}
      lead={stay ? (now ? t.stayingNow : t.nextStay) : t.noStay}
      sub={
        stay &&
        [t.stayDates.replace("{from}", date(stay.check_in)).replace("{to}", date(stay.check_out)).replace("{nights}", plural(locale, nights(stay), t.nights)), stay.guest_name]
          .filter(Boolean)
          .join(" · ")
      }
      facts={facts}
      className={className}
    />
  );
}

// A home rented from someone: who from, from and until, the rent now, the next day it is due, the deposit and notice.
export async function HousingCard({ property, locale, today, className }: Shared) {
  const { overview: t, tabs } = messages(locale).property;
  const agreement = await getHomeLease(property.id);
  const link = { href: `/properties/${property.id}/housing`, label: tabs.housing };
  if (!agreement) return <FactsCard id="overview-housing" title={t.housing} link={link} lead={t.noAgreement} facts={[]} className={className} />;
  const money = moneyOf(locale, property.currency);
  const date = (iso: string) => formatDate(locale, iso);
  const rent = inForce(agreement.home_rent, today);
  // Its due day this month, else next month's (the 1st without one).
  const day = agreement.due_day ?? 1;
  const thisMonth = onDay(addMonths(today, 0), day);
  const due = thisMonth >= today ? thisMonth : onDay(addMonths(today, 1), day);
  const facts: Fact[] = [
    ...(rent ? ([[t.rent, t.aMonth.replace("{amount}", money(rent.amount_cents))]] satisfies Fact[]) : []),
    ...(agreement.end_date === null || agreement.end_date >= due ? ([[t.nextDue, date(due)]] satisfies Fact[]) : []),
    ...deposit(t, money, date, agreement.deposit_cents, agreement.deposit_paid_on),
    ...notice(t, locale, agreement.notice_months),
  ];
  return (
    <FactsCard
      id="overview-housing"
      title={t.housing}
      link={link}
      lead={t.rentedFrom.replace("{name}", agreement.landlord_name)}
      sub={when(t, date, agreement.start_date, agreement.end_date, today)}
      facts={facts}
      className={className}
    />
  );
}

// A property owned and not rented out (a home, a holiday home, one not in use, a plot): when it was bought, the price
// and how it was paid; paid with a loan, also the loan, its payment a month and when it is paid off. housing: the
// Housing tab, where the loan is changed (a home).
export function OwnershipCard({ property, locale, housing, className }: Omit<Shared, "today"> & { housing: boolean }) {
  const { overview: t, tabs, payments } = messages(locale).property;
  const money = moneyOf(locale, property.currency);
  const payment = PAYMENTS.find((p) => p === property.payment);
  const loan = payment === "loan";
  const facts: Fact[] = [
    [t.bought, property.purchase_year === null ? "—" : String(property.purchase_year)],
    [t.pricePaid, property.purchase_price_cents === null ? "—" : money(property.purchase_price_cents)],
    [t.paidWith, payment ? payments[payment] : "—"],
    ...(loan && property.loan_amount_cents !== null ? ([[t.loan, money(property.loan_amount_cents)]] satisfies Fact[]) : []),
    ...(loan && property.loan_payment_cents !== null ? ([[t.loanPayment, money(property.loan_payment_cents)]] satisfies Fact[]) : []),
    ...(loan && property.loan_end !== null ? ([[t.paidOff, formatDate(locale, property.loan_end)]] satisfies Fact[]) : []),
  ];
  return (
    <FactsCard
      id="overview-ownership"
      title={t.ownership}
      link={housing ? { href: `/properties/${property.id}/housing`, label: tabs.housing } : null}
      lead=""
      facts={facts}
      className={className}
    />
  );
}
