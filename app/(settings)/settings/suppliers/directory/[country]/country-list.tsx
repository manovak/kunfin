"use client";

import { useState } from "react";
import { SelectBox } from "@/components/form-parts";
import { SearchField } from "@/components/search-field";
import type { Messages } from "@/lib/i18n/en";
import { filterRows, type DirectoryRow } from "@/lib/supplier-directory";
import { pillSelectClass } from "@/lib/ui";
import { CatalogTable } from "../../catalog-table";

// A country's list with its filters: a search beside Kind and Region (their choices as given, alphabetical).
export function CountryList({ t, search, rows, kinds, regions }: {
  t: Messages["manage"]["directory"];
  search: Messages["manage"]["list"];
  rows: DirectoryRow[];
  kinds: [string, string][];
  regions: [string, string][];
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [region, setRegion] = useState("");
  const shown = filterRows(rows, kind, region, query);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SearchField label={search.search} value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-0 flex-1 basis-56" />
        <label className={`${pillSelectClass} max-sm:w-full max-sm:justify-between`}>
          {t.kind}
          <SelectBox className="rounded-full" value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">{t.all}</option>
            {kinds.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectBox>
        </label>
        <label className={`${pillSelectClass} max-sm:w-full max-sm:justify-between`}>
          {t.region}
          <SelectBox className="rounded-full" value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="">{t.all}</option>
            {regions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectBox>
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted">{search.noMatch.replace("{query}", query.trim())}</p>
      ) : (
        // key: a new filter starts again at the first 25
        <CatalogTable key={`${kind}|${region}|${query}`} t={t} rows={shown} />
      )}
    </>
  );
}
