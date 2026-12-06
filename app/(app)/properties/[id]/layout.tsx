import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";
import { notFound, redirect } from "next/navigation";
import { NavLink } from "@/app/(app)/nav-link";
import { BuildingIcon, ChevronLeftIcon, LockIcon } from "@/components/icons";
import { PropertyCurrency } from "@/components/property-currency";
import { tenantNames } from "@/lib/attention";
import { requireMember } from "@/lib/auth";
import { countryName, countryOf } from "@/lib/countries";
import { photoPlace } from "@/lib/photo";
import { messages } from "@/lib/i18n";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { getLeases } from "@/lib/leases";
import { companyPath, getOrganization } from "@/lib/organization";
import { appTitle } from "@/lib/page-title";
import { getProperty, getPropertyUses, streetTagsOf } from "@/lib/properties";
import { isMainType } from "@/lib/wizard";
import { longTermAhead, shortTermAhead, sidebarStatus, propertyUseOn, tabsFor } from "@/lib/uses";
import { nameOfUse } from "@/lib/use-name";
import { pageTitleClass, propertyChipClass, rowClass, tabGroupClass } from "@/lib/ui";
import { PropertyHeader } from "./property-header";
import { TabRow } from "./tab-row";
import { canOwn } from "@/lib/roles";

const tabClass = "relative flex h-11 items-center whitespace-nowrap px-3 text-sm";
// The current tab: ink text over a cobalt underline drawn inside the tab (bottom-0). The row scrolls sideways
// (overflow-x: auto, which makes the y axis scrollable too), so nothing may reach below it: an underline hanging 1 px
// lower poked out at 125–150% display scaling and showed a vertical scrollbar.
const tabActive = "font-semibold text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-brand";
const tabIdle = "text-muted hover:text-ink";
// One group's row of tabs on a phone: edge to edge, scrolling sideways on its own; on a computer just part of the row.
const tabRowClass = "-mx-4 overflow-x-auto border-b border-line px-4 md:mx-0 md:overflow-visible md:border-b-0 md:px-0";

// The browser tab: "Bills · Cedrova 7 · kunfin • Example Estate", each tab giving its name; Overview "Cedrova 7 · …".
export async function generateMetadata({ params }: LayoutProps<"/properties/[id]">): Promise<Metadata> {
  const property = await getProperty((await params).id);
  if (!property) return {};
  return { title: { default: property.street, template: `%s · ${property.street} · ${await appTitle()}` } };
}

// Header and tab row shared by every page of one property. On Overview: the photo (or a neutral ground) with the
// status, the address, the street and the current tenants; on the other tabs the same as a slim title. Then one row
// of tabs, OWNER then TENANT, with Lease & rent's "Add new lease".
export default async function PropertyLayout({ children, params }: LayoutProps<"/properties/[id]">) {
  const { id } = await params;
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  // An extra has no page of its own (docs/property-types-extras.md §4): any of its tabs opens its main property.
  if (property.main_property_id) redirect(`/properties/${property.main_property_id}`);
  const organization = await getOrganization(); // the property's own company (proxy.ts)
  const t = messages(member.locale);
  const base = `/properties/${property.id}`;
  const archived = property.archived_at !== null;
  const [{ current }, uses] = await Promise.all([getLeases(property.id), getPropertyUses(property.id)]);
  const rented = !archived && current !== null;
  const use = propertyUseOn(uses, todayIso());
  const date = (d: string) => formatDate(member.locale, d);
  const tenantLine =
    rented && current
      ? [
          tenantNames(current),
          t.property.rentedSince.replace("{date}", date(current.start_date)),
          current.end_date ? t.property.until.replace("{date}", date(current.end_date)) : t.property.untilFurtherNotice,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;
  const tab = (href: string, label: string, exact = false) => (
    <NavLink key={href} href={href} exact={exact} className={tabClass} activeClassName={tabActive} inactiveClassName={tabIdle}>
      {label}
    </NavLink>
  );
  const place = `${[property.postal_code, property.city].filter(Boolean).join(" ")}, ${countryName(member.locale, countryOf(property.country))}`;
  // The chip: Rented / Not rented for a long-term rental, else today's use; soft blue when rented, soft green for a
  // home. onPhoto: an empty one sits on the photo in white; on the page it is grey like a tag.
  const tone = archived ? "empty" : sidebarStatus(use, rented);
  const status = (onPhoto: boolean) => (
    <span
      className={`${propertyChipClass(onPhoto)} ${tone === "rented" ? "bg-brand-soft text-on-brand-soft" : tone === "home" ? "bg-home-soft text-on-home-soft" : onPhoto ? "bg-surface text-ink" : "bg-surface-2 text-muted"}`}
    >
      {archived ? t.property.archived : use !== "long_term" ? nameOfUse(t.property, use, property.type) : rented ? t.nav.rented : t.nav.notRented}
    </span>
  );

  // Its tags beside the street, before the status, the status's size (Sweden's "LGH 1203"): an outline on the photo,
  // grey on the page.
  const tags = (onPhoto: boolean) =>
    streetTagsOf(property).map((text) => (
      <span key={text} className={`${propertyChipClass(onPhoto)} ${onPhoto ? "border border-on-photo/55 text-on-photo" : "bg-surface-2 text-muted"}`}>
        {text}
      </span>
    ));

  const back = (onPhoto: boolean) => (
    <Link href={companyPath(organization, "/properties")} className={`inline-flex items-center gap-1 self-start text-sm md:hidden ${onPhoto ? "text-on-photo opacity-85" : "mb-4 text-muted"}`}>
      <ChevronLeftIcon />
      {t.nav.properties}
    </Link>
  );

  const slim = (
    <header className="flex flex-col gap-1">
      {back(false)}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 id="property-name" className={`${pageTitleClass} min-w-0 text-balance`}>
          {property.street}
        </h1>
        {tags(false)}
        {status(false)}
      </div>
      <p className="text-muted">{[place, tenantLine].filter(Boolean).join(" · ")}</p>
    </header>
  );

  // From the very top of the page (it takes the page's top margin), square above and rounded below, as wide as the
  // content. A fixed shape, so the same part of the photo shows at any width: 3:2, at most 236 px tall on a phone and
  // 330 px on a computer (a wider window shows a wider strip); taller only when the text needs it (the photo sits in
  // its own clipped layer, so the header itself can grow). The photo sits where its owner placed it (Position photo,
  // lib/photo.ts). On a phone "‹ Properties" sits on it, top left; the status beside the street, as tall as its line.
  const { x, y, zoom } = photoPlace(property.photo_x, property.photo_y, property.photo_zoom);
  const full = (
    <section aria-labelledby="property-name" className="relative isolate -mt-5 flex aspect-3/2 max-h-59 flex-col rounded-b-3xl bg-shade md:-mt-7 md:max-h-82.5">
      <div className="absolute inset-0 -z-10 overflow-hidden rounded-b-3xl">
        {property.photo_path ? (
          <>
            <Image
              src={`${base}/photo`}
              alt={t.property.photoAlt.replace("{street}", property.street)}
              fill
              unoptimized
              preload
              sizes="100vw"
              className={`photo-fit photo-x-${x} photo-y-${y} photo-zoom-${zoom}`}
            />
            {/* A light dark fade on the left, under the white text: 80% at the edge, 40% at 40% of the width, clear from 70%. */}
            <div aria-hidden="true" className="absolute inset-0 bg-linear-to-r from-shade/80 via-shade/40 via-40% to-shade/0 to-70%" />
          </>
        ) : (
          <div aria-hidden="true" className="absolute inset-y-0 right-6 flex items-center text-on-photo/10 *:size-48 md:right-12">
            <BuildingIcon />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5 md:p-8">
        {back(true)}
        <div className="mt-auto flex max-w-2xl min-w-0 flex-col gap-2 text-on-photo">
          <p className="text-sm opacity-80">{place}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 id="property-name" className="min-w-0 text-xl font-semibold text-balance md:text-3xl">
              {property.street}
            </h1>
            {tags(true)}
            {status(true)}
          </div>
          {tenantLine && <p className="text-sm opacity-85">{tenantLine}</p>}
        </div>
      </div>
    </section>
  );

  return (
    <PropertyCurrency currency={property.currency}>
      <div className="flex flex-col gap-5">
        <PropertyHeader full={full} slim={slim} />

        {/* Opened from the archived list in Settings → Properties: every tab shows it as it was, with nothing to change. */}
        {archived && (
          <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${rowClass}`}>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="shrink-0 text-muted *:size-4">
                <LockIcon />
              </span>
              {t.property.archivedNote}
            </span>
            {canOwn(member) && (
              <Link href={companyPath(organization, "/settings/properties")} className="font-semibold underline underline-offset-4">
                {t.property.restoreInSettings}
              </Link>
            )}
          </p>
        )}

        <div className="flex items-end gap-3">
          {/* OWNER and TENANT (a long-term rental's) are labels, not links. A computer shows one row (it scrolls sideways when too narrow). A phone
              shows the two groups as two rows, each scrolling sideways on its own, so the tenant's tabs stay in sight; the
              owner row fades at the right edge, and its pr-10 lets the last tab scroll clear of the fade. */}
          <TabRow label={t.property.sections} className="min-w-0 flex-1 md:overflow-x-auto">
            <div className="flex flex-col md:min-w-max md:flex-row md:items-center md:border-b md:border-line">
              {/* The groups of today's use (lib/uses.ts, tabsFor): OWNER first, with Overview; TENANT for a long-term rental, today or ahead. */}
              {tabsFor(use, longTermAhead(uses, todayIso()) !== null, shortTermAhead(uses, todayIso()) !== null, isMainType(property.type ?? "")).map(({ group, tabs }, i) => (
                <Fragment key={group}>
                  {i > 0 && <span aria-hidden="true" className="mx-3 hidden h-5 w-px bg-line md:block" />}
                  <div className={i === 0 ? `${tabRowClass} max-md:mask-r-from-90%` : tabRowClass}>
                    <div className={`flex min-w-max items-center ${i === 0 ? "max-md:pr-10" : ""}`}>
                      <span className={tabGroupClass}>{t.property.tabs[group]}</span>
                      {i === 0 && tab(base, t.property.tabs.overview, true)}
                      {/* Bills is Bills & utilities for any use but a long-term rental (lib/uses.ts tabsFor). */}
                      {tabs.map((key) => tab(`${base}/${key}`, key === "bills" && use !== "long_term" ? t.property.tabs.billsUtilities : t.property.tabs[key]))}
                    </div>
                  </div>
                </Fragment>
              ))}
            </div>
          </TabRow>
        </div>
        {children}
      </div>
    </PropertyCurrency>
  );
}
