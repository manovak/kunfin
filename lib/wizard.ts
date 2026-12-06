// The Add property wizard's starting cards: what each one means for the type, the use and the steps that follow.
import type { PropertyType } from "./validate.ts";
import { usesFor, type Use } from "./uses.ts";
import { EXTRA_KINDS, extraNumbers, parseExtras, type ExtraCount, type ExtraKind } from "./extras.ts";
import { buildingFieldOf, landRegisterKey } from "./land-register.ts";

export const STARTS = ["our_home", "rent_out", "holiday_rental", "holiday_home", "business", "building_plot", "land_or_forest", "garage_or_parking", "storage", "berth"] as const;
export type Start = (typeof STARTS)[number];

const TYPES: Record<Start, PropertyType[]> = {
  our_home: ["apartment", "house"],
  rent_out: ["apartment", "house"],
  holiday_rental: ["apartment", "house"],
  holiday_home: ["apartment", "house"],
  business: ["business"],
  building_plot: ["building_plot"],
  land_or_forest: ["agricultural_plot", "forest"],
  garage_or_parking: ["garage", "parking"],
  storage: ["storage"],
  berth: ["berth"],
};
export const typesFor = (start: Start): PropertyType[] => [...TYPES[start]];

// The use a card chooses. Cards without one are the owners' own use.
const CARD_USE: Partial<Record<Start, Use>> = {
  rent_out: "long_term",
  holiday_rental: "short_term",
  our_home: "primary_home",
  holiday_home: "holiday_home",
};
export const defaultUse = (start: Start): Use => CARD_USE[start] ?? "own_use";

// A card that chose its use offers only that use; the others offer every use their type allows.
export const usesOffered = (start: Start, type: PropertyType): Use[] => {
  const use = CARD_USE[start];
  return use ? [use] : [...usesFor(type)];
};

// Whether the wizard asks who owns the property (a rental is owned by the owners, so it doesn't ask).
const ASKS_OWNERSHIP: Record<Start, boolean> = {
  our_home: true,
  rent_out: false,
  holiday_rental: false,
  holiday_home: true,
  business: true,
  building_plot: false,
  land_or_forest: false,
  garage_or_parking: true,
  storage: true,
  berth: true,
};
export const asksOwnership = (start: Start): boolean => ASKS_OWNERSHIP[start];

// The cards of a main property (an apartment, house or business space), which can have extras (lib/extras.ts), and the
// cards that can be one: "On its own" or "Belongs to a property".
const MAIN_STARTS = new Set<Start>(["our_home", "rent_out", "holiday_rental", "holiday_home", "business"]);
export const offersBelongs = (start: Start): boolean => start === "garage_or_parking" || start === "storage";
export const MAIN_TYPES: readonly PropertyType[] = ["apartment", "house", "business"];
export const isMainType = (type: string): boolean => MAIN_TYPES.some((main) => main === type);

// The wizard's steps, the same for every card: what it is, where, then Check and add.
export type StepKey = "what" | "where" | "check";
export const STEPS: readonly StepKey[] = ["what", "where", "check"];
// The optional parts, now or later: Check and add lists them after What and Where (in the Edit's order), each opening its
// fields over the check. A main property's cards also have its extras; one that belongs to a property (belongs) has none
// (it asks its kind, how many and own or rent on the second step).
export type Part = "details" | "acquired" | "extras" | "register";
export type View = StepKey | Part; // what the wizard shows: a step, or a part opened from the check
export const isPart = (view: View): view is Part => view === "details" || view === "acquired" || view === "extras" || view === "register";
export const partsFor = (start: Start | null, belongs = false): Part[] =>
  start === null || (belongs && offersBelongs(start)) ? [] : MAIN_STARTS.has(start) ? ["details", "acquired", "extras", "register"] : ["details", "acquired", "register"];

// What asks each field: the second step its kind, use, ownership, address and main property; the extras part an extra's
// count, own or rent, rent and since; the land register part the cadastre and a country's reference (not a building
// field, such as Sweden's LGH, which is a detail); How you got it the purchase and loan; the details part the rest. A
// field refused by the server opens what asks it.
const WHERE_FIELDS = new Set(["type", "use", "ownership", "street", "postalCode", "city", "country", "currency", "mainId"]);
const ACQUIRED_FIELDS = new Set(["payment", "paymentNote", "purchaseYear", "purchasePrice", "ownFunds", "loanAmount", "loanPayment", "loanStart", "loanEnd"]);
const EXTRA_FIELD = new RegExp(`^(${EXTRA_KINDS.join("|")})(Count|Ownership|Rent|Since)$`);
export const viewOfField = (field: string): View => {
  if (WHERE_FIELDS.has(field)) return "where";
  if (EXTRA_FIELD.test(field)) return "extras";
  if (ACQUIRED_FIELDS.has(field)) return "acquired";
  const key = landRegisterKey(field);
  return field.startsWith("cadastral") || (key !== null && !buildingFieldOf(key)) ? "register" : "details";
};
const ORDER: View[] = ["where", "details", "acquired", "extras", "register"];
// What to open for these refused fields (in the check's order); null when there are none. One asked by a part the
// wizard doesn't have (an extra's rent, for one that belongs to a property) is the second step's.
export const firstErrorView = (fields: string[], parts: Part[] = ["details", "acquired", "extras", "register"]): View | null => {
  const asked = fields.map((field) => viewOfField(field)).map((view) => (view === "where" || parts.some((p) => p === view) ? view : "where"));
  return ORDER.find((view) => asked.includes(view)) ?? null;
};

// What a step or part still needs before Next or Save (by field name; the first step has none, its card is the answer):
// the kind, street and city on the second (for one that belongs to a property: its kind and the property, and its rent
// when rented); a rented kind's rent and since in the extras part.
export const missingOn = (view: View, values: Record<string, string>): string[] => {
  const blank = (name: string) => !values[name]?.trim();
  const rentGaps = (kinds: readonly ExtraKind[]) =>
    Object.entries(parseExtras((name) => values[name], kinds).errors).flatMap(([name, error]) => (error === "required" ? [name] : []));
  if (view === "extras") return rentGaps(EXTRA_KINDS);
  if (view !== "where") return [];
  if (values.belongs !== "main") return ["type", "street", "city"].filter(blank);
  const kind = EXTRA_KINDS.find((k) => k === values.type);
  return [...["type", "mainId"].filter(blank), ...(kind ? rentGaps([kind]) : [])];
};

// A property one can belong to, as "Belongs to a property" offers it: its currency is the extra's rent's, and new
// extras are numbered on from the ones it has (extraNames' from).
export type MainChoice = { id: string; street: string; currency: string; extras: ExtraCount };
// The company's apartments, houses and business spaces not archived (its main properties: lib/properties.ts lists no
// extras), by street, each with the highest number of each kind of extra it has (extraNumbers; extras: listExtras,
// archived ones too; words: lib/i18n EXTRA_WORDS).
export const mainChoices = (
  properties: { id: string; street: string; type: string; currency: string; archived_at: string | null }[],
  extras: { main_property_id: string | null; type: string; name: string | null }[],
  words: Record<ExtraKind, string>[],
): MainChoice[] =>
  properties
    .filter((p) => !p.archived_at && isMainType(p.type))
    .map(({ id, street, currency }) => ({ id, street, currency, extras: extraNumbers(extras.filter((e) => e.main_property_id === id), words) }))
    .sort((a, b) => a.street.localeCompare(b.street));
