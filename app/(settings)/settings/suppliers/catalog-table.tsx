"use client";

import { useState, useTransition } from "react";
import { CheckIcon, PlusIcon } from "@/components/icons";
import { websiteLabel } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import type { DirectoryRow } from "@/lib/supplier-directory";
import { capsLabelClass, countryCodeClass, directoryRowClass, errorTextClass, okTextClass, secondaryButtonClass, smallButtonClass, textLinkClass } from "@/lib/ui";
import { addFromCatalog } from "../actions";

type T = Messages["manage"]["directory"];
const PAGE = 25;

// A country's suppliers (or the Directory's search across countries: showCountry puts each one's code before its name):
// a table from sm, cards on a phone; 25 at a time. + Add makes it one of your suppliers; ✓ Yours once it is.
export function CatalogTable({ t, rows, showCountry = false }: { t: T; rows: DirectoryRow[]; showCountry?: boolean }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <div className="flex flex-col">
      <div aria-hidden="true" className={`${directoryRowClass} ${capsLabelClass} max-sm:hidden`}>
        <span className="col-span-4">{t.columns.supplier}</span>
        <span className="col-span-2">{t.columns.kind}</span>
        <span className="col-span-2">{t.columns.region}</span>
        <span className="col-span-2">{t.columns.website}</span>
      </div>
      <ul>
        {rows.slice(0, shown).map((row) => (
          <li key={row.catalogKey} className={directoryRowClass}>
            <span className="col-span-4 flex items-center gap-2 font-semibold break-words">
              {showCountry && <span className={countryCodeClass}>{row.country}</span>}
              {row.name}
            </span>
            {/* On a phone one line, "kind · region"; from sm two columns (contents). */}
            <span className="flex flex-wrap gap-x-1.5 text-sm text-muted sm:contents">
              <span className="col-span-2">{row.kinds.map((k) => t.kinds[k]).join(", ")}</span>
              <span aria-hidden="true" className="sm:hidden">
                ·
              </span>
              <span className="col-span-2">{row.regionNames}</span>
            </span>
            <span className="col-span-2 text-sm">
              {row.website ? (
                <a href={row.website} target="_blank" rel="noopener noreferrer" className={textLinkClass}>
                  {websiteLabel(row.website)} ↗
                </a>
              ) : (
                <span className="text-muted max-sm:hidden">—</span>
              )}
            </span>
            {/* As wide as + Add, so ✓ Yours sits centred under the buttons. */}
            <span className="col-span-2 sm:flex sm:w-20 sm:justify-center sm:justify-self-end">
              {row.yours ? <span className={`${okTextClass} inline-flex items-center gap-1.5`}>
                  <CheckIcon />
                  {t.yours}
                </span> : <AddButton t={t} catalogKey={row.catalogKey} name={row.name} />}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className={`${secondaryButtonClass} mt-2 self-start`}>
          {t.showMore.replace("{count}", String(Math.min(PAGE, rows.length - shown)))}
        </button>
      )}
    </div>
  );
}

// + Add: the server adds it and refreshes the page, which then shows ✓ Yours.
function AddButton({ t, catalogKey, name }: { t: T; catalogKey: string; name: string }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const add = () =>
    start(async () => {
      setFailed(!(await addFromCatalog(catalogKey)).company);
    });
  return (
    <span className="flex flex-col gap-1 sm:items-center">
      <button type="button" onClick={add} disabled={pending} aria-label={`${t.add}: ${name}`} className={`${smallButtonClass} inline-flex items-center gap-1.5 whitespace-nowrap`}>
        <PlusIcon />
        {t.add}
      </button>
      {failed && (
        <span role="alert" className={errorTextClass}>
          {t.addFailed}
        </span>
      )}
    </span>
  );
}
