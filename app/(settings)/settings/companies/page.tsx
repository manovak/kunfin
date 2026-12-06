import { headers } from "next/headers";
import { ClearQuery } from "@/components/clear-query";
import { colorOf, CompanyTile } from "@/components/company-tile";
import { SubmitButton } from "@/components/form-parts";
import { requireOwnerOf } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { DEFAULT_TIME_ZONE, formatDate, isTimeZone, plural, todayIso } from "@/lib/i18n/locale";
import { companyPath, getOrganization, listOrganizations, logoSrc, shownName } from "@/lib/organization";
import { createClient } from "@/lib/supabase/server";
import {
  cardClass,
  cardHeaderClass,
  errorTextClass,
  sectionTitleClass,
  settingRowClass,
  smallButtonClass,
  statusTagClass,
  textLinkClass,
} from "@/lib/ui";
import { archiveCompany, deleteCompany, type CompanyError } from "../actions";
import { SettingsTitle } from "../menu";
import { CompanyDialog, type Removal } from "./company-dialog";
import { NewCompanyDialog } from "./new-company-dialog";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.companies);

const MAX_COMPANIES = 5; // active ones; the database's limit too (organization_limit)
const ERRORS: CompanyError[] = ["lastCompany", "full", "hasProperties", "failed"];

// Companies (owners): every active company you are in, alphabetically, the one you are in marked: its tile, its
// properties, people and time zone, and its web address; for one you own (an administrator: all), Properties (its list
// in Settings) and Edit (name, logo, time zone; for an administrator also Remove when it has no properties, else
// Archive). Another's name opens its Home. Then the archived ones, with Restore while fewer than 5 are active.
// Administrators add companies, up to 5 active.
export default async function CompaniesPage({ searchParams }: PageProps<"/settings/companies">) {
  const member = await requireOwnerOf();
  const t = messages(member.locale);
  const c = t.settings.companyList;
  const { error: failed, at } = await searchParams;
  const supabase = await createClient();
  const [all, current, properties, reminders, roles, directory, request] = await Promise.all([
    listOrganizations(),
    getOrganization(),
    supabase.from("property").select("organization_id, archived_at, main_property_id"),
    supabase.from("reminder").select("organization_id").is("property_id", null),
    supabase.from("membership").select("organization_id, user_id, role"),
    supabase.rpc("member_directory"),
    headers(),
  ]);
  if (properties.error) throw properties.error;
  if (reminders.error) throw reminders.error;
  if (roles.error) throw roles.error;
  if (directory.error) throw directory.error;
  const active = all.filter((o) => !o.archived_at);
  const archived = all.filter((o) => o.archived_at);
  // A refused change (Archive, Remove, Restore): its reason in that company's line, or at the top when it names none.
  const outcome = typeof failed === "string" && ERRORS.includes(failed as CompanyError) ? c.outcome[failed as CompanyError] : null;
  const failedAt = outcome && all.some((o) => o.id === at) ? at : null;
  const outcomeLine = (id: string) =>
    failedAt === id && (
      <p role="alert" className={`${errorTextClass} w-full`}>
        {outcome}
      </p>
    );
  // The web address on the address kunfin is on now, so it follows a move to another domain.
  const host = request.get("x-forwarded-host") ?? request.get("host") ?? "";
  const origin = `${request.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  const admins = new Set(directory.data.filter((p) => p.is_admin).map((p) => p.user_id));
  const owns = (id: string) => member.isAdmin || roles.data.some((r) => r.organization_id === id && r.user_id === member.id && r.role === "owner");
  // Everyone with access: the administrators, and the people with a role there (seen for the companies you own).
  const people = (id: string) => admins.size + new Set(roles.data.filter((r) => r.organization_id === id && !admins.has(r.user_id)).map((r) => r.user_id)).size;
  const propertiesOf = (id: string) => properties.data.filter((p) => p.organization_id === id);
  // Every zone the server knows, each company's saved one included even if this runtime's list lacks it.
  const known = Intl.supportedValuesOf("timeZone");
  const zoneOf = (zone: string | null) => (isTimeZone(zone) ? zone : DEFAULT_TIME_ZONE);
  const zones = [...new Set([...all.map((o) => zoneOf(o.time_zone)).filter((z) => !known.includes(z)), ...known])];
  const texts = { c, logo: t.manage.organization.logo, zone: t.settings.timeZone, cancel: t.common.cancel };

  // An administrator's way out of a company, at its Edit's foot: Remove without properties (its company-wide reminders
  // with it), else Archive; neither for the only active one.
  const removal = (id: string, name: string): Removal | undefined => {
    if (!member.isAdmin) return undefined;
    if (active.length < 2) return { note: c.lastActive };
    if (propertiesOf(id).length > 0) {
      return { verb: "archive", label: c.archiveLabel, question: c.archiveQuestion.replace("{name}", name), action: archiveCompany.bind(null, id, true) };
    }
    const own = reminders.data.filter((r) => r.organization_id === id).length;
    const question = [c.removeQuestion.replace("{name}", name), own ? plural(member.locale, own, c.removeReminders) : ""].filter(Boolean).join(" ");
    return { verb: "remove", label: c.removeLabel, question, action: deleteCompany.bind(null, id) };
  };

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t.settings} section="companies" />
      {outcome && <ClearQuery />}
      {outcome && !failedAt && (
        <p role="alert" className={errorTextClass}>
          {outcome}
        </p>
      )}
      <section aria-labelledby="companies" className={`${cardClass} max-w-3xl gap-1`}>
        <div className={`${cardHeaderClass} flex-wrap`}>
          <h2 id="companies" className={sectionTitleClass}>
            {c.title}
          </h2>
          {member.isAdmin && active.length < MAX_COMPANIES && <NewCompanyDialog t={c} cancel={t.common.cancel} />}
        </div>
        <ul>
          {active.map((company) => {
            const name = shownName(company) || "—";
            const logo = logoSrc({ slug: company.slug, logoPath: company.logo_path });
            const color = colorOf(all, company.id);
            const here = company.id === current.id;
            const mine = owns(company.id);
            const count = propertiesOf(company.id).filter((p) => !p.archived_at && !p.main_property_id).length; // extras not counted
            const facts = [
              count ? plural(member.locale, count, c.properties) : c.noProperties,
              mine ? plural(member.locale, people(company.id), c.people) : null,
              zoneOf(company.time_zone).replaceAll("_", " "),
            ].filter(Boolean);
            const address = `${origin}${companyPath(company)}`;
            return (
              <li key={company.id} className={`${settingRowClass} max-sm:items-start`}>
                <CompanyTile name={name} logo={logo} color={color} className="size-11 rounded-2xl text-sm" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    {here ? (
                      <span className="font-semibold break-words">{name}</span>
                    ) : (
                      // Plain links to another company: a full page load switches its menu too (as the rail).
                      <a href={companyPath(company)} className={`${textLinkClass} break-words`}>
                        {name}
                      </a>
                    )}
                    {here && <span className={statusTagClass("soon")}>{c.here}</span>}
                  </span>
                  <span className="text-sm text-muted">{facts.join(" · ")}</span>
                  <span className="text-xs text-muted wrap-anywhere">{address.replace(/^https?:\/\//, "")}</span>
                  {!company.name && <span className="text-xs text-muted">{c.unnamed}</span>}
                </span>
                {mine && (
                  // On a phone under the text, in line with it (the 44 px tile and 16 px of space), so the text keeps the width.
                  <span className="flex flex-wrap gap-2 max-sm:basis-full max-sm:pl-15">
                    <a
                      href={`/settings/properties?company=${company.slug}`}
                      aria-label={c.openPropertiesLabel.replace("{name}", name)}
                      className={`${smallButtonClass} inline-flex items-center`}
                    >
                      {c.openProperties}
                    </a>
                    <CompanyDialog
                      t={texts}
                      company={{ id: company.id, name: company.name ?? "", shown: name, logo, color, timeZone: zoneOf(company.time_zone), address }}
                      zones={zones}
                      removal={removal(company.id, name)}
                    />
                  </span>
                )}
                {outcomeLine(company.id)}
              </li>
            );
          })}
        </ul>
        {member.isAdmin && active.length >= MAX_COMPANIES && <p className="pt-2 text-sm text-muted">{c.full}</p>}
      </section>
      {archived.length > 0 && (
        <section aria-labelledby="archived" className={`${cardClass} max-w-3xl gap-1`}>
          <div className="flex flex-col gap-0.5">
            <h2 id="archived" className={sectionTitleClass}>
              {c.archivedTitle}
            </h2>
            <p className="text-sm text-muted">{c.archivedHint}</p>
          </div>
          <ul>
            {archived.map((company) => {
              const name = shownName(company) || "—";
              const count = propertiesOf(company.id).length;
              const facts = [
                count ? plural(member.locale, count, c.properties) : c.noProperties,
                company.archived_at ? c.archivedOn.replace("{date}", formatDate(member.locale, todayIso(new Date(company.archived_at)))) : null,
              ].filter(Boolean);
              return (
                <li key={company.id} className={`${settingRowClass} max-sm:items-start`}>
                  <CompanyTile
                    name={name}
                    logo={logoSrc({ slug: company.slug, logoPath: company.logo_path })}
                    color={colorOf(all, company.id)}
                    className="size-11 rounded-2xl text-sm opacity-60"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-semibold break-words">{name}</span>
                    <span className="text-sm text-muted">{facts.join(" · ")}</span>
                  </span>
                  {member.isAdmin &&
                    (active.length < MAX_COMPANIES ? (
                      <form action={archiveCompany.bind(null, company.id, false)}>
                        <SubmitButton ariaLabel={c.restoreLabel.replace("{name}", name)} className={smallButtonClass}>
                          {c.restore}
                        </SubmitButton>
                      </form>
                    ) : (
                      <span className="text-sm text-muted">{c.restoreFull}</span>
                    ))}
                  {outcomeLine(company.id)}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
