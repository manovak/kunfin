import { notFound } from "next/navigation";
import { DocumentChips } from "@/components/document-list";
import { DocumentViewer } from "@/components/document-viewer";
import { EmptyState } from "@/components/empty-state";
import { ExtraFilter, type ExtraChoices } from "@/components/extra-parts";
import { PlusIcon } from "@/components/icons";
import { ItemRow, ItemTitle } from "@/components/item-row";
import { YearRows } from "@/components/year-rows";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { companyPick, getPropertyCompanyIds, listCompanies } from "@/lib/costs";
import { getDocuments, sectionDocuments, type DocumentRow } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { formatAmountInput, formatDate, formatMoney, todayIso } from "@/lib/i18n/locale";
import { getMaintenance, getMaintenanceReminders } from "@/lib/maintenance";
import { extraTag, forChips, forOptions, typeName } from "@/lib/extras";
import { getExtraParts, getProperty } from "@/lib/properties";
import { buttonClass, cardClass, cardHeaderClass, sectionTitleClass, smallButtonClass } from "@/lib/ui";
import { PAID_BY } from "@/lib/validate";
import { MaintenanceDialog } from "./forms";
import { canEdit } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.maintenance);

// OWNER > Maintenance: one card with the log, newest first, five at a time ("Show more"), a year label where it moves
// into an older year, and this year's total with Add maintenance top right; beside it on wide screens the viewer, with
// the document picked, else the newest entry's first (none without documents). Each entry is a row: what was done and its cost, the date, who
// did it and who paid, its notes (two lines at most) and its documents, with its Edit. Owners add, edit and remove
// entries (Remove hides one), with their documents and "Remind me next time", in a dialog; an archived property stays
// as it was. With extras, chips over the log show the entries of one part (the property, or an extra: lib/extras.ts),
// each tagged with its extra.
export default async function MaintenancePage({ params, searchParams }: PageProps<"/properties/[id]/maintenance">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const { maintenance: t, documents: td, common, property: tprop } = messages(member.locale);
  const open = property.archived_at === null;
  const canChange = open && canEdit(member);
  const [entries, documents, companies, reminders, parts] = await Promise.all([
    getMaintenance(property.id),
    getDocuments(property.id),
    canChange ? listCompanies() : [],
    getMaintenanceReminders(property.id),
    getExtraParts(property, tprop.types),
  ]);
  // Its extras (lib/extras.ts): the dialogs' For select, an entry's tag, the chips over the log.
  const extrasFor = (extraId: string | null): ExtraChoices => ({ street: property.street, options: forOptions(parts, extraId, common.extras.extra) });
  // Its company pickers: the companies, those already used on this property first (lib/costs.ts companyPick).
  const used = canChange ? await getPropertyCompanyIds(property.id) : new Set<string>();
  const pick = (picked: string | null = null) => companyPick(companies, "maintenance", used, member, picked);
  const base = `/properties/${property.id}/maintenance`;
  const thisYear = todayIso().slice(0, 4);
  const money = (cents: number) => formatMoney(member.locale, cents, property.currency);
  const docsOf = (entryId: string) => documents.filter((d) => d.maintenance_id === entryId);
  // The viewer: the document picked with ?doc= (one of these entries'), else the newest entry's first.
  const ordered = entries.flatMap((entry) => docsOf(entry.id));
  const selected = ordered.find((d) => d.id === query.doc) ?? ordered[0] ?? null;
  // Everything done this year, whoever paid it.
  const yearTotal = entries.filter((entry) => entry.done_on.startsWith(thisYear)).reduce((sum, entry) => sum + (entry.cost_cents ?? 0), 0);
  const chips = (docs: DocumentRow[]) => <DocumentChips documents={docs} canRemove={() => false} labels={td} viewHref={(d) => `${base}?doc=${d.id}`} />;

  const rows = entries.map((entry) => {
    const paidBy = PAID_BY.find((p) => p === entry.paid_by);
    const facts = [formatDate(member.locale, entry.done_on), entry.company?.name, paidBy && t.paidBy[paidBy]].filter(Boolean).join(" · ");
    const docs = docsOf(entry.id);
    const remindOn = reminders.get(entry.id);
    return {
      key: entry.id,
      year: entry.done_on.slice(0, 4),
      extra: entry.extra_id,
      node: (
        <ItemRow
          key={entry.id}
          lines={
            <>
              <ItemTitle text={entry.work} tag={extraTag(parts, entry.extra_id, common.extras.extra)} />
              <p className="text-sm text-muted">{facts}</p>
              {entry.notes && <p className="line-clamp-2 text-sm break-words whitespace-pre-line">{entry.notes}</p>}
              {docs.length > 0 && <div className="pt-1">{chips(docs)}</div>}
            </>
          }
          amount={entry.cost_cents !== null && <p className="font-semibold tabular-nums">{money(entry.cost_cents)}</p>}
          edit={
            (canChange && (
              <MaintenanceDialog
                label={t.edit}
                buttonClassName={smallButtonClass}
                t={t}
                files={td}
                propertyId={property.id}
                entryId={entry.id}
                initial={{
                  doneOn: entry.done_on,
                  work: entry.work,
                  companyId: entry.company_id ?? "",
                  cost: entry.cost_cents === null ? "" : formatAmountInput(member.locale, entry.cost_cents),
                  paidBy: entry.paid_by,
                  notes: entry.notes ?? "",
                  remindIn: remindOn ? "date" : "",
                  remindOn: remindOn ?? "",
                  extraId: entry.extra_id ?? "",
                }}
                companies={pick(entry.company_id)}
                extras={extrasFor(entry.extra_id)}
                documents={sectionDocuments(docs, member, open)}
              />
            ))
          }
        />
      ),
    };
  });

  return (
    <div className={`grid items-start gap-4 ${selected ? "xl:grid-cols-2" : ""}`}>
      <section aria-labelledby="maintenance" className={cardClass}>
        {/* On a narrow phone Add maintenance moves under the title. */}
        <div className={`${cardHeaderClass} flex-wrap`}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="maintenance" className={sectionTitleClass}>
              {t.title}
            </h2>
            {entries.length > 0 && <p className="text-sm text-muted tabular-nums">{t.yearTotal.replace("{amount}", money(yearTotal))}</p>}
          </div>
          {canChange && (
            <MaintenanceDialog
              label={
                <>
                  <PlusIcon />
                  {t.add}
                </>
              }
              buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
              t={t}
              files={td}
              propertyId={property.id}
              initial={{ doneOn: todayIso(), paidBy: "owners", remindIn: "" }}
              companies={pick()}
              extras={extrasFor(null)}
            />
          )}
        </div>
        {/* The chips filter the log; this year's total above stays the property's, extras included. */}
        {entries.length === 0 ? (
          <EmptyState text={t.none} help={await emptyHowTo("maintenance")} />
        ) : (
          <ExtraFilter chips={forChips(parts, typeName(tprop.types, property.type), entries.map((entry) => entry.extra_id), common.extras.extra)}>
            <YearRows rows={rows} step={5} more={t.showMore} thisYear={thisYear} />
          </ExtraFilter>
        )}
      </section>
      {/* No document on any entry: the log takes the whole width, no empty viewer beside it. */}
      {selected && <DocumentViewer document={selected} empty={td.none} labels={td} />}
    </div>
  );
}
