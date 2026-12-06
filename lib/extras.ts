// Extras (docs/property-types-extras.md §4): a garage, parking spot or storage that belongs to a main property. Its link
// history is public.property_link, each entry running until the next, as property_use; property.main_property_id
// holds the latest entry's main (kept by the database).
import type { Messages } from "./i18n/en.ts";
import { formatDate, formatMoneyWhole, plural, todayIso, type Locale } from "./i18n/locale.ts";
import { addMonths, costStartMonths, inForce } from "./lease-rules.ts";
import type { UsePeriod } from "./uses.ts";
import { EXTRA_TYPES, isIsoDate, parseCents, type FieldError } from "./validate.ts";

export type ExtraLink = { main_property_id: string | null; valid_from: string };

// The main property an extra belonged to on a day: the latest entry on or before it; null before its first entry, and
// once the latest has no main (unlinked).
export function currentMain(links: ExtraLink[], date: string): string | null {
  const before = links.filter((link) => link.valid_from <= date).sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  return before.at(-1)?.main_property_id ?? null;
}

// The day of an Unlink, a Sold or a Link one you have: today at the latest (property.main_property_id follows the
// latest entry, so a later day would act at once) and after the extra's latest link entry (each entry runs until the
// next). The database refuses the same (KU010 and KU008). today: the company's.
export function linkDateError(links: ExtraLink[], on: string, today: string): FieldError | null {
  if (!on) return "required";
  if (!isIsoDate(on)) return "invalidDate";
  if (on > today) return "inFuture";
  return links.some((link) => link.valid_from >= on) ? "notAfterLink" : null;
}

// Why Link one you have doesn't offer a garage, parking spot or storage: it is already linked, archived, in another
// company than the main property, or has a lease or a Housing rental agreement running today or later (the database:
// KU009; listLeaseEnds gives both).
export type LinkBlock = "linked" | "archived" | "otherCompany" | "lease";
type LinkProperty = { id: string; type: string; organization_id: string; main_property_id: string | null; archived_at: string | null };
type LinkLease = { property_id: string; end_date: string | null; cancelled_at: string | null };

// Link one you have (the main property's Extras window): the company's garages, parking spots and storage, each with
// why it is left out (null: offered). An ended lease doesn't stop it; the date then must be after the lease's end
// (the database: KU009). properties: the company's, main properties and extras; leases: theirs.
export function linkCandidates<P extends LinkProperty>(properties: P[], leases: LinkLease[], mainId: string, today: string): { property: P; reason: LinkBlock | null }[] {
  const company = properties.find((p) => p.id === mainId)?.organization_id;
  const leased = new Set(leases.filter((l) => !l.cancelled_at && (l.end_date === null || l.end_date >= today)).map((l) => l.property_id));
  return properties
    .filter((p) => EXTRA_TYPES.some((type) => type === p.type))
    .map((property) => ({
      property,
      reason: property.main_property_id ? "linked" : property.archived_at ? "archived" : property.organization_id !== company ? "otherCompany" : leased.has(property.id) ? "lease" : null,
    }));
}

// Link one you have's list: only garages, parking spots and storage on their own (never another property's extra nor
// an archived one): those it can link first, its street under the name, then those with a lease running now or later,
// muted with why. tp: messages.property.
export type LinkChoice = { id: string; name: string; line: string; offered: boolean };
export function linkChoices(properties: (LinkProperty & { name: string | null; street: string })[], leases: LinkLease[], mainId: string, today: string, tp: Messages["property"]): LinkChoice[] {
  return linkCandidates(properties, leases, mainId, today)
    .filter(({ reason }) => reason === null || reason === "lease")
    .map(({ property, reason }) => ({
      id: property.id,
      name: extraName(property, tp.types),
      line: reason ? tp.extras.why.lease : property.street,
      offered: reason === null,
    }))
    .sort((a, b) => Number(b.offered) - Number(a.offered));
}

// An extra's ways out at the foot of its Edit: Sold for one the owners own, Stopped renting for one they rent.
export const endKind = (extra: { ownership: string | null }) => (extra.ownership === "rent" ? "stoppedRenting" : "sold");

// A main property's extras sold or no longer rented (archived, still linked: their past is its), by name, as muted
// rows under its extras, each with its id: "Parking 2 · Sold on 12.03.2026 for €8,000", "Garage · Stopped renting on 12.03.2026".
type EndedExtra = { id: string; main_property_id: string | null; name: string | null; type: string; ownership: string | null; currency: string; sold_on: string | null; sale_price_cents: number | null };
export function endedLines(extras: EndedExtra[], mainId: string, tp: Messages["property"], locale: Locale): [string, string][] {
  return extrasOf(extras, mainId).flatMap((extra) => {
    if (!extra.sold_on) return [];
    const date = formatDate(locale, extra.sold_on);
    const price = endKind(extra) === "sold" && extra.sale_price_cents !== null ? formatMoneyWhole(locale, extra.sale_price_cents, extra.currency) : null;
    const ended = price ? tp.extras.ended.soldFor.replace("{amount}", price) : tp.extras.ended[endKind(extra)];
    return [[extra.id, `${extraName(extra, tp.types)} · ${ended.replace("{date}", date)}`]];
  });
}

// A main property's extras now: garages, then parking spots, then storage (28.11.2026), each kind by name with numbers
// in order ("Parking 2" before "Parking 10").
export function extrasOf<T extends { id: string; main_property_id: string | null; name?: string | null; type?: string | null }>(properties: T[], mainId: string): T[] {
  const rank = EXTRA_KINDS.map(String);
  const kind = (p: T) => (rank.includes(p.type ?? "") ? rank.indexOf(p.type ?? "") : rank.length); // an unknown type last
  return properties
    .filter((property) => property.main_property_id === mainId)
    .sort((a, b) => kind(a) - kind(b) || (a.name ?? "").localeCompare(b.name ?? "", "en", { numeric: true }));
}

// An extra's name; one without (the app always gives one) goes by its type's. types: messages.property.types.
export const extraName = (extra: { name: string | null; type: string }, types: Record<string, string>): string => extra.name ?? types[extra.type] ?? extra.type;

// "With Parking 1, Parking 2" (with: messages.lease.withExtras), under a lease's terms; null without extras.
export const withExtras = (names: string[], withText: string): string | null => (names.length > 0 ? withText.replace("{names}", names.join(", ")) : null);

type CostAmount = { valid_from: string; amount_cents: number; frequency: string; currency: string };
// A rented extra's rental agreement (lib/housing.ts, marked with it on its main property): its end and rent over time.
type ExtraAgreement = { extra_id: string | null; end_date: string | null; currency: string; home_rent: { valid_from: string; amount_cents: number }[] };

// A rented extra's rent today: its running agreement's rent in force (monthly), none once it has ended.
export function extraRent(agreements: ExtraAgreement[], extraId: string, today: string): CostAmount | null {
  const agreement = agreements.find((a) => a.extra_id === extraId && (a.end_date === null || a.end_date >= today));
  const rent = agreement && inForce(agreement.home_rent, today);
  return rent ? { valid_from: rent.valid_from, amount_cents: rent.amount_cents, frequency: "monthly", currency: agreement.currency } : null;
}

// The muted line under an extra's name (the Overview's Extras card, the Edit's Extras window): its type and how the
// owners have it: "Parking spot · owned since 2021", "Garage · rented, €60 a month". per: messages.costs.per.
export function extraLine(
  tp: Messages["property"],
  locale: Locale,
  extra: { type: string; ownership: string | null; purchase_year: number | null },
  rent: CostAmount | null,
  per: Record<string, string>,
): string {
  const type = tp.types[extra.type as keyof typeof tp.types] ?? extra.type;
  const money = rent && formatMoneyWhole(locale, rent.amount_cents, rent.currency);
  const held =
    extra.ownership === "rent"
      ? !money
        ? tp.wizard.rentedOnly
        : rent.frequency === "monthly"
          ? tp.wizard.rented.replace("{amount}", money)
          : `${tp.wizard.rentedOnly}, ${money} ${per[rent.frequency] ?? ""}`.trim()
      : extra.purchase_year === null
        ? tp.extras.owned
        : tp.extras.ownedSince.replace("{year}", String(extra.purchase_year));
  return `${type} · ${held}`;
}

export type ExtraCount = { parking: number; garage: number; storage: number };

// The names extras get when added ("Parking 1", "Parking 2", "Garage", "Storage"): numbered when there are several
// of a kind. They are renamed later in their Edit. t: messages.property.extraNames. from: the highest number of each
// kind the property has already (extraNumbers): those added now are numbered on from it (a property with "Garage"
// gets "Garage 2"; one with Parking 1 and Parking 3, Parking 4).
export const NO_EXTRAS: ExtraCount = { parking: 0, garage: 0, storage: 0 };
export function extraNames(count: ExtraCount, t: Record<keyof ExtraCount, string>, from: ExtraCount = NO_EXTRAS): string[] {
  return EXTRA_KINDS.flatMap((kind) =>
    count[kind] === 1 && from[kind] === 0 ? [t[kind]] : Array.from({ length: Math.max(0, count[kind]) }, (_, i) => `${t[kind]} ${from[kind] + i + 1}`),
  );
}

// The highest number of each kind among a main property's extras (extrasOf: archived ones too, so a sold Parking 2
// never comes back), read from the names extraNames gives in any language (words: each one's extraNames): "Garage" is
// 1, "Garage 3" 3, one with no name (it goes by its type's) 1; a name of its own doesn't count.
export function extraNumbers(extras: { type: string; name: string | null }[], words: Record<keyof ExtraCount, string>[]): ExtraCount {
  const number = (kind: keyof ExtraCount, name: string | null) =>
    Math.max(0, ...words.map((w) => {
      const rest = name?.startsWith(`${w[kind]} `) ? name.slice(w[kind].length + 1) : "";
      return name === null || name === w[kind] ? 1 : /^\d+$/.test(rest) ? Number(rest) : 0;
    }));
  const of = (kind: keyof ExtraCount) => Math.max(0, ...extras.filter((e) => e.type === kind).map((e) => number(kind, e.name)));
  return { parking: of("parking"), garage: of("garage"), storage: of("storage") };
}

// The kinds of extra, by their property type, in the order the wizard asks them (its first step's: Garage or parking,
// then Storage) and extraNames names them.
export const EXTRA_KINDS = ["garage", "parking", "storage"] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];
// How many of a kind one wizard adds (a garage building is still added a few at a time).
export const MAX_EXTRAS = 20;

// What the Add property wizard asks for each kind: how many, own or rent and, rented, the rent a month (each) and since.
export type ExtraAnswer = { kind: ExtraKind; count: number; ownership: "own" | "rent"; rentCents: number | null; since: string | null };
export type ExtraField = `${ExtraKind}${"Count" | "Rent" | "Since"}`;

// The wizard's answers for these kinds (fields `${kind}Count`, `${kind}Ownership`, `${kind}Rent`, `${kind}Since`): the
// kinds with a count above 0, and what is wrong with them. A wrong rent or date is null in value, so Check and add can
// still name them. A rent's since is a month a fixed cost can start in (ten years back to two ahead of today), as on
// Bills: the rent is one.
export function parseExtras(get: (name: string) => unknown, kinds: readonly ExtraKind[], today: string = todayIso()): { value: ExtraAnswer[]; errors: Partial<Record<ExtraField, FieldError>> } {
  const value: ExtraAnswer[] = [];
  const errors: Partial<Record<ExtraField, FieldError>> = {};
  for (const kind of kinds) {
    const raw = String(get(`${kind}Count`) ?? "").trim() || "0";
    const count = /^\d{1,2}$/.test(raw) ? Number(raw) : NaN;
    if (!(count <= MAX_EXTRAS)) errors[`${kind}Count`] = "invalidNumber";
    if (!(count > 0)) continue;
    const ownership = get(`${kind}Ownership`) === "rent" ? "rent" : "own";
    let rentCents: number | null = null;
    let since: string | null = null;
    if (ownership === "rent") {
      const cents = parseCents(get(`${kind}Rent`));
      if (cents === null) errors[`${kind}Rent`] = "required";
      else if (cents === "invalid" || cents === 0) errors[`${kind}Rent`] = "invalidAmount";
      else rentCents = cents;
      const date = String(get(`${kind}Since`) ?? "").trim();
      if (!date) errors[`${kind}Since`] = "required";
      else if (!isIsoDate(date) || !costStartMonths(today).includes(addMonths(date, 0))) errors[`${kind}Since`] = "invalidDate";
      else since = date;
    }
    value.push({ kind, count, ownership, rentCents, since });
  }
  return { value, errors };
}

// The extras as create_property and add_extras take them: each named as added (extraNames), a rented one with its rent
// and since when (its rental agreement). from: the extras the property has already (extraNames).
export function extrasToSave(answers: ExtraAnswer[], names: Record<ExtraKind, string>, from: ExtraCount = NO_EXTRAS) {
  return answers.flatMap((a) =>
    extraNames({ ...NO_EXTRAS, [a.kind]: a.count }, names, from).map((name) => ({
      type: a.kind,
      name,
      ownership: a.ownership,
      rent_cents: a.ownership === "rent" ? a.rentCents : null,
      since: a.ownership === "rent" ? a.since : null,
    })),
  );
}

// Whether an extra shows with its main property: one not archived, or one archived with it (the same moment: archiving
// a main property archives its extras with it), so an archived property still shows its extras. mainArchivedAt: the
// main property's archived_at.
export const extraInView = (extra: { archived_at: string | null }, mainArchivedAt: string | null) => extra.archived_at === null || extra.archived_at === mainArchivedAt;

type ExtraProperty = { id: string; main_property_id: string | null; name: string | null; type: string; ownership: string | null; purchase_year: number | null; archived_at: string | null };

// A main property's extras as its Overview card and Edit list them: those in view (extraInView), by name, each with
// its use history and its muted line. extras: the company's (listExtras); uses: every property's (listPropertyUses);
// agreements: rented extras' rental agreements, where their rent is (getExtraHomeLeases, or listExtrasHomeLeases).
// used: the properties something is recorded with (listUsedPropertyIds); deletable, the Delete at the foot of its
// Edit, only when it isn't among them (none without used).
export function extraItems<P extends ExtraProperty>(
  extras: P[],
  mainId: string,
  uses: Map<string, UsePeriod[]>,
  agreements: ExtraAgreement[],
  t: { property: Messages["property"]; per: Record<string, string> },
  locale: Locale,
  today: string,
  mainArchivedAt: string | null = null,
  used?: Set<string>,
) {
  return extrasOf(extras, mainId)
    .filter((extra) => extraInView(extra, mainArchivedAt))
    .map((property) => ({
      property,
      uses: uses.get(property.id) ?? [],
      line: extraLine(t.property, locale, property, property.ownership === "rent" ? extraRent(agreements, property.id, today) : null, t.per),
      deletable: used !== undefined && !used.has(property.id),
    }));
}

// Costs marked with their extra (docs/property-types-extras.md §4): a main property's rows (fixed and one-off costs,
// insurance, maintenance, documents, reminders) carry extra_id, null for the property itself.
type ExtraRow = { id: string; main_property_id: string | null; name: string | null; type: string; archived_at: string | null };
export type ExtraParts = { current: [string, string][]; names: Map<string, string> };

// Every property's name as a row marked with it shows it (its tag), by id: an extra's own name, else its type's.
// properties: the company's, main properties and extras (archived or unlinked ones too).
export const extraNamesOf = (properties: ExtraRow[], types: Record<string, string>) => new Map(properties.map((p) => [p.id, extraName(p, types)]));

// A main property's extras for its tabs: those it has now ([id, name], by name: the For select, the chips) and the
// name of any property a row can be marked with (a row's tag), so one archived or unlinked since keeps its name.
// properties: the company's, main properties and extras (listCompanyProperties and listExtras); types:
// messages.property.types.
export function extraParts(properties: ExtraRow[], mainId: string, types: Record<string, string>, mainArchivedAt: string | null = null): ExtraParts {
  return {
    current: extrasOf(properties, mainId)
      .filter((extra) => extraInView(extra, mainArchivedAt))
      .map((extra) => [extra.id, extraName(extra, types)]),
    names: extraNamesOf(properties, types),
  };
}

// A row's extra by name (its tag), or null for the property itself. fallback: an extra the property no longer has.
export const extraTag = (parts: ExtraParts, extraId: string | null | undefined, fallback: string): string | null =>
  extraId ? (parts.names.get(extraId) ?? fallback) : null;

// The For select's extras for a row (the property itself is its empty choice): the current ones, and the row's own
// when it is no longer among them, so its Edit still shows it. Empty: no select.
export function forOptions(parts: ExtraParts, extraId: string | null | undefined, fallback: string): [string, string][] {
  if (!extraId || parts.current.some(([id]) => id === extraId)) return parts.current;
  return [...parts.current, [extraId, extraTag(parts, extraId, fallback) ?? fallback]];
}

// The filter chips over a tab's list after All: the property ("", named by its type), then each extra it has now and
// any other its rows are marked with (used). None when there is nothing but the property.
export function forChips(parts: ExtraParts, property: string, used: (string | null)[], fallback: string): [string, string][] {
  const ids = new Set(parts.current.map(([id]) => id));
  const others = [...new Set(used.filter((id): id is string => id !== null && !ids.has(id)))].map((id): [string, string] => [id, extraTag(parts, id, fallback) ?? fallback]);
  const extras = [...parts.current, ...others];
  return extras.length === 0 ? [] : [["", property], ...extras];
}

// Whether a row shows under the chip picked: null is All, "" the property itself.
export const forShown = (picked: string | null, extraId: string | null | undefined) => picked === null || (extraId ?? "") === picked;

// The For select as an action reads it: undefined when the form has none (keep the row's as it is), null for the
// property itself, or one of allowed (the property's extras now, and the row's own); anything else is refused.
export function parseExtraId(form: { get(name: string): unknown; has(name: string): boolean }, allowed: (string | null | undefined)[]): { ok: true; value: string | null | undefined } | { ok: false } {
  if (!form.has("extraId")) return { ok: true, value: undefined };
  const value = String(form.get("extraId") ?? "").trim();
  if (!value) return { ok: true, value: null };
  return allowed.includes(value) ? { ok: true, value } : { ok: false };
}

// An amount's name in the Excel export and "How is this calculated?" with its extra's: "Insurance · Parking 1"; as it
// was when the name says it already, as a whole ("Parking 1 rent"; "Parking 10 rent" doesn't name Parking 1).
export const withExtraName = (what: string, extra: string | null | undefined) => (!extra || namesWhole(what, extra) ? what : `${what} · ${extra}`);
const WORD = /[\p{L}\p{N}]/u;
function namesWhole(text: string, name: string) {
  for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
    if (!WORD.test(text[at - 1] ?? "") && !WORD.test(text[at + name.length] ?? "")) return true;
  }
  return false;
}

// A save the database refused: an extra never linked to the property (KU007) is the For select's answer; anything
// else failed.
export const extraRefusal = (error: { code: string }) => (error.code === "KU007" ? { extraRefused: true } : { failed: true });

// The property's own chip: its type's name ("Apartment"). types: messages.property.types.
export const typeName = (types: Record<string, string>, type: string | null) => (type && types[type]) || type || "";

// The properties a reminder can be for (its dialog's Property and For): [id, "Street, City", its extras now].
// extras: the company's (listExtras); types: messages.property.types.
export const reminderProperties = (properties: { id: string; street: string; city: string }[], extras: ExtraRow[], types: Record<string, string>) =>
  properties.map((p): [string, string, [string, string][]] => [p.id, `${p.street}, ${p.city}`, extraParts(extras, p.id, types).current]);

// Insurance runs one policy per part of a property: the property itself (null) and each extra. A policy dialog's For
// choices: the parts without a running policy (running: each running policy's extra_id), and own, the policy's own
// part (an Edit). property: whether the property itself is offered (the select's empty choice); options: the extras.
export function insuranceChoices(parts: ExtraParts, running: (string | null)[], own: string | null | undefined, fallback: string) {
  const taken = (id: string | null) => running.includes(id) && id !== own;
  return { property: !taken(null), options: forOptions(parts, own, fallback).filter(([id]) => !taken(id)) };
}

// Undo End insurance (a policy ended by mistake): whether policy id runs again, being the latest ended one (by last
// month, as the tab lists them) of its part while none runs for that part. policies: the property's insurance policies.
type Policy = { id: string; extra_id: string | null; last_month: string | null };
export function undoableEnd(policies: Policy[], id: string): boolean {
  const part = policies.find((p) => p.id === id)?.extra_id ?? null;
  const ofPart = policies.filter((p) => (p.extra_id ?? null) === part);
  if (ofPart.some((p) => p.last_month === null)) return false;
  const ended = ofPart.sort((a, b) => (b.last_month ?? "").localeCompare(a.last_month ?? ""));
  return ended[0]?.id === id;
}

// The documents an unlinked extra takes along (unlinkExtra, move_extra_document): on its last main property, marked
// with it, tied to no cost, job, lease, one-off cost or utility (those stay with their row).
type DocumentTies = { property_id: string; extra_id: string | null; contract_id: string | null; maintenance_id: string | null; lease_id: string | null; expense_id: string | null; utility_id: string | null };
export const movingDocuments = <T extends DocumentTies>(documents: T[], mainId: string, extraId: string): T[] =>
  documents.filter((d) => d.property_id === mainId && d.extra_id === extraId && !d.contract_id && !d.maintenance_id && !d.lease_id && !d.expense_id && !d.utility_id);

// A document file's path in the extra's folder: the same file name under "<extra id>/" (null: no folder in the path).
export function extraDocumentPath(path: string, extraId: string): string | null {
  const slash = path.indexOf("/");
  return slash > 0 ? `${extraId}${path.slice(slash)}` : null;
}

// The notice after an Unlink that left documents on the main property (?error=documentsStayed&n=…): n from the
// address, "Some documents" when it isn't a count (the documents couldn't even be listed).
export function documentsStayedText(texts: Messages["property"]["extras"]["documentsStayed"], locale: Locale, n: unknown, street: string): string {
  const count = Number(n);
  return (typeof n === "string" && Number.isInteger(count) && count > 0 ? plural(locale, count, texts) : texts.some).replace("{street}", street);
}
