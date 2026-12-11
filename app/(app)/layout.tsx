import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { firstAppSection } from "@/app/(settings)/settings/menu";
import { AboutLine } from "@/components/about-line";
import { CompanySwitch } from "@/components/company-switch";
import { HomeIcon, UsersIcon, WrenchIcon } from "@/components/icons";
import { YouMenu } from "@/components/you-menu";
import { getReach, requireMember } from "@/lib/auth";
import { appTitle } from "@/lib/page-title";
import { messages } from "@/lib/i18n";
import { StatusDot, StatusLegend } from "@/components/status-dot";
import { todayIso } from "@/lib/i18n/locale";
import { listRentedPropertyIds } from "@/lib/leases";
import { sidebarStatus, propertyUseOn } from "@/lib/uses";
import { companyPath, getOrganization, requestPath } from "@/lib/organization";
import { FOLDED_COUNTRIES_COOKIE, groupByCountry } from "@/lib/countries";
import { withExtraName } from "@/lib/extras";
import { listProperties, listPropertyUses, type Property } from "@/lib/properties";
import { capsLabelClass, sideActiveClass, sideIdleClass, sideLinkClass, skipLinkClass } from "@/lib/ui";
import { AppSearch, SearchOpener } from "./app-search";
import { CountryGroups } from "./country-groups";
import { NavLink } from "./nav-link";
import { TabBar } from "./tab-bar";

// The browser tab, once signed in: "<page> · kunfin • Example Estate", each page giving its own name (lib/page-title.ts);
// Help's and Settings' layouts use it too.
export async function generateMetadata(): Promise<Metadata> {
  const app = await appTitle();
  return { title: { absolute: app, template: `%s · ${app}` } };
}

// Everything inside (app) requires a signed-in member: sidebar on a computer, tab bar on a phone. It is about one
// company: the one in the address (/c/<slug>/…, or a property's own); an address without one (/, /help, a bookmark)
// goes to the first of yours, and one you can't see is not found.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  const t = messages(member.locale);
  const organization = await getOrganization();
  if (organization.missing) notFound();
  if (!organization.named && organization.slug) redirect(companyPath(organization, await requestPath()));
  const base = companyPath(organization);
  const [allProperties, rented, uses, reach] = await Promise.all([listProperties(), listRentedPropertyIds(), listPropertyUses(), getReach()]);
  const today = todayIso();
  const properties = allProperties.filter((p) => !p.archived_at);
  const groups = groupByCountry(properties, member.locale);
  const folded = (await cookies()).get(FOLDED_COUNTRIES_COOKIE)?.value.split(".") ?? [];
  const propertyLink = (p: Property) => {
    const href = `/properties/${p.id}`;
    const status = sidebarStatus(propertyUseOn(uses.get(p.id) ?? [], today), rented.has(p.id));
    const street = withExtraName(p.street, p.name); // a former extra (unlinked) by its name too: "Ilica 5 · Parking 1"
    const row = (
      <NavLink
        key={p.id}
        href={href}
        className="flex min-w-0 items-center gap-3 rounded-2xl px-3.5 py-2"
        activeClassName="bg-surface shadow-card"
        inactiveClassName="hover:bg-surface"
      >
        <StatusDot status={status} />
        <span className="flex min-w-0 flex-col leading-tight">
          <span title={street} className="truncate text-sm font-semibold">
            {street}
          </span>
          <span className="truncate text-xs text-muted">{p.city}</span>
        </span>
        {/* Its name is what it shows, then the dot's meaning, so voice control finds it by what you read. */}
        <span className="sr-only">, {t.nav.legend[status]}</span>
      </NavLink>
    );
    return { href, row };
  };
  return (
    <div className="flex flex-1">
      {/* First on the page, seen only when tabbed to: past the menus to the page itself (WCAG 2.2, 2.4.1). */}
      <a href="#main" className={skipLinkClass}>
        {t.common.skipToContent}
      </a>
      {/* min-w-0: a long street name truncates instead of widening the sidebar over the page. Sticky and as tall as
          the window: it stays in place while the page scrolls, with your name's card at the bottom. */}
      <nav aria-label={t.nav.main} className="hidden w-60 min-w-0 shrink-0 flex-col gap-6 py-6 pl-4 md:sticky md:flex md:below-bar">
        {/* The company you are in (Settings → Companies → Edit), opening the list of your companies. */}
        <CompanySwitch t={t} locale={member.locale} />
        {/* Search (app-search.tsx) as a field that opens the search window, then the pages of the company. */}
        <div className="flex flex-col gap-3">
          <SearchOpener t={t.search} />
          <div className="flex flex-col gap-1">
            <NavLink href={base} exact className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
              <HomeIcon />
              {t.common.home}
            </NavLink>
            <NavLink href={`${base}/tenants`} className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
              <UsersIcon />
              {t.nav.tenants}
            </NavLink>
            <NavLink href={`${base}/contractors`} className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
              <WrenchIcon />
              {t.nav.contractors}
            </NavLink>
          </div>
        </div>
        {/* More properties than fit the window scroll here, inside the menu; -mx-2/px-2 and -mb-2/pb-2 keep room in
            the scroll area for the current one's shadow. */}
        <div className="-mx-2 -mb-2 flex min-h-0 min-w-0 flex-col gap-1 overflow-y-auto px-2 pb-2">
          <h2 className={`${capsLabelClass} px-3.5 pb-1`}>{t.nav.properties}</h2>
          {properties.length === 0 && <p className="px-3.5 text-sm text-muted">{t.nav.noProperties}</p>}
          {/* By country when they are in two or more, each country folding (docs/ui.md, Sidebar); else one list. */}
          {groups.length > 1 ? (
            <CountryGroups groups={groups.map(({ country, name, items }) => ({ country, name, rows: items.map(propertyLink) }))} folded={folded} />
          ) : (
            properties.map((p) => propertyLink(p).row)
          )}
        </div>
        {/* One group at the bottom: what the dots mean, your name's card (My account, Settings, Help & feedback, Sign
            out) and the version line. The legend's dots and the version line's symbol sit in the 20 px icon column
            (sideLinkClass's px-3.5). */}
        <div className="mt-auto flex flex-col gap-3">
          {properties.length > 0 && <StatusLegend t={t.nav.legend} className="px-3.5" />}
          <YouMenu t={t} member={member} base={base} settingsHref={`/settings/${firstAppSection(reach, member.isAdmin)}`} />
          <AboutLine t={t.common} className="px-3.5" />
        </div>
      </nav>

      <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 outline-none pt-5 pb-28 md:px-8 md:pt-7 md:pb-10">
        <div className="mx-auto max-w-page">{children}</div>
      </main>

      <TabBar t={t} base={base} member={member} />
      <AppSearch t={t.search} />
    </div>
  );
}
