import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AboutLine } from "@/components/about-line";
import { HelpLink } from "@/components/help-link";
import { CompanyRail } from "@/components/company-rail";
import { colorOf, CompanyTile } from "@/components/company-tile";
import { HelpIcon, HomeIcon, SettingsIcon, WrenchIcon } from "@/components/icons";
import { APP_NAME } from "@/lib/about";
import { requireMember } from "@/lib/auth";
import { appTitle } from "@/lib/page-title";
import { messages } from "@/lib/i18n";
import { StatusDot, StatusLegend } from "@/components/status-dot";
import { todayIso } from "@/lib/i18n/locale";
import { listRentedPropertyIds } from "@/lib/leases";
import { sidebarStatus, propertyUseOn } from "@/lib/uses";
import { companyPath, getOrganization, listOrganizations, logoSrc, requestPath } from "@/lib/organization";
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
  const [allProperties, rented, uses, companies] = await Promise.all([listProperties(), listRentedPropertyIds(), listPropertyUses(), listOrganizations()]);
  const today = todayIso();
  const properties = allProperties.filter((p) => !p.archived_at);
  const groups = groupByCountry(properties, member.locale);
  const folded = (await cookies()).get(FOLDED_COUNTRIES_COOKIE)?.value.split(".") ?? [];
  const logo = logoSrc(organization);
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
      {/* Your companies, when you are in more than one: left of the sidebar, a click opens one. */}
      <CompanyRail t={t} member={member} />
      {/* min-w-0: a long street name truncates instead of widening the sidebar over the page. Sticky and as tall as
          the window: it stays in place while the page scrolls, with Settings and Help & feedback at the bottom. */}
      <nav aria-label={t.nav.main} className="hidden w-60 min-w-0 shrink-0 flex-col gap-7 py-6 pl-4 md:sticky md:top-0 md:flex md:h-screen">
        {/* The company's logo and name (Settings → Companies → Edit); its initials on its colour until it has a logo. */}
        <div className="flex items-center gap-2.5 px-3">
          <CompanyTile name={organization.name || APP_NAME} logo={logo} color={colorOf(companies, organization.id)} className="size-9 rounded-xl text-xs" />
          <span className="min-w-0 truncate text-lg leading-tight font-semibold">{organization.name}</span>
        </div>
        {/* Dashboard, and under it Search (app-search.tsx), which opens the search window: a row like the others. */}
        <div className="flex flex-col gap-1">
          <NavLink href={base} exact className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
            <HomeIcon />
            {t.common.home}
          </NavLink>
          <SearchOpener t={t.search} kind="row" />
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
        {/* One group at the bottom: what the dots mean, Settings (your account is there, so no user row), Help &
            feedback and the version line. Every icon sits in the same 20 px column (sideLinkClass's px-3.5), the about
            line's symbol and the legend's dots included. */}
        <div className="mt-auto flex flex-col gap-1">
          {properties.length > 0 && <StatusLegend t={t.nav.legend} className="px-3.5 pb-2" />}
          <NavLink href={`${base}/contractors`} className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
            <WrenchIcon />
            {t.nav.contractors}
          </NavLink>
          <NavLink href={`${base}/settings/account`} className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
            <SettingsIcon />
            {t.common.settings}
          </NavLink>
          {/* Help has its own menu in this place (app/(help)), so this is never the current page. */}
          <HelpLink href={`${base}/help`} className={`${sideLinkClass} ${sideIdleClass}`}>
            <HelpIcon />
            {t.common.help}
          </HelpLink>
          <AboutLine t={t.common} className="px-3.5" />
        </div>
      </nav>

      <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 outline-none pt-5 pb-28 md:px-8 md:pt-7 md:pb-10">
        <div className="mx-auto max-w-page">{children}</div>
      </main>

      <TabBar t={t} base={base} />
      <AppSearch t={t.search} />
    </div>
  );
}
