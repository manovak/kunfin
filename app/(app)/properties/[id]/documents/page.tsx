import { notFound } from "next/navigation";
import { DocumentViewer } from "@/components/document-viewer";
import { PlusIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { getCosts, getUtilities, utilityLabel } from "@/lib/costs";
import { getDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { formatDate } from "@/lib/i18n/locale";
import { getLeases, leaseHref } from "@/lib/leases";
import { getMaintenance } from "@/lib/maintenance";
import { extraTag, forChips, forOptions, typeName } from "@/lib/extras";
import { getExtraParts, getProperty } from "@/lib/properties";
import { buttonClass } from "@/lib/ui";
import { DOCUMENT_CATEGORIES, OWNER_COST_KINDS } from "@/lib/validate";
import { AddDocumentsDialog } from "./document-form";
import { DocumentsCard, type DocumentSection } from "./documents-card";
import { canEdit } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.documents);

// OWNER > Documents: every document of the property in one card, with a search and Add documents top right: its own
// documents by type, then those of its insurance policies, utilities, fixed costs, maintenance entries, one-off costs
// (receipts) and leases, each under a link to where it belongs; beside it on wide screens the viewer, with the document
// picked (?doc=), else
// the first one. Any member adds documents; owners or whoever uploaded one edit it (note, type) or remove it (in its
// Edit); an archived property stays as it was. With extras, chips show the documents of one part (the property, or an
// extra: a document's own, or its item's; lib/extras.ts), each tagged with its extra.
export default async function DocumentsPage({ params, searchParams }: PageProps<"/properties/[id]/documents">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const { documents: t, lease: tl, tenantBills: tb, costs: tc, common, property: tprop } = messages(member.locale);
  const [documents, { contracts, expenses }, entries, { current, upcoming, previous }, utilities, parts] = await Promise.all([
    getDocuments(property.id),
    getCosts(property.id),
    getMaintenance(property.id),
    getLeases(property.id),
    getUtilities(property.id),
    getExtraParts(property, tprop.types),
  ]);
  const costName = (c: (typeof contracts)[number]) => c.name ?? tc.kinds[OWNER_COST_KINDS.find((k) => k === c.kind) ?? "other"];
  const open = property.archived_at === null;
  const base = `/properties/${property.id}/documents`;
  const date = (d: string) => formatDate(member.locale, d);
  const categories = DOCUMENT_CATEGORIES.map((c): [string, string] => [c, t.categories[c]]);
  const tab = (name: string) => `/properties/${property.id}/${name}`;

  const sections: DocumentSection[] = [
    {
      key: "own",
      title: t.own,
      groups: DOCUMENT_CATEGORIES.map((c) => ({ key: c, title: t.categories[c], documents: documents.filter((d) => d.category === c) })),
    },
    {
      key: "insurance",
      title: t.insurance,
      groups: contracts
        .filter((c) => c.kind === "insurance")
        .map((c) => ({ key: c.id, title: c.company?.name ?? t.insurance, href: tab("insurance"), documents: documents.filter((d) => d.contract_id === c.id) })),
    },
    {
      // A utility's documents link to Tenant bills, which sends on to Bills & utilities where that is the tab.
      key: "utilities",
      title: t.utilities,
      groups: utilities.map((u) => ({ key: u.id, title: utilityLabel(tb, u), href: tab("tenant-bills"), documents: documents.filter((d) => d.utility_id === u.id) })),
    },
    {
      key: "fixed",
      title: t.fixedCosts,
      groups: contracts
        .filter((c) => c.kind !== "insurance")
        .map((c) => ({ key: c.id, title: costName(c), href: tab("bills"), documents: documents.filter((d) => d.contract_id === c.id) })),
    },
    {
      key: "maintenance",
      title: t.maintenance,
      groups: entries.map((m) => ({ key: m.id, title: `${m.work} · ${date(m.done_on)}`, href: tab("maintenance"), documents: documents.filter((d) => d.maintenance_id === m.id) })),
    },
    {
      key: "one-off",
      title: t.oneOffCosts,
      groups: expenses.map((e) => ({
        key: e.id,
        title: `${e.description} · ${date(e.spent_on)}`,
        href: `${tab("bills")}?year=${e.spent_on.slice(0, 4)}`,
        documents: documents.filter((d) => d.expense_id === e.id),
      })),
    },
    {
      key: "leases",
      title: t.leases,
      groups: [...(current ? [current] : []), ...upcoming, ...previous].map((l) => ({
        key: l.id,
        title: `${l.tenant.map((p) => `${p.first_name} ${p.last_name}`).join(", ")} · ${date(l.start_date)} – ${l.end_date ? date(l.end_date) : tl.untilFurtherNotice}`,
        href: leaseHref(property.id, l),
        documents: documents.filter((d) => d.lease_id === l.id),
      })),
    },
  ];
  // The viewer: the document picked, else the first one the card shows.
  const shown = sections.flatMap((section) => section.groups.flatMap((g) => g.documents));
  const selected = shown.find((d) => d.id === query.doc) ?? shown[0] ?? null;
  const editable = open && canEdit(member) ? shown.map((d) => d.id) : [];
  // The extra each document is for (lib/extras.ts): a property's own document its own, an item's document its item's.
  const itemExtra = new Map([...contracts, ...expenses, ...entries].map((item) => [item.id, item.extra_id]));
  const extraOf = (d: (typeof documents)[number]) => d.extra_id ?? itemExtra.get(d.contract_id ?? d.expense_id ?? d.maintenance_id ?? "") ?? null;
  const marks = Object.fromEntries(
    shown.flatMap((d) => {
      const extra = extraOf(d);
      return extra ? [[d.id, [extra, extraTag(parts, extra, common.extras.extra) ?? ""] as [string, string]]] : [];
    }),
  );
  const own = shown.filter((d) => !d.contract_id && !d.maintenance_id && !d.lease_id && !d.expense_id && !d.utility_id);
  const choices = Object.fromEntries(own.map((d) => [d.id, { street: property.street, options: forOptions(parts, d.extra_id, common.extras.extra) }]));
  const chips = forChips(parts, typeName(tprop.types, property.type), shown.map(extraOf), common.extras.extra);

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <DocumentsCard
        t={t}
        locale={member.locale}
        base={base}
        sections={sections}
        editable={editable}
        categories={categories}
        extras={{ chips, marks, choices }}
        help={await emptyHowTo("documents")}
        add={
          open && canEdit(member) && (
            <AddDocumentsDialog
              label={
                <>
                  <PlusIcon />
                  {t.add}
                </>
              }
              buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
              t={t}
              propertyId={property.id}
              categories={categories}
              extras={{ street: property.street, options: parts.current }}
            />
          )
        }
      />
      <DocumentViewer document={selected} empty={t.none} labels={t} />
    </div>
  );
}
