"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { BACKUP_TABLES, backupReadme, backupSql, type BackupTable } from "@/lib/backup";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import { CHECK_COUNTS, type CheckCounts } from "@/lib/restore";
import { createClient } from "@/lib/supabase/server";

// Once the browser has saved the ZIP: who made it and when (Last backup; the Dashboard's reminder starts again).
export async function recordBackup() {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("backup_log").insert({});
  if (error) throw error;
  revalidatePath("/", "layout");
}

// Owners only: everything the backup ZIP needs. The rows are read with the owner's own login (the usual access rules);
// the files come as signed links the browser downloads straight from storage, so they never pass through the app
// (Vercel limits its responses to about 4.5 MB).
// shortcut: the rows travel in this one response, fine for years of a few properties; stream them if it ever nears 4 MB.
export async function prepareBackup() {
  await requireAdmin();
  const supabase = await createClient();
  const results = await Promise.all(BACKUP_TABLES.map((table) => supabase.from(table).select("*")));
  const tables: Partial<Record<BackupTable, Record<string, unknown>[]>> = {};
  results.forEach((result, i) => {
    if (result.error) throw result.error;
    tables[BACKUP_TABLES[i]] = result.data;
  });
  const createdAt = new Date().toISOString();
  // Every document, every property photo and the company logo (all in the same bucket).
  const photos = [...(tables.property ?? []), ...(tables.organization ?? [])].flatMap((row) =>
    typeof row.photo_path === "string" ? [row.photo_path] : typeof row.logo_path === "string" ? [row.logo_path] : [],
  );
  const paths = [...(tables.document ?? []).map((d) => String(d.path)), ...photos];
  // Ten minutes, enough to download every file one after another; still short-lived.
  const signed = paths.length > 0 ? await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrls(paths, 600) : { data: [], error: null };
  if (signed.error) throw signed.error;
  const files = signed.data.flatMap((s) => (s.signedUrl && s.path ? [{ path: s.path, url: s.signedUrl }] : []));
  const missing = paths.filter((path) => !files.some((f) => f.path === path));
  return {
    createdAt,
    sql: backupSql(tables, createdAt),
    json: JSON.stringify({ createdAt, tables }, null, 2),
    readme: backupReadme(createdAt, missing),
    files,
  };
}

// Check a backup's "changed since": what a backup counts, as kunfin has it now.
export async function countsNow(): Promise<CheckCounts> {
  await requireAdmin();
  const supabase = await createClient();
  const counts = await Promise.all(
    Object.entries(CHECK_COUNTS).map(async ([key, table]) => {
      const { count, error } = await supabase.from(table).select("*", { count: "exact", head: true });
      if (error) throw error;
      return [key, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(counts) as CheckCounts;
}
