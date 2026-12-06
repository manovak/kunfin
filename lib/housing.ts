import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

// A home rented from someone (Housing, docs/property-uses.md §4): its agreement (one open per property; a cancelled one
// is kept but counts nothing, so it is left out here) with its rent over time, soonest first. Row Level Security limits
// reads to members; callers still run requireMember() first. A rented extra's agreement sits on its main property too,
// marked with extra_id (docs/property-types-extras.md §4): getHomeLease reads the property's own (extraId null) or one
// extra's, getExtraHomeLeases all of a property's extras'.
export type HomeRent = Tables<"home_rent">;
export type HomeLease = Omit<Tables<"home_lease">, "landlord_name"> & { landlord_name: string; home_rent: HomeRent[]; rent_payment: Pick<Tables<"rent_payment">, "month" | "paid_on">[] };

// The agreement runs until its end date has passed (empty: until further notice).
export const agreementRuns = (lease: { end_date: string | null }, today: string) => lease.end_date === null || lease.end_date >= today;

// Moved out for good: the agreement has ended and its deposit is settled (no deposit, or what came back is recorded).
export const agreementSettled = (lease: { end_date: string | null; deposit_cents: number | null; deposit_returned_on: string | null }, today: string) =>
  !agreementRuns(lease, today) && (lease.deposit_cents === null || lease.deposit_returned_on !== null);

// An extra's agreement may still lack its landlord (one added with the extra, or moved from its rent cost, while the
// main property had none to copy): "" then, which its card shows as just "We rent it" and its Edit asks for.
const WITH_RENTS = "*, home_rent(*), rent_payment(month, paid_on)";
const withLandlord = <T extends { landlord_name: string | null }>(row: T) => ({ ...row, landlord_name: row.landlord_name ?? "" });

export const getHomeLease = cache(async (propertyId: string, extraId: string | null = null): Promise<HomeLease | null> => {
  const supabase = await createClient();
  const query = supabase.from("home_lease").select(WITH_RENTS).eq("property_id", propertyId).is("cancelled_at", null);
  const { data, error } = await (extraId === null ? query.is("extra_id", null) : query.eq("extra_id", extraId))
    .order("valid_from", { referencedTable: "home_rent" })
    .maybeSingle();
  if (error) throw error;
  return data && withLandlord(data);
});

// A main property's extras' open agreements (the Extras tab, an extra's Edit, the results).
export const getExtraHomeLeases = cache(async (propertyId: string): Promise<HomeLease[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("home_lease")
    .select(WITH_RENTS)
    .eq("property_id", propertyId)
    .not("extra_id", "is", null)
    .is("cancelled_at", null)
    .order("valid_from", { referencedTable: "home_rent" });
  if (error) throw error;
  return data.map(withLandlord);
});

// These extras' open agreements, wherever they are (Settings → Properties, for each extra's line).
export const listExtrasHomeLeases = cache(async (extraIds: string[]) => {
  if (extraIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("home_lease")
    .select("extra_id, end_date, currency, home_rent(valid_from, amount_cents)")
    .in("extra_id", extraIds)
    .is("cancelled_at", null);
  if (error) throw error;
  return data;
});

// Every agreement with its rents and the months paid, a property's own and its extras' (extra_id), for Needs
// attention's "Rent due" (lib/attention.ts).
export const listHomeLeases = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("home_lease")
    .select("id, property_id, extra_id, start_date, end_date, due_day, currency, home_rent(valid_from, amount_cents), rent_payment(month)")
    .is("cancelled_at", null);
  if (error) throw error;
  return data;
});
