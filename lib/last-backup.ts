import { cache } from "react";
import { getActor } from "@/lib/auth";
import { lastBackup } from "@/lib/data/reminders";

// The newest backup (Settings → Backup & Export's "Last backup", the Dashboard's reminder 30 days after it): when, and
// who made it. Only administrators get a row back (lib/data/reminders.ts); the others none.
export const getLastBackup = cache(async (): Promise<{ created_at: string; created_by: string } | null> => {
  const actor = await getActor();
  return actor ? lastBackup(actor) : null;
});
