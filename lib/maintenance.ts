import { cache } from "react";
import { UUID } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

export type MaintenanceEntry = Tables<"maintenance"> & { company: { name: string } | null };

// A property's maintenance log, newest first. A removed entry (Remove in its dialog) is kept in the database but left
// out here, so it shows nowhere and counts in no result.
export const getMaintenance = cache(async (propertyId: string): Promise<MaintenanceEntry[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("maintenance")
    .select("*, company(name)")
    .eq("property_id", propertyId)
    .is("removed_at", null)
    .order("done_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
});

export const getMaintenanceEntry = cache(async (propertyId: string, entryId: string): Promise<MaintenanceEntry | null> => {
  if (!UUID.test(entryId)) return null; // a typo in the URL is "not found", not a database error
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("maintenance")
    .select("*, company(name)")
    .eq("id", entryId)
    .eq("property_id", propertyId)
    .is("removed_at", null)
    .maybeSingle();
  if (error) throw error;
  return data;
});

// Each entry's open "Remind me next time" (its date), by entry; one done is no longer the entry's (the Done list).
export const getMaintenanceReminders = cache(async (propertyId: string): Promise<Map<string, string>> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reminder")
    .select("maintenance_id, due_on")
    .eq("property_id", propertyId)
    .not("maintenance_id", "is", null)
    .is("done_at", null)
    .order("due_on");
  if (error) throw error;
  return new Map(data.flatMap((r) => (r.maintenance_id ? [[r.maintenance_id, r.due_on] as const] : [])).reverse());
});
