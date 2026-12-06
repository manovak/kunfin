// A supplier list's rows as the browser gets them (lib/supplier-catalog makes them on the server), and the filters
// above them: Kind, Region and the search.
import { nameMatches } from "./companies.ts";
import type { Country } from "./countries.ts";

// The kinds a list sorts its suppliers by: the bill kinds (utilities, fixed costs, insurance) plus heating. Here, not in
// lib/supplier-catalog, so the browser can use them without the lists.
export const CATALOG_KINDS = ["electricity", "gas", "water", "trash", "heating", "internet", "insurance", "hoa", "tax"] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];
export const isCatalogKind = (value: unknown): value is CatalogKind => CATALOG_KINDS.some((k) => k === value);

export type DirectoryRow = {
  catalogKey: string;
  country: Country;
  name: string;
  kinds: CatalogKind[];
  regions: string[];
  regionNames: string;
  website: string | null;
  yours: boolean;
};

// A bill picker's list (components/company-picker.tsx), made on the server (lib/supplier-catalog pickList): the
// property's country (its name), the regions the property is in, and that country's suppliers you don't have yet,
// alphabetically, each with its kind and region as a note.
export type PickRow = { catalogKey: string; name: string; kinds: CatalogKind[]; regions: string[]; note: string };
export type PickList = { country: string; regions: string[]; rows: PickRow[] };

// What a picker suggests before anything is typed: the bill's kind in the property's region, else (none there) the
// nationwide ones of that kind; at most 5. None without a kind.
export function suggestions(list: PickList, kind: CatalogKind | null): PickRow[] {
  if (!kind) return [];
  const ofKind = list.rows.filter((r) => r.kinds.includes(kind));
  const here = ofKind.filter((r) => r.regions.some((region) => list.regions.includes(region)));
  return (here.length ? here : ofKind.filter((r) => r.regions.length === 0)).slice(0, 5);
}

// The rows of one kind ("" all) in one region ("" all; a region keeps the nationwide ones) whose name holds every
// word typed.
export function filterRows(rows: DirectoryRow[], kind: string, region: string, query: string): DirectoryRow[] {
  return rows.filter(
    (r) =>
      (!kind || r.kinds.some((k) => k === kind)) && (!region || r.regions.length === 0 || r.regions.includes(region)) && nameMatches(r.name, query),
  );
}
