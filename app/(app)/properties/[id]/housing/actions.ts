"use server";

import { revalidatePath } from "next/cache";
import { requireEditor, requireOwner } from "@/lib/auth";
import { getHomeLease } from "@/lib/housing";
import { todayIso } from "@/lib/i18n/locale";
import { rentChangeRange, rentOutsideLease } from "@/lib/lease-rules";
import { getProperty, getPropertyUses, paymentOf } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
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
async function openHome(propertyId: string, extraId: string | null = null) {
  await requireEditor();
  const property = await getProperty(propertyId);
  if (!property || property.archived_at !== null) return null;
  if (extraId !== null) {
    const extra = await getProperty(extraId);
    return extra && extra.main_property_id === property.id && extra.archived_at === null ? { property, rented: extra.ownership === "rent" } : null;
  }
  const use = propertyUseOn(await getPropertyUses(property.id), todayIso());
  return tabsFor(use).some((group) => group.tabs.includes("housing")) ? { property, rented: property.ownership === "rent" } : null;
}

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
  const supabase = await createClient();
  if (!lease) {
    const { data, error } = await supabase.from("home_lease").insert({ property_id: home.property.id, extra_id: extraId, ...agreement }).select("id").single();
    if (error || rent_cents === null) return { failed: true, ...state };
    // An agreement can't be deleted, so a first rent that failed here is added by the next save (its Edit).
    const { error: rentError } = await supabase.from("home_rent").insert({ home_lease_id: data.id, valid_from: agreement.start_date, amount_cents: rent_cents });
    return rentError ? { failed: true, ...state } : saved();
  }
  const clash = rentOutsideLease(agreement.start_date, agreement.end_date, lease.home_rent);
  if (clash) return { errors: { [clash === "start" ? "startDate" : "endDate"]: "rentChangeOutside" }, ...state };
  // Not below what came back at move-out (the database refuses it too).
  if (lease.deposit_returned_cents !== null && (agreement.deposit_cents ?? -1) < lease.deposit_returned_cents) return { errors: { deposit: "belowReturned" }, ...state };
  const { error } = await supabase.from("home_lease").update(agreement).eq("id", lease.id);
  if (error) return { failed: true, ...state };
  const { error: rentError } = first
    ? await supabase.from("home_rent").update({ valid_from: agreement.start_date }).eq("id", first.id)
    : await supabase.from("home_rent").insert({ home_lease_id: lease.id, valid_from: agreement.start_date, amount_cents: rent_cents ?? 0 });
  return rentError ? { failed: true, ...state } : saved();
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
  const supabase = await createClient();
  const { error } = await supabase.from("home_rent").insert({ home_lease_id: lease.id, ...parsed.value });
  return error ? { failed: "saveFailed", ...state } : saved();
}

// A rent's amount corrected (a typo); its day stays. The starting rent too: the Edit has no field for it.
export async function correctHomeRent(propertyId: string, extraId: string | null, rentId: string, _state: LeaseChangeState, formData: FormData): Promise<LeaseChangeState> {
  const state = typed(formData, ["amount"]);
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(home.property.id, extraId));
  if (!lease?.home_rent.some((r) => r.id === rentId)) return { failed: "saveFailed", ...state };
  const amount = parseCents(formData.get("amount"));
  if (amount === null) return { errors: { amount: "required" }, ...state };
  if (amount === "invalid" || amount === 0) return { errors: { amount: "invalidAmount" }, ...state };
  const supabase = await createClient();
  const { error } = await supabase.from("home_rent").update({ amount_cents: amount }).eq("id", rentId).eq("home_lease_id", lease.id);
  return error ? { failed: "saveFailed", ...state } : saved();
}

// For a rent change added by mistake; the first rent stays (the database refuses removing it too).
export async function removeHomeRent(propertyId: string, extraId: string | null, rentId: string) {
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(home.property.id, extraId));
  if (!lease || lease.home_rent[0]?.id === rentId) return;
  const supabase = await createClient();
  const { error } = await supabase.from("home_rent").delete().eq("id", rentId).eq("home_lease_id", lease.id);
  if (error) throw error;
  revalidatePath("/", "layout");
}

// For an agreement added by mistake: it is kept, marked cancelled, and counts nothing; the tab can then take a new one.
export async function cancelHomeLease(propertyId: string, extraId: string | null): Promise<HousingFormState> {
  const home = await openHome(propertyId, extraId);
  const lease = home && (await getHomeLease(home.property.id, extraId));
  if (!lease) return { failed: true };
  const supabase = await createClient();
  const { error } = await supabase.from("home_lease").update({ cancelled_at: new Date().toISOString() }).eq("id", lease.id);
  return error ? { failed: true } : saved();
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
  const supabase = await createClient();
  const { error } = await supabase.from("home_lease").update(parsed.value).eq("id", lease.id);
  return error ? { failed: true, ...state } : saved();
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
  const supabase = await createClient();
  const { error } = await supabase.from("property").update(parsed.value).eq("id", home.property.id);
  return error ? { failed: true, ...state } : saved();
}

// A month of the agreement's rent paid on a day, or that day corrected (Rent paid on Housing): any month up to 3 ahead.
export async function saveRentPaid(propertyId: string, extraId: string | null, month: string, _state: RentPaidState, formData: FormData): Promise<RentPaidState> {
  const values = typed(formData, ["paidOn"]);
  const today = todayIso();
  const lease = (await openHome(propertyId, extraId)) && (await getHomeLease(propertyId, extraId));
  if (!lease || !isMarkableMonth(month, today)) return { failed: true, ...values };
  const parsed = parseDepositPaid(formData.get("paidOn"), today);
  if (!parsed.ok) return { errors: { paidOn: parsed.error }, ...values };
  const supabase = await createClient();
  const { error } = await supabase.from("rent_payment").upsert({ home_lease_id: lease.id, month, paid_on: parsed.value }, { onConflict: "home_lease_id,month" });
  return error ? { failed: true, ...values } : saved();
}

// Remove payment: the month is not paid after all (a wrong tap).
export async function removeRentPaid(propertyId: string, extraId: string | null, month: string) {
  const lease = (await openHome(propertyId, extraId)) && (await getHomeLease(propertyId, extraId));
  if (!lease) return;
  const supabase = await createClient();
  const { error } = await supabase.from("rent_payment").delete().eq("home_lease_id", lease.id).eq("month", month);
  if (error) throw error;
  revalidatePath("/", "layout");
}

// Done on the Dashboard's "Rent due": that month paid today (the database checks the company and the role).
export async function markRentPaid(homeLeaseId: string, month: string) {
  await requireEditor();
  const today = todayIso();
  if (!isMarkableMonth(month, today)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("rent_payment").upsert({ home_lease_id: homeLeaseId, month, paid_on: today }, { onConflict: "home_lease_id,month", ignoreDuplicates: true });
  if (error) throw error;
  revalidatePath("/", "layout");
}
