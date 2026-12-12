"use server";

import { revalidatePath } from "next/cache";
import { requireEditor, requireOwner } from "@/lib/auth";
import { parseLandlordContact, type ContractorError } from "@/lib/contractor-form";
import {
  addHomeContact,
  addHomeLease,
  addHomeRent,
  correctHomeRent as correctRent,
  markHomeRentPaid,
  removeHomeContact,
  removeHomeRent as removeRent,
  unmarkHomeRentPaid,
  updateHomeContact,
  updateHomeLease,
} from "@/lib/data/housing";
import { updateProperty } from "@/lib/data/property-writes";
import { getHomeLease } from "@/lib/housing";
import { todayIso } from "@/lib/i18n/locale";
import { rentChangeRange, rentOutsideLease } from "@/lib/lease-rules";
import { getProperty, getPropertyUses, paymentOf } from "@/lib/properties";
import { homeLeaseConflict, propertyUseOn, tabsFor } from "@/lib/uses";
import { isMarkableMonth } from "@/lib/rent-payments";
import { LOAN_FIELDS, parseCents, parseDepositPaid, parseHomeLease, parseLoan, parseMoveOut, parseRentChange, type FieldError, type HomeLeaseError, type LoanField, type PaidDayError } from "@/lib/validate";
import type { LeaseChangeState } from "../lease/actions";

// refused: documents that weren't added (the agreement or loan itself was saved).
export type HousingFormState = { done?: boolean; failed?: boolean; errors?: Record<string, HomeLeaseError>; values?: Record<string, string>; refused?: string[] };
export type RentPaidState = { done?: boolean; failed?: boolean; errors?: { paidOn?: PaidDayError }; values?: Record<string, string> };
export type LoanFormState = { done?: boolean; failed?: boolean; errors?: Partial<Record<LoanField, FieldError>>; values?: Record<string, string>; refused?: string[] };

const LEASE_FIELDS = ["landlord", "startDate", "endDate", "noticeMonths", "dueDay", "rent", "deposit", "depositPaidOn"];

// What was typed, so a failed save keeps it.
const typed = (formData: FormData, fields: readonly string[]) => ({
  values: Object.fromEntries(fields.map((field) => [field, String(formData.get(field) ?? "")])),
});

// Owners and editors (the database refuses viewers too); an archived property stays as it was. A property's own
// agreement (extraId null) only while today's use has Housing (a home or a property not in use); an extra's
// (docs/property-types-extras.md §4) while it is the property's now and not archived (sold or no longer rented).
// rented: whether the owners rent the property, or the extra, at all (its How you got it).
// actor: who changes it, for lib/data/housing.ts (which checks their role in the property's company).
async function openHome(propertyId: string, extraId: string | null = null) {
  const actor = { userId: (await requireEditor()).id };
  const property = await getProperty(propertyId);
  if (!property || property.archived_at !== null) return null;
  if (extraId !== null) {
    const extra = await getProperty(extraId);
    return extra && extra.main_property_id === property.id && extra.archived_at === null ? { actor, property, rented: extra.ownership === "rent" } : null;
  }
  const use = propertyUseOn(await getPropertyUses(property.id), todayIso());
  return tabsFor(use).some((group) => group.tabs.includes("housing")) ? { actor, property, rented: property.ownership === "rent" } : null;
}

// A change through lib/data/housing.ts: whether it was saved.
const attempt = (change: () => Promise<unknown>) => change().then(
  () => true,
  () => false,
);

// The tab shows the change and the dialog closes.
function saved(): { done: true } {
  revalidatePath("/", "layout");
  return { done: true };
}

// Add or edit the rental agreement (one per property, and one per extra: extraId). Adding saves its first rent from the
// start date; editing moves that first rent with the start (its amount is corrected in the Rent section), as long as the
// later changes stay inside the dates. An agreement whose first rent failed to save takes it in its Edit. Only for a
// property, or an extra, the owners rent (How you got it, in its details).
export async function saveHomeLease(propertyId: string, extraId: string | null, _state: HousingFormState, formData: FormData): Promise<HousingFormState> {
  const state = typed(formData, LEASE_FIELDS);
  const home = await openHome(propertyId, extraId);
  if (!home?.rented) return { failed: true, ...state };
  const lease = await getHomeLease(home.property.id, extraId);
  const first = lease?.home_rent[0];
  const parsed = parseHomeLease(formData, !first);
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const { rent_cents, ...agreement } = parsed.value;
  // A home's only in its home's or not-in-use time (the use history is checked the other way round when it changes); an
  // extra's follows its main property, whatever its use.
  if (extraId === null && homeLeaseConflict(await getPropertyUses(home.property.id), agreement)) return { errors: { startDate: "inRental" }, ...state };
  if (!lease) {
    if (rent_cents === null) return { failed: true, ...state };
    return (await attempt(() => addHomeLease(home.actor, home.property.id, extraId, agreement, rent_cents))) ? saved() : { failed: true, ...state };
  }
  const clash = rentOutsideLease(agreement.start_date, agreement.end_date, lease.home_rent);
  if (clash) return { errors: { [clash === "start" ? "startDate" : "endDate"]: "rentChangeOutside" }, ...state };
  // Not below what came back at move-out (the database refuses it too).
  if (lease.deposit_returned_cents !== null && (agreement.deposit_cents ?? -1) < lease.deposit_returned_cents) return { errors: { deposit: "belowReturned" }, ...state };
  // The first rent moves with the start; one that is missing is added (its Edit asks for it then).
  return (await attempt(() => updateHomeLease(home.actor, lease.id, agreement, rent_cents))) ? saved() : { failed: true, ...state };
}

// New rent from… (the agreement's Rent section, as on Lease & rent): an amount from a day after its first, up to its
// last (two years ahead while it runs until further notice), that has no rent yet; earlier months keep the old one.
export async function changeHomeRent(propertyId: string, extraId: string | null, _state: LeaseChangeState, formData: FormData): Promise<LeaseChangeState> {
  const state = typed(formData, ["validFrom", "amount"]);
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(home.property.id, extraId));
  if (!lease) return { failed: "saveFailed", ...state };
  const parsed = parseRentChange(formData, rentChangeRange(lease, todayIso()), lease.home_rent.map((r) => r.valid_from));
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const { valid_from, amount_cents } = parsed.value;
  return (await attempt(() => addHomeRent(home.actor, lease.id, valid_from, amount_cents))) ? saved() : { failed: "saveFailed", ...state };
}

// A rent's amount corrected (a typo); its day stays. The starting rent too: the Edit has no field for it.
export async function correctHomeRent(propertyId: string, extraId: string | null, rentId: string, _state: LeaseChangeState, formData: FormData): Promise<LeaseChangeState> {
  const state = typed(formData, ["amount"]);
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(home.property.id, extraId));
  if (!home || !lease?.home_rent.some((r) => r.id === rentId)) return { failed: "saveFailed", ...state };
  const amount = parseCents(formData.get("amount"));
  if (amount === null) return { errors: { amount: "required" }, ...state };
  if (amount === "invalid" || amount === 0) return { errors: { amount: "invalidAmount" }, ...state };
  return (await attempt(() => correctRent(home.actor, lease.id, rentId, amount))) ? saved() : { failed: "saveFailed", ...state };
}

// For a rent change added by mistake; the first rent stays (lib/data refuses removing it too).
export async function removeHomeRent(propertyId: string, extraId: string | null, rentId: string) {
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(home.property.id, extraId));
  if (!lease || lease.home_rent[0]?.id === rentId) return;
  await removeRent(home.actor, lease.id, rentId);
  revalidatePath("/", "layout");
}

// For an agreement added by mistake: it is kept, marked cancelled, and counts nothing; the tab can then take a new one.
export async function cancelHomeLease(propertyId: string, extraId: string | null): Promise<HousingFormState> {
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(home.property.id, extraId));
  if (!lease) return { failed: true };
  return (await attempt(() => updateHomeLease(home.actor, lease.id, { cancelled_at: new Date() }))) ? saved() : { failed: true };
}

// Move out: the agreement's last day, and what came back of the deposit and when (or later, in the same dialog).
export async function moveOut(propertyId: string, extraId: string | null, _state: HousingFormState, formData: FormData): Promise<HousingFormState> {
  const state = typed(formData, ["endDate", "returned", "returnedOn"]);
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(home.property.id, extraId));
  if (!lease) return { failed: true, ...state };
  const parsed = parseMoveOut(formData, lease);
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  if (rentOutsideLease(lease.start_date, parsed.value.end_date, lease.home_rent)) return { errors: { endDate: "rentChangeOutside" }, ...state };
  return (await attempt(() => updateHomeLease(home.actor, lease.id, parsed.value))) ? saved() : { failed: true, ...state };
}

// Edit loan on Housing: the loan's figures, checked as in the property's details (the same fields there). Only for a
// home the owners own and paid with a loan.
export async function saveLoan(propertyId: string, _state: LoanFormState, formData: FormData): Promise<LoanFormState> {
  await requireOwner(); // the loan is part of the property itself
  const state = typed(formData, LOAN_FIELDS);
  const home = await openHome(propertyId);
  if (!home || home.property.ownership === "rent" || paymentOf(home.property) !== "loan") return { failed: true, ...state };
  const parsed = parseLoan(formData);
  if (Object.keys(parsed.errors).length > 0) return { errors: parsed.errors, ...state };
  return (await attempt(() => updateProperty(home.actor, home.property.id, parsed.value))) ? saved() : { failed: true, ...state };
}

// A month of the agreement's rent paid on a day, or that day corrected (Rent paid on Housing): any month up to 3 ahead.
export async function saveRentPaid(propertyId: string, extraId: string | null, month: string, _state: RentPaidState, formData: FormData): Promise<RentPaidState> {
  const values = typed(formData, ["paidOn"]);
  const today = todayIso();
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(propertyId, extraId));
  if (!lease || !isMarkableMonth(month, today)) return { failed: true, ...values };
  const parsed = parseDepositPaid(formData.get("paidOn"), today);
  if (!parsed.ok) return { errors: { paidOn: parsed.error }, ...values };
  const paidOn = parsed.value;
  return (await attempt(() => markHomeRentPaid(home.actor, lease.id, month, paidOn))) ? saved() : { failed: true, ...values };
}

// Remove payment: the month is not paid after all (a wrong tap).
export async function removeRentPaid(propertyId: string, extraId: string | null, month: string) {
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(propertyId, extraId));
  if (!lease) return;
  await unmarkHomeRentPaid(home.actor, lease.id, month);
  revalidatePath("/", "layout");
}

// Done on the Dashboard's "Rent due": that month paid today (lib/data checks the company and the role); one already
// marked keeps its day.
export async function markRentPaid(homeLeaseId: string, month: string) {
  const member = await requireEditor();
  const today = todayIso();
  if (!isMarkableMonth(month, today)) return;
  await markHomeRentPaid({ userId: member.id }, homeLeaseId, month, today, true);
  revalidatePath("/", "layout");
}

// The landlord's contacts on the home's own agreement (Housing): added or changed (contactId) by owners and editors,
// each checked as a contractor's contact is (lib/contractor-form.ts parseLandlordContact).
export type ContactFormState = { done?: boolean; failed?: boolean; errors?: Partial<Record<"name" | "phone" | "email" | "website", ContractorError>>; values?: Record<string, string> };
export async function saveLandlordContact(propertyId: string, contactId: string | null, _state: ContactFormState, formData: FormData): Promise<ContactFormState> {
  const values = typed(formData, ["name", "phoneCountry", "phone", "email", "website"]);
  const parsed = parseLandlordContact(formData);
  if (!parsed.ok) return { errors: parsed.errors, ...values };
  const home = await openHome(propertyId);
  const lease = home && (await getHomeLease(propertyId, null));
  if (!lease) return { failed: true, ...values };
  const done = await attempt(() => (contactId ? updateHomeContact(home.actor, contactId, parsed.value) : addHomeContact(home.actor, lease.id, parsed.value)));
  return done ? saved() : { failed: true, ...values };
}

// Remove contact (its Edit window's Remove, which asks first).
export async function removeLandlordContact(propertyId: string, contactId: string) {
  const home = await openHome(propertyId);
  if (!home) return;
  await removeHomeContact(home.actor, contactId);
  revalidatePath("/", "layout");
}
