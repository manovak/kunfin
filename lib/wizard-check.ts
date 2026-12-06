// The Add property wizard's last step, Check and add: one row per answer, each with the step or optional part (details,
// How you got it, extras, the land register) its Change or Add opens.
import { countryName, countryOf } from "./countries.ts";
import { currencySymbol } from "./currency.ts";
import type { Messages } from "./i18n/en.ts";
import { formatMoneyWhole, plural, type Locale } from "./i18n/locale.ts";
import { buildingFields, landRegisterFields } from "./land-register.ts";
import { nameOfUse } from "./use-name.ts";
import { groupOf, isUse } from "./uses.ts";
import { kindOf, parseCents, PROPERTY_TYPES } from "./validate.ts";
import { isMainType, type MainChoice, type View } from "./wizard.ts";
import { EXTRA_KINDS, extraNames, NO_EXTRAS, parseExtras, type ExtraKind } from "./extras.ts";

export type CheckRow = { key: "what" | "where" | "details" | "acquired" | "register" | "extras"; step: View; label: string; value: string; empty: boolean };

// The extras a wizard adds, by the names they get: "Parking 1, Parking 2 (rented, €60 a month each), Storage".
function extrasLine(tp: Messages["property"], locale: Locale, answers: Record<string, string>, kinds: readonly ExtraKind[], currency: string, from = NO_EXTRAS): string {
  const w = tp.wizard;
  return parseExtras((name) => answers[name], kinds)
    .value.map((a) => {
      const names = extraNames({ ...NO_EXTRAS, [a.kind]: a.count }, tp.extraNames, from).join(", ");
      if (a.ownership === "own") return names;
      const rent = a.rentCents === null ? w.rentedOnly : (a.count > 1 ? w.rentedEach : w.rented).replace("{amount}", formatMoneyWhole(locale, a.rentCents, currency));
      return `${names} (${rent})`;
    })
    .join(", ");
}

// answers: the wizard's form as sent (name → value). Nothing before a type is picked. mains: the properties one can
// belong to (for one that does, answers.belongs "main": its kind, that property and the names it gets).
export function checkRows(tp: Messages["property"], locale: Locale, answers: Record<string, string>, mains: MainChoice[] = []): CheckRow[] {
  const w = tp.wizard;
  const type = PROPERTY_TYPES.find((t) => t === answers.type);
  if (!type) return [];
  const get = (name: string) => (answers[name] ?? "").trim();
  const join = (parts: string[], by = " · ") => parts.filter(Boolean).join(by);
  const use = isUse(answers.use) ? answers.use : null;
  const country = countryOf(answers.country);
  const currency = get("currency") || "EUR";
  const owned = (use !== null && groupOf(use) === "rental") || answers.ownership !== "rent";
  const row = (key: CheckRow["key"], step: View, label: string, value: string): CheckRow => ({ key, step, label, value: value || w.notAdded, empty: !value });

  const extraKind = EXTRA_KINDS.find((k) => k === type);
  if (answers.belongs === "main" && extraKind) {
    const main = mains.find((m) => m.id === answers.mainId);
    return [
      row("what", "where", w.rows.what, tp.types[type]),
      row("where", "where", w.rows.where, main ? w.belongsToStreet.replace("{street}", main.street) : ""),
      row("extras", "where", w.rows.added, extrasLine(tp, locale, answers, [extraKind], main?.currency ?? "EUR", main?.extras)),
    ];
  }
  // Named and placed as the Edit's Extras row: before the land register.
  const extras = isMainType(type) ? [row("extras", "extras", tp.extras.title, extrasLine(tp, locale, answers, EXTRA_KINDS, currency))] : [];

  const area = (name: string) => get(name) && w.summary.area.replace("{n}", get(name));
  const rooms = Number(get("rooms").replace(",", "."));
  const floor = get("floor") && (get("buildingFloors") ? w.summary.floorOf.replace("{of}", get("buildingFloors")) : w.summary.floor).replace("{n}", get("floor"));
  // A berth's size: "10 × 3,5 m", or the one given with its label ("Length (m): 10").
  const [length, width] = [get("berthLength"), get("berthWidth")];
  const size = length && width ? w.summary.size.replace("{l}", length).replace("{w}", width) : join([length && `${w.berthLength}: ${length}`, width && `${w.berthWidth}: ${width}`]);
  // A country's own building field as the street's tag ("LGH 1203"), where the details step asks it.
  const ownTags = buildingFields(country).flatMap((f) => (get(f.name) && f.shows(type, answers.ownership ?? "own") ? [f.tag.replace("{value}", get(f.name))] : []));
  const kind = kindOf(type);
  const details =
    kind === "land"
      ? [area("plotArea")]
      : kind === "space"
        ? [area("livingArea"), get("spaceNumber")]
        : kind === "water"
          ? [get("spaceNumber"), size]
          : [area("livingArea"), rooms > 0 ? plural(locale, rooms, w.summary.rooms) : "", floor, get("yearBuilt") && w.summary.built.replace("{year}", get("yearBuilt")), ...ownTags];

  const payment = answers.payment === "cash" || answers.payment === "loan" || answers.payment === "other" ? answers.payment : null;
  const cents = parseCents(answers.purchasePrice, 11);
  const price = payment !== "other" && typeof cents === "number" && cents > 0 ? formatMoneyWhole(locale, cents, currency) : "";
  const acquired = owned ? join([get("purchaseYear"), price, payment ? tp.payments[payment] : "", payment === "other" ? get("paymentNote") : ""]) : tp.ownerships.rent;

  const rows = [
    row("what", "what", w.rows.what, join([tp.types[type], use ? nameOfUse(tp, use, type) : ""])),
    row("where", "where", w.rows.where, `${join([get("street"), join([get("postalCode"), get("city")], " "), countryName(locale, country)], ", ")} · ${currencySymbol(locale, currency)}`),
    row("details", "details", tp.detailsTitle[type], join(details)),
    row("acquired", "acquired", w.howGotIt, acquired),
    ...extras,
  ];
  // The land register only for one the owners own, as the step asks it; a berth has a concession instead.
  if (!owned || type === "berth") return rows;
  const register = landRegisterFields(country).map((f) => get(f.name));
  return [...rows, row("register", "register", country === "HR" ? tp.cadastre : tp.landRegister, join(register))];
}
