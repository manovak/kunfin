"use client";

import { useState, type ReactNode } from "react";
import { PropertyTypeIcon } from "@/components/property-type-icon";
import { SearchField } from "@/components/search-field";
import { nameMatches } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { KIND_ORDER, kindCounts } from "@/lib/property-kinds";
import { capsLabelClass, directoryRowClass, errorTextClass, filterChipClass, propertyUseTagClass } from "@/lib/ui";
import { kindOfType, type TypeKind } from "@/lib/validate";

// A property as the table shows it (made on the server): its address, type, use and extras' names ("" for none), and actions (its Edit, or an
// archived one's Open, Restore and Delete), built there so the server actions stay where they are.
export type PropertyTableRow = {
  id: string;
  street: string;
  place: string;
  type: string;
  typeName: string;
  useName: string;
  status: "rented" | "home" | "empty";
  extras: string;
  error?: string; // a refused Delete, shown on its row
  archived: boolean;
  find: string;
  actions: ReactNode;
};

type Pick = "all" | "archived" | TypeKind;

// The company's properties: kind chips (when there are 2 or more kinds, or an archived one), a search from `searchFrom`
// active properties, then a table from sm and cards on a phone. empty: shown when the picked chip has no rows.
export function PropertyTable({ t, rows, searchFrom, empty, showCount }: { t: Messages["settings"]["propertyList"]; rows: PropertyTableRow[]; searchFrom: number; empty: ReactNode; showCount: boolean }) {
  const [pick, setPick] = useState<Pick>("all");
  const [query, setQuery] = useState("");
  const active = rows.filter((r) => !r.archived);
  const archivedCount = rows.length - active.length;
  const counts = kindCounts(active.map((r) => r.type));
  const kinds = KIND_ORDER.filter((k) => counts[k]);
  const showChips = kinds.length > 1 || archivedCount > 0;
  const searching = active.length >= searchFrom;
  const current: Pick = pick === "archived" ? (archivedCount > 0 ? pick : "all") : pick === "all" || counts[pick] ? pick : "all"; // a chip that has emptied falls back to All
  const inPick = rows.filter((r) => (current === "archived" ? r.archived : !r.archived && (current === "all" || kindOfType(r.type) === current)));
  const q = searching ? query.trim() : ""; // a hidden search box filters nothing
  const shown = q ? inPick.filter((r) => nameMatches(r.find, q)) : inPick;
  const chip = (key: Pick, label: string, n: number) => (
    <button key={key} type="button" aria-pressed={current === key} onClick={() => setPick(key)} className={filterChipClass(current === key)}>
      {label} · {n}
    </button>
  );
  return (
    <div className="flex flex-col gap-3">
      {showChips && (
        <div role="group" aria-label={t.filter} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible">
          {chip("all", t.all, active.length)}
          {kinds.length > 1 && kinds.map((k) => chip(k, t.kinds[k], counts[k] ?? 0))}
          {archivedCount > 0 && chip("archived", t.archived, archivedCount)}
        </div>
      )}
      {showCount && current !== "archived" && <h2 className={capsLabelClass}>{t.active.replace("{n}", String(active.length))}</h2>}
      {searching && (
        <SearchField label={t.search.replace("{n}", String(active.length))} value={query} onChange={(event) => setQuery(event.target.value)} />
      )}
      {inPick.length === 0 && empty}
      {inPick.length > 0 && shown.length === 0 && <p className="text-sm text-muted">{t.noMatch.replace("{query}", q)}</p>}
      {shown.length > 0 && (
        <div className="flex flex-col">
          <div aria-hidden="true" className={`${directoryRowClass} ${capsLabelClass} max-sm:hidden`}>
            <span className="col-span-3">{t.columns.property}</span>
            <span className="col-span-2">{t.columns.kind}</span>
            <span className="col-span-3">{t.columns.use}</span>
            <span className="col-span-2 whitespace-nowrap">{t.columns.extras}</span>
          </div>
          <ul>
            {shown.map((r) => (
              // On a phone the address and its actions share the first line; "kind · use" goes under them, then its extras.
              <li key={r.id} className={`${directoryRowClass} max-sm:flex-row max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3`}>
                <div className="col-span-3 min-w-0 max-sm:grow max-sm:basis-40">
                  <p className="font-medium wrap-anywhere">{r.street}</p>
                  <p className="text-sm wrap-anywhere text-muted">{r.place}</p>
                </div>
                <span className="col-span-2 flex min-w-0 items-center gap-2 text-sm max-sm:order-1 max-sm:basis-full">
                  <PropertyTypeIcon type={r.type} className="size-5 shrink-0 text-muted" />
                  {r.typeName}
                  <span aria-hidden="true" className="text-muted sm:hidden">
                    ·
                  </span>
                  <span className={`${propertyUseTagClass(r.status)} sm:hidden`}>{r.useName}</span>
                </span>
                <span className="col-span-3 max-sm:hidden">
                  <span className={`${propertyUseTagClass(r.status)} whitespace-nowrap`}>{r.useName}</span>
                </span>
                {/* "—" in the table; on a phone only when it has extras, named. */}
                <p className={`col-span-2 min-w-0 text-sm wrap-anywhere max-sm:order-2 max-sm:basis-full ${r.extras ? "" : "text-muted max-sm:hidden"}`}>
                  <span className="sm:hidden">{t.extrasLine.replace("{names}", r.extras)}</span>
                  <span className="max-sm:hidden">{r.extras || "—"}</span>
                </p>
                <div className="col-span-2 flex flex-wrap gap-2 sm:justify-end">{r.actions}</div>
                {r.error && (
                  <p role="alert" className={`${errorTextClass} col-span-12 max-sm:order-3 max-sm:basis-full`}>
                    {r.error}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
