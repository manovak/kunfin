import { notFound, redirect } from "next/navigation";
import { ClearQuery } from "@/components/clear-query";
import { DetailList } from "@/components/details";
import { DocumentTiles } from "@/components/document-list";
import { EmptyState } from "@/components/empty-state";
import { EndedList } from "@/components/ended-list";
import { PlusIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { formatCostAmount, getCosts } from "@/lib/costs";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { editRows } from "@/lib/edit-rows";
import { documentsStayedText, endedLines, extraItems, extraName, extraRent, linkChoices } from "@/lib/extras";
import { getExtraHomeLeases, getHomeLease } from "@/lib/housing";
import { EXTRA_WORDS, messages } from "@/lib/i18n";
import { formatMoney, todayIso } from "@/lib/i18n/locale";
import { fixedTotals } from "@/lib/lease-rules";
import { listLeaseEnds } from "@/lib/leases";
import { getProperty, listCompanyProperties, listExtras, listPropertyUses, listUsedPropertyIds, propertyFormValues } from "@/lib/properties";
import { canEdit, canOwn } from "@/lib/roles";
import { buttonClass, cardClass, cardHeaderClass, errorTextClass, rowClass, secondaryButtonClass, sectionTitleClass } from "@/lib/ui";
import { OWNER_COST_KINDS } from "@/lib/validate";
import { isMainType, mainChoices } from "@/lib/wizard";
import { extraEditParts, runningCostsOf } from "../../extra-costs";
import { LinkExtraButton } from "../../extra-actions";
import { AddExtraButton, ExtraEdit } from "../../property-edit";
import { saveHomeLease } from "../housing/actions";
import { AgreementEdit, AgreementFacts, AgreementRentPaid, type Agreement } from "../housing/agreement";
import { HomeLeaseDialog } from "../housing/forms";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.extras);

// OWNER > Extras (an apartment, house or business space; docs/property-types-extras.md §4, 29.11.2026): laid out as
// Housing, one card per extra under each other (garages first, then parking, then storage, each by name). Above them
// the running costs and rents together, a month and a year, and for owners Link one you have and + Add extra. A rented
// extra's card is its rental agreement as on Housing (agreement.tsx): we rent it · the landlord, its facts, Rent paid
// (owners and editors tick a month) and its documents; one with no agreement yet offers Add rental agreement. An owned
// one shows its answers as its Edit does (details, how you got it, land register). Both then list their other running
// costs and documents (opened over the page), and owners get the extra's Edit (editors, the agreement's Edit). Those
// sold or no longer rented fold away at the foot. Their costs are here rather than on Bills; the money cards count
// them, rents too, as Extras.
export default async function ExtrasPage({ params, searchParams }: PageProps<"/properties/[id]/extras">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const base = `/properties/${property.id}/extras`;
  if (!isMainType(property.type ?? "")) redirect(`/properties/${property.id}`);
  const { property: t, documents: td, costs: tc, housing: th } = messages(member.locale);
  const today = todayIso();
  const open = property.archived_at === null;
  const owns = canOwn(member) && open;
  const edits = canEdit(member) && open;
  const [companyExtras, allUses, { contracts }, documents, agreements, home] = await Promise.all([
    listExtras(property.organization_id),
    listPropertyUses(),
    getCosts(property.id),
    getDocuments(property.id),
    getExtraHomeLeases(property.id),
    getHomeLease(property.id),
  ]);
  const [used, mains, leases] = owns ? await Promise.all([listUsedPropertyIds(), listCompanyProperties(property.organization_id), listLeaseEnds()]) : [undefined, [], []];
  const listed = extraItems(companyExtras, property.id, allUses, agreements, { property: t, per: tc.per }, member.locale, today, property.archived_at, used);
  const more = owns ? await extraEditParts(property, listed.map((item) => item.property), member) : new Map();
  const items = listed.map((item) => ({ ...item, more: more.get(item.property.id) }));
  const add = owns ? mainChoices([property], companyExtras, EXTRA_WORDS)[0] : undefined;
  const link = owns ? linkChoices([...mains, ...companyExtras], leases, property.id, today, t) : [];
  const ended = endedLines(companyExtras, property.id, t, member.locale);
  const money = (cents: number) => formatMoney(member.locale, cents, property.currency);
  // The running costs and the rents today, a month and a year (a rent counts each month).
  const costs = fixedTotals(items.flatMap((item) => runningCostsOf(contracts, item.property.id, today)), today);
  const rents = items.reduce((sum, item) => sum + (extraRent(agreements, item.property.id, today)?.amount_cents ?? 0), 0);
  const all = { month: costs.month + rents, year: costs.year + rents * 12 };
  // An Unlink whose documents could not all go with the extra (unlinkExtra): they stayed here.
  const notice = query.error === "documentsStayed" && query.at === property.id ? documentsStayedText(t.extras.documentsStayed, member.locale, query.n, property.street) : null;
  const costName = (kind: string, name: string | null) => name ?? tc.kinds[OWNER_COST_KINDS.find((k) => k === kind) ?? "other"];

  const agreementHowTo = await emptyHowTo("extraAgreement"); // a rented extra with no agreement yet
  return (
    <div className="flex flex-col gap-4">
      {/* The tab's own card (docs/ui.md, card headers): the title and total with its buttons; on a narrow phone the
          buttons move under the title. Each extra then has its card below. */}
      <section aria-labelledby="extras" className={cardClass}>
        <div className={`${cardHeaderClass} flex-wrap`}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="extras" className={sectionTitleClass}>
              {t.extras.title}
            </h2>
            {all.year > 0 && <p className="text-sm text-muted tabular-nums">{tc.fixedTotal.replace("{month}", money(all.month)).replace("{year}", money(all.year))}</p>}
          </div>
          {add && (
            <div className="flex flex-wrap gap-2">
              {link.length > 0 && <LinkExtraButton t={t} main={property} choices={link} />}
              <AddExtraButton t={t} main={add} />
            </div>
          )}
        </div>
        {notice && (
          <p role="alert" className={errorTextClass}>
            <ClearQuery />
            {notice}
          </p>
        )}
        {items.length === 0 && <EmptyState text={t.extras.none} help={await emptyHowTo("extra")} />}
      </section>
      {items.map((item) => {
        const extra = item.property;
        const name = extraName(extra, t.types);
        const rented = extra.ownership === "rent";
        const lease = rented ? agreements.find((a) => a.extra_id === extra.id) : undefined;
        const docs = documents.filter((d) => d.extra_id === extra.id);
        const running = runningCostsOf(contracts, extra.id, today);
        const headingId = `extra-${extra.id}-title`;
        // Its Edit fills in the home's landlord while the extra's agreement has none yet (one added with the extra).
        const a: Agreement | null = lease ? { lease, propertyId: property.id, extraId: extra.id, currency: property.currency, member, today, here: base, year: query.year } : null;
        const forEdit = a && { ...a, lease: { ...a.lease, landlord_name: a.lease.landlord_name || home?.landlord_name || "" } };
        const facts = rented ? [] : editRows(t, member.locale, propertyFormValues(extra, member.locale), item.uses, today, true).filter((row) => row.section !== "name" && !row.empty);
        const subtitle = rented
          ? [t.ownerships.rent, lease?.landlord_name].filter(Boolean).join(" · ")
          : [t.ownerships.own, extra.purchase_year !== null && t.extras.ownedSince.replace("{year}", String(extra.purchase_year))].filter(Boolean).join(" · ");
        return (
          <section key={extra.id} id={`extra-${extra.id}`} aria-labelledby={headingId} className={`${cardClass} scroll-mt-4`}>
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 id={headingId} className={sectionTitleClass}>
                {name}
              </h2>
              <p className="text-sm break-words text-muted">{subtitle}</p>
            </div>
            {a ? (
              <>
                <AgreementFacts a={a} />
                <AgreementRentPaid a={a} canMark={edits} />
              </>
            ) : rented ? (
              <EmptyState
                text={th.noAgreement}
                help={agreementHowTo}
                action={
                  edits ? (
                    <HomeLeaseDialog
                      label={
                        <>
                          <PlusIcon />
                          {th.add}
                        </>
                      }
                      buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2`}
                      t={th}
                      files={td}
                      propertyId={property.id}
                      extraId={extra.id}
                      subtitle={name}
                      action={saveHomeLease.bind(null, property.id, extra.id)}
                      initial={{ startDate: today, landlord: home?.landlord_name ?? "" }}
                      editing={false}
                      withRent
                      documents={[]}
                    />
                  ) : undefined
                }
              />
            ) : (
              facts.length > 0 && <DetailList rows={facts.map((row) => [row.label, row.value])} />
            )}
            {running.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className={sectionTitleClass}>{t.extras.runningCosts}</h3>
                <ul className="flex flex-col gap-2">
                  {running.map((cost) => {
                    const now = cost.contract_amount.filter((x) => x.valid_from <= today).at(-1) ?? cost.contract_amount[0];
                    return (
                      <li key={cost.id} className={`${rowClass} flex items-center justify-between gap-3`}>
                        <span className="font-semibold wrap-anywhere">{costName(cost.kind, cost.name)}</span>
                        {now && <span className="font-semibold tabular-nums">{formatCostAmount(member.locale, tc, now)}</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {docs.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className={sectionTitleClass}>{t.extras.documents}</h3>
                <DocumentTiles documents={docs} locale={member.locale} canRemove={() => false} labels={td} preview={td} type={(d) => (d.category === "home_lease" ? th.agreement : null)} />
              </div>
            )}
            {owns ? (
              <div className="flex justify-end">
                <ExtraEdit t={t} item={item} main={property} />
              </div>
            ) : (
              edits &&
              forEdit && (
                <div className="flex justify-end">
                  <AgreementEdit a={forEdit} label={th.edit} buttonClassName={secondaryButtonClass} subtitle={name} documents={sectionDocuments(docs.filter((d) => d.category === "home_lease"), member, open)} />
                </div>
              )
            )}
          </section>
        );
      })}
      {ended.length > 0 && (
        <EndedList label={tc.ended.replace("{n}", String(ended.length))}>
          <ul className="flex flex-col gap-2">
            {ended.map(([key, line]) => (
              <li key={key} className={`${rowClass} text-muted wrap-anywhere`}>
                {line}
              </li>
            ))}
          </ul>
        </EndedList>
      )}
    </div>
  );
}
