// Each country's land-register (cadastre) fields, in one place with their labels in English and Croatian. Croatia's
// four live in property columns of their own; any other country's fields are kept in property.land_register under
// their key ("landRegister.<key>" in the form), so adding a country is adding its list here, without a migration.
// A country without its own list gets one free-text reference. A country's own building field (Sweden's LGH) is
// defined here too, further down.
import type { Country } from "./countries.ts";

type Labels = { en: string; hr: string };
export type LandRegisterField = { name: string; labels: Labels };

const CROATIA: LandRegisterField[] = [
  { name: "cadastralOffice", labels: { en: "Regional cadastral office", hr: "Područni ured za katastar" } },
  { name: "cadastralBranch", labels: { en: "Department / branch office", hr: "Odjel / Ispostava" } },
  { name: "cadastralMunicipality", labels: { en: "Cadastral municipality", hr: "Katastarska općina" } },
  { name: "cadastralParcelNumber", labels: { en: "Cadastral parcel number", hr: "Broj katastarske čestice" } },
];

const FIELDS: Partial<Record<Country, LandRegisterField[]>> = { HR: CROATIA };

const OTHER: LandRegisterField[] = [{ name: "landRegister.reference", labels: { en: "Land register reference", hr: "Zemljišnoknjižna oznaka" } }];

export const landRegisterFields = (country: Country): LandRegisterField[] => FIELDS[country] ?? OTHER;

// Each country's own building field (backlog, 7.11.2026): with a building's details (the wizard and the Edit's details; none
// for a country without one) and as a tag beside the street. Kept in property.land_register like the
// fields above, so adding one is adding it here. shows: for which type and ownership it applies (else hidden, a saved
// value kept); pattern: what it must look like, invalid its error; hint: an example; tag: the street's tag.
export type BuildingField = LandRegisterField & {
  hint: Labels;
  pattern: RegExp;
  invalid: Labels;
  tag: string;
  shows: (type: string, ownership: string) => boolean;
};

const BUILDING_FIELDS: Partial<Record<Country, BuildingField[]>> = {
  // Sweden's apartment number (lägenhetsnummer), for an apartment or a home the owners rent.
  SE: [
    {
      name: "landRegister.lgh",
      labels: { en: "Lägenhet (LGH)", hr: "Lägenhet (LGH)" },
      hint: { en: "e.g. 1203", hr: "npr. 1203" },
      pattern: /^\d{4}$/,
      invalid: { en: "Enter the apartment number as 4 digits, e.g. 1203.", hr: "Upiši broj stana kao 4 znamenke, npr. 1203." },
      tag: "LGH {value}",
      shows: (type, ownership) => type === "apartment" || ownership === "rent",
    },
  ],
};

export const buildingFields = (country: Country): BuildingField[] => BUILDING_FIELDS[country] ?? [];

// A field kept in property.land_register (not a column of its own): its key there. Only the keys of the fields above,
// so nothing else sent with the form is saved.
const PREFIX = "landRegister.";
const ALL = [...Object.values(FIELDS).flatMap((list) => list ?? []), ...OTHER, ...Object.values(BUILDING_FIELDS).flatMap((list) => list ?? [])];
const KEYS = new Set(ALL.flatMap((f) => (f.name.startsWith(PREFIX) ? [f.name.slice(PREFIX.length)] : [])));

// The building field kept under this key, if it is one (its pattern is checked when the property is saved).
export const buildingFieldOf = (key: string): BuildingField | undefined =>
  Object.values(BUILDING_FIELDS)
    .flatMap((list) => list ?? [])
    .find((f) => f.name === `${PREFIX}${key}`);

// The tags beside the street: each of its country's building fields that applies to it and is filled in ("LGH 1203").
export const streetTags = (country: Country, type: string, ownership: string, saved: Record<string, string>): string[] =>
  buildingFields(country).flatMap((f) => {
    const value = saved[f.name.slice(PREFIX.length)];
    return value && f.shows(type, ownership) ? [f.tag.replace("{value}", value)] : [];
  });
export const landRegisterKey = (name: string): string | null => {
  const key = name.startsWith(PREFIX) ? name.slice(PREFIX.length) : null;
  return key !== null && KEYS.has(key) ? key : null;
};
