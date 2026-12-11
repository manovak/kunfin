"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { backupReadme, backupSql } from "@/lib/backup";
import { backupRows, countRows, recordBackup as recordBackupRow } from "@/lib/data/backup";
import { storedAmong } from "@/lib/data/files";
import { backupFiles, CHECK_COUNTS, type CheckCounts } from "@/lib/restore";

// Once the browser has saved the ZIP: who made it and when (Last backup; the Dashboard's reminder starts again).
export async function recordBackup() {
  const member = await requireAdmin();
  await recordBackupRow({ userId: member.id });
  revalidatePath("/", "layout");
}

// Administrators only: everything the backup ZIP needs. The rows come in this response; each file the browser fetches
// itself from /files (administrators only), one after another.
// shortcut: the rows travel in this one response, fine for years of a few properties; stream them if it ever gets large.
export async function prepareBackup() {
  const member = await requireAdmin();
  const actor = { userId: member.id };
  const tables = await backupRows(actor);
  const createdAt = new Date().toISOString();
  // Every document, every property photo and every company logo the rows name.
  const named = backupFiles(tables);
  const stored = await storedAmong(actor, named);
  const files = named.filter((path) => stored.has(path)).map((path) => ({ path, url: `/files?path=${encodeURIComponent(path)}` }));
  const missing = named.filter((path) => !stored.has(path));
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
  const member = await requireAdmin();
  return countRows({ userId: member.id }, CHECK_COUNTS);
}
