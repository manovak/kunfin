import Link from "next/link";
import { colorOf, CompanyTile } from "@/components/company-tile";
import { CheckIcon, ChevronDownIcon, ChevronsUpDownIcon, SettingsIcon } from "@/components/icons";
import { APP_NAME } from "@/lib/about";
import { getReach } from "@/lib/auth";
import type { Messages } from "@/lib/i18n/en";
import { plural, type Locale } from "@/lib/i18n/locale";
import { companyPath, getOrganization, listOrganizations, logoSrc, shownName } from "@/lib/organization";
import { listCompanyProperties } from "@/lib/properties";
import { countNeedsYou } from "@/lib/reminders";
import { countBadgeClass, countDotClass, menuItemClass, menuRuleClass, phoneCardClass, sideCardClass, sideMenuClass } from "@/lib/ui";

// The company you are in, at the top of the menu (docs/ui.md, Sidebar): a white card with its tile and name that opens
// the list of your companies (the browser's popover, company-switch in globals.css: as wide as the card, under it),
// alphabetically, each with its number of properties, a red count of what is late or due within 7 days there, and a tick
// on the one you are in; then Manage companies (Settings → Companies) for an owner of any company. A red dot on the card's
// tile when another company has a count. With one company and nothing to manage, just the card, no menu.
// phone: a pill at the top of Dashboard and Properties, only with two companies or more (the sidebar is hidden there).
export async function CompanySwitch({ t, locale, phone = false }: { t: Messages; locale: Locale; phone?: boolean }) {
  const [all, current, reach] = await Promise.all([listOrganizations(), getOrganization(), getReach()]);
  const companies = all.filter((c) => !c.archived_at); // an archived company is in Settings → Companies only
  const [counts, properties] = await Promise.all([
    Promise.all(companies.map((c) => (c.id === current.id ? 0 : countNeedsYou(c.id)))),
    Promise.all(companies.map(async (c) => (await listCompanyProperties(c.id)).filter((p) => !p.archived_at).length)),
  ]);
  const several = companies.length > 1;
  if (phone && !several) return null;
  const elsewhere = counts.some((n) => n > 0);
  const name = current.name || APP_NAME;
  const tile = (
    <span className="relative shrink-0">
      <CompanyTile name={name} logo={logoSrc(current)} color={colorOf(all, current.id)} className={`${phone ? "size-9" : "size-10"} rounded-xl text-xs`} />
      {elsewhere && <span aria-hidden="true" className={countDotClass} />}
    </span>
  );
  const label = (
    // As a property in the menu: 14 px semibold (two lines on a computer, one on a phone).
    <span className={`min-w-0 flex-1 text-sm leading-tight font-semibold ${phone ? "truncate" : "line-clamp-2"}`}>
      {name}
      {elsewhere && <span className="sr-only">, {t.nav.otherNeedsYou}</span>}
    </span>
  );
  if (!several && !reach.owns) {
    return (
      <div className={`${sideCardClass} cursor-default hover:bg-surface`}>
        {tile}
        {label}
      </div>
    );
  }
  const id = phone ? "company-phone" : "company-switch";
  return (
    <>
      <button type="button" popoverTarget={id} className={phone ? `${phoneCardClass} company-phone-anchor` : `${sideCardClass} company-switch-anchor`}>
        {tile}
        {label}
        {/* After the name it shows, so voice control finds it by what you read (docs/ui.md). */}
        <span className="sr-only">, {t.nav.switchCompany}</span>
        <span aria-hidden="true" className={`flex text-muted ${phone ? "*:size-4" : ""}`}>
          {phone ? <ChevronDownIcon /> : <ChevronsUpDownIcon />}
        </span>
      </button>
      <div id={id} popover="auto" className={`${phone ? "company-phone" : "company-switch"} ${sideMenuClass}`}>
        <nav aria-label={t.nav.companies} className="flex flex-col gap-0.5">
          {companies.map((company, i) => {
            const here = company.id === current.id;
            const count = counts[i];
            const companyName = shownName(company);
            return (
              // A full page load, not a Link: every company's Dashboard is the same page inside (proxy.ts), so moving
              // between them in place would keep this company's menu.
              <a
                key={company.id}
                href={companyPath(company)}
                aria-current={here ? "page" : undefined}
                className={`${menuItemClass} gap-2.5 py-1 pl-1 ${here ? "bg-surface-2" : ""}`}
              >
                <CompanyTile
                  name={companyName}
                  logo={logoSrc({ slug: company.slug, logoPath: company.logo_path })}
                  color={colorOf(all, company.id)}
                  className="size-9 rounded-xl text-xs"
                />
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="line-clamp-2">{companyName}</span>
                  <span className="truncate text-xs font-normal text-muted">{plural(locale, properties[i], t.nav.propertyCount)}</span>
                </span>
                {count > 0 && (
                  <span className={countBadgeClass}>
                    <span aria-hidden="true">{count > 9 ? "9+" : count}</span>
                    <span className="sr-only">{t.nav.needsYou.replace("{n}", String(count))}</span>
                  </span>
                )}
                {here && (
                  <span className="flex shrink-0 text-brand *:size-4">
                    <CheckIcon />
                  </span>
                )}
              </a>
            );
          })}
        </nav>
        {reach.owns && (
          <>
            <hr className={menuRuleClass} />
            <Link href="/settings/companies" className={`${menuItemClass} gap-3`}>
              <span className="flex text-muted">
                <SettingsIcon />
              </span>
              {t.nav.manageCompanies}
            </Link>
          </>
        )}
      </div>
    </>
  );
}
