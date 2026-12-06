// A saved property as the property form shows it (pure, so tests can load it): how it was paid, its land register by
// key, the tags beside its street, and every field as typed text for its Edit.
import { countryOf } from "./countries.ts";
import { formatAmountInput, formatNumber, type Locale } from "./i18n/locale.ts";
import { streetTags } from "./land-register.ts";
import { photoPlace } from "./photo.ts";
import type { Tables } from "./supabase/database.types.ts";
import { PAYMENTS, type Payment, type PropertyField } from "./validate.ts";

export type Property = Tables<"property">;

// How an owned property was paid; one saved without it is a loan when it has loan data (an older backup), else not given.
export const paymentOf = (property: Property): Payment | null =>
  PAYMENTS.find((p) => p === property.payment) ?? (property.loan_amount_cents !== null || property.loan_payment_cents !== null ? "loan" : null);

// property.land_register as text by key (it is checked to be an object; anything else in it is ignored).
export const landRegisterOf = (property: Property): Record<string, string> =>
  Object.fromEntries(Object.entries(property.land_register && typeof property.land_register === "object" && !Array.isArray(property.land_register) ? property.land_register : {}).flatMap(([key, text]) => (typeof text === "string" ? [[key, text]] : [])));

// Where its photo sits, as the form's fields (the centre, not zoomed, for one never placed).
function placeValues(property: Property) {
  const place = photoPlace(property.photo_x, property.photo_y, property.photo_zoom);
  return { photoX: String(place.x), photoY: String(place.y), photoZoom: String(place.zoom) };
}

// The tags beside its street, from its country's building field when it applies ("LGH 1203"; lib/land-register.ts).
export const streetTagsOf = (property: Property): string[] =>
  streetTags(countryOf(property.country), property.type, property.ownership, landRegisterOf(property));

// The property form's fields as typed text for a saved property's Edit (numbers in the viewer's format).
export function propertyFormValues(property: Property, locale: Locale): Record<PropertyField, string> {
  const num = (n: number | null) => (n === null ? "" : formatNumber(locale, n));
  const money = (cents: number | null) => (cents === null ? "" : formatAmountInput(locale, cents));
  return {
    name: property.name ?? "",
    street: property.street,
    postalCode: property.postal_code ?? "",
    city: property.city,
    type: property.type,
    floor: property.floor ?? "",
    buildingFloors: property.building_floors === null ? "" : String(property.building_floors),
    livingArea: num(property.living_area),
    rooms: num(property.rooms),
    yearBuilt: property.year_built === null ? "" : String(property.year_built),
    purchaseYear: property.purchase_year === null ? "" : String(property.purchase_year),
    purchasePrice: money(property.purchase_price_cents),
    cadastralOffice: property.cadastral_office ?? "",
    cadastralBranch: property.cadastral_branch ?? "",
    cadastralMunicipality: property.cadastral_municipality ?? "",
    cadastralParcelNumber: property.cadastral_parcel_number ?? "",
    ownFunds: money(property.own_funds_cents),
    loanAmount: money(property.loan_amount_cents),
    loanPayment: money(property.loan_payment_cents),
    loanStart: property.loan_start ?? "",
    loanEnd: property.loan_end ?? "",
    currency: property.currency,
    country: property.country,
    ownership: property.ownership,
    payment: paymentOf(property) ?? "",
    paymentNote: property.payment_note ?? "",
    plotArea: num(property.plot_area),
    spaceNumber: property.space_number ?? "",
    berthLength: num(property.berth_length),
    berthWidth: num(property.berth_width),
    ...placeValues(property),
    // Another country's land register, one field per key.
    ...Object.fromEntries(Object.entries(landRegisterOf(property)).map(([key, text]) => [`landRegister.${key}`, text])),
  };
}
