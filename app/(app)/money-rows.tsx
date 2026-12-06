import type { ReactNode } from "react";
import { kindViews } from "@/components/cost-kinds";
import { HomeCard, type HomeView, type PhotoInfo } from "@/components/dashboard-cards";
import { EmptyState } from "@/components/empty-state";
import { PlusIcon } from "@/components/icons";
import { RentalsTimeline, type TimelineRow, type TimelineView } from "@/components/rentals-timeline";
import type { Member } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { countryName, countryOf } from "@/lib/countries";
import { groupFigures, yearPart, type ChangeRule } from "@/lib/dashboard";
import { getRates } from "@/lib/exchange-rates";
import { companyPath, getOrganization } from "@/lib/organization";
import { EXTRA_WORDS, messages } from "@/lib/i18n";
import { formatDate, formatMoneyWhole, formatMonth, monthNames, plural } from "@/lib/i18n/locale";
import { photoPlace } from "@/lib/photo";
import { listExtras, type Property } from "@/lib/properties";
import { getResultInput } from "@/lib/property-result";
import { sumIn } from "@/lib/rates";
import { costParts, KINDS, kindsOf, occupancy, type Kind, type ResultInput } from "@/lib/result";
import { placeOf, rentalStatus, rentalStretches, rowRank, stretchParts, type RentalStatus } from "@/lib/timeline";
import { buttonClass, rowClass } from "@/lib/ui";
import { propertyUseOn, type Use, type UseGroup } from "@/lib/uses";
import { nameOfUse } from "@/lib/use-name";
import { AddPropertyButton } from "./properties/add-property";
import { mainChoices } from "@/lib/wizard";
import { canEdit } from "@/lib/roles";

type Sum = { cents: number; approx: boolean; missing: string[] };
type Entry = { property: Property; input: ResultInput; use: Use };
// Something to do on a property (Needs attention's items): its day and what it is, for the timeline's ◆.
export type ToDo = { propertyId: string | null; date: string; title: string };

// The Dashboard's money (dashboard v2; docs/ui.md, Dashboard), from yearResult as each property's pages count it, added
// up in the viewer's currency (lib/dashboard.ts, lib/rates.ts), in a grid of 16 from xl (the left 10, the right column 6):
// - row 1: the rentals' timeline (RentalsTimeline: the year of each property rented out today, and their money; `only`:
//   one kind's), beside `attention` (Needs attention, made by the page);
// - row 2: the primary home, the holiday home and our own use (the costliest of each, "View all N" when there are more),
//   beside `calendar` (the month, made by the page). Rentals but no home: the calendar stays in the right column, under
//   Needs attention, beside the rentals.
// One under the other below xl. A property not in use has no row, but its earlier rental or home months still count.
// Under them the note on converted amounts. No property at all: the reminders and an empty state with + Add property.
export async function MoneyRows({ member, properties, today, toDos, only, month, attention, calendar }: {
  member: Member;
  properties: Property[];
  today: string;
  toDos: ToDo[];
  // The timeline's filter (?rentals=) and the calendar's month (?month=, kept by the filter's chips), when asked.
  only: "long_term" | "short_term" | null;
  month: string | null;
  attention: ReactNode;
  calendar: ReactNode;
}) {
  const { locale } = member;
  const { common, home: h, property: tp } = messages(locale);
  const organization = await getOrganization();
  const base = companyPath(organization);
  const tl = h.timeline;
  const owner = canEdit(member);
  const extras = await listExtras(organization.id);
  const mains = owner ? mainChoices(properties, extras, EXTRA_WORDS) : [];
  const addProperty = (className: string) =>
    owner && (
      <AddPropertyButton
        label={
          <>
            <PlusIcon />
            {tp.add}
          </>
        }
        buttonClassName={className}
        t={tp}
        mains={mains}
      />
    );
  if (properties.length === 0)
    return (
      <>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-16">
          <div className="flex min-w-0 *:flex-1 xl:col-span-10">{attention}</div>
          <div className="flex min-w-0 *:flex-1 xl:col-span-6">{calendar}</div>
        </div>
        <EmptyState text={h.noProperties} help={await emptyHowTo("property")} action={addProperty(`${buttonClass} inline-flex shrink-0 items-center gap-2`)} />
      </>
    );

  const display = member.displayCurrency;
  const year = today.slice(0, 4);
  const lastYear = String(Number(year) - 1);
  const yearEnd = `${Number(year) + 1}-01-01`;
  const lastMonth = Number(today.slice(5, 7));
  // The extras of the properties shown count too: one linked since (Link one you have) keeps its own past in the
  // totals. It has no row or card: its use today is Not in use, as an extra's always is.
  // shortcut: every extra is read, most with nothing of its own; read only those linked after they were added if the
  // Dashboard slows.
  const shown = new Set(properties.map((p) => p.id));
  const counted = [...properties, ...extras.filter((e) => !e.archived_at && shown.has(e.main_property_id ?? ""))];
  const all: Entry[] = await Promise.all(
    counted.map(async (property) => {
      const input = await getResultInput(property.id);
      return { property, input, use: propertyUseOn(input.uses ?? [], today) };
    }),
  );
  const { rates, asOf } = await getRates([display, ...counted.map((p) => p.currency)]);
  const missing = new Set<string>();
  // "≈" stays on its amount's line (a no-break space); a currency without a rate is left out and named above the rows.
  const money = (sum: Sum) => {
    for (const currency of sum.missing) missing.add(currency);
    return `${sum.approx ? "≈ " : ""}${formatMoneyWhole(locale, sum.cents, display)}`;
  };
  const one = (cents: number, currency: string) => sumIn([{ cents, currency }], display, rates);
  const names = monthNames(locale);
  const period = `${lastMonth > 1 ? `${names[0]}–` : ""}${names[lastMonth - 1]} ${lastYear}`; // "Jan–Nov 2025"
  const vs = common.vsYear.replace("{year}", period);
  const shareOf = ({ property, input }: Entry, group: UseGroup | Use, rule: ChangeRule) => yearPart(input, property.currency, year, today, group, rule);
  const photoOf = (p: Property): PhotoInfo => ({
    id: p.id,
    street: p.street,
    place: `${p.city}, ${countryName(locale, countryOf(p.country))}`,
    alt: tp.photoAlt.replace("{street}", p.street),
    photo: Boolean(p.photo_path),
    ...photoPlace(p.photo_x, p.photo_y, p.photo_zoom),
  });
  const nightsOf = (e: Entry) => occupancy(e.input.bookings ?? [], e.input.uses ?? [], year, yearEnd)?.booked ?? 0;

  // The costliest home of a kind so far this year (counted as on its Overview: its home months), split by kind:
  // housing, bills & utilities (with fixed and one-off costs and maintenance), insurance.
  const homeOf = (use: "primary_home" | "holiday_home" | "own_use"): HomeView | null => {
    const homes = all
      .filter((entry) => entry.use === use)
      .map((entry) => {
        const { now, part } = shareOf(entry, "home", "amount");
        const parts = costParts(now.items.filter((item) => item.soFar));
        const kinds = kindsOf(parts);
        const pace = { month: one(now.costPerMonth, entry.property.currency), year: one(now.expected.costs, entry.property.currency) };
        return { entry, figures: groupFigures([part], display, rates, lastMonth), kinds, pace };
      })
      .sort((a, b) => b.figures.soFar.costs.cents - a.figures.soFar.costs.cents);
    if (homes.length === 0) return null;
    const { entry, figures, kinds: own, pace } = homes[0];
    // Each kind in the viewer's currency, its share from the converted amounts.
    const sums = Object.fromEntries(KINDS.map((kind) => [kind, one(own[kind], entry.property.currency)])) as Record<Kind, Sum>;
    const kinds = kindViews(Object.fromEntries(KINDS.map((kind) => [kind, sums[kind].cents])) as Record<Kind, number>, h, (_, kind) => money(sums[kind]));
    return {
      photo: photoOf(entry.property),
      tag: nameOfUse(tp, use, entry.property.type),
      costs: money(figures.soFar.costs),
      pace: h.pace.replace("{month}", money(pace.month)).replace("{year}", money(pace.year)),
      change: figures.change.costs,
      vs,
      viewAll: homes.length > 1 ? { href: `${base}/properties?use=${use}`, label: h.viewAll.replace("{n}", String(homes.length)) } : null,
      kinds,
      barLabel: h.barLabel.replace("{parts}", kinds.map((k) => `${k.label} ${k.share}%`).join(", ")),
    };
  };
  const homes = [homeOf("primary_home"), homeOf("holiday_home"), homeOf("own_use")].filter((home) => home !== null);

  // The rentals' money: each kind added up (its months of that use this year; a change only when last year is complete
  // for it: long-term rent every month, short-term that use every month), and both together, each property by its own
  // kind's rule. A kind shows while a property has it today, or one had it this year.
  const kinds = (["long_term", "short_term"] as const).flatMap((use) => {
    const parts = all.map((e) => shareOf(e, use, use === "long_term" ? "rent" : "use").part);
    if (!all.some((e) => e.use === use) && parts.every((p) => p.months.every((m) => m.rent === 0 && m.costs === 0))) return [];
    const { soFar, change } = groupFigures(parts, display, rates, lastMonth);
    const nights = all.reduce((n, e) => n + nightsOf(e), 0);
    return [
      {
        parts,
        view: {
          use,
          label: h.groups[use],
          href: `${base}/properties?use=${use}`,
          result: money(soFar.result),
          loss: soFar.result.cents < 0,
          change: change.result,
          note: use === "short_term" ? plural(locale, nights, h.nightsBooked).replace("{year}", year) : null,
        },
      },
    ];
  });
  // ?rentals=long_term (the timeline's chips, while both kinds show): the whole card for that kind only.
  const picked = only && kinds.some((k) => k.view.use === only) ? only : null;

  // The timeline's rows: every property rented out today (long-term or short-term; only the picked kind), the ones that
  // need you first (empty, a lease ending within 90 days, something to do on it), then by street.
  const statusText = (status: RentalStatus) => {
    switch (status.kind) {
      case "short":
        return tl.status.short.replace("{nights}", plural(locale, status.nights, tl.nights));
      case "rented":
        return status.until ? tl.status.until.replace("{date}", formatDate(locale, status.until)) : tl.status.open;
      case "ending":
        return tl.status.ending.replace("{date}", formatDate(locale, status.until));
      case "empty":
        return status.since ? tl.status.emptySince.replace("{date}", formatDate(locale, status.since)) : tl.status.empty;
    }
  };
  const ranked = all
    .filter((e) => (picked ? e.use === picked : e.use === "long_term" || e.use === "short_term"))
    .map((e) => {
      const input = { leases: e.input.leases, bookings: e.input.bookings ?? [], uses: e.input.uses ?? [] };
      const status = rentalStatus(input, today, nightsOf(e));
      const marks = toDos.filter((t) => t.propertyId === e.property.id && t.date.startsWith(year));
      const row: TimelineRow = {
        id: e.property.id,
        street: e.property.street,
        status: statusText(status),
        tone: status.kind === "empty" ? "empty" : status.kind === "ending" ? "ending" : "plain",
        parts: stretchParts(rentalStretches(input, year, today), year),
        marks: marks.map((m) => ({ at: placeOf(m.date, year), title: `${formatDate(locale, m.date)} · ${m.title}` })),
      };
      return { rank: rowRank(status, marks.length > 0), status, row };
    })
    .sort((a, b) => a.rank - b.rank || a.row.street.localeCompare(b.row.street, locale));
  const count = (kind: RentalStatus["kind"][]) => ranked.filter((r) => kind.includes(r.status.kind)).length;
  const [rented, empty, ending, short] = [count(["rented", "ending"]), count(["empty"]), count(["ending"]), count(["short"])];
  const summary = [
    plural(locale, ranked.length, tl.rentals),
    rented > 0 && tl.rented.replace("{n}", String(rented)),
    empty > 0 && tl.empty.replace("{n}", String(empty)),
    short > 0 && tl.short.replace("{n}", String(short)),
    ending > 0 ? plural(locale, ending, tl.ending) : tl.noneEnding,
  ].filter(Boolean);

  const timeline: TimelineView | null = (() => {
    if (ranked.length === 0 && kinds.length === 0) return null;
    // Filtered to one kind, its figures are the card's own: no list of kinds under them, its note under the change.
    const shown = picked ? kinds.filter((k) => k.view.use === picked) : kinds;
    const { soFar, change, months } = groupFigures(shown.flatMap((k) => k.parts), display, rates, lastMonth);
    const approx = soFar.rent.approx || soFar.costs.approx || soFar.result.approx;
    const amount = (cents: number) => `${approx ? "≈ " : ""}${formatMoneyWhole(locale, cents, display)}`;
    return {
      title: tl.title.replace("{year}", year),
      summary: summary.join(" · "),
      months: names,
      today: placeOf(today, year),
      rows: ranked.map((r) => r.row),
      result: money(soFar.result),
      loss: soFar.result.cents < 0,
      flow: { income: money(soFar.rent), costs: money(soFar.costs) },
      change: change.result,
      vs,
      note: picked ? (shown[0]?.view.note ?? null) : null,
      kinds: picked ? [] : kinds.map((k) => k.view),
      filter:
        kinds.length > 1
          ? {
              label: tl.filterLabel,
              chips: [null, ...kinds.map((k) => k.view.use)].map((use) => ({
                label: use ? h.groups[use] : tp.filterAll,
                href: `${base}?${new URLSearchParams({ ...(use && { rentals: use }), ...(month && { month }) })}`,
                picked: use === picked,
              })),
            }
          : null,
      chart: {
        lastSolid: lastMonth - 1,
        label: tl.chartLabel.replace("{year}", year),
        months: months.map((m, i) => {
          const month = formatMonth(locale, `${year}-${String(i + 1).padStart(2, "0")}-01`);
          return {
            name: names[i],
            title: i + 1 > lastMonth ? tl.monthExpected.replace("{month}", month) : month,
            cents: m.rent - m.costs,
            rows: [
              { swatch: "bg-income", label: h.income, value: amount(m.rent) },
              { swatch: "bg-danger-mark", label: h.expenses, value: amount(m.costs) },
              { label: tl.result, value: amount(m.rent - m.costs), strong: true },
            ],
          };
        }),
      },
    };
  })();

  const changeLabels = { changeUp: common.changeUp, changeDown: common.changeDown };
  return (
    <>
      {missing.size > 0 && <p className={`text-sm ${rowClass}`}>{h.noRate.replace("{currencies}", [...missing].join(", "))}</p>}
      {/* 10 and 6 of 16 from xl; a card missing on the left lets its neighbour take the row. On a phone Needs attention
          comes first: what to act on before the year's figures. */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-16">
        {timeline && (
          <RentalsTimeline
            view={timeline}
            labels={{ ...changeLabels, income: h.income, expenses: h.expenses, resultSoFarIn: h.resultSoFar.replace("{year}", year), showAll: tl.showAll, noComparison: h.noComparisonShort, legend: tl.legend }}
            className={`xl:col-span-10 ${homes.length === 0 ? "xl:self-start" : ""}`}
          />
        )}
        {timeline && homes.length === 0 ? (
          <div className="order-first flex min-w-0 flex-col gap-5 xl:order-none xl:col-span-6">
            {attention}
            {calendar}
          </div>
        ) : (
          <div className={`order-first flex min-w-0 *:flex-1 xl:order-none ${timeline ? "xl:col-span-6" : "xl:col-span-16"}`}>{attention}</div>
        )}
        {homes.length > 0 && (
          <div className={`grid min-w-0 auto-rows-fr gap-5 xl:col-span-10 ${homes.length > 1 ? "md:grid-cols-2" : ""}`}>
            {homes.map((home) => (
              <HomeCard
                key={home.photo.id}
                home={home}
                full={homes.length === 1}
                labels={{ ...changeLabels, costsSoFar: h.costsSoFar.replace("{year}", year), noComparison: h.noComparisonShort }}
              />
            ))}
          </div>
        )}
        {!(timeline && homes.length === 0) && (
          <div className={`flex min-w-0 *:flex-1 ${homes.length > 0 ? "xl:col-span-6" : "xl:col-span-16"}`}>{calendar}</div>
        )}
      </div>
      <p className="text-xs text-muted">
        {h.approxNote}
        {asOf && ` ${h.ratesFrom.replace("{date}", formatDate(locale, asOf))}`}
      </p>
    </>
  );
}
