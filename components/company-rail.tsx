import { NewCompanyDialog } from "@/app/(settings)/settings/companies/new-company-dialog";
import { colorOf, CompanyTile } from "@/components/company-tile";
import type { Member } from "@/lib/auth";
import type { Messages } from "@/lib/i18n/en";
import { companyPath, getOrganization, listOrganizations, logoSrc, shownName } from "@/lib/organization";
import { countNeedsYou } from "@/lib/reminders";
import { companyTileClass, railAddClass, railClass, railCountClass, railNameClass, railRowClass } from "@/lib/ui";

const MAX_COMPANIES = 5; // the database's limit too (organization_limit)

// The company rail (docs/ui.md), only for someone who sees two active companies or more: each company alphabetically, a link to
// its Home (Ctrl+click opens it in a new tab; a plain link, see below), the one you are in ringed, a red count on another of what is late or due
// within 7 days there, its name on hover. An administrator's + adds a company. phone: a row at the top of a page.
export async function CompanyRail({ t, member, phone = false }: { t: Messages; member: Member; phone?: boolean }) {
  const [all, current] = await Promise.all([listOrganizations(), getOrganization()]);
  const companies = all.filter((c) => !c.archived_at); // an archived company is in Settings → Companies only
  if (companies.length < 2) return null;
  const counts = await Promise.all(companies.map((c) => (c.id === current.id ? 0 : countNeedsYou(c.id))));
  return (
    <nav aria-label={t.nav.companies} className={phone ? railRowClass : railClass}>
      {companies.map((company, i) => {
        const name = shownName(company);
        const count = counts[i];
        const here = company.id === current.id;
        return (
          // A full page load, not a Link: every company's Home is the same page inside (proxy.ts), so moving between them
          // in place would keep this company's menu and Home.
          <a
            key={company.id}
            href={companyPath(company)}
            aria-current={here ? "page" : undefined}
            className={companyTileClass(here, phone)}
          >
            <CompanyTile
              name={name}
              logo={logoSrc({ slug: company.slug, logoPath: company.logo_path })}
              color={colorOf(all, company.id)}
              className="size-full rounded-2xl text-sm"
            />
            {count > 0 && (
              <span aria-hidden="true" className={railCountClass}>
                {count > 9 ? "9+" : count}
              </span>
            )}
            {!phone && (
              <span aria-hidden="true" className={railNameClass}>
                {name}
              </span>
            )}
            {/* Its name as text, not a label over the initials, so voice control and screen readers agree. */}
            <span className="sr-only">{count ? `${name}, ${t.nav.needsYou.replace("{n}", String(count))}` : name}</span>
          </a>
        );
      })}
      {!phone && member.isAdmin && companies.length < MAX_COMPANIES && (
        <NewCompanyDialog t={t.settings.companyList} cancel={t.common.cancel} label="+" ariaLabel={t.settings.companyList.add} buttonClassName={railAddClass} />
      )}
    </nav>
  );
}
