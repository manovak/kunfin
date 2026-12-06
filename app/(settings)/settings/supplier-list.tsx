"use client";

import { useState } from "react";
import { SearchField } from "@/components/search-field";
import { nameMatches, websiteLabel, type CompanyCategory } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass, capsLabelClass, cardClass, directoryRowClass, secondaryButtonClass, sectionTitleClass, smallButtonClass, tagClass, textLinkClass } from "@/lib/ui";
import { CompanyDialog } from "./company-form";
import { PlusIcon } from "@/components/icons";

type T = Messages["manage"];
const PAGE = 25; // suppliers shown before "Show N more"
// website: its own. list, catalogKey, listWebsite: the list entry it stands for (its country, key and website), if any.
// used: how many records use it ("Used 3 times", made on the server, where the language's plurals are known).
export type SupplierRow = {
  id: string;
  name: string;
  category: string;
  website: string | null;
  list: string | null;
  catalogKey: string | null;
  listWebsite: string | null;
  uses: number;
  used: string;
};

// Settings → Suppliers or Maintenance companies: your companies of one group, alphabetically, found as you type; each
// with how often it is used, its website (its own, else its list entry's; a link, in a new tab) and Edit; + Add beside
// the search. links: the list entries a supplier's Edit can link it to (Suppliers only).
// canChange: an owner of any company (an editor only adds; the database lets only owners change or remove a supplier).
export function SupplierList({ t, rows, category, links, canChange = true }: { t: T; rows: SupplierRow[]; category: CompanyCategory; links?: [string, string][]; canChange?: boolean }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const found = query.trim() ? rows.filter((r) => nameMatches(r.name, query)) : rows;
  // 25 at a time, as a country's list; a search shows every match.
  const shown = query.trim() ? found : found.slice(0, limit);
  const texts = category === "maintenance" ? { ...t, addCompany: t.addMaintenance } : t;
  return (
    <section aria-labelledby="supplier-list" className={`${cardClass} max-w-5xl gap-1`}>
      <h2 id="supplier-list" className={sectionTitleClass}>
        {category === "maintenance" ? t.list.maintenance : t.list.suppliers} · {rows.length}
      </h2>
      <div className="flex flex-wrap items-center gap-2 pt-2 pb-1">
        <SearchField label={t.list.search} value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-0 flex-1 basis-56" />
        <CompanyDialog
          label={
            <>
              <PlusIcon />
              {texts.addCompany}
            </>
          }
          buttonClassName={`${buttonClass} inline-flex items-center gap-2`} t={texts} category={category} />
      </div>
      {rows.length === 0 && <p className="pt-2 text-sm text-muted">{category === "maintenance" ? t.list.noneMaintenance : t.list.noneSuppliers}</p>}
      {rows.length > 0 && found.length === 0 && <p className="pt-2 text-sm text-muted">{t.list.noMatch.replace("{query}", query.trim())}</p>}
      {/* The same table as a country's list in the Directory: a table from sm, cards on a phone. */}
      <div className="flex flex-col">
      {shown.length > 0 && (
        <div aria-hidden="true" className={`${directoryRowClass} ${capsLabelClass} max-sm:hidden`}>
          <span className="col-span-6">{category === "maintenance" ? t.list.columns.company : t.list.columns.supplier}</span>
          <span className="col-span-2">{t.list.columns.used}</span>
          <span className="col-span-2">{t.list.columns.website}</span>
        </div>
      )}
      <ul>
        {shown.map((row) => (
          // On a phone the name and its Edit share the first line; how often it is used and its website go under them.
          <li key={row.id} className={`${directoryRowClass} max-sm:flex-row max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3`}>
            <span className="col-span-6 flex flex-wrap items-center gap-2 max-sm:min-w-0 max-sm:flex-1">
              <span className="font-semibold break-words">{row.name}</span>
              {row.list && <span className={tagClass}>{t.directory.fromList.replace("{country}", row.list)}</span>}
            </span>
            <span className="col-span-2 text-sm text-muted max-sm:order-1 max-sm:basis-full">{row.uses ? row.used : t.list.notUsed}</span>
            <span className="col-span-2 text-sm max-sm:order-2 max-sm:basis-full">
              {(row.website ?? row.listWebsite) ? (
                <a href={row.website ?? row.listWebsite ?? ""} target="_blank" rel="noopener noreferrer" className={textLinkClass}>
                  {websiteLabel(row.website ?? row.listWebsite ?? "")} ↗
                </a>
              ) : (
                <span className="text-muted max-sm:hidden">—</span>
              )}
            </span>
            {/* As wide as the Directory's + Add, so the two tables line up. */}
            <span className="col-span-2 sm:flex sm:w-20 sm:justify-center sm:justify-self-end">
              {canChange && <CompanyDialog label={t.edit} buttonClassName={smallButtonClass} t={texts} company={row} uses={row.uses} links={links} />}
            </span>
          </li>
        ))}
      </ul>
      </div>
      {!query.trim() && found.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + PAGE)} className={`${secondaryButtonClass} mt-3`}>
          {t.directory.showMore.replace("{count}", String(Math.min(PAGE, found.length - limit)))}
        </button>
      )}
    </section>
  );
}
