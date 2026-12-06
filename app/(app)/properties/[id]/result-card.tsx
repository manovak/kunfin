import Link from "next/link";
import { CostKinds, kindViews } from "@/components/cost-kinds";
import { MoneyHero } from "@/components/money-hero";
import { YearNav } from "@/components/year-nav";
import { groupFigures, yearPart } from "@/lib/dashboard";
import { messages } from "@/lib/i18n";
import { formatMoney, formatMoneyWhole, intlLocale, monthNames, plural, todayIso, type Locale } from "@/lib/i18n/locale";
import type { Property } from "@/lib/properties";
import { getResultInput } from "@/lib/property-result";
import { cardYears, costParts, isIncome, kindsOf, occupancy } from "@/lib/result";
import { cardClass, cardHeaderClass, sectionTitleClass, textLinkClass } from "@/lib/ui";
import { groupOf, hadUse } from "@/lib/uses";
import { nameOfUse } from "@/lib/use-name";
import { MonthLine, SplitBar, type ChartMonth } from "./charts";
import { comparedUpTo } from "./home-card";
import { HowCalculated } from "./how-calculated";

const linkClass = `self-start text-sm ${textLinkClass}`;

// Result & return on the Overview (docs/ui.md, Money cards), in the Dashboard's look like the home card (MoneyHero,
// CostKinds): the picked year's result (so far, final or expected) in cobalt with rent in and costs, the pace and the
// change against last year (a short-term year: compared when it was let short-term all those months, else when rent came
// in every one), a short-term rental's occupancy, its costs by kind, and a line of each month's result. Every amount counts
// in full on its due date (lib/result.ts); "How is this calculated?" lists them. Years run from the purchase year (else
// the first lease's or booking's) to next year; ?year= picks one. As wide as the documents card. A year with months of
// another use links to the home card's view of it (?view=home or idle); viewed: shown that way (the property isn't a
// rental today), with a link back to its own card.
export async function ResultCard({ property, locale, asked, href, className, viewed = false, back }: {
  property: Property;
  locale: Locale;
  asked: string | string[] | undefined;
  href: string;
  className: string;
  viewed?: boolean;
  back?: { href: string; label: string };
}) {
  const { result: r, common, property: tp, home: dh } = messages(locale);
  const today = todayIso();
  const input = await getResultInput(property.id);
  const { years, year } = cardYears(property, input, today, asked);
  const shortTerm = hadUse(input.uses ?? [], "short_term", `${year}-01-01`, `${year}-12-31`);
  const { now, part } = yearPart(input, property.currency, year, today, "rental", shortTerm ? "use" : "rent");
  const { status, items, months, soFar, expected, inGroup, otherPeriods, monthsInGroup } = now;
  const shown = status === "future" ? expected : soFar;
  const whole = (cents: number) => formatMoneyWhole(locale, cents, property.currency);
  const money = (cents: number) => formatMoney(locale, cents, property.currency);
  const names = monthNames(locale);
  // The year's days of another use (only rented months count here): "Primary home Jan – Aug".
  const month = (iso: string) => names[Number(iso.slice(5, 7)) - 1];
  const otherUses = otherPeriods
    .map((p) =>
      r.usePeriod.replace("{use}", nameOfUse(tp, p.use, property.type)).replace("{months}", month(p.from) === month(p.to) ? month(p.from) : `${month(p.from)} – ${month(p.to)}`),
    )
    .join(", ");
  const costsView = otherPeriods.some((p) => groupOf(p.use) === "home") ? "home" : otherPeriods.length > 0 ? "idle" : null;
  const seeCosts = !viewed && costsView && (
    <Link href={`${href}?year=${year}&view=${costsView}`} className={textLinkClass}>
      {r.seeCosts}
    </Link>
  );
  const lastSolid = status === "past" ? 11 : status === "future" ? -1 : Number(today.slice(5, 7)) - 1;

  // A short-term rental's year: of its nights passed, how many were booked (null: none passed yet, or no such year).
  // Rounded down, so 302 of 303 nights isn't "100%".
  const occupied = occupancy(input.bookings ?? [], input.uses ?? [], year, today);
  const share = new Intl.NumberFormat(intlLocale[locale], { style: "percent", maximumFractionDigits: 0 });
  const occupiedShare = occupied ? share.format(Math.floor((100 * occupied.booked) / occupied.passed) / 100) : "";
  const occupiedNights = occupied ? plural(locale, occupied.passed, r.occupancyNights).replace("{booked}", String(occupied.booked)) : "";

  const label = { past: r.resultIn, current: r.soFarIn, future: r.expectedIn }[status].replace("{year}", year);
  const hero = status === "future" ? expected.result : soFar.result;
  // A year that was a short-term rental (or has its payouts) says income, not rent.
  const withBookings = shortTerm || items.some((i) => i.type === "booking");
  const { lastMonth, period } = comparedUpTo(status, year, today, names);
  const { change } = groupFigures([part], property.currency, {}, lastMonth);
  const kinds = kindViews(kindsOf(costParts(status === "future" ? items : items.filter((item) => item.soFar))), { parts: { ...dh.parts, housing: r.loan, bills: tp.tabs.bills }, partNotes: { ...dh.partNotes, housing: "" } }, whole);
  const perMonth = whole(monthsInGroup > 0 ? Math.round(hero / monthsInGroup) : 0);
  const pace = (status === "past" ? r.paceDone : r.pace).replace("{month}", perMonth).replace("{year}", whole(expected.result));
  const incomeIn = withBookings ? r.incomeIn : r.rentIn;
  const groups: [string, (typeof items)[number][]][] = [
    [withBookings ? r.income : r.rent, items.filter(isIncome)],
    [r.costs, items.filter((i) => !isIncome(i))],
  ];
  // Each month's cash in and out, and its result in the tooltip.
  const chartMonths: ChartMonth[] = months.map((m, i) => ({
    name: names[i],
    title: i > lastSolid ? r.monthExpected.replace("{month}", `${names[i]} ${year}`) : `${names[i]} ${year}`,
    cents: m.rent - m.costs,
    rows: [
      { swatch: "bg-brand", label: incomeIn, value: money(m.rent) },
      { swatch: "bg-danger-mark", label: r.costs, value: money(m.costs) },
      { label: r.monthResult, value: money(m.rent - m.costs), strong: true },
    ],
  }));

  return (
    <section aria-labelledby="result" className={`${cardClass} @container ${className}`}>
      <div className={cardHeaderClass}>
        <h2 id="result" className={sectionTitleClass}>
          {r.card}
        </h2>
        <YearNav years={years} year={year} href={viewed ? `${href}?view=rental` : href} label={r.title} labels={common} />
      </div>

      {/* A year with no rented month: what it was instead of the result and the bars. */}
      {!inGroup ? (
        <div className="flex flex-col items-center gap-0.5 py-6 text-center">
          <p className="text-lg font-semibold">{r.notRented.replace("{year}", year)}</p>
          <p className="text-sm text-muted">{r.usesThatYear.replace("{uses}", [...new Set(otherPeriods.map((p) => nameOfUse(tp, p.use, property.type)))].join(", "))}</p>
          {seeCosts && <p className="text-sm">{seeCosts}</p>}
        </div>
      ) : (
        <>
          <MoneyHero
            label={label}
            figure={whole(hero)}
            loss={hero < 0}
            flow={{ income: whole(shown.rent), costs: whole(shown.costs) }}
            pace={status === "future" ? r.notStarted : pace}
            change={status === "future" ? undefined : change.result}
            goodUp
            vs={common.vsYear.replace("{year}", period)}
            labels={{ changeUp: common.changeUp, changeDown: common.changeDown, income: incomeIn, expenses: r.costs, noComparison: r.noComparison }}
          />
          {otherUses && (
            <p className="-mt-2 text-xs text-muted">
              {r.partOfYear.replace("{periods}", otherUses)} {seeCosts}
            </p>
          )}
          {/* Occupancy: the booked nights against the rest of the nights passed. */}
          {occupied && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">{r.occupancy.replace("{year}", year)}</p>
              <SplitBar
                label={`${occupiedShare} · ${occupiedNights}`}
                parts={[
                  { key: "booked", cents: occupied.booked, color: "bg-brand", rows: [{ swatch: "bg-brand", label: r.booked, value: plural(locale, occupied.booked, r.nights) }] },
                  {
                    key: "free",
                    cents: occupied.passed - occupied.booked,
                    color: "bg-surface-2",
                    rows: [{ swatch: "bg-surface-2", label: r.notBooked, value: plural(locale, occupied.passed - occupied.booked, r.nights) }],
                  },
                ]}
              />
              <p className="text-sm text-muted">
                <span className="font-semibold text-ink tabular-nums">{occupiedShare}</span> · {occupiedNights}
              </p>
            </div>
          )}

          {/* The year's costs by kind: so far (expected, for a year that has not started). */}
          {shown.costs > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">{r.costsByKind}</p>
              <CostKinds kinds={kinds} barLabel={r.barLabel.replace("{parts}", kinds.map((k) => `${k.label} ${k.share}%`).join(", "))} />
            </div>
          )}
          <div className="flex flex-1 flex-col pt-2">
            <MonthLine months={chartMonths} lastSolid={lastSolid} label={r.chartLabel.replace("{year}", year)} />
          </div>
        </>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <HowCalculated propertyId={property.id} currency={property.currency} locale={locale} year={year} groups={groups} />
        {back && (
          <Link href={back.href} className={linkClass}>
            {back.label}
          </Link>
        )}
      </div>
    </section>
  );
}
