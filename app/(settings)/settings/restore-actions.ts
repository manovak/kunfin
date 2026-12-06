"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { isCurrency } from "@/lib/currency";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import { isEmptyCopy } from "@/lib/properties";
import { isStoredFilePath, parseBackupData, pointPeopleAt, upgradeBackupTypes } from "@/lib/restore";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

// Settings → Data → Restore from backup, for an owner of a new, empty copy only (restore_backup checks the same again).

// Step 1: a one-time upload address per file, so the browser sends each one straight to private storage, to the path
// the backup gives it (only paths the app itself makes). The browser asks for at most 50 files at a time, so one
// request stays short. token null: already there, from an earlier try.
export async function prepareRestoreFiles(paths: string[]) {
  await requireAdmin();
  if (!(await isEmptyCopy()) || paths.length > 50 || !paths.every(isStoredFilePath)) return { ok: false } as const;
  const supabase = await createClient();
  const results = await Promise.all(paths.map((path) => supabase.storage.from(DOCUMENT_BUCKET).createSignedUploadUrl(path)));
  const failed = results.find(({ error }) => error && !/exist/i.test(error.message))?.error;
  if (failed) return { ok: false, detail: failed.message } as const;
  return { ok: true, tickets: paths.map((path, i) => ({ path, token: results[i].data?.token ?? null })) } as const;
}

export type RestoreError = "notBackup" | "notEmpty" | "failed";
// detail: what the database said when it refused, shown small under the message (not logged: it can name rows), since
// a restore is rare and only an owner of an empty copy sees it.
type RestoreResult = { ok: true } | { ok: false; error: RestoreError; detail?: string };

// Step 2: every row of the backup in one step (restore_backup), so a failed try changes no data. me: which person in
// the backup is the owner restoring it (their name, language and look come along); everyone's reminders and documents
// are credited to this owner, since logins are not in a backup.
export async function restoreBackup(dataJson: string, me: string | null): Promise<RestoreResult> {
  const member = await requireAdmin(); // outside the try: it may send the browser to sign in
  const data = parseBackupData(dataJson);
  if (!data) return { ok: false, error: "notBackup" };
  try {
    if (!(await isEmptyCopy())) return { ok: false, error: "notEmpty" };
    const own = data.tables.member?.find((row) => row.user_id === me);
    const profile = own ? { display_name: own.display_name, locale: own.locale, theme: own.theme } : {};
    const supabase = await createClient();
    // The rows are checked to be lists of plain JSON objects (parseBackupData), as the backup wrote them; an older
    // backup's Land / Plot gets one of today's types.
    const tables = pointPeopleAt(upgradeBackupTypes(data.tables), member.id) as unknown as Json;
    const { error } = await supabase.rpc("restore_backup", { p_tables: tables, p_profile: profile as Json });
    if (error) return refused([error.code, error.message, error.details, error.hint].filter(Boolean).join(" · "));
    // Their Dashboard currency comes along too (a backup from before it has none); a miss only leaves it at EUR.
    if (isCurrency(own?.display_currency)) await supabase.from("member").update({ display_currency: own.display_currency }).eq("user_id", member.id);
  } catch (thrown) {
    return refused(thrown instanceof Error ? thrown.message : String(thrown));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

function refused(detail: string): RestoreResult {
  return { ok: false, error: "failed", detail };
}
