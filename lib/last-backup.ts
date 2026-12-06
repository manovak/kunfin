import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// The newest backup (Settings → Backup & Export's "Last backup", the Dashboard's reminder 30 days after it): when, and
// who made it. Only administrators get a row back; the database shows the others none.
export const getLastBackup = cache(async (): Promise<{ created_at: string; created_by: string } | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("backup_log").select("created_at, created_by").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
});
