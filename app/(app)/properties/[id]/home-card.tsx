import Link from "next/link";
import { CostKinds, kindViews } from "@/components/cost-kinds";
import { MoneyHero } from "@/components/money-hero";
import { YearNav } from "@/components/year-nav";
import { groupFigures, yearPart } from "@/lib/dashboard";
import { messages } from "@/lib/i18n";
import { formatDate, formatMoney, formatMoneyWhole, monthNames, todayIso, type Locale } from "@/lib/i18n/locale";
import type { Property } from "@/lib/properties";
import { getResultInput } from "@/lib/property-result";
import { cardYears, COST_PARTS, costPartOf, costParts, kindsOf } from "@/lib/result";
import { cardClass, cardHeaderClass, sectionTitleClass, textLinkClass } from "@/lib/ui";
import { groupOf } from "@/lib/uses";
import { nameOfUse } from "@/lib/use-name";
import { MonthLine, type ChartMonth } from "./charts";
import { HowCalculated } from "./how-calculated";

const linkClass = `self-start text-sm ${textLinkClass}`;

// The month a year is compared up to (the money cards' change): this month in this year, December in a past one, none
// in one ahead; and "Jan–Nov 2025" (or "2025") for the "vs" under the change.
export function comparedUpTo(status: "past" | "current" | "future", year: string, today: string, names: string[]) {
  const lastMonth = status === "current" ? Number(today.slice(5, 7)) : status === "past" ? 12 : 0;
  const before = String(Number(year) - 1);
  const period = lastMonth === 12 ? before : `${lastMonth > 1 ? `${names[0]}–` : ""}${names[lastMonth - 1]} ${before}`;
  return { lastMonth, period };
}

// "What it costs to live here" on a home's Overview ("What it costs" for a holiday home or a property not in use;
// docs/property-uses.md §4), in the Dashboard's home card's look (MoneyHero, CostKinds): the picked year's costs (so far,
// final or expected) in cobalt with the pace and the change against last year, its costs by kind, and a line of each
// month's costs. Only the months of the group's use count; a year with rented months links to Result & return for them.
// Years and ?year= as on Result & return. viewed: shown through ?view= (the property has another use today), with a
// link back to its own card. holiday: a holiday home today; own: our own use today (titled as a property not in use).
export async function HomeCard({ property, locale, asked, href, group, holiday = false, own = false, className, viewed = false, back }: {
  property: Property;
  locale: Locale;
  asked: string | string[] | undefined;
  href: string;
  group: "home" | "idle";
  holiday?: boolean;
  own?: boolean;
  className: string;
  viewed?: boolean;
  back?: { href: string; label: string };
}) {
  const { result: r, common, property: tp, home: dh } = messages(locale);
  const h = r.home;
  const today = todayIso();
  const input = await getResultInput(property.id);
  const { years, year } = cardYears(property, input, today, asked);
  const { now, part } = yearPart(input, property.currency, year, today, group, "amount");
  const { status, items, months, soFar, expected, inGroup, otherPeriods, costPerMonth } = now;
  const shownCost = status === "future" ? expected.costs : soFar.costs;
  const parts = costParts(status === "future" ? items : items.filter((item) => item.soFar));
  const whole = (cents: number) => formatMoneyWhole(locale, cents, property.currency);
  const money = (cents: number) => formatMoney(locale, cents, property.currency);
  const names = monthNames(locale);
  const month = (iso: string) => names[Number(iso.slice(5, 7)) - 1];
  const otherUses = otherPeriods
    .map((p) =>
      r.usePeriod.replace("{use}", nameOfUse(tp, p.use, property.type)).replace("{months}", month(p.from) === month(p.to) ? month(p.from) : `${month(p.from)} – ${month(p.to)}`),
    )
    .join(", ");
  // Not when this card is only viewed: its link back already leads to the property's own card.
  const seeResult = !viewed && otherPeriods.some((p) => groupOf(p.use) === "rental") && (
    <Link href={`${href}?year=${year}&view=rental`} className={textLinkClass}>
      {h.seeResult}
    </Link>
  );
  const label = { past: h.costIn, current: h.soFarIn, future: h.expectedIn }[status].replace("{year}", year);
  const { lastMonth, period } = comparedUpTo(status, year, today, names);
  const { change } = groupFigures([part], property.currency, {}, lastMonth);
  const kinds = kindViews(kindsOf(parts), dh, whole);
  const pace = (status === "past" ? r.paceDone : r.pace).replace("{month}", whole(costPerMonth)).replace("{year}", whole(expected.costs));
  const lastSolid = status === "past" ? 11 : status === "future" ? -1 : Number(today.slice(5, 7)) - 1;
  const groups = COST_PARTS.map((part): [string, typeof items] => [h.parts[part], items.filter((item) => costPartOf(item) === part)]);
  // Each month's costs (a use without income: the line follows them), with the amount in the tooltip.
  const chartMonths: ChartMonth[] = months.map((m, i) => ({
    name: names[i],
    title: i > lastSolid ? r.monthExpected.replace("{month}", `${names[i]} ${year}`) : `${names[i]} ${year}`,
    cents: m.costs,
    rows: [{ swatch: "bg-danger-mark", label: r.costs, value: money(m.costs) }],
  }));

  const title = group === "idle" || own ? h.titleIdle : holiday ? h.titleHoliday : h.title;

  return (
    <section aria-labelledby="costs" className={`${cardClass} @container ${className}`}>
      <div className={cardHeaderClass}>
        <h2 id="costs" className={sectionTitleClass}>
          {title}
        </h2>
        <YearNav years={years} year={year} href={viewed ? `${href}?view=${group}` : href} label={title} labels={common} />
      </div>

      {/* A year without a month of this use: what it was instead. */}
      {!inGroup ? (
        <div className="flex flex-col items-center gap-0.5 py-6 text-center">
          <p className="text-lg font-semibold">{(group !== "home" ? h.noneInIdle : own ? h.noneInOwn : h.noneIn).replace("{year}", year)}</p>
          <p className="text-sm text-muted">{r.usesThatYear.replace("{uses}", [...new Set(otherPeriods.map((p) => nameOfUse(tp, p.use, property.type)))].join(", "))}</p>
          {seeResult && <p className="text-sm">{seeResult}</p>}
        </div>
      ) : (
        <>
          <MoneyHero
            label={label}
            figure={whole(shownCost)}
            pace={status === "future" ? r.notStarted : pace}
            change={status === "future" ? undefined : change.costs}
            vs={common.vsYear.replace("{year}", period)}
            labels={{ changeUp: common.changeUp, changeDown: common.changeDown, income: r.income, expenses: r.costs, noComparison: r.noComparison }}
          />
          {otherUses && (
            <p className="-mt-2 text-xs text-muted">
              {(group !== "home" ? h.partOfYearIdle : own ? h.partOfYearOwn : h.partOfYear).replace("{periods}", otherUses)} {seeResult}
            </p>
          )}

          {/* The year's costs by kind: so far (expected, for a year that has not started). */}
          {shownCost > 0 ? (
            <div className="flex flex-col gap-2">
              <CostKinds kinds={kinds} barLabel={r.barLabel.replace("{parts}", kinds.map((k) => `${k.label} ${k.share}%`).join(", "))} />
            </div>
          ) : (
            <p className="text-sm text-muted">{h.nothing}</p>
          )}

          <div className="flex flex-1 flex-col pt-2">
            <MonthLine months={chartMonths} lastSolid={lastSolid} label={h.chartLabel.replace("{year}", year)} />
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
        {input.loan ? <p className="text-xs text-muted">{r.loanPaidOff.replace("{date}", formatDate(locale, input.loan.end))}</p> : null}
      </div>
    </section>
  );
}
