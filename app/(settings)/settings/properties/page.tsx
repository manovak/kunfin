import Link from "next/link";
import { redirect } from "next/navigation";
import { deleteProperty, setArchived } from "@/app/(app)/properties/actions";
import { AddPropertyButton } from "@/app/(app)/properties/add-property";
import { isMainType, mainChoices } from "@/lib/wizard";
import { emptyHowTo } from "@/lib/empty-how-to";
import { documentsStayedText, endedLines, extraItems, extraName, linkChoices, withExtraName } from "@/lib/extras";
import { extraEditParts } from "@/app/(app)/properties/extra-costs";
import { PropertyEdit } from "@/app/(app)/properties/property-edit";
import { ClearQuery } from "@/components/clear-query";
import { CompanyMenu } from "@/components/company-menu";
import { colorOf } from "@/components/company-tile";
import { EmptyState } from "@/components/empty-state";
import { ConfirmButton, SubmitButton } from "@/components/form-parts";
import { PlusIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { countryName, countryOf } from "@/lib/countries";
import { listExtrasHomeLeases } from "@/lib/housing";
import { EXTRA_WORDS, messages } from "@/lib/i18n";
import { todayIso } from "@/lib/i18n/locale";
import { listLeaseEnds, listRentedPropertyIds } from "@/lib/leases";
import { getOrganization, listOrganizations, listOwnedOrganizations, logoSrc, shownName } from "@/lib/organization";
import { listCompanyProperties, listExtras, listPropertyIdsWithAmounts, listPropertyUses, listUsedPropertyIds, type Property } from "@/lib/properties";
import { PROPERTY_TYPES } from "@/lib/validate";
import { nameOfUse } from "@/lib/use-name";
import { propertyUseOn, sidebarStatus } from "@/lib/uses";
import {
  buttonClass,
  cardClass,
  cardHeaderClass,
  errorTextClass,
  secondaryButtonClass,
  sectionTitleClass,
  smallButtonClass,
  smallDangerButtonClass,
} from "@/lib/ui";
import { SettingsTitle } from "../menu";
import { MoveDialog } from "./move-dialog";
import { PropertyTable, type PropertyTableRow } from "./property-table";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.properties);

const SEARCH_FROM = 10; // active properties before the list gets a search

// Properties (owners): add, edit, archive or restore, and delete one added by mistake. Adding and editing open a dialog.
// One company at a time: the one in ?company=<slug> (the drop-down, with 2 or more companies you own), else the one you
// came from, else the first you own. An administrator picks from every company. Each property has one Edit; Move (with 2
// or more companies), Archive and Delete sit at its foot.
export default async function PropertiesSettingsPage({ searchParams }: PageProps<"/settings/properties">) {
  const member = await requireMember();
  const t = messages(member.locale);
  const [owned, all, cameFrom, { company: wanted, error: refused, at, n }] = await Promise.all([
    listOwnedOrganizations(member.id, member.isAdmin),
    listOrganizations(),
    getOrganization(),
    searchParams,
  ]);
  const company = owned.find((o) => o.slug === wanted) ?? owned.find((o) => o.id === cameFrom.id) ?? owned[0];
  if (!company) redirect("/"); // you own no company: as requireOwner()
  const [lists, used, propertyUses, withAmounts, rented, leases] = await Promise.all([
    Promise.all(owned.map((o) => listCompanyProperties(o.id))),
    listUsedPropertyIds(),
    listPropertyUses(),
    listPropertyIdsWithAmounts(),
    listRentedPropertyIds(),
    listLeaseEnds(),
  ]);
  const today = todayIso();
  // A refused Delete (deleteProperty: extras added since the page showed it, or something recorded with an extra since),
  // on that (main) property's row (A refused change); so are an Unlink's documents that stayed on it (unlinkExtra).
  const properties = lists[owned.indexOf(company)];
  const stayedOn = refused === "documentsStayed" ? properties.find((x) => x.id === at) : undefined;
  const refusal =
    refused === "extras"
      ? t.settings.propertyList.deleteRefused
      : refused === "extraUsed"
        ? t.settings.propertyList.extraDeleteRefused
        : stayedOn
          ? documentsStayedText(t.property.extras.documentsStayed, member.locale, n, stayedOn.street)
          : null;
  // Each main property's extras (its Extras row and window in the Edit, and the table's Extras column), with the fixed
  // costs marked with them, where a rented extra's rent is (one query for the company), and whether each can be deleted.
  const companyExtras = await listExtras(company.id);
  const extraAgreements = await listExtrasHomeLeases(companyExtras.map((e) => e.id));
  // Each extra's Edit has its running costs and documents too (extra-costs.tsx), for the main properties that have extras.
  const mainsWithExtras = properties.filter((property) => !property.archived_at && companyExtras.some((e) => e.main_property_id === property.id));
  const parts = new Map(
    (await Promise.all(mainsWithExtras.map((property) => extraEditParts(property, companyExtras.filter((e) => e.main_property_id === property.id), member)))).flatMap((m) => [...m]),
  );
  const itemsOf = (property: Property) =>
    extraItems(companyExtras, property.id, propertyUses, extraAgreements, { property: t.property, per: t.costs.per }, member.locale, today, property.archived_at, used).map((item) => ({
      ...item,
      more: parts.get(item.property.id),
    }));
  const p = t.settings.propertyList;
  const several = owned.length > 1;
  // Move: to another company you own (an administrator: any active one).
  const targets = owned.filter((o) => o.id !== company.id).map((o): [string, string] => [o.id, shownName(o) || "—"]);

  const actionsOf = (property: Property) =>
    property.archived_at ? (
        // An archived property opens read-only, as it was; restoring makes it changeable again. It has no Edit, so its
        // ways out stay on the line.
        <div className="flex flex-wrap gap-2">
          <Link href={`/properties/${property.id}`} className={`${smallButtonClass} inline-flex items-center`}>
            {t.property.open}
          </Link>
          <form action={setArchived.bind(null, property.id, false)}>
            <SubmitButton className={smallButtonClass}>{t.property.restore}</SubmitButton>
          </form>
          {!used.has(property.id) && (
            <form action={deleteProperty.bind(null, property.id)}>
              <ConfirmButton question={t.manage.deleteConfirm} className={smallDangerButtonClass} verb="delete">
                {t.manage.deleteProperty}
              </ConfirmButton>
            </form>
          )}
        </div>
      ) : (
        // One Edit per item: Move (its own window) and Archive at the foot of the Edit, and Delete for one with nothing
        // attached (added by mistake; the database refuses the others). Archive's form sits here, outside the Edit's form.
        <>
          <form id={`archive-${property.id}`} action={setArchived.bind(null, property.id, true)} hidden />
          <PropertyEdit
            label={t.property.edit}
            buttonClassName={smallButtonClass}
            t={t.property}
            property={property}
            uses={propertyUses.get(property.id) ?? []}
            currencyFixed={withAmounts.has(property.id)}
            extras={
              isMainType(property.type)
                ? {
                    items: itemsOf(property),
                    add: mainChoices([property], companyExtras, EXTRA_WORDS)[0],
                    ended: endedLines(companyExtras, property.id, t.property, member.locale),
                    link: linkChoices([...properties, ...companyExtras], leases, property.id, today, t.property),
                  }
                : undefined
            }
            footerStart={
              <>
                {several && (
                  <MoveDialog t={p.move} cancel={t.common.cancel} property={property} from={shownName(company)} targets={targets} buttonClassName={secondaryButtonClass} />
                )}
                <ConfirmButton
                  form={`archive-${property.id}`}
                  question={t.manage.archiveConfirm.replace("{street}", property.street)}
                  className={secondaryButtonClass}
                  verb="archive"
                >
                  {t.property.archive}
                </ConfirmButton>
              </>
            }
            remove={
              used.has(property.id)
                ? undefined
                : { action: deleteProperty.bind(null, property.id), question: t.manage.deleteConfirm, label: t.manage.deleteProperty, verb: "delete" }
            }
          />
        </>
    );

  const row = (property: Property): PropertyTableRow => {
    const type = PROPERTY_TYPES.find((x) => x === property.type);
    const use = propertyUseOn(propertyUses.get(property.id) ?? [], today);
    const names = itemsOf(property).map((item) => extraName(item.property, t.property.types)).join(", ");
    const street = withExtraName(property.street, property.name); // a former extra (unlinked) by its name too: "Ilica 5 · Parking 1"
    return {
      id: property.id,
      street,
      place: `${[property.postal_code, property.city].filter(Boolean).join(" ")}, ${countryName(member.locale, countryOf(property.country))}`,
      type: property.type,
      typeName: type ? t.property.types[type] : property.type,
      useName: nameOfUse(t.property, use, property.type),
      status: property.archived_at ? "empty" : sidebarStatus(use, rented.has(property.id)),
      extras: names,
      error: refusal && property.id === at ? refusal : undefined,
      archived: Boolean(property.archived_at),
      find: `${street} ${property.postal_code ?? ""} ${property.city} ${names}`, // an extra's name finds its property too
      actions: actionsOf(property),
    };
  };

  const choices = owned.map((o, i) => ({
    id: o.id,
    name: shownName(o) || "—",
    logo: logoSrc({ slug: o.slug, logoPath: o.logo_path }),
    color: colorOf(all, o.id),
    count: lists[i].filter((x) => !x.archived_at).length,
    href: `/settings/properties?company=${o.slug}`,
  }));

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t.settings} section="properties" />
      <div className="flex max-w-5xl flex-col gap-5">
        <section aria-label={several ? `${t.manage.active}: ${shownName(company)}` : undefined} className={cardClass}>
          <div className={`${cardHeaderClass} flex-wrap`}>
            {several ? <CompanyMenu label={p.company} current={company.id} companies={choices} /> : <h2 className={sectionTitleClass}>{t.manage.active}</h2>}
            <AddPropertyButton
              label={
                <>
                  <PlusIcon />
                  {t.property.add}
                </>
              }
              buttonClassName={`${buttonClass} inline-flex items-center gap-2`}
              t={t.property}
              organizationId={company.id}
              mains={mainChoices(properties, companyExtras, EXTRA_WORDS)}
              stay
            />
          </div>
          {refusal && <ClearQuery />}
          {refusal && !properties.some((x) => x.id === at) && (
            <p role="alert" className={errorTextClass}>
              {refusal}
            </p>
          )}
          <PropertyTable t={p} rows={properties.map(row)} searchFrom={SEARCH_FROM} showCount={several} empty={<EmptyState text={t.nav.noProperties} help={await emptyHowTo("property")} />} />
        </section>
      </div>
    </div>
  );
}
