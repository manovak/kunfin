import { isCountry } from "./countries.ts";
import { isCurrency } from "./currency.ts";
import { buildingFieldOf, landRegisterKey } from "./land-register.ts";
import { photoPlace } from "./photo.ts";
import { rentOutsideLease, shiftDate } from "./lease-rules.ts";
import { isUse, type UsePeriod } from "./uses.ts";

// Same limits as the database check and the Supabase "minimum password length" setting.
export const NAME_MAX = 100;
export const PASSWORD_MIN = 8;

export type Theme = "system" | "light" | "dark";

export function isTheme(value: unknown): value is Theme {
  return value === "system" || value === "light" || value === "dark";
}

// Motion (Settings → My account → Accessibility): "system" follows the device, "less" turns kunfin's animations off.
export type Motion = "system" | "less";

export function isMotion(value: unknown): value is Motion {
  return value === "system" || value === "less";
}

export const PROPERTY_TYPES = [
  "apartment", "house", "business", "building_plot", "agricultural_plot", "forest", "garage", "parking", "storage", "berth",
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];
// What a type is, for which fields it has: a building (size, rooms, floors), land (a plot's size), a space or a berth (neither).
export type TypeKind = "building" | "land" | "space" | "water";
const KINDS: Record<PropertyType, TypeKind> = {
  apartment: "building", house: "building", business: "building",
  building_plot: "land", agricultural_plot: "land", forest: "land",
  garage: "space", parking: "space", storage: "space", berth: "water",
};
export const kindOf = (type: PropertyType): TypeKind => KINDS[type];
// The same from a plain string (a stored type); null when it is not one of the ten.
export const kindOfType = (type: string): TypeKind | null => (Object.hasOwn(KINDS, type) ? KINDS[type as PropertyType] : null);
// The types that can be extras of another property (a garage, a parking space, a storage room).
export const EXTRA_TYPES: readonly PropertyType[] = ["garage", "parking", "storage"];
export type PropertyField =
  | "street"
  | "postalCode"
  | "city"
  | "type"
  | "floor"
  | "buildingFloors"
  | "livingArea"
  | "rooms"
  | "yearBuilt"
  | "purchaseYear"
  | "purchasePrice"
  | "cadastralOffice"
  | "cadastralBranch"
  | "cadastralMunicipality"
  | "cadastralParcelNumber"
  | "ownFunds"
  | "loanAmount"
  | "loanPayment"
  | "loanStart"
  | "loanEnd"
  | "currency"
  | "country"
  | "ownership"
  | "payment"
  | "paymentNote"
  | "plotArea"
  | "spaceNumber"
  | "berthLength"
  | "berthWidth"
  | "photoX"
  | "photoY"
  | "photoZoom"
  | "name" // an extra's name (its Edit's Name section)
  | `landRegister.${string}`;
// How an owned property was paid (property.payment).
export const PAYMENTS = ["cash", "loan", "other"] as const;
export type Payment = (typeof PAYMENTS)[number];
export type FieldError =
  | "required"
  | "tooLong"
  | "invalidNumber"
  | "invalidYear"
  | "invalidFloors"
  | "invalidFormat"
  | "invalidAmount"
  | "invalidDate"
  | "endBeforeStart"
  | "currencyFixed"
  | "moveOutFirst"
  | "useNotForType"
  | "inFuture" // Unlink, Sold, Link one you have: a day after today
  | "notAfterLink" // … a day not after the extra's latest link entry
  | "leaseRunning"; // Link one you have: the extra has a lease on or after the day

// Same limits as the checks on public.property. Accepts "48,5" as well as "48.5". keys: every field the form sent (for
// another country's land-register fields, "landRegister.<key>").
// The photo's place from the form's photoX, photoY and photoZoom (whole numbers).
export function placeOf(form: { get(name: string): unknown }) {
  const whole = (name: string) => {
    const raw = form.get(name);
    return typeof raw === "string" && /^\d{1,3}$/.test(raw) ? Number(raw) : null;
  };
  const place = photoPlace(whole("photoX"), whole("photoY"), whole("photoZoom"));
  return { photo_x: place.x, photo_y: place.y, photo_zoom: place.zoom };
}

// A text field as typed, trimmed; null when empty. Its error (required, too long) goes into errors.
function textField(form: { get(name: string): unknown }, errors: Partial<Record<PropertyField, FieldError>>, field: PropertyField, max: number, required = false) {
  const raw = form.get(field);
  const value = typeof raw === "string" ? raw.trim() : "";
  if (required && !value) errors[field] = "required";
  else if (value.length > max) errors[field] = "tooLong";
  return value || null;
}

// Where a property is (the property form, and Unlink): street, postal code, city and country, with the limits of the
// checks on public.property.
export function parseAddress(form: { get(name: string): unknown }) {
  const errors: Partial<Record<PropertyField, FieldError>> = {};
  const country = form.get("country");
  if (!isCountry(country)) errors.country = "required";
  const value = {
    street: textField(form, errors, "street", 200, true) ?? "",
    postal_code: textField(form, errors, "postalCode", 20),
    city: textField(form, errors, "city", 100, true) ?? "",
    country: isCountry(country) ? country : "HR",
  };
  return { value, errors };
}

export function parseProperty(form: { get(name: string): unknown; keys?(): Iterable<string> }) {
  const errors: Partial<Record<PropertyField, FieldError>> = {};
  const text = (field: PropertyField, max: number, required = false) => textField(form, errors, field, max, required);
  // places: the decimals its column keeps, so one it would round to 0 (0.001) is refused here, not by the database.
  const decimal = (field: PropertyField, max: number, places = Infinity) => {
    const value = (text(field, 20) ?? "").replace(",", ".");
    if (!value) return null;
    const n = Number(value);
    const decimals = value.split(".")[1]?.length ?? 0;
    if (!/^\d+(\.\d+)?$/.test(value) || n <= 0 || n > max || decimals > places) errors[field] = "invalidNumber";
    return n;
  };
  const year = (field: "yearBuilt" | "purchaseYear") => {
    const value = text(field, 4);
    if (value && (!/^\d{4}$/.test(value) || Number(value) < 1000 || Number(value) > 2100)) errors[field] = "invalidYear";
    return value ? Number(value) : null;
  };
  const price = parseCents(form.get("purchasePrice"), 11);
  if (price === "invalid" || price === 0) errors.purchasePrice = "invalidAmount";
  const buildingFloors = text("buildingFloors", 3);
  if (buildingFloors && (!/^\d{1,3}$/.test(buildingFloors) || Number(buildingFloors) < 1 || Number(buildingFloors) > 200)) {
    errors.buildingFloors = "invalidFloors";
  }
  const type = form.get("type");
  if (!PROPERTY_TYPES.some((t) => t === type)) errors.type = "required";
  const loan = parseLoan(form);
  Object.assign(errors, loan.errors);
  // Where it is; whether the owners own or rent it; for one they own, how it was paid if picked (none: null; a note only
  // with Other).
  const address = parseAddress(form);
  Object.assign(errors, address.errors);
  const ownership = form.get("ownership") === "rent" ? ("rent" as const) : ("own" as const);
  const paid = form.get("payment");
  const payment = ownership === "rent" ? null : (PAYMENTS.find((p) => p === paid) ?? null);
  const paymentNote = payment === "other" ? text("paymentNote", 500) : null;
  // Another country's land register and its own building field (Sweden's LGH): each landRegister.<key> field sent, by
  // its key (an empty one left out); a building field must match its pattern (4 digits for an LGH).
  const landRegister: Record<string, string> = {};
  for (const name of form.keys?.() ?? []) {
    const key = landRegisterKey(name);
    const value = key && text(`landRegister.${key}`, 200);
    if (!key || !value) continue;
    if (buildingFieldOf(key)?.pattern.test(value) === false) errors[`landRegister.${key}`] = "invalidFormat";
    landRegister[key] = value;
  }
  // The currency: one from the list; none sent when the form has it locked (the property has amounts), so it stays.
  const currency = form.get("currency");
  if (currency !== undefined && currency !== null && !isCurrency(currency)) errors.currency = "required";

  const value = {
    ...address.value,
    type: type as PropertyType,
    floor: text("floor", 20),
    building_floors: buildingFloors ? Number(buildingFloors) : null,
    living_area: decimal("livingArea", 99999.99),
    rooms: decimal("rooms", 99.9),
    year_built: year("yearBuilt"),
    // A plot's size (m², as the living area but larger). The type says what kind of land it is.
    plot_area: decimal("plotArea", 99999999.99),
    // A space's number (P-14) and a berth's length and width (metres).
    space_number: text("spaceNumber", 20),
    berth_length: decimal("berthLength", 100, 2),
    berth_width: decimal("berthWidth", 100, 2),
    // Where the photo sits in the header (Position photo); the centre for none or one out of range.
    ...placeOf(form),
    purchase_year: year("purchaseYear"),
    purchase_price_cents: typeof price === "number" ? price : null,
    cadastral_office: text("cadastralOffice", 200),
    cadastral_branch: text("cadastralBranch", 200),
    cadastral_municipality: text("cadastralMunicipality", 200),
    cadastral_parcel_number: text("cadastralParcelNumber", 200),
    ...loan.value,
    ...(isCurrency(currency) ? { currency } : {}),
    ownership,
    payment,
    payment_note: paymentNote,
    land_register: landRegister,
  };
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value } as const;
}

// A loan, all optional (the property form, and Edit loan on Housing): amounts as for the price; a monthly payment needs
// both dates, the end not before the start.
export const LOAN_FIELDS = ["ownFunds", "loanAmount", "loanPayment", "loanStart", "loanEnd"] as const;
export type LoanField = (typeof LOAN_FIELDS)[number];
export function parseLoan(form: { get(name: string): unknown }) {
  const errors: Partial<Record<LoanField, FieldError>> = {};
  const cents = (field: "ownFunds" | "loanAmount" | "loanPayment") => {
    const parsed = parseCents(form.get(field), 11);
    if (parsed === "invalid") errors[field] = "invalidAmount";
    return typeof parsed === "number" ? parsed : null;
  };
  const date = (field: "loanStart" | "loanEnd") => {
    const raw = form.get(field);
    const value = typeof raw === "string" ? raw.trim() : "";
    if (value && !isIsoDate(value)) errors[field] = "invalidDate";
    return value || null;
  };
  const value = {
    own_funds_cents: cents("ownFunds"),
    loan_amount_cents: cents("loanAmount"),
    loan_payment_cents: cents("loanPayment"),
    loan_start: date("loanStart"),
    loan_end: date("loanEnd"),
  };
  if (value.loan_payment_cents && !value.loan_start) errors.loanStart = "required";
  if (value.loan_payment_cents && !value.loan_end) errors.loanEnd = "required";
  if (value.loan_start && value.loan_end && !errors.loanStart && !errors.loanEnd && value.loan_end < value.loan_start) errors.loanEnd = "endBeforeStart";
  return { errors, value };
}

export type UseHistoryError = "required" | "invalidDate" | "sameDay" | "needOne";

// The property form's use history: one historyUse and one historyFrom per row ("history.<row>" for a row's error).
// The rows come back by date; at least one, never two from the same day (the database's rules too).
export function parseUseHistory(form: { getAll(name: string): unknown[] }) {
  const uses = form.getAll("historyUse");
  const errors: Record<string, UseHistoryError> = {};
  const value: UsePeriod[] = [];
  form.getAll("historyFrom").forEach((raw, i) => {
    const from = typeof raw === "string" ? raw.trim() : "";
    const use = uses[i];
    if (!from || !isUse(use)) errors[`history.${i}`] = "required";
    else if (!isIsoDate(from)) errors[`history.${i}`] = "invalidDate";
    else if (value.some((entry) => entry.valid_from === from)) errors[`history.${i}`] = "sameDay";
    else value.push({ use, valid_from: from });
  });
  if (uses.length === 0) errors.history = "needOne";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: value.sort((a, b) => a.valid_from.localeCompare(b.valid_from)) } as const;
}

// Unlink, Sold and Link one you have (an extra's Edit, the Extras window): their fields besides the address. The date's
// rule is lib/extras.ts linkDateError.
export type LinkField = "on" | "use" | "extraId" | "salePrice";
// The uses every kind of extra offers (lib/uses.ts usesFor), so an unlinked one can take any of them.
export const UNLINK_USES = ["long_term", "own_use", "not_in_use"] as const;

// Unlink: the extra's use from that day and its own address (the form fills in its main property's).
export function parseUnlink(form: { get(name: string): unknown }) {
  const address = parseAddress(form);
  const errors: Partial<Record<PropertyField | LinkField, FieldError>> = {};
  const use = UNLINK_USES.find((u) => u === form.get("use"));
  if (!use) errors.use = "required";
  Object.assign(errors, address.errors);
  if (!use || Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: { use, address: address.value } } as const;
}

// Sold: the price, optional, 0 too (given away); as a property's price (11 digits).
export function parseSalePrice(value: unknown): { ok: true; value: number | null } | { ok: false; error: FieldError } {
  const cents = parseCents(value, 11);
  return cents === "invalid" ? { ok: false, error: "invalidAmount" } : { ok: true, value: cents };
}

// The floor as shown: "5/8" with the number of floors in the building, the floor alone without it.
export function floorLabel(floor: string | null, buildingFloors: number | null) {
  if (!floor) return null;
  return buildingFloors === null ? floor : `${floor}/${buildingFloors}`;
}

// A property photo's place in the private bucket, as preparePhotoUpload makes it: property-photos/<property>/<id>.jpg.
export function isPhotoPath(propertyId: string, path: string) {
  return /^[0-9a-f-]{36}$/.test(propertyId) && new RegExp(`^property-photos/${propertyId}/[0-9a-f-]{36}\\.jpg$`).test(path);
}

// The logo's place in the private bucket, as prepareLogoUpload makes it: organization/<id>.png or .jpg.
export function isLogoPath(path: string) {
  return /^organization\/[0-9a-f-]{36}\.(png|jpg)$/.test(path);
}

// The company's name and logo from its Edit in Settings → Companies. An empty name means the ORG_NAME setting shows again; logo: "keep",
// "" (remove) or the path of a new upload. Same name limit as the database check.
export function parseOrganization(form: { get(name: string): unknown }) {
  const raw = form.get("name");
  const name = typeof raw === "string" ? raw.trim() : "";
  if (name.length > NAME_MAX) return { ok: false, error: "tooLong" } as const;
  const logo = String(form.get("logo") ?? "keep");
  if (logo !== "keep" && logo !== "" && !isLogoPath(logo)) return { ok: false, error: "saveFailed" } as const;
  return { ok: true, name: name || null, logo } as const;
}

// An amount as typed ("1100", "1100,50", "1100.50") in whole cents, without float rounding.
// null = empty; thousands separators are refused rather than guessed ("1.100" could mean 1.1 or 1100). digits: how
// many before the decimal point; 7 for a rent, a cost or a bill, 11 for a property's price and loan (millions of
// kronor or forints; those columns are bigint).
export function parseCents(value: unknown, digits = 7): number | null | "invalid" {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s) return null;
  const m = new RegExp(`^(\\d{1,${digits}})(?:[.,](\\d{1,2}))?$`).exec(s);
  if (!m) return "invalid";
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

// Croatian OIB: 11 digits, the last one a check digit (ISO 7064, MOD 11,10).
export function isValidOib(oib: string): boolean {
  if (!/^\d{11}$/.test(oib)) return false;
  let a = 10;
  for (let i = 0; i < 10; i++) {
    a = (a + Number(oib[i])) % 10 || 10;
    a = (a * 2) % 11;
  }
  return (11 - a) % 10 === Number(oib[10]);
}

export function isIsoDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
}

export type LeaseError =
  | "required"
  | "invalidDate"
  | "endBeforeStart"
  | "invalidNumber"
  | "invalidAmount"
  | "tooLong"
  | "invalidOib"
  | "invalidEmail"
  | "noTenant"
  | "rentDayOutside"
  | "rentDayTaken"
  | "moreThanDeposit"
  | "rentChangeOutside"
  | "previousEndAfterStart"
  | "paidInFuture"
  | "returnTooEarly";
// id is set for a tenant already saved (when editing a lease), null for a new one.
export type TenantInput = { id: string | null; first_name: string; last_name: string; phone: string | null; email: string | null; oib: string | null };

// Errors are keyed by field ("rent") or by tenant row and field ("tenant.1.oib").
export function parseLease(form: { get(name: string): unknown; getAll(name: string): unknown[] }) {
  const errors: Record<string, LeaseError> = {};
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  const startDate = str(form.get("startDate"));
  if (!startDate) errors.startDate = "required";
  else if (!isIsoDate(startDate)) errors.startDate = "invalidDate";
  const endDate = str(form.get("endDate")) || null;
  if (endDate && !isIsoDate(endDate)) errors.endDate = "invalidDate";
  else if (endDate && !errors.startDate && endDate < startDate) errors.endDate = "endBeforeStart";

  const noticeRaw = str(form.get("noticeMonths"));
  if (noticeRaw && (!/^\d{1,2}$/.test(noticeRaw) || Number(noticeRaw) > 24)) errors.noticeMonths = "invalidNumber";
  const deposit = parseCents(form.get("deposit"));
  if (deposit === "invalid") errors.deposit = "invalidAmount";
  const dueRaw = str(form.get("dueDay"));
  if (dueRaw && (!/^\d{1,2}$/.test(dueRaw) || Number(dueRaw) < 1 || Number(dueRaw) > 31)) errors.dueDay = "invalidNumber";
  const rent = parseCents(form.get("rent"));
  if (rent === null) errors.rent = "required";
  else if (rent === "invalid" || rent === 0) errors.rent = "invalidAmount";

  const column = (name: string) => form.getAll(name).map(str);
  const [ids, first, last, phone, email, oib] = ["tenantId", "tenantFirstName", "tenantLastName", "tenantPhone", "tenantEmail", "tenantOib"].map(column);
  const tenants: TenantInput[] = [];
  first.forEach((_, i) => {
    const row = { first: first[i], last: last[i] ?? "", phone: phone[i] ?? "", email: email[i] ?? "", oib: (oib[i] ?? "").replace(/\s/g, "") };
    const id = ids[i] || null;
    if (!id && !Object.values(row).some(Boolean)) return; // a new row left empty is ignored; a saved tenant cannot be blanked
    const key = (field: string) => `tenant.${i}.${field}`;
    if (!row.first) errors[key("firstName")] = "required";
    else if (row.first.length > 100) errors[key("firstName")] = "tooLong";
    if (!row.last) errors[key("lastName")] = "required";
    else if (row.last.length > 100) errors[key("lastName")] = "tooLong";
    if (row.phone.length > 40) errors[key("phone")] = "tooLong";
    if (row.email && (row.email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))) errors[key("email")] = "invalidEmail";
    if (row.oib && !isValidOib(row.oib)) errors[key("oib")] = "invalidOib";
    tenants.push({ id, first_name: row.first, last_name: row.last, phone: row.phone || null, email: row.email || null, oib: row.oib || null });
  });
  if (tenants.length === 0) errors.tenants = "noTenant";

  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return {
    ok: true,
    value: {
      start_date: startDate,
      end_date: endDate,
      notice_months: noticeRaw ? Number(noticeRaw) : null,
      due_day: dueRaw ? Number(dueRaw) : null,
      deposit_cents: typeof deposit === "number" ? deposit : null,
      rent_cents: rent as number,
      tenants,
    },
  } as const;
}

// The day a deposit was paid ("Deposit paid", or corrected in Edit lease): a real date, not after today.
// A day something was paid (a deposit, a month's rent): required, a real date, not in the future.
export type PaidDayError = Extract<LeaseError, "required" | "invalidDate" | "paidInFuture">;
export function parseDepositPaid(value: unknown, today: string): { ok: true; value: string } | { ok: false; error: PaidDayError } {
  const day = typeof value === "string" ? value.trim() : "";
  if (!day) return { ok: false, error: "required" };
  if (!isIsoDate(day)) return { ok: false, error: "invalidDate" };
  if (day > today) return { ok: false, error: "paidInFuture" };
  return { ok: true, value: day };
}

// range: the days a new rent may start on, worked out on the server from the saved lease (rentChangeRange);
// taken: the days that already have a rent.
export function parseRentChange(form: { get(name: string): unknown }, range: { from: string; until: string } | null, taken: string[]) {
  const errors: Record<string, LeaseError> = {};
  const raw = form.get("validFrom");
  const validFrom = typeof raw === "string" ? raw.trim() : "";
  if (!validFrom) errors.validFrom = "required";
  else if (!isIsoDate(validFrom)) errors.validFrom = "invalidDate";
  else if (!range || validFrom < range.from || validFrom > range.until) errors.validFrom = "rentDayOutside";
  else if (taken.includes(validFrom)) errors.validFrom = "rentDayTaken";
  const amount = parseCents(form.get("amount"));
  if (amount === null) errors.amount = "required";
  else if (amount === "invalid" || amount === 0) errors.amount = "invalidAmount";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: { valid_from: validFrom, amount_cents: amount as number } } as const;
}

// The last day of a current lease that runs until further notice, given when adding the lease after it: not before
// its start or a rent change already set, and before the new lease starts (newStart, when that date is valid).
export function parsePreviousEnd(
  value: unknown,
  current: { start_date: string; rent_period: { valid_from: string }[] },
  newStart: string | null,
): { ok: true; value: string } | { ok: false; error: LeaseError } {
  const end = typeof value === "string" ? value.trim() : "";
  if (!end) return { ok: false, error: "required" };
  if (!isIsoDate(end)) return { ok: false, error: "invalidDate" };
  if (end < current.start_date) return { ok: false, error: "endBeforeStart" };
  if (newStart && end >= newStart) return { ok: false, error: "previousEndAfterStart" };
  if (rentOutsideLease(current.start_date, end, current.rent_period)) return { ok: false, error: "rentChangeOutside" };
  return { ok: true, value: end };
}

// End date plus the deposit return, which may be filled in later (amount and date go together). With "Record it now"
// (depositWhen) both are needed; the return can't be before the deposit was paid (or the lease started, when that
// isn't recorded) nor after today. depositOnly: an ended or cancelled lease, where only the return is recorded, so it
// is needed and the end date is neither read nor returned.
export function parseLeaseEnd(
  form: { get(name: string): unknown },
  lease: { start_date: string; deposit_cents: number | null; deposit_paid_on: string | null; rent_period: { valid_from: string }[] },
  today: string,
  depositOnly = false,
) {
  const errors: Record<string, LeaseError> = {};
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const endDate = depositOnly ? "" : str(form.get("endDate"));
  if (depositOnly) {
    // no end date to check
  } else if (!endDate) errors.endDate = "required";
  else if (!isIsoDate(endDate)) errors.endDate = "invalidDate";
  else if (endDate < lease.start_date) errors.endDate = "endBeforeStart";
  else if (rentOutsideLease(lease.start_date, endDate, lease.rent_period)) errors.endDate = "rentChangeOutside";

  const asked = lease.deposit_cents !== null && (depositOnly || str(form.get("depositWhen")) === "now");
  const returned = parseCents(form.get("depositReturned"));
  const returnedOn = str(form.get("depositReturnedOn"));
  if (returned === "invalid") errors.depositReturned = "invalidAmount";
  else if (returned !== null && returned > (lease.deposit_cents ?? 0)) errors.depositReturned = "moreThanDeposit";
  else if (returned === null && (returnedOn || asked)) errors.depositReturned = "required";
  if (returnedOn && !isIsoDate(returnedOn)) errors.depositReturnedOn = "invalidDate";
  else if (returnedOn && returnedOn < (lease.deposit_paid_on ?? lease.start_date)) errors.depositReturnedOn = "returnTooEarly";
  else if (returnedOn > today) errors.depositReturnedOn = "paidInFuture";
  else if (!returnedOn && (returned !== null || asked)) errors.depositReturnedOn = "required";
  const note = str(form.get("depositReturnNote"));
  if (note.length > 500) errors.depositReturnNote = "tooLong";

  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  const deposit = { deposit_returned_cents: returned as number | null, deposit_returned_on: returnedOn || null, deposit_return_note: note || null };
  return { ok: true, value: depositOnly ? deposit : { end_date: endDate, ...deposit } } as const;
}

export const OWNER_COST_KINDS = ["hoa", "tax", "municipal_fee", "other"] as const;
export type OwnerCostKind = (typeof OWNER_COST_KINDS)[number];
export const FREQUENCIES = ["monthly", "quarterly", "yearly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export type CostError = "required" | "tooLong" | "invalidAmount" | "invalidMonth" | "invalidDate";
// A supplier form's: a cost form's, and a website that isn't one.
export type SupplierError = CostError | "invalidWebsite";

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// "Paid to": empty, or one of the saved companies (companyIds, read from the database).
function parseCompanyId(form: { get(name: string): unknown }, companyIds: string[], errors: Record<string, CostError>) {
  const companyId = text(form.get("companyId"));
  if (companyId && !companyIds.includes(companyId)) errors.companyId = "required";
  return companyId || null;
}

// Type, name, "Paid to" and this property's customer number of a fixed cost. lastMonths: when editing, the allowed last months
// (from its latest amount on); an empty choice means ongoing.
export function parseCostDetails(form: { get(name: string): unknown }, companyIds: string[], lastMonths?: string[]) {
  const errors: Record<string, CostError> = {};
  const kind = form.get("kind");
  if (!OWNER_COST_KINDS.some((k) => k === kind)) errors.kind = "required";
  const name = text(form.get("name"));
  if (name.length > 100) errors.name = "tooLong";
  else if (!name && kind === "other") errors.name = "required";
  const companyId = parseCompanyId(form, companyIds, errors);
  const customerNumber = text(form.get("customerNumber"));
  if (customerNumber.length > 100) errors.customerNumber = "tooLong";
  const lastMonth = text(form.get("lastMonth"));
  if (lastMonths && lastMonth && !lastMonths.includes(lastMonth)) errors.lastMonth = "invalidMonth";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  const value = { kind: kind as OwnerCostKind, name: name || null, company_id: companyId, customer_number: customerNumber || null };
  return { ok: true, value: lastMonths ? { ...value, last_month: lastMonth || null } : value } as const;
}

// A fixed cost's own reminder (the dialog's "Remind me"): off (null), or on with the date it is first due. It repeats
// like the cost, so its repeat comes from the cost's frequency (FREQUENCIES are also reminder repeats).
export function parseCostReminder(form: { get(name: string): unknown }) {
  if (form.get("remind") !== "on") return { ok: true, value: null } as const;
  const dueOn = text(form.get("remindOn"));
  if (!isIsoDate(dueOn)) return { ok: false, errors: { remindOn: dueOn ? "invalidDate" : "required" } satisfies Record<string, CostError> } as const;
  return { ok: true, value: { due_on: dueOn } } as const;
}

// An insurance policy: insurer and start date (both required), policy number, notes, renewal date.
export function parseInsurance(form: { get(name: string): unknown }, companyIds: string[]) {
  const errors: Record<string, CostError> = {};
  const companyId = parseCompanyId(form, companyIds, errors);
  if (!companyId) errors.companyId = "required";
  const startDate = text(form.get("startDate"));
  if (!startDate) errors.startDate = "required";
  else if (!isIsoDate(startDate)) errors.startDate = "invalidDate";
  const policyNumber = text(form.get("policyNumber"));
  if (policyNumber.length > 100) errors.policyNumber = "tooLong";
  const coverage = text(form.get("coverage"));
  if (coverage.length > 500) errors.coverage = "tooLong";
  const renewalDate = text(form.get("renewalDate"));
  if (renewalDate && !isIsoDate(renewalDate)) errors.renewalDate = "invalidDate";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return {
    ok: true,
    value: {
      kind: "insurance",
      company_id: companyId,
      start_date: startDate,
      policy_number: policyNumber || null,
      coverage: coverage || null,
      renewal_date: renewalDate || null,
    },
  } as const;
}

// Documents: PDF or photos, at most 5 MB (the storage bucket refuses anything else too).
export const DOCUMENT_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

// The types of a property's own documents (not those of a policy, maintenance entry or lease).
// home_lease and loan: a home's rental agreement and a loan's papers, also listed on Housing.
export const DOCUMENT_CATEGORIES = ["purchase_contract", "land_registry", "energy_certificate", "floor_plan", "home_lease", "loan", "other"] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export const isDocumentCategory = (value: unknown): value is DocumentCategory => DOCUMENT_CATEGORIES.some((c) => c === value);

// A document's note (one line) and, for the property's own documents (own), its type.
export function parseDocumentEdit(form: { get(name: string): unknown }, own: boolean) {
  const errors: Record<string, CostError> = {};
  const note = text(form.get("note"));
  if (note.length > 200) errors.note = "tooLong";
  const category = form.get("category");
  if (own && !isDocumentCategory(category)) errors.category = "required";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: own && isDocumentCategory(category) ? { note: note || null, category } : { note: note || null } } as const;
}

// What the browser says about a file to upload; the name is kept without any folder part.
export function parseDocumentMeta(file: { name: unknown; size: unknown; type: unknown }) {
  const name = text(file.name).split(/[\\/]/).pop() ?? "";
  const size = typeof file.size === "number" ? file.size : 0;
  const type = typeof file.type === "string" ? file.type : "";
  if (!name || name.length > 200) return { ok: false, error: "failed" } as const;
  if (!DOCUMENT_TYPES[type]) return { ok: false, error: "wrongType" } as const;
  if (size < 1 || size > MAX_DOCUMENT_BYTES) return { ok: false, error: "tooBig" } as const;
  return { ok: true, value: { name, size_bytes: size, mime_type: type, extension: DOCUMENT_TYPES[type] } } as const;
}

export const PAID_BY = ["owners", "tenant"] as const;
export type PaidBy = (typeof PAID_BY)[number];

// A maintenance entry: date and what was done (required), who did it (a saved company), cost (optional),
// paid by owners or tenant, notes.
// "Remind me next time" on a maintenance entry: none (""), in 6, 12 or 24 months from its date (doneOn), or on a date.
export const REMIND_IN = ["", "6", "12", "24", "date"] as const;
export function parseMaintenanceReminder(form: { get(name: string): unknown }, doneOn: string) {
  const remindIn = REMIND_IN.find((option) => option === form.get("remindIn"));
  if (remindIn === undefined) return { ok: false, errors: { remindIn: "required" } as Record<string, CostError> } as const;
  if (remindIn === "") return { ok: true, value: null } as const;
  if (remindIn !== "date") return { ok: true, value: { due_on: shiftDate(doneOn, Number(remindIn)) } } as const;
  const remindOn = text(form.get("remindOn"));
  if (!remindOn) return { ok: false, errors: { remindOn: "required" } as Record<string, CostError> } as const;
  if (!isIsoDate(remindOn)) return { ok: false, errors: { remindOn: "invalidDate" } as Record<string, CostError> } as const;
  return { ok: true, value: { due_on: remindOn } } as const;
}

export function parseMaintenance(form: { get(name: string): unknown }, companyIds: string[]) {
  const errors: Record<string, CostError> = {};
  const doneOn = text(form.get("doneOn"));
  if (!doneOn) errors.doneOn = "required";
  else if (!isIsoDate(doneOn)) errors.doneOn = "invalidDate";
  const work = text(form.get("work"));
  if (!work) errors.work = "required";
  else if (work.length > 200) errors.work = "tooLong";
  const companyId = parseCompanyId(form, companyIds, errors);
  const cost = parseCents(form.get("cost"));
  if (cost === "invalid" || cost === 0) errors.cost = "invalidAmount";
  const paidBy = form.get("paidBy");
  if (!PAID_BY.some((p) => p === paidBy)) errors.paidBy = "required";
  const notes = text(form.get("notes"));
  if (notes.length > 2000) errors.notes = "tooLong";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return {
    ok: true,
    value: {
      done_on: doneOn,
      work,
      company_id: companyId,
      cost_cents: typeof cost === "number" ? cost : null,
      paid_by: paidBy as PaidBy,
      notes: notes || null,
    },
  } as const;
}

export const REPEATS = ["none", "monthly", "quarterly", "half_yearly", "yearly"] as const;
export type Repeat = (typeof REPEATS)[number];

// A reminder: what to do, the date, one property (from propertyIds) or none for all of them, how it repeats, notes.
export function parseReminder(form: { get(name: string): unknown }, propertyIds: string[]) {
  const errors: Record<string, CostError> = {};
  const title = text(form.get("title"));
  if (!title) errors.title = "required";
  else if (title.length > 200) errors.title = "tooLong";
  const dueOn = text(form.get("dueOn"));
  if (!dueOn) errors.dueOn = "required";
  else if (!isIsoDate(dueOn)) errors.dueOn = "invalidDate";
  const propertyId = text(form.get("propertyId"));
  if (propertyId && !propertyIds.includes(propertyId)) errors.propertyId = "required";
  const repeat = form.get("repeat");
  if (!REPEATS.some((r) => r === repeat)) errors.repeat = "required";
  const notes = text(form.get("notes"));
  if (notes.length > 2000) errors.notes = "tooLong";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  // starts_on: next dates of a repeating reminder count from the date set here.
  return {
    ok: true,
    value: { title, due_on: dueOn, starts_on: dueOn, property_id: propertyId || null, repeat: repeat as Repeat, notes: notes || null },
  } as const;
}

export const UTILITY_KINDS = ["electricity", "water", "trash", "internet", "gas", "heating", "other"] as const;
export type UtilityKind = (typeof UTILITY_KINDS)[number];

// A utility of a property (paid by the tenant): type, own name (required for Other), company, customer and meter number.
export function parseUtility(form: { get(name: string): unknown }, companyIds: string[]) {
  const errors: Record<string, CostError> = {};
  const kind = form.get("kind");
  if (!UTILITY_KINDS.some((k) => k === kind)) errors.kind = "required";
  const name = text(form.get("name"));
  if (name.length > 100) errors.name = "tooLong";
  else if (!name && kind === "other") errors.name = "required";
  const companyId = parseCompanyId(form, companyIds, errors);
  const customerNumber = text(form.get("customerNumber"));
  if (customerNumber.length > 100) errors.customerNumber = "tooLong";
  const meterNumber = text(form.get("meterNumber"));
  if (meterNumber.length > 100) errors.meterNumber = "tooLong";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: { kind: kind as UtilityKind, name: name || null, company_id: companyId, customer_number: customerNumber || null, meter_number: meterNumber || null } } as const;
}

// A provider period of a utility or fixed cost (lib/providers.ts): its company (one of companyIds, optional) and
// customer number; months: for a new one after the first, the month it starts (one of them). A correction, or the
// first one, has no month to pick (valid_from null: it stays, or the server sets it). Its contract, both optional: the
// day it ends and the notice it needs, whole days 0–365, only with an end (the reminder comes that many days before).
export type ProviderError = CostError | "invalidDays" | "needsEnd";
export function parseProvider(form: { get(name: string): unknown }, companyIds: string[], months: string[] | null) {
  const companyErrors: Record<string, CostError> = {};
  const companyId = parseCompanyId(form, companyIds, companyErrors);
  const errors: Record<string, ProviderError> = { ...companyErrors };
  const customerNumber = text(form.get("customerNumber"));
  if (customerNumber.length > 100) errors.customerNumber = "tooLong";
  const validFrom = text(form.get("validFrom"));
  if (months && !months.includes(validFrom)) errors.validFrom = "invalidMonth";
  const endsOn = text(form.get("contractEndsOn"));
  if (endsOn && !isIsoDate(endsOn)) errors.contractEndsOn = "invalidDate";
  const notice = text(form.get("noticeDays"));
  if (notice && (!/^\d{1,3}$/.test(notice) || Number(notice) > 365)) errors.noticeDays = "invalidDays";
  else if (notice && !endsOn) errors.noticeDays = "needsEnd";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return {
    ok: true,
    value: {
      company_id: companyId,
      customer_number: customerNumber || null,
      valid_from: months ? validFrom : null,
      contract_ends_on: endsOn || null,
      notice_days: notice ? Number(notice) : null,
    },
  } as const;
}

// A tenant's utility bill: one of the allowed months (billMonths) and its amount. 0 is a month that cost nothing
// (noBill: "No bill this month" sends it in one click), so an empty month (+) only means not added yet.
export function parseTenantBill(form: { get(name: string): unknown }, months: string[]) {
  const errors: Record<string, CostError> = {};
  const month = form.get("month");
  if (!months.some((m) => m === month)) errors.month = "invalidMonth";
  const amount = form.get("noBill") ? 0 : parseCents(form.get("amount"));
  if (amount === null) errors.amount = "required";
  else if (amount === "invalid") errors.amount = "invalidAmount";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: { month: month as string, amount_cents: amount as number } } as const;
}

// Companies come in two groups: who bills the owners (HOA, utilities, insurers) and who does maintenance work.
export const COMPANY_CATEGORIES = ["bills", "maintenance"] as const;
export type CompanyCategory = (typeof COMPANY_CATEGORIES)[number];

// A website as typed ("hep.hr", "www.hep.hr", "https://hep.hr/kucanstvo"): an http(s) address whose host has a dot, at
// most 200 characters, kept without a bare trailing "/". null: none given; "invalid": not a web address (so a link can
// never be javascript: or the like; the database checks the same).
export function parseWebsite(value: unknown): string | null | "invalid" {
  const raw = text(value);
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return "invalid";
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".") || url.username || url.password) return "invalid";
  const href = url.pathname === "/" && !url.search && !url.hash ? url.origin : url.href;
  return href.length > 200 ? "invalid" : href;
}

// A company to pick from: its name, group and optional website (customer numbers are kept per cost and utility).
export function parseCompany(form: { get(name: string): unknown }) {
  const errors: Record<string, SupplierError> = {};
  const name = text(form.get("name"));
  if (!name) errors.name = "required";
  else if (name.length > 200) errors.name = "tooLong";
  const category = form.get("category");
  if (!COMPANY_CATEGORIES.some((c) => c === category)) errors.category = "required";
  const website = parseWebsite(form.get("website"));
  if (website === "invalid") errors.website = "invalidWebsite";
  if (Object.keys(errors).length > 0 || website === "invalid") return { ok: false, errors } as const;
  return { ok: true, value: { name, category: category as CompanyCategory, website } } as const;
}

// An amount and how often it is paid, from the 1st of one of the allowed months.
export function parseCostAmount(form: { get(name: string): unknown }, months: string[]) {
  const errors: Record<string, CostError> = {};
  const validFrom = form.get("validFrom");
  if (!months.some((m) => m === validFrom)) errors.validFrom = "invalidMonth";
  const amount = parseCents(form.get("amount"));
  if (amount === null) errors.amount = "required";
  else if (amount === "invalid" || amount === 0) errors.amount = "invalidAmount";
  const frequency = form.get("frequency");
  if (!FREQUENCIES.some((f) => f === frequency)) errors.frequency = "required";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: { valid_from: validFrom as string, amount_cents: amount as number, frequency: frequency as Frequency } } as const;
}

// "Renewed": the next renewal date (after renewedFrom, the date just renewed) and the premium from then on.
export function parseRenewal(form: { get(name: string): unknown }, renewedFrom: string) {
  const errors: Record<string, CostError> = {};
  const renewalDate = text(form.get("renewalDate"));
  if (!renewalDate) errors.renewalDate = "required";
  else if (!isIsoDate(renewalDate) || renewalDate <= renewedFrom) errors.renewalDate = "invalidDate";
  const amount = parseCents(form.get("amount"));
  if (amount === null) errors.amount = "required";
  else if (amount === "invalid" || amount === 0) errors.amount = "invalidAmount";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: { renewal_date: renewalDate, amount_cents: amount as number } } as const;
}

export function parseExpense(form: { get(name: string): unknown }, companyIds: string[]) {
  const errors: Record<string, CostError> = {};
  const companyId = parseCompanyId(form, companyIds, errors);
  const spentOn = text(form.get("spentOn"));
  if (!spentOn) errors.spentOn = "required";
  else if (!isIsoDate(spentOn)) errors.spentOn = "invalidDate";
  const description = text(form.get("description"));
  if (!description) errors.description = "required";
  else if (description.length > 200) errors.description = "tooLong";
  const amount = parseCents(form.get("amount"));
  if (amount === null) errors.amount = "required";
  else if (amount === "invalid" || amount === 0) errors.amount = "invalidAmount";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return { ok: true, value: { spent_on: spentOn, description, amount_cents: amount as number, company_id: companyId } } as const;
}

export function parsePassword(password: unknown, confirm: unknown) {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) {
    return { ok: false, error: "passwordTooShort" } as const;
  }
  if (password !== confirm) return { ok: false, error: "passwordMismatch" } as const;
  return { ok: true, password } as const;
}

// A home rented from someone (Housing, public.home_lease and its first home_rent): the same limits as the database.
export type HomeLeaseError =
  | "required"
  | "tooLong"
  | "invalidDate"
  | "endBeforeStart"
  | "invalidNotice"
  | "invalidDay"
  | "invalidAmount"
  | "needsDeposit"
  | "beforeStart"
  | "tooMuchBack"
  | "belowReturned"
  | "inRental"
  | "rentChangeOutside"; // set by the Housing actions, which know the saved rent changes
type Form = { get(name: string): unknown };
const formText = (form: Form, name: string) => {
  const raw = form.get(name);
  return typeof raw === "string" ? raw.trim() : "";
};

// The rental agreement (Housing). withRent: a new one's starting rent (its Edit changes rents in its Rent section, so it
// sends none).
export function parseHomeLease(form: Form, withRent = true) {
  const errors: Record<string, HomeLeaseError> = {};
  const landlord = formText(form, "landlord");
  if (!landlord) errors.landlord = "required";
  else if (landlord.length > 200) errors.landlord = "tooLong";
  const date = (name: string, required: boolean) => {
    const value = formText(form, name);
    if (!value) {
      if (required) errors[name] = "required";
      return null;
    }
    if (!isIsoDate(value)) errors[name] = "invalidDate";
    return value;
  };
  const start = date("startDate", true);
  const end = date("endDate", false);
  if (start && end && !errors.startDate && !errors.endDate && end < start) errors.endDate = "endBeforeStart";
  const whole = (name: string, min: number, max: number, error: HomeLeaseError) => {
    const value = formText(form, name);
    if (!value) return null;
    if (!/^\d{1,2}$/.test(value) || Number(value) < min || Number(value) > max) errors[name] = error;
    return Number(value);
  };
  const notice = whole("noticeMonths", 0, 24, "invalidNotice");
  const dueDay = whole("dueDay", 1, 31, "invalidDay");
  const rent = withRent ? parseCents(form.get("rent")) : null;
  if (rent === null && withRent) errors.rent = "required";
  else if (rent === "invalid" || rent === 0) errors.rent = "invalidAmount";
  const deposit = parseCents(form.get("deposit"));
  if (deposit === "invalid") errors.deposit = "invalidAmount";
  const paidOn = date("depositPaidOn", false);
  if (paidOn && deposit === null && !errors.depositPaidOn) errors.depositPaidOn = "needsDeposit";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return {
    ok: true,
    value: {
      landlord_name: landlord,
      start_date: start ?? "",
      end_date: end,
      notice_months: notice,
      due_day: dueDay,
      deposit_cents: typeof deposit === "number" ? deposit : null,
      deposit_paid_on: paidOn,
      rent_cents: typeof rent === "number" ? rent : null,
    },
  } as const;
}

// Moving out of a rented home: its last day, and what came back of the deposit (no more than was paid) and when; the
// return can be left for later.
export function parseMoveOut(form: Form, lease: { start_date: string; deposit_cents: number | null }) {
  const errors: Record<string, HomeLeaseError> = {};
  const end = formText(form, "endDate");
  if (!end) errors.endDate = "required";
  else if (!isIsoDate(end)) errors.endDate = "invalidDate";
  else if (end < lease.start_date) errors.endDate = "endBeforeStart";
  const returned = parseCents(form.get("returned"));
  if (returned === "invalid") errors.returned = "invalidAmount";
  else if (typeof returned === "number" && returned > (lease.deposit_cents ?? 0)) errors.returned = "tooMuchBack";
  const on = formText(form, "returnedOn");
  if (returned !== null && !on) errors.returnedOn = "required";
  else if (on && !isIsoDate(on)) errors.returnedOn = "invalidDate";
  else if (on && on < lease.start_date) errors.returnedOn = "beforeStart";
  else if (on && returned === null) errors.returned = "required";
  if (Object.keys(errors).length > 0) return { ok: false, errors } as const;
  return {
    ok: true,
    value: { end_date: end, deposit_returned_cents: typeof returned === "number" ? returned : null, deposit_returned_on: on || null },
  } as const;
}

// A short-term rental's booking (Bookings, public.booking): the same limits as the database. nameRemoved: its guest's
// name was removed two years after check-out, so it is edited without one; today: a stay that ended more than two years
// before it needs no name either (one entered late would be removed that night).
export const BOOKING_SOURCES = ["airbnb", "booking", "direct"] as const;
export type BookingError = "required" | "tooLong" | "invalidDate" | "checkOutAfterIn" | "invalidGuests" | "invalidAmount" | "overlap";
export function parseBooking(form: Form, options: { nameRemoved?: boolean; today?: string } = {}) {
  const errors: Record<string, BookingError> = {};
  const date = (name: string) => {
    const value = formText(form, name);
    if (!value) errors[name] = "required";
    else if (!isIsoDate(value)) errors[name] = "invalidDate";
    return value;
  };
  const checkIn = date("checkIn");
  const checkOut = date("checkOut");
  if (!errors.checkIn && !errors.checkOut && checkOut <= checkIn) errors.checkOut = "checkOutAfterIn";
  const name = formText(form, "guestName");
  const long = options.today !== undefined && !errors.checkOut && checkOut < `${Number(options.today.slice(0, 4)) - 2}${options.today.slice(4)}`;
  if (!options.nameRemoved && !name && !long) errors.guestName = "required";
  else if (!options.nameRemoved && name.length > 200) errors.guestName = "tooLong";
  const guests = formText(form, "guests");
  if (!/^\d{1,2}$/.test(guests) || Number(guests) < 1) errors.guests = "invalidGuests";
  const source = BOOKING_SOURCES.find((s) => s === formText(form, "source"));
  if (!source) errors.source = "required";
  const payout = parseCents(form.get("payout"));
  if (payout === null) errors.payout = "required";
  else if (payout === "invalid") errors.payout = "invalidAmount";
  const tax = parseCents(form.get("touristTax"));
  if (tax === "invalid") errors.touristTax = "invalidAmount";
  if (Object.keys(errors).length > 0 || !source || typeof payout !== "number") return { ok: false, errors } as const;
  return {
    ok: true,
    value: {
      check_in: checkIn,
      check_out: checkOut,
      guest_name: options.nameRemoved || !name ? null : name,
      guests: Number(guests),
      source,
      payout_cents: payout,
      tourist_tax_cents: typeof tax === "number" ? tax : null,
    },
  } as const;
}

// The booking whose nights a stay would share (a check-in on another's check-out day is fine), leaving out a cancelled
// one and the booking itself while it is edited (ignoreId). The database refuses an overlap too.
export function bookingOverlap<B extends { id: string; check_in: string; check_out: string; cancelled_at: string | null }>(
  bookings: B[],
  stay: { check_in: string; check_out: string },
  ignoreId?: string,
): B | undefined {
  return bookings.find((b) => b.id !== ignoreId && !b.cancelled_at && stay.check_in < b.check_out && b.check_in < stay.check_out);
}

// Cancel booking: what was still paid out (empty: nothing).
export function parseCancelBooking(form: Form) {
  const payout = parseCents(form.get("payout"));
  if (payout === "invalid") return { ok: false, errors: { payout: "invalidAmount" as BookingError } } as const;
  return { ok: true, value: { payout_cents: payout ?? 0 } } as const;
}
