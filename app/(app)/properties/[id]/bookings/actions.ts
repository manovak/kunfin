"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { getBookings } from "@/lib/bookings";
import { todayIso } from "@/lib/i18n/locale";
import { getProperty, getPropertyUses } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import { bookingConflicts, propertyUseOn, shortTermAhead } from "@/lib/uses";
import { bookingOverlap, parseBooking, parseCancelBooking, type BookingError } from "@/lib/validate";

// clash: the booking whose nights these are (its dates), for the overlap message.
export type BookingFormState = {
  done?: boolean;
  failed?: boolean;
  errors?: Record<string, BookingError | "notShortTerm">;
  values?: Record<string, string>;
  clash?: { from: string; to: string };
};

const FIELDS = ["checkIn", "checkOut", "guestName", "guests", "source", "payout", "touristTax"];

// What was typed, so a failed save keeps it.
const typed = (formData: FormData, fields: string[]) => ({
  values: Object.fromEntries(fields.map((field) => [field, String(formData.get(field) ?? "")])),
});

// Owners only (the database refuses co-owners too); an archived property stays as it was; and only while it is a
// short-term rental today, or will be (its bookings come in early; its earlier ones are read-only).
async function openRental(propertyId: string) {
  await requireEditor();
  const property = await getProperty(propertyId);
  if (!property || property.archived_at !== null) return null;
  const uses = await getPropertyUses(property.id);
  const open = propertyUseOn(uses, todayIso()) === "short_term" || shortTermAhead(uses, todayIso()) !== null;
  return open ? { property, uses, bookings: await getBookings(property.id) } : null;
}

// The tab shows the change and the dialog closes.
function saved(): BookingFormState {
  revalidatePath("/", "layout");
  return { done: true };
}

// Add (bookingId null) or Edit: the dates must be free (a check-in on another's check-out day is fine) and fall in the
// short-term rental; a cancelled booking has no nights, so neither applies to it. A name removed after two years stays
// removed, and a stay that ended over two years ago may come without one (recorded as removed). A cancelled booking
// keeps no tourist tax. The database refuses an overlap and a stay outside the short-term rental too.
async function save(propertyId: string, bookingId: string | null, formData: FormData): Promise<BookingFormState> {
  const state = typed(formData, FIELDS);
  const rental = await openRental(propertyId);
  const saved_ = bookingId ? rental?.bookings.find((b) => b.id === bookingId) : undefined;
  if (!rental || (bookingId && !saved_)) return { failed: true, ...state };
  const parsed = parseBooking(formData, { nameRemoved: saved_?.name_removed_at != null, today: todayIso() });
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const stay = {
    ...parsed.value,
    ...(parsed.value.guest_name === null && !saved_?.name_removed_at ? { name_removed_at: new Date().toISOString() } : {}),
    ...(saved_?.cancelled_at ? { tourist_tax_cents: null } : {}),
  };
  if (!saved_?.cancelled_at) {
    const clash = bookingOverlap(rental.bookings, stay, bookingId ?? undefined);
    if (clash) return { errors: { checkIn: "overlap" }, clash: { from: clash.check_in, to: clash.check_out }, ...state };
    if (bookingConflicts(rental.uses, [{ id: "new", ...stay }], todayIso()).length > 0) return { errors: { checkIn: "notShortTerm" }, ...state };
  }
  const supabase = await createClient();
  const { error } = saved_
    ? await supabase.from("booking").update(stay).eq("id", saved_.id)
    : await supabase.from("booking").insert({ property_id: rental.property.id, ...stay });
  if (error?.code === "23P01") return { errors: { checkIn: "overlap" }, ...state }; // added meanwhile in another tab
  if (error?.code === "KU004") return { errors: { checkIn: "notShortTerm" }, ...state };
  return error ? { failed: true, ...state } : saved();
}

export async function addBooking(propertyId: string, _state: BookingFormState, formData: FormData): Promise<BookingFormState> {
  return save(propertyId, null, formData);
}

export async function updateBooking(propertyId: string, bookingId: string, _state: BookingFormState, formData: FormData): Promise<BookingFormState> {
  return save(propertyId, bookingId, formData);
}

// A guest cancelled: the booking stays, marked cancelled, with what was still paid out (counted on its check-in); its
// nights are free again and its tourist tax goes (no stay, no tax).
export async function cancelBooking(propertyId: string, bookingId: string, _state: BookingFormState, formData: FormData): Promise<BookingFormState> {
  const state = typed(formData, ["payout"]);
  const rental = await openRental(propertyId);
  const booking = rental?.bookings.find((b) => b.id === bookingId);
  if (!booking || booking.cancelled_at) return { failed: true, ...state };
  const parsed = parseCancelBooking(formData);
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const supabase = await createClient();
  const { error } = await supabase
    .from("booking")
    .update({ cancelled_at: new Date().toISOString(), payout_cents: parsed.value.payout_cents, tourist_tax_cents: null })
    .eq("id", booking.id);
  return error ? { failed: true, ...state } : saved();
}

// For a booking added by mistake (a guest's cancellation is kept with cancelBooking instead).
export async function removeBooking(propertyId: string, bookingId: string) {
  const rental = await openRental(propertyId);
  if (!rental?.bookings.some((b) => b.id === bookingId)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("booking").delete().eq("id", bookingId).eq("property_id", rental.property.id);
  if (error) throw error;
  revalidatePath("/", "layout");
}
