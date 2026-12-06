"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DocumentList } from "@/components/document-list";
import { EmptyState } from "@/components/empty-state";
import { ExtraFilter, ExtraNone, usePickedExtra, type ExtraChoices } from "@/components/extra-parts";
import { SearchField } from "@/components/search-field";
import type { DocumentRow } from "@/lib/documents";
import type { HowTo } from "@/lib/help";
import { forShown } from "@/lib/extras";
import type { Messages } from "@/lib/i18n/en";
import type { Locale } from "@/lib/i18n/locale";
import { cardClass, cardHeaderClass, sectionTitleClass, smallButtonClass } from "@/lib/ui";
import { DocumentEditDialog } from "./document-form";

// A part of the card (the property's own documents, Insurance, Maintenance, One-off costs, Leases) and its groups: a
// type, a policy, an entry, a cost or a lease (href: where it belongs).
export type DocumentSection = { key: string; title: string; groups: { key: string; title: string; href?: string; documents: DocumentRow[] }[] };

// What the card shows of the property's extras (lib/extras.ts): the chips over the sections (All · the property · each
// extra), the extra each document is for ([id, name], its own or its item's) and each own document's For select.
export type DocumentExtras = { chips: [string, string][]; marks: Record<string, [string, string]>; choices: Record<string, ExtraChoices> };

type Props = {
  t: Messages["documents"];
  locale: Locale;
  base: string;
  sections: DocumentSection[];
  editable: string[];
  categories: [string, string][];
  extras: DocumentExtras;
};

// The Documents tab's card: its title, a search that filters as you type and Add documents (add) top
// right, then the extras' chips (when the property has extras) and every document of the property in its sections.
// A click on a row shows the file in the viewer (base?doc=); each has one Edit (note, type and For for the property's
// own, Remove) for whoever may change it (editable: their ids). help: the how-to under "No documents yet".
export function DocumentsCard({ add, help, ...props }: Props & { add: ReactNode; help: HowTo | null }) {
  const { t, sections, extras } = props;
  const [q, setQ] = useState("");
  const none = sections.every((section) => section.groups.every((g) => g.documents.length === 0));
  return (
    <section aria-labelledby="documents" className={cardClass}>
      <div className={`${cardHeaderClass} flex-wrap`}>
        <h2 id="documents" className={sectionTitleClass}>
          {t.title}
        </h2>
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
          {!none && (
            <SearchField label={t.searchShort} aria-label={t.search} value={q} onChange={(event) => setQ(event.target.value)} className="min-w-48 flex-1 sm:max-w-72" />
          )}
          {add}
        </div>
      </div>
      {none ? (
        <EmptyState text={t.none} help={help} />
      ) : (
        <ExtraFilter chips={extras.chips}>
          <Sections {...props} q={q} />
        </ExtraFilter>
      )}
    </section>
  );
}

// The sections with the documents the search (q) and the chip picked leave.
function Sections({ t, locale, base, sections, editable, categories, extras, q }: Props & { q: string }) {
  const picked = usePickedExtra();
  const query = q.trim().toLowerCase();
  const extraOf = (d: DocumentRow) => extras.marks[d.id]?.[0] ?? null;
  const matches = (d: DocumentRow) => (!query || `${d.name} ${d.note ?? ""}`.toLowerCase().includes(query)) && forShown(picked, extraOf(d));
  const shown = sections
    .map((section) => ({ ...section, groups: section.groups.map((g) => ({ ...g, documents: g.documents.filter(matches) })).filter((g) => g.documents.length > 0) }))
    .filter((section) => section.groups.length > 0);
  if (shown.length === 0) {
    return query ? <EmptyState text={t.noMatch.replace("{q}", q.trim())} /> : <ExtraNone extras={sections.flatMap((s) => s.groups.flatMap((g) => g.documents.map(extraOf)))} />;
  }
  return shown.map((section) => (
    <div key={section.key} className="flex flex-col gap-3 border-t border-rule pt-4">
      <h3 className="text-lg font-semibold">{section.title}</h3>
      {section.groups.map((g) => (
        <div key={g.key} className="flex flex-col gap-2">
          {g.href ? (
            <Link href={g.href} className="text-sm font-semibold break-words text-muted underline-offset-2 hover:underline">
              {g.title}
            </Link>
          ) : (
            <h4 className="text-sm font-semibold text-muted">{g.title}</h4>
          )}
          <DocumentList
            documents={g.documents}
            locale={locale}
            canRemove={() => false}
            labels={t}
            viewHref={(d) => `${base}?doc=${d.id}`}
            tag={(d) => extras.marks[d.id]?.[1] ?? null}
            edit={(d) =>
              editable.includes(d.id) ? (
                <DocumentEditDialog
                  label={t.edit}
                  ariaLabel={`${t.edit}: ${d.name}`}
                  buttonClassName={smallButtonClass}
                  t={t}
                  documentId={d.id}
                  name={d.name}
                  initial={{ note: d.note ?? "", category: d.category ?? "", extraId: d.extra_id ?? "" }}
                  categories={!d.contract_id && !d.maintenance_id && !d.lease_id && !d.expense_id && !d.utility_id ? categories : null}
                  extras={extras.choices[d.id]}
                />
              ) : null
            }
          />
        </div>
      ))}
    </div>
  ));
}
