import { landRegisterKey } from "./land-register.ts";
import { PROPERTY_TYPES, parseProperty, type PropertyField, type PropertyType, type FieldError } from "./validate.ts";

// A property's Edit is an overview: each section has its own Change that saves on its own. This is the pure part: which
// columns a section writes and how its form is checked (the photo's Change has its own action).
// name: an extra's own name ("Parking 1"); only an extra has it.
export const SECTIONS = ["name", "what", "where", "details", "acquired", "landRegister"] as const;
export type Section = (typeof SECTIONS)[number];

// The type changes only within its kind; every other type stands alone.
const SAME_KIND: PropertyType[][] = [["apartment", "house"], ["agricultural_plot", "forest"], ["garage", "parking"]];
export const sameKindTypes = (type: PropertyType): PropertyType[] => SAME_KIND.find((group) => group.includes(type)) ?? [type];

// A berth has no land register (it is not on land). An extra (one that belongs to a main property) has its name instead
// of What and Where: its use and address follow its main property's.
const EXTRA_SECTIONS: Section[] = ["name", "details", "acquired", "landRegister"];
export const sectionsFor = (type: PropertyType, extra = false): Section[] =>
  extra ? [...EXTRA_SECTIONS] : SECTIONS.filter((s) => s !== "name" && !(type === "berth" && s === "landRegister"));

// A property row as parseProperty makes it, and an extra's name; a section writes part of one.
type PropertyRow = Extract<ReturnType<typeof parseProperty>, { ok: true }>["value"] & { name?: string };
const NAME_MAX = 100; // the database's check on property.name

// The property columns each section writes.
export const SECTION_COLUMNS: Record<Section, readonly (keyof PropertyRow)[]> = {
  name: ["name"],
  what: ["type"],
  where: ["street", "postal_code", "city", "country", "currency"],
  // land_register: a country's own building field (Sweden's LGH) is asked with the details, as the wizard asks it.
  details: ["floor", "building_floors", "living_area", "rooms", "year_built", "plot_area", "space_number", "berth_length", "berth_width", "land_register"],
  acquired: [
    "ownership", "payment", "payment_note", "purchase_year", "purchase_price_cents",
    "own_funds_cents", "loan_amount_cents", "loan_payment_cents", "loan_start", "loan_end",
  ],
  landRegister: ["cadastral_office", "cadastral_branch", "cadastral_municipality", "cadastral_parcel_number", "land_register"],
};

// The form fields each section reads; the rest of parseProperty's fields are filled with neutral values (below).
const SECTION_FIELDS: Record<Section, readonly string[]> = {
  name: ["name"],
  what: ["type"],
  where: ["street", "postalCode", "city", "country", "currency"],
  details: ["floor", "buildingFloors", "livingArea", "rooms", "yearBuilt", "plotArea", "spaceNumber", "berthLength", "berthWidth"],
  acquired: ["ownership", "payment", "paymentNote", "purchaseYear", "purchasePrice", "ownFunds", "loanAmount", "loanPayment", "loanStart", "loanEnd"],
  landRegister: ["cadastralOffice", "cadastralBranch", "cadastralMunicipality", "cadastralParcelNumber"],
};
// What a field outside the section reads as, so parseProperty's required fields of other sections raise no error.
const NEUTRAL: Record<string, string> = { street: "-", city: "-", country: "HR", type: "apartment", ownership: "rent" };

// Runs parseProperty's rules on the section's own fields only and returns just that section's columns. The History of
// use is not here: the action reads it with parseUseHistory. "what" also needs savedType (hidden), the type now saved.
// savedRegister: property.land_register as saved now (details and the land register change only the keys they send).
export function parseSection(section: Section, form: FormData, savedRegister: Record<string, string> = {}): { value: Partial<PropertyRow>; errors: Partial<Record<PropertyField, FieldError>> } {
  if (section === "name") {
    const name = String(form.get("name") ?? "").trim();
    if (!name) return { value: {}, errors: { name: "required" } };
    return name.length > NAME_MAX ? { value: {}, errors: { name: "tooLong" } } : { value: { name }, errors: {} };
  }
  const own = SECTION_FIELDS[section];
  // The land register section, and the details (a country's own building field), pass the landRegister.<key> fields.
  const register = section === "landRegister" || section === "details";
  const passes = (name: string) => own.includes(name) || (register && name.startsWith("landRegister."));
  const get = (name: string) => (passes(name) ? form.get(name) : (NEUTRAL[name] ?? null));
  const keys = () => (register ? Array.from(form.keys()) : []);
  const result = parseProperty({ get, keys });
  if (!result.ok) return { value: {}, errors: result.errors };
  const row: PropertyRow = result.value;
  const value: Partial<PropertyRow> = {};
  const copy = <K extends keyof PropertyRow>(column: K) => {
    if (column in row && column !== "land_register") value[column] = row[column];
  };
  SECTION_COLUMNS[section].forEach(copy);
  // land_register: the saved keys with only those the form sent changed (filled: set, emptied: removed), so the details
  // and the land register, or two people, never overwrite each other's keys. Left alone when none was sent.
  const sent = [...new Set(Array.from(form.keys()).flatMap((name) => landRegisterKey(name) ?? []))];
  if (register && sent.length > 0) {
    const merged = { ...savedRegister };
    for (const key of sent) {
      if (row.land_register[key]) merged[key] = row.land_register[key];
      else delete merged[key];
    }
    value.land_register = merged;
  }
  if (section === "what") {
    const saved = PROPERTY_TYPES.find((t) => t === form.get("savedType"));
    const allowed = saved ? sameKindTypes(saved) : [];
    if (!allowed.some((t) => t === value.type)) return { value: {}, errors: { type: "required" } };
  }
  return { value, errors: {} };
}
