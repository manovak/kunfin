import { cache } from "react";
import { getActor } from "@/lib/auth";
import { maintenanceOf, maintenanceReminders } from "@/lib/data/costs";
import { UUID } from "@/lib/properties";
import type { Tables } from "@/lib/supabase/database.types";

export type MaintenanceEntry = Tables<"maintenance"> & { company: { name: string } | null };

// A property's maintenance log, newest first. A removed entry (Remove in its dialog) is kept in the database but left
// out here, so it shows nowhere and counts in no result.
export const getMaintenance = cache(async (propertyId: string): Promise<MaintenanceEntry[]> => {
  const actor = await getActor();
  return actor ? maintenanceOf(actor, propertyId) : [];
});

export const getMaintenanceEntry = cache(async (propertyId: string, entryId: string): Promise<MaintenanceEntry | null> => {
  if (!UUID.test(entryId)) return null; // a typo in the URL is "not found", not a database error
  const actor = await getActor();
  return actor ? ((await maintenanceOf(actor, propertyId, entryId))[0] ?? null) : null;
});

// Each entry's open "Remind me next time" (its date), by entry; one done is no longer the entry's (the Done list).
export const getMaintenanceReminders = cache(async (propertyId: string): Promise<Map<string, string>> => {
  const actor = await getActor();
  const data = actor ? await maintenanceReminders(actor, propertyId) : [];
  return new Map(data.flatMap((r) => (r.maintenance_id ? [[r.maintenance_id, r.due_on] as const] : [])).reverse());
});
