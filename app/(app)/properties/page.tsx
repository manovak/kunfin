import Link from "next/link";
import { PlusIcon } from "@/components/icons";
import { PropertyTypeIcon } from "@/components/property-type-icon";
import { CompanySwitch } from "@/components/company-switch";
import { StatusDot, StatusLegend } from "@/components/status-dot";
import { requireMember } from "@/lib/auth";
import { EXTRA_WORDS, messages } from "@/lib/i18n";
import { formatNumber, todayIso, type Locale } from "@/lib/i18n/locale";
import { listRentedPropertyIds } from "@/lib/leases";
import { companyPath, getOrganization } from "@/lib/organization";
import { listExtras, listProperties, listPropertyUses, streetTagsOf, type Property } from "@/lib/properties";
import { isUse, sidebarStatus, propertyUseOn, USES } from "@/lib/uses";
import { AddPropertyButton } from "./add-property";
import { mainChoices } from "@/lib/wizard";
import { buttonClass, capsLabelClass, filterChipClass, pageTitleClass, sectionTitleClass, tagClass } from "@/lib/ui";
import { groupByCountry } from "@/lib/countries";
import { PROPERTY_TYPES } from "@/lib/validate";
import type { Messages } from "@/lib/i18n/en";
import { canOwn } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.nav.properties);

// status: the sidebar's dot (a phone has no sidebar); none for an archived property.
function PropertyCard({ property, t, locale, status }: { property: Property; t: Messages["property"]; locale: Locale; status?: ReturnType<typeof sidebarStatus> }) {
  const type = PROPERTY_TYPES.find((x) => x === property.type);
  const meta = [property.city, type && t.types[type], property.living_area && `${formatNumber(locale, property.living_area)} m²`];
  return (
    <Link href={`/properties/${property.id}`} className="flex flex-col gap-0.5 rounded-3xl bg-surface p-5 shadow-card hover:ring-2 hover:ring-brand">
      <span className="flex items-center gap-2.5 text-lg font-semibold">
        {status && <StatusDot status={status} />}
        {property.street}
        {streetTagsOf(property).map((text) => (
          <span key={text} className={tagClass}>
            {text}
          </span>
        ))}
      </span>
      <span className="flex items-center gap-1.5 text-sm font-normal text-muted">
        {type && <PropertyTypeIcon type={type} className="size-4 shrink-0" />}
        {meta.filter(Boolean).join(" · ")}
      </span>
    </Link>
  );
}

// ?use=long_term (the Dashboard's "View all N") shows only the properties with that use today; chips above the list
// pick one of the uses the properties have, or All. Archived properties stay listed below either way.
export default async function PropertiesPage({ searchParams }: PageProps<"/properties">) {
  const { use: asked } = await searchParams;
  const member = await requireMember();
  const t = messages(member.locale);
  const [all, rented, uses, organization] = await Promise.all([listProperties(), listRentedPropertyIds(), listPropertyUses(), getOrganization()]);
  const base = companyPath(organization, "/properties");
  const today = todayIso();
  const todaysUse = (p: Property) => propertyUseOn(uses.get(p.id) ?? [], today);
  const active = all.filter((p) => !p.archived_at);
  const present = USES.filter((use) => active.some((p) => todaysUse(p) === use));
  const picked = isUse(asked) && present.includes(asked) ? asked : null;
  const shown = picked ? active.filter((p) => todaysUse(p) === picked) : active;
  const groups = groupByCountry(shown, member.locale);
  const archived = all.filter((p) => p.archived_at);
  return (
    <div className="flex flex-col gap-4">
      <div className="md:hidden">
        <CompanySwitch t={t} locale={member.locale} phone />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={pageTitleClass}>{t.nav.properties}</h1>
        {canOwn(member) && (
          <AddPropertyButton
            label={
              <>
                <PlusIcon />
                {t.property.add}
              </>
            }
            buttonClassName={`${buttonClass} inline-flex items-center gap-2`}
            t={t.property}
            mains={mainChoices(all, await listExtras(organization.id), EXTRA_WORDS)}
          />
        )}
      </div>
      {active.length === 0 ? (
        <p className="font-normal text-muted">{t.nav.noProperties}</p>
      ) : (
        <>
          {present.length > 1 && (
            <nav aria-label={t.property.filterLabel} className="flex gap-2 overflow-x-auto">
              {[null, ...present].map((use) => (
                <Link
                  key={use ?? "all"}
                  href={use ? `${base}?use=${use}` : base}
                  aria-current={use === picked ? "page" : undefined}
                  className={filterChipClass(use === picked)}
                >
                  {use ? t.property.uses[use] : t.property.filterAll}
                </Link>
              ))}
            </nav>
          )}
          {/* By country under its name and count when they are in two or more (as the sidebar, without folding). */}
          {groups.map(({ country, name, items }) => (
            <section key={country} aria-label={groups.length > 1 ? name : undefined} className="flex flex-col gap-3">
              {groups.length > 1 && (
                <h2 className={`${capsLabelClass} flex gap-2 pt-1`}>
                  {name}
                  <span className="font-semibold tracking-normal tabular-nums">{items.length}</span>
                </h2>
              )}
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((p) => (
                  <li key={p.id}>
                    <PropertyCard property={p} t={t.property} locale={member.locale} status={sidebarStatus(todaysUse(p), rented.has(p.id))} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <StatusLegend t={t.nav.legend} />
        </>
      )}
      {archived.length > 0 && (
        <section className="flex flex-col gap-3 pt-4">
          <h2 className={sectionTitleClass}>
            {t.property.archivedList} ({archived.length})
          </h2>
          <ul className="grid gap-3 opacity-80 sm:grid-cols-2 xl:grid-cols-3">
            {archived.map((p) => (
              <li key={p.id}>
                <PropertyCard property={p} t={t.property} locale={member.locale} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
