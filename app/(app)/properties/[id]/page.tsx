import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { ComingUp } from "@/components/attention";
import { groupAttention } from "@/lib/attention";
import { emptyHowTo } from "@/lib/empty-how-to";
import { DocumentTiles } from "@/components/document-list";
import { EmptyState } from "@/components/empty-state";
import { requireMember } from "@/lib/auth";
import { countryOf } from "@/lib/countries";
import { getDocuments } from "@/lib/documents";
import { EXTRA_WORDS, messages } from "@/lib/i18n";
import { formatMoneyWhole, formatNumber, formatShortMonth, todayIso } from "@/lib/i18n/locale";
import { landRegisterFields, landRegisterKey } from "@/lib/land-register";
import { getExtraHomeLeases } from "@/lib/housing";
import { endedLines, extraItems, extraNamesOf, linkChoices, reminderProperties } from "@/lib/extras";
import { getProperty, getPropertyUses, listCompanyAll, listCompanyProperties, listExtras, listProperties, listPropertyIdsWithAmounts, listPropertyUses, listUsedPropertyIds, landRegisterOf } from "@/lib/properties";
import { listLeaseEnds } from "@/lib/leases";
import { isMainType, mainChoices } from "@/lib/wizard";
import { getResultInput } from "@/lib/property-result";
import { getAttention, getPropertyAhead } from "@/lib/reminders";
import { EDIT_STEPS, setupSteps, type SetupStep } from "@/lib/setup";
import { cardClass, cardHeaderClass, rowClass, secondaryButtonClass, sectionTitleClass, smallButtonClass, textLinkClass } from "@/lib/ui";
import { groupOf, historyPeriods, isRentedHome, propertyUseOn, type UseGroup, type UsePeriod } from "@/lib/uses";
import { nameOfUse } from "@/lib/use-name";
import { DOCUMENT_CATEGORIES, floorLabel, kindOfType, PROPERTY_TYPES } from "@/lib/validate";
import { HomeCard } from "./home-card";
import { HousingCard, LeaseCard, OwnershipCard, StaysCard } from "./overview-cards";
import { ResultCard } from "./result-card";
import { hideSetup } from "../actions";
import { extraEditParts } from "../extra-costs";
import { PropertyEdit } from "../property-edit";
import { SetupCard } from "./setup-card";
import { canOwn } from "@/lib/roles";

// Overview tab (property Overview v2, 14.11.2026; docs/ui.md, Property Overview), in a grid of 16 from xl like the
// Dashboard: the money card (Result & return, or What it costs for a home) 10 wide beside Coming up 6, as tall; then
// 5, 5 and 6: what the property is to you today (overview-cards.tsx: its lease, stays, agreement or ownership),
// its details as a list (the cadastre under the title) and its documents, in the right column as Coming up. On a phone
// they stack in that order. Once archived there is no Coming up: the documents take its place and the details widen.
export default async function PropertyOverviewPage({ params, searchParams }: PageProps<"/properties/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const { property: t, reminders, documents: td, result: tr, costs: tc } = messages(member.locale);
  const num = (n: number | null) => (n === null ? null : formatNumber(member.locale, n));
  const money = (cents: number) => formatMoneyWhole(member.locale, cents, property.currency);
  const type = PROPERTY_TYPES.find((x) => x === property.type);

  const today = todayIso();
  const [input, allProperties, documents, uses] = await Promise.all([
    getResultInput(property.id),
    listProperties(),
    getDocuments(property.id),
    getPropertyUses(property.id),
  ]);
  // The property's own documents (those with a type), by type in the Documents tab's order, newest first within one.
  const own = DOCUMENT_CATEGORIES.flatMap((category) => documents.filter((d) => d.category === category));
  const typeOf = new Map<string, string>(DOCUMENT_CATEGORIES.map((category) => [category, td.categories[category]]));
  // Coming up: this property's reminders and what its policies and leases bring, late or in the next 30 days, and
  // every later date (ahead); none once archived.
  const archived = property.archived_at !== null;
  const { overdue: late, nextMonth: next30 } = groupAttention(archived ? [] : (await getAttention()).filter((item) => item.propertyId === property.id), today);
  const comingUp = [...late, ...next30];
  const ahead = archived ? [] : await getPropertyAhead(property.id);
  const base = `/properties/${property.id}`;
  // An apartment, house or business space lists its extras in its Edit's Extras row (their own tab has the rest);
  // owners add one while it isn't archived.
  const main = isMainType(property.type);
  const [companyExtras, allUses, agreements] = main ? await Promise.all([listExtras(property.organization_id), listPropertyUses(), getExtraHomeLeases(property.id)]) : [[], new Map<string, UsePeriod[]>(), []];
  // Owners also unlink, sell or delete one (its Edit) and link one they have (the Edit's Extras window).
  const owns = main && canOwn(member) && !archived;
  const [used, mains, leases] = owns ? await Promise.all([listUsedPropertyIds(), listCompanyProperties(property.organization_id), listLeaseEnds()]) : [undefined, [], []];
  const listed = extraItems(companyExtras, property.id, allUses, agreements, { property: t, per: tc.per }, member.locale, today, property.archived_at, used);
  const more = owns ? await extraEditParts(property, listed.map((item) => item.property), member) : new Map<string, ReactNode>();
  const extras = {
    items: listed.map((item) => ({ ...item, more: more.get(item.property.id) })),
    add: owns ? mainChoices([property], companyExtras, EXTRA_WORDS)[0] : undefined,
    ended: endedLines(companyExtras, property.id, t, member.locale),
    link: owns ? linkChoices([...mains, ...companyExtras], leases, property.id, today, t) : undefined,
  };
  // Result & return for a rental, the home card for a home or a property not in use (today's use); ?view= shows the
  // other one for a year that had that use, with a link back.
  const useToday = propertyUseOn(uses, today);
  const usedAs: UseGroup = groupOf(useToday);
  // Earlier uses, in the details card: each period that has ended, with a link to what it had that today's use doesn't
  // show: the other card's view of its last year, and Lease & rent for a long-term rental (read-only now).
  const earlier = historyPeriods(uses).flatMap((p) => (p.to !== null && p.to < today ? [{ ...p, to: p.to }] : []));
  const shortMonth = (iso: string) => formatShortMonth(member.locale, iso);
  const view: UseGroup = query.view === "rental" || query.view === "home" || query.view === "idle" ? query.view : usedAs;
  const back =
    view === usedAs
      ? undefined
      : { href: `${base}${typeof query.year === "string" ? `?year=${query.year}` : ""}`, label: usedAs === "rental" ? tr.home.backToResult : tr.home.backToCosts };

  // What the property is to you today, beside the details: a rental's lease or stays, a rented home's agreement, else
  // its ownership. Only a rental's details show the purchase: the ownership card holds it, a rented home has none.
  const owned = usedAs !== "rental" && !isRentedHome(property.ownership, useToday);
  const todayCard =
    useToday === "short_term" ? (
      <StaysCard property={property} locale={member.locale} today={today} input={input} className="flex-1" />
    ) : usedAs === "rental" ? (
      <LeaseCard property={property} locale={member.locale} today={today} className="flex-1" />
    ) : owned ? (
      <OwnershipCard property={property} locale={member.locale} housing={usedAs === "home"} className="flex-1" />
    ) : (
      <HousingCard property={property} locale={member.locale} today={today} className="flex-1" />
    );

  // A building: the place itself, then the purchase. Land: its size. A space: its area and number. A berth: its number
  // and size (length × width, metres; "—" for the one not given). Then, for a rental, the purchase.
  const kind = kindOfType(property.type ?? "") ?? "building";
  const area = (n: number | null) => (n === null ? null : `${num(n)} m²`);
  const berthSize =
    property.berth_length === null && property.berth_width === null
      ? null
      : t.wizard.summary.size.replace("{l}", num(property.berth_length) ?? "—").replace("{w}", num(property.berth_width) ?? "—");
  const facts: [string, string | null][] = [
    ...(kind === "land"
      ? ([[t.tiles.plotArea, area(property.plot_area)]] satisfies [string, string | null][])
      : kind === "space"
        ? ([
            [t.tiles.spaceArea, area(property.living_area)],
            [t.tiles.number, property.space_number],
          ] satisfies [string, string | null][])
      : kind === "water"
        ? ([
            [t.tiles.number, property.space_number],
            [t.tiles.size, berthSize],
          ] satisfies [string, string | null][])
        : ([
            [t.tiles.area, area(property.living_area)],
            [t.tiles.rooms, num(property.rooms)],
            [t.tiles.yearBuilt, property.year_built === null ? null : String(property.year_built)],
            // A house has no floor of its own (the form hides it): its number of floors instead.
            type === "house"
              ? [t.tiles.floors, property.building_floors === null ? null : String(property.building_floors)]
              : [t.tiles.floor, floorLabel(property.floor, property.building_floors)],
          ] satisfies [string, string | null][])),
    ...(usedAs !== "rental"
      ? []
      : ([
          [t.tiles.yearBought, property.purchase_year === null ? null : String(property.purchase_year)],
          [t.tiles.price, property.purchase_price_cents === null ? null : money(property.purchase_price_cents)],
        ] satisfies [string, string | null][])),
  ];
  const parcelLine = [
    property.cadastral_parcel_number && t.parcel.replace("{n}", property.cadastral_parcel_number),
    property.cadastral_municipality && t.municipality.replace("{m}", property.cadastral_municipality),
  ]
    .filter(Boolean)
    .join(" · ");
  const officeLine = [property.cadastral_office, property.cadastral_branch].filter(Boolean).join(" · ");
  const country = countryOf(property.country);
  const saved = landRegisterOf(property);
  const registerLines = isRentedHome(property.ownership, useToday)
    ? []
    : country === "HR"
      ? [parcelLine, officeLine]
      : landRegisterFields(country).map((f) => {
          const text = saved[landRegisterKey(f.name) ?? ""];
          return text ? `${f.labels[member.locale]}: ${text}` : "";
        });
  // Finish setting up (owners, until it is hidden): what a new property still lacks (lib/setup.ts). The land register
  // counts as filled once any of its fields is: Croatia's columns or any other country's saved keys.
  const pending: SetupStep[] =
    canOwn(member) && !archived
      ? setupSteps({
          use: useToday,
          type: type ?? "apartment",
          ownership: property.ownership,
          hasLease: input.leases.length > 0,
          hasBooking: (input.bookings?.length ?? 0) > 0,
          hasHomeAgreement: input.home !== null && input.home !== undefined,
          hasCosts: input.costs.some((c) => c.kind !== "insurance"),
          hasInsurance: input.costs.some((c) => c.kind === "insurance"),
          hasDocuments: own.length > 0,
          hasPhoto: property.photo_path !== null,
          hasPurchase: property.purchase_year !== null || property.purchase_price_cents !== null,
          hasLandRegister: [property.cadastral_office, property.cadastral_branch, property.cadastral_municipality, property.cadastral_parcel_number, ...Object.values(saved)].some(Boolean),
          hidden: property.setup_hidden_at !== null,
        })
      : [];
  // Add is a link to the step's tab; purchase, photo and land register share one Edit (the property's own, as Settings and
  // Housing open it), which needs to know whether the currency is fixed (any amount saved), so that is read only then.
  const hrefs: Partial<Record<SetupStep, string>> = { lease: `${base}/lease`, booking: `${base}/bookings`, agreement: `${base}/housing`, costs: `${base}/bills`, insurance: `${base}/insurance`, documents: `${base}/documents` };
  const withAmounts = pending.some((step) => EDIT_STEPS.includes(step)) ? await listPropertyIdsWithAmounts() : new Set<string>();
  const setupEdit = (
    <PropertyEdit
      label={t.edit}
      // Names what it opens for: "Edit: the purchase, a photo, the land register".
      ariaLabel={`${t.edit}: ${pending.filter((step) => EDIT_STEPS.includes(step)).map((step) => t.setup.steps[step].toLocaleLowerCase(member.locale)).join(", ")}`}
      buttonClassName={smallButtonClass}
      t={t}
      property={property}
      uses={uses}
      currencyFixed={withAmounts.has(property.id)}
      extras={main ? extras : undefined}
    />
  );
  // The property's own documents, shown here to open; added (with their type), edited and removed on the Documents tab.
  // In the right column: under Coming up, or in its place once archived.
  const documentsSection = (
    <section aria-labelledby="property-documents" className={`${cardClass} flex-1`}>
      <div className={cardHeaderClass}>
        <h2 id="property-documents" className={sectionTitleClass}>
          {t.tabs.documents}
        </h2>
        {(own.length > 0 || !archived) && (
          <Link href={`${base}/documents`} className={`${secondaryButtonClass} inline-flex shrink-0 items-center`}>
            {own.length > 0 ? td.allDocuments : td.add}
          </Link>
        )}
      </div>
      {own.length === 0 ? (
        <EmptyState text={td.ownNone} help={await emptyHowTo("documents")} />
      ) : (
        <DocumentTiles documents={own} locale={member.locale} canRemove={() => false} labels={td} type={(d) => typeOf.get(d.category ?? "") ?? null} />
      )}
    </section>
  );
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-16">
      {pending.length > 0 && <SetupCard steps={pending} t={t.setup} hrefs={hrefs} edit={setupEdit} hide={hideSetup.bind(null, property.id)} className="xl:col-span-16" />}
      {!archived && (
        <ComingUp
          items={comingUp}
          c={{
            locale: member.locale,
            t: reminders,
            today,
            member,
            propertyNames: new Map(),
            properties: reminderProperties(
              allProperties.filter((p) => !p.archived_at),
              await listExtras(property.organization_id),
              t.types,
            ),
            extraNames: extraNamesOf(await listCompanyAll(property.organization_id), t.types),
          }}
          propertyId={property.id}
          ahead={ahead}
          className="xl:order-2 xl:col-span-6"
        />
      )}
      {view === "rental" ? (
        <ResultCard property={property} locale={member.locale} asked={query.year} href={base} className="xl:order-1 xl:col-span-10" viewed={view !== usedAs} back={back} />
      ) : (
        <HomeCard
          property={property}
          locale={member.locale}
          asked={query.year}
          href={base}
          group={view}
          holiday={useToday === "holiday_home"}
          own={useToday === "own_use"}
          className="xl:order-1 xl:col-span-10"
          viewed={view !== usedAs}
          back={back}
        />
      )}
      {archived && <div className="flex xl:order-2 xl:col-span-6">{documentsSection}</div>}
      <div className="flex xl:order-3 xl:col-span-5">{todayCard}</div>
      <section aria-labelledby="details" className={`${cardClass} xl:order-3 ${archived ? "xl:col-span-11" : "xl:col-span-5"}`}>
        <div className="flex min-h-11 min-w-0 flex-col justify-center gap-0.5">
          <h2 id="details" className={sectionTitleClass}>
            {type ? t.detailsTitle[type] : t.details}
          </h2>
          {registerLines.filter(Boolean).map((line) => (
            <p key={line} className="text-sm break-words text-muted">
              {line}
            </p>
          ))}
        </div>
        <dl className="flex flex-col">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-t border-rule py-2.5 first:border-t-0">
              <dt className="text-muted">{label}</dt>
              <dd className={`text-right font-semibold tabular-nums ${value ? "" : "text-muted"}`}>{value ?? "—"}</dd>
            </div>
          ))}
        </dl>
        {earlier.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-rule pt-4">
            <h3 className="text-sm font-semibold">{t.earlierUses}</h3>
            <ul className="flex flex-col gap-2">
              {earlier.map((p) => {
                const group = groupOf(p.use);
                return (
                  <li key={p.from} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm ${rowClass}`}>
                    <span>
                      <span className="font-semibold">{nameOfUse(t, p.use, property.type)}</span>{" "}
                      <span className="text-muted tabular-nums">
                        {shortMonth(p.from)} – {shortMonth(p.to)}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-x-4">
                      {group !== usedAs && (
                        <Link href={`${base}?year=${p.to.slice(0, 4)}&view=${group}`} className={textLinkClass}>
                          {group === "rental" ? tr.home.seeResult : tr.seeCosts}
                        </Link>
                      )}
                      {p.use === "long_term" && useToday !== "long_term" && (
                        <Link href={`${base}/lease`} className={textLinkClass}>
                          {t.tabs.lease}
                        </Link>
                      )}
                      {p.use === "short_term" && useToday !== "short_term" && (input.bookings?.length ?? 0) > 0 && (
                        <Link href={`${base}/bookings?year=${p.to.slice(0, 4)}`} className={textLinkClass}>
                          {t.tabs.bookings}
                        </Link>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
      {!archived && <div className="flex xl:order-3 xl:col-span-6">{documentsSection}</div>}
    </div>
  );
}
