import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

// A short-term rental's bookings (Bookings, docs/property-uses.md §3), newest check-in first. Row Level Security limits
// reads to members; callers still run requireMember() first.
export type Booking = Tables<"booking">;

export const getBookings = cache(async (propertyId: string): Promise<Booking[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("booking").select("*").eq("property_id", propertyId).order("check_in", { ascending: false });
  if (error) throw error;
  return data;
});

// Nights of a stay: the check-out day is no night.
export const nights = (booking: { check_in: string; check_out: string }) =>
  Math.round((Date.parse(booking.check_out) - Date.parse(booking.check_in)) / 86_400_000);
