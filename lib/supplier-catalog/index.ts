// The country supplier lists (Settings → Suppliers → Directory): one file per country, read on the server only; the
// pages send the browser just the rows they show. A supplier added from a list keeps its catalog key ("HR:hep-elektra")
// in company.catalog_key, so the list shows it as yours.
import { isCountry, type Country } from "../countries.ts";
import { CATALOG_KINDS, type CatalogKind, type DirectoryRow, type PickList } from "../supplier-directory.ts";
import { HR } from "./hr.ts";

export { CATALOG_KINDS, type CatalogKind };

// regions: the region codes it serves; none means the whole country.
export type CatalogEntry = { key: string; name: string; kinds: CatalogKind[]; regions: string[]; website?: string };
// A property's place, as far as a list needs it.
export type Place = { postal_code: string | null; city: string | null };
// regions: code → name; regionsOf: the regions a place may be in (by its postal code, else its town).
export type Catalog = { regions: Record<string, string>; regionsOf: (place: Place) => string[]; entries: CatalogEntry[] };

export const CATALOGS: Partial<Record<Country, Catalog>> = { HR };

export const catalogKey = (country: Country, key: string) => `${country}:${key}`;

// The entry behind a catalog key, from a form or a URL: only one that is in a list.
export function findCatalogEntry(value: string): { country: Country; entry: CatalogEntry } | null {
  const [country, key, ...rest] = value.split(":");
  if (rest.length || !isCountry(country)) return null;
  const entry = CATALOGS[country]?.entries.find((e) => e.key === key);
  return entry ? { country, entry } : null;
}

// The regions your properties are in, each once, in the order found.
export function yourRegions(catalog: Catalog, places: Place[]): string[] {
  return [...new Set(places.flatMap(catalog.regionsOf))];
}

// A list's rows, alphabetically. yours: the companies you have (catalog key, else the same name); nationwide: the
// word for no region.
export function directoryRows(country: Country, companies: { name: string; catalog_key: string | null }[], nationwide: string): DirectoryRow[] {
  const catalog = CATALOGS[country];
  if (!catalog) return [];
  const keys = new Set(companies.map((c) => c.catalog_key));
  const names = new Set(companies.map((c) => c.name.trim().toLocaleLowerCase()));
  const collator = new Intl.Collator("hr");
  return catalog.entries
    .map((e) => ({
      catalogKey: catalogKey(country, e.key),
      country,
      name: e.name,
      kinds: e.kinds,
      regions: e.regions,
      regionNames: e.regions.length ? e.regions.map((r) => catalog.regions[r]).join(", ") : nationwide,
      website: e.website ?? null,
      yours: keys.has(catalogKey(country, e.key)) || names.has(e.name.trim().toLocaleLowerCase()),
    }))
    .sort((a, b) => collator.compare(a.name, b.name));
}

// A bill picker's list for a property in this country at this place (lib/supplier-directory.ts PickList); null when
// the country has no list. labels: the words for no region, the kinds and the country's name.
export function pickList(
  country: string,
  place: Place,
  companies: { name: string; catalog_key: string | null }[],
  labels: { nationwide: string; kinds: Record<CatalogKind, string>; country: string },
): PickList | null {
  const catalog = isCountry(country) ? CATALOGS[country] : undefined;
  if (!isCountry(country) || !catalog) return null;
  return {
    country: labels.country,
    regions: yourRegions(catalog, [place]),
    rows: directoryRows(country, companies, labels.nationwide)
      .filter((r) => !r.yours)
      .map((r) => ({ catalogKey: r.catalogKey, name: r.name, kinds: r.kinds, regions: r.regions, note: `${r.kinds.map((k) => labels.kinds[k]).join(", ")} · ${r.regionNames}` })),
  };
}

// The list entry a supplier of yours stands for: the one it was added from or linked to (its catalog key), else the
// one with its name (upper and lower case alike); null when none. Its website shows while the supplier has none.
export function linkedEntry(company: { name: string; catalog_key: string | null }): { country: Country; entry: CatalogEntry; catalogKey: string } | null {
  const linked = company.catalog_key ? findCatalogEntry(company.catalog_key) : null;
  if (linked && company.catalog_key) return { ...linked, catalogKey: company.catalog_key };
  const name = company.name.trim().toLocaleLowerCase();
  for (const country of Object.keys(CATALOGS).filter(isCountry)) {
    const entry = CATALOGS[country]?.entries.find((e) => e.name.trim().toLocaleLowerCase() === name);
    if (entry) return { country, entry, catalogKey: catalogKey(country, entry.key) };
  }
  return null;
}

// The choices for "From the list" in a supplier's Edit: every list's suppliers, alphabetically, as [catalog key, name];
// with more than one list, each name ends with its country's code.
export function linkOptions(): [string, string][] {
  const countries = Object.keys(CATALOGS).filter(isCountry);
  return countries
    .flatMap((country) => directoryRows(country, [], "").map((r): [string, string] => [r.catalogKey, countries.length > 1 ? `${r.name} (${country})` : r.name]))
    .sort((a, b) => a[1].localeCompare(b[1], "hr"));
}
