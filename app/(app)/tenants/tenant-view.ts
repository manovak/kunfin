import { formatPhone } from "@/lib/contractor-form";
import { countryName, countryOf } from "@/lib/countries";
import { withExtraName } from "@/lib/extras";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, intlLocale, plural, todayIso, type Locale } from "@/lib/i18n/locale";
import { listLeasesWithRent } from "@/lib/leases";
import { getOrganization } from "@/lib/organization";
import { listCompanyAll } from "@/lib/properties";
import { lengthOfStay, tenantSince } from "@/lib/tenants";
import type { TenantCard } from "./tenant-list";

// Everyone on a lease running today in the company you are in, as Lease & rent shows them to anyone who sees the
// property, a card each: by country and street as the menu lists the properties, then as the lease lists them. The
// Tenants page shows them; the app's search finds them (search-actions.ts). street: for the search's detail.
export async function tenantCards(locale: Locale, t: Messages["tenants"]): Promise<(TenantCard & { street: string })[]> {
  const today = todayIso();
  const organization = await getOrganization();
  const [all, leases] = await Promise.all([listCompanyAll(organization.id), listLeasesWithRent()]);
  const properties = new Map(all.filter((p) => !p.archived_at).map((p) => [p.id, p]));
  const running = leases.filter((l) => properties.has(l.property_id) && l.start_date <= today && (l.end_date === null || l.end_date >= today));
  const collator = new Intl.Collator(intlLocale[locale]);
  const country = (id: string) => countryName(locale, countryOf(properties.get(id)!.country));
  const street = (id: string) => withExtraName(properties.get(id)!.street, properties.get(id)!.name);
  return running
    .sort((a, b) => collator.compare(country(a.property_id), country(b.property_id)) || collator.compare(street(a.property_id), street(b.property_id)))
    .flatMap((lease) => {
      const property = properties.get(lease.property_id)!;
      const place = `${street(property.id)}, ${property.city}, ${country(property.id)}`;
      return lease.tenant.map((tenant) => {
        const name = `${tenant.first_name} ${tenant.last_name}`;
        const since = tenantSince(tenant, lease, leases);
        const stay = lengthOfStay(since, today);
        const length = "years" in stay ? plural(locale, stay.years, t.years) : stay.months > 0 ? plural(locale, stay.months, t.months) : t.newHere;
        return {
          id: tenant.id,
          href: `/properties/${property.id}/lease`,
          name,
          place,
          street: street(property.id),
          phone: tenant.phone ? { href: `tel:${tenant.phone.replace(/[^\d+]/g, "")}`, label: formatPhone(tenant.phone) } : null,
          email: tenant.email,
          lease: lease.end_date ? t.until.replace("{date}", formatDate(locale, lease.end_date)) : t.untilFurther,
          since: t.since.replace("{date}", formatDate(locale, since)).replace("{length}", length),
          find: `${name} ${place}`,
        };
      });
    });
}
