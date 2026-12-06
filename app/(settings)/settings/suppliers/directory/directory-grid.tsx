"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRightIcon } from "@/components/icons";
import { SearchField } from "@/components/search-field";
import { nameMatches } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { filterRows, type DirectoryRow } from "@/lib/supplier-directory";
import { capsLabelClass, cardClass, countryCodeClass, countryTileClass, secondaryButtonClass } from "@/lib/ui";
import { CatalogTable } from "../catalog-table";

type T = Messages["manage"]["directory"];
// mine: one of your properties is there; line: its counts or "No list yet"; href: its page, when it has a list.
export type CountryTile = { code: string; name: string; mine: boolean; line: string; href: string | null };
const SHOWN = 18;

// The Directory: a search over a grid of countries (yours first); 18 shown until Show all or a search. From 3 letters
// the search also finds suppliers in every list, under the countries.
export function DirectoryGrid({ t, tiles, rows }: { t: T; tiles: CountryTile[]; rows: DirectoryRow[] }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const typed = query.trim();
  const found = typed ? tiles.filter((c) => nameMatches(c.name, typed) || c.code.toLowerCase() === typed.toLowerCase()) : tiles;
  const shown = all || typed ? found : found.slice(0, SHOWN);
  const suppliers = typed.length >= 3 ? filterRows(rows, "", "", typed) : [];
  const groups = [
    { key: "mine", title: t.yourCountries, tiles: shown.filter((c) => c.mine) },
    { key: "other", title: t.otherCountries, tiles: shown.filter((c) => !c.mine) },
  ];
  return (
    <section aria-label={t.tabs.directory} className={`${cardClass} max-w-5xl gap-4`}>
      <SearchField label={t.search} value={query} onChange={(event) => setQuery(event.target.value)} className="max-w-md" />
      {groups.map(
        (g) =>
          g.tiles.length > 0 && (
            <div key={g.key} className="flex flex-col gap-2">
              <h2 className={capsLabelClass}>{g.title}</h2>
              <ul className="grid gap-2 md:grid-cols-3">
                {g.tiles.map((c) => (
                  <li key={c.code}>
                    <Tile tile={c} />
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
      {!all && !typed && found.length > SHOWN && (
        <button type="button" onClick={() => setAll(true)} className={`${secondaryButtonClass} self-start`}>
          {t.showAll.replace("{count}", String(found.length))}
        </button>
      )}
      {suppliers.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className={capsLabelClass}>{t.suppliersFound}</h2>
          <CatalogTable t={t} rows={suppliers} showCountry />
        </div>
      )}
    </section>
  );
}

// A country: its code, name and counts; a link to its list, or plain while it has none.
function Tile({ tile }: { tile: CountryTile }) {
  const inside = (
    <>
      <span className={countryCodeClass}>{tile.code}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{tile.name}</span>
        <span className="text-sm text-muted">{tile.line}</span>
      </span>
    </>
  );
  return tile.href ? (
    <Link href={tile.href} className={countryTileClass}>
      {inside}
      <span className="text-faint">
        <ChevronRightIcon />
      </span>
    </Link>
  ) : (
    <div className={`${countryTileClass} cursor-default hover:bg-surface-2`}>{inside}</div>
  );
}
