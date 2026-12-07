import { cache } from "react";
import { getActor } from "@/lib/auth";
import { bookingsOf } from "@/lib/data/leases";
import type { Tables } from "@/lib/supabase/database.types";

// A short-term rental's bookings (Bookings, docs/property-uses.md §3), newest check-in first, in the companies you can
// see (lib/data/leases.ts).
export type Booking = Tables<"booking">;

export const getBookings = cache(async (propertyId: string): Promise<Booking[]> => {
  const actor = await getActor();
  return actor ? bookingsOf(actor, propertyId) : [];
});

// Nights of a stay: the check-out day is no night.
export const nights = (booking: { check_in: string; check_out: string }) =>
  Math.round((Date.parse(booking.check_out) - Date.parse(booking.check_in)) / 86_400_000);
